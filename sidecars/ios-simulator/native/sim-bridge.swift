import AppKit
import AVFoundation
import CoreImage
import CoreMedia
import CoreVideo
import Foundation
import IOSurface
import Metal
import ObjectiveC

@objc protocol SimPortProto {
  @objc optional var ioPortClass: UInt16 { get }
  @objc optional var descriptor: AnyObject { get }
}

@objc protocol SimDisplayDescProto {
  @objc optional var ioSurface: AnyObject { get }
  @objc optional var state: AnyObject { get }
  @objc optional var framebufferSurface: AnyObject { get }
}

@objc protocol HIDClientProto {
  @objc func sendWithMessage(
    _ msg: UnsafeMutableRawPointer,
    freeWhenDone: Bool,
    completionQueue: DispatchQueue?,
    completion: ((NSError?) -> Void)?
  )
}

typealias MouseFn = @convention(c) (
  UnsafeMutablePointer<CGPoint>,
  UnsafeMutablePointer<CGPoint>?,
  CGSize,
  UInt32,
  UInt,
  UInt
) -> UnsafeMutableRawPointer?

typealias ButtonFn = @convention(c) (UInt32, UInt32, UInt32) -> UnsafeMutableRawPointer?
typealias KeyFn = @convention(c) (UInt32, UInt32, UInt32) -> UnsafeMutableRawPointer?

typealias LookupPortIMP = @convention(c) (
  AnyObject,
  Selector,
  NSString,
  AutoreleasingUnsafeMutablePointer<NSError?>?
) -> mach_port_t

typealias SetHardwareKeyboardIMP = @convention(c) (
  AnyObject,
  Selector,
  Bool,
  UInt8,
  AutoreleasingUnsafeMutablePointer<NSError?>?
) -> Bool

typealias CreateEndpoint4SimFn = @convention(c) (mach_port_t) -> xpc_endpoint_t?
typealias EnableSim2Host4SimFn = @convention(c) (xpc_connection_t) -> Void

func logErr(_ msg: String) {
  let line = msg + "\n"
  FileHandle.standardError.write(Data(line.utf8))
}

func resolveDeveloperDir() -> String {
  if let env = ProcessInfo.processInfo.environment["DEVELOPER_DIR"], !env.isEmpty {
    return env
  }
  let proc = Process()
  proc.executableURL = URL(fileURLWithPath: "/usr/bin/xcode-select")
  proc.arguments = ["-p"]
  let pipe = Pipe()
  proc.standardOutput = pipe
  proc.standardError = FileHandle.nullDevice
  do {
    try proc.run()
    proc.waitUntilExit()
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    let out = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if !out.isEmpty { return out }
  } catch {}
  return "/Applications/Xcode.app/Contents/Developer"
}

func findDisplaySurface(device: NSObject) -> IOSurfaceRef? {
  guard let io = device.value(forKey: "io") as? NSObject else { return nil }
  guard let ports = io.perform(NSSelectorFromString("ioPorts"))?.takeUnretainedValue() as? [AnyObject] else {
    return nil
  }
  let descSel = NSSelectorFromString("descriptor")
  let surfSel = NSSelectorFromString("ioSurface")
  let fbSel = NSSelectorFromString("framebufferSurface")
  let stateSel = NSSelectorFromString("state")

  for port in ports {
    guard (port as? NSObject)?.responds(to: descSel) == true,
          let desc = (port as? NSObject)?.perform(descSel)?.takeUnretainedValue() as? NSObject else {
      continue
    }
    let clsName = String(cString: class_getName(type(of: desc)))
    if !clsName.contains("Display") { continue }

    var surfObj: AnyObject? = nil
    if desc.responds(to: surfSel) {
      surfObj = desc.perform(surfSel)?.takeUnretainedValue()
    }
    if surfObj == nil, desc.responds(to: fbSel) {
      surfObj = desc.perform(fbSel)?.takeUnretainedValue()
    }
    if surfObj == nil, desc.responds(to: stateSel),
       let st = desc.perform(stateSel)?.takeUnretainedValue() as? NSObject,
       st.responds(to: surfSel) {
      surfObj = st.perform(surfSel)?.takeUnretainedValue()
    }
    if let s = surfObj {
      return unsafeBitCast(s, to: IOSurfaceRef.self)
    }
  }
  return nil
}

// Parse CLI arguments
var udid = ""
var targetFps: Double = 120
var scale: CGFloat = 0.65
var quality: CGFloat = 0.82
var streamEnabled = true

let args = CommandLine.arguments
var i = 1
while i < args.count {
  switch args[i] {
  case "--udid":
    i += 1
    if i < args.count { udid = args[i] }
  case "--fps":
    i += 1
    if i < args.count, let v = Double(args[i]) { targetFps = max(1, min(120, v)) }
  case "--scale":
    i += 1
    if i < args.count, let v = Double(args[i]) { scale = CGFloat(max(0.2, min(1.0, v))) }
  case "--quality":
    i += 1
    if i < args.count, let v = Double(args[i]) { quality = CGFloat(max(0.2, min(1.0, v > 1 ? v / 100.0 : v))) }
  case "--no-stream":
    streamEnabled = false
  default:
    break
  }
  i += 1
}

guard !udid.isEmpty else {
  logErr("Usage: sim-bridge --udid <UDID> [--fps 60] [--scale 0.65] [--quality 0.82] [--no-stream]")
  exit(2)
}

let devDir = resolveDeveloperDir()
let xcodeContents = URL(fileURLWithPath: devDir).deletingLastPathComponent()
let coreSimCandidates = [
  "/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator",
  xcodeContents.appendingPathComponent("Developer/Library/PrivateFrameworks/CoreSimulator.framework/CoreSimulator").path,
]
let simKitCandidates = [
  xcodeContents.appendingPathComponent("SharedFrameworks/SimulatorKit.framework/SimulatorKit").path,
  URL(fileURLWithPath: devDir).appendingPathComponent("Library/PrivateFrameworks/SimulatorKit.framework/SimulatorKit").path,
  "/Library/Developer/PrivateFrameworks/SimulatorKit.framework/SimulatorKit",
]

guard coreSimCandidates.contains(where: { dlopen($0, RTLD_NOW) != nil }) else {
  logErr("Failed to load CoreSimulator.framework")
  exit(1)
}
guard let simKitHandle = simKitCandidates.compactMap({ dlopen($0, RTLD_NOW) }).first else {
  logErr("Failed to load SimulatorKit.framework from \(simKitCandidates.joined(separator: ", "))")
  exit(1)
}

let makeMouse: MouseFn? = dlsym(simKitHandle, "IndigoHIDMessageForMouseNSEvent").map {
  unsafeBitCast($0, to: MouseFn.self)
}
let makeButton: ButtonFn? = dlsym(simKitHandle, "IndigoHIDMessageForButton").map {
  unsafeBitCast($0, to: ButtonFn.self)
}
let makeKey: KeyFn? = dlsym(simKitHandle, "IndigoHIDMessageForKeyboardArbitrary").map {
  unsafeBitCast($0, to: KeyFn.self)
}

guard let ctxCls: AnyClass = NSClassFromString("SimServiceContext") else {
  logErr("SimServiceContext class not found")
  exit(1)
}
guard let ctx = (ctxCls as AnyObject).perform(
  NSSelectorFromString("sharedServiceContextForDeveloperDir:error:"),
  with: devDir,
  with: nil
)?.takeUnretainedValue() else {
  logErr("Failed to get SimServiceContext")
  exit(1)
}
guard let deviceSet = (ctx as AnyObject).perform(
  NSSelectorFromString("defaultDeviceSetWithError:"),
  with: nil
)?.takeUnretainedValue() else {
  logErr("Failed to get default SimDeviceSet")
  exit(1)
}
guard let devices = (deviceSet as AnyObject).perform(
  NSSelectorFromString("devices")
)?.takeUnretainedValue() as? [NSObject] else {
  logErr("Failed to enumerate SimDevices")
  exit(1)
}

guard let targetDevice = devices.first(where: {
  ($0.value(forKey: "UDID") as? UUID)?.uuidString.caseInsensitiveCompare(udid) == .orderedSame
}) else {
  logErr("Simulator not found: \(udid)")
  exit(1)
}

// Serial queue for strictly ordered, thread-safe HID injection (<0.5ms per event)
let hidQueue = DispatchQueue(label: "sim-bridge.hid", qos: .userInteractive)

// 1) Native DTUHID XPC transport (iOS 27+ / Xcode 27+: dtuhidd replaces IndigoHID)
let dtuFeatureId = "com.apple.coredevice.feature.remote.hid.digitizer"
let rtldDefault = UnsafeMutableRawPointer(bitPattern: -2)
let createEndpoint4Sim: CreateEndpoint4SimFn? = dlsym(rtldDefault, "xpc_endpoint_create_mach_port_4sim").map {
  unsafeBitCast($0, to: CreateEndpoint4SimFn.self)
}
let enableSim2Host4Sim: EnableSim2Host4SimFn? = dlsym(rtldDefault, "xpc_connection_enable_sim2host_4sim").map {
  unsafeBitCast($0, to: EnableSim2Host4SimFn.self)
}
let lookupSel = NSSelectorFromString("lookup:error:")
let lookupPortIMP: LookupPortIMP? = class_getMethodImplementation(type(of: targetDevice), lookupSel).map {
  unsafeBitCast($0, to: LookupPortIMP.self)
}
let setHardwareKbSel = NSSelectorFromString("setHardwareKeyboardEnabled:keyboardType:error:")
let setHardwareKbIMP: SetHardwareKeyboardIMP? = class_getMethodImplementation(type(of: targetDevice), setHardwareKbSel).map {
  unsafeBitCast($0, to: SetHardwareKeyboardIMP.self)
}
var hardwareKeyboardEnabled = false

var dtuConn: xpc_connection_t? = nil
var dtuTouchActive = false
var dtuLastFailedProbeTime: CFAbsoluteTime = 0
var dtuEverConnected = false

let runtimeVersionMajor: Int = {
  if let rt = targetDevice.value(forKey: "runtime") as? NSObject,
     let ver = rt.value(forKey: "versionString") as? String,
     let majorStr = ver.split(separator: ".").first,
     let major = Int(majorStr) {
    return major
  }
  return 0
}()

func connectDTUHIDLocked(force: Bool = false) -> xpc_connection_t? {
  if let existing = dtuConn { return existing }
  guard let lookup = lookupPortIMP,
        let makeEp = createEndpoint4Sim,
        let enableS2H = enableSim2Host4Sim else {
    return nil
  }
  let now = CFAbsoluteTimeGetCurrent()
  if !force && !dtuEverConnected && runtimeVersionMajor > 0 && runtimeVersionMajor < 26 {
    return nil
  }
  if !force && (now - dtuLastFailedProbeTime) < 1.0 {
    return nil
  }

  var lookupErr: NSError? = nil
  let port = lookup(targetDevice, lookupSel, dtuFeatureId as NSString, &lookupErr)
  if port == 0 {
    dtuLastFailedProbeTime = now
    return nil
  }
  guard let ep = makeEp(port) else {
    dtuLastFailedProbeTime = now
    return nil
  }

  let conn = xpc_connection_create_from_endpoint(ep)
  xpc_connection_set_target_queue(conn, hidQueue)
  enableS2H(conn)
  xpc_connection_set_event_handler(conn) { obj in
    if xpc_get_type(obj) == XPC_TYPE_ERROR {
      let desc = xpc_dictionary_get_string(obj, XPC_ERROR_KEY_DESCRIPTION).map { String(cString: $0) } ?? "unknown"
      logErr("{\"dtuhid_error\":\"\(desc)\"}")
      xpc_connection_cancel(conn)
      if dtuConn === conn {
        dtuConn = nil
        dtuTouchActive = false
      }
    }
  }
  xpc_connection_resume(conn)

  // Initial barrier handshake (establishes guest dtuhidd session)
  let barrier = xpc_dictionary_create(nil, nil, 0)
  xpc_dictionary_set_bool(barrier, "isBarrier", true)
  xpc_dictionary_set_string(barrier, "featureIdentifier", dtuFeatureId)
  let sem = DispatchSemaphore(value: 0)
  var barrierOk = false
  let replyQ = DispatchQueue(label: "sim-bridge.dtu-barrier", qos: .userInteractive)
  xpc_connection_send_message_with_reply(conn, barrier, replyQ) { reply in
    barrierOk = (xpc_get_type(reply) != XPC_TYPE_ERROR)
    sem.signal()
  }
  let waited = sem.wait(timeout: .now() + .milliseconds(1500))
  if waited == .timedOut || !barrierOk {
    xpc_connection_cancel(conn)
    dtuLastFailedProbeTime = now
    return nil
  }

  dtuConn = conn
  dtuEverConnected = true
  return conn
}

func sendDTUMessageLocked(conn: xpc_connection_t, messageType: String, payload: xpc_object_t) {
  let msg = xpc_dictionary_create(nil, nil, 0)
  xpc_dictionary_set_string(msg, "messageType", messageType)
  xpc_dictionary_set_string(msg, "featureIdentifier", dtuFeatureId)
  xpc_dictionary_set_bool(msg, "isBarrier", false)
  xpc_dictionary_set_value(msg, "payload", payload)
  xpc_connection_send_message(conn, msg)
}

// 2) Legacy SimDeviceLegacyHIDClient transport (iOS 18–26)
typealias SendHIDMsgIMP = @convention(c) (
  AnyObject,
  Selector,
  UnsafeMutableRawPointer,
  Bool,
  DispatchQueue?,
  (@convention(block) (NSError?) -> Void)?
) -> Void

let sendMsgSel = NSSelectorFromString("sendWithMessage:freeWhenDone:completionQueue:completion:")
var hidClientObj: NSObject? = nil
var sendHIDIMP: SendHIDMsgIMP? = nil

func ensureLegacyHIDLocked() {
  if hidClientObj != nil { return }
  if let hidCls: AnyClass = NSClassFromString("_TtC12SimulatorKit24SimDeviceLegacyHIDClient") {
    let allocObj = (hidCls as AnyObject).perform(NSSelectorFromString("alloc"))?.takeUnretainedValue()
    if let clientObj = (allocObj as AnyObject?)?.perform(
      NSSelectorFromString("initWithDevice:error:"),
      with: targetDevice,
      with: nil
    )?.takeUnretainedValue() as? NSObject {
      if let imp = class_getMethodImplementation(type(of: clientObj), sendMsgSel) {
        hidClientObj = clientObj
        sendHIDIMP = unsafeBitCast(imp, to: SendHIDMsgIMP.self)
      }
    }
  }
}

func sendRawHIDLocked(_ msg: UnsafeMutableRawPointer) {
  ensureLegacyHIDLocked()
  guard let obj = hidClientObj, let imp = sendHIDIMP else {
    free(msg)
    return
  }
  imp(obj, sendMsgSel, msg, true, nil, nil)
}

enum TouchPhase {
  case down
  case move
  case up
}

// Thread-safe Touch Attention Mode & multi-touch indicator tracker for video recording
final class TouchOverlayTracker {
  struct Ripple {
    let point: CGPoint
    let startedAt: CFAbsoluteTime
  }
  private let lock = NSLock()
  private var active = false
  private var primary: CGPoint = .zero
  private var secondary: CGPoint? = nil
  private var ripples: [Ripple] = []

  func update(phase: TouchPhase, x: Double, y: Double, x2: Double? = nil, y2: Double? = nil) {
    let now = CFAbsoluteTimeGetCurrent()
    let p1 = CGPoint(x: x, y: y)
    let p2: CGPoint? = (x2 != nil && y2 != nil) ? CGPoint(x: x2!, y: y2!) : nil
    lock.lock()
    switch phase {
    case .down:
      active = true
      primary = p1
      secondary = p2
      ripples.append(Ripple(point: p1, startedAt: now))
      if let second = p2 {
        ripples.append(Ripple(point: second, startedAt: now))
      }
      if ripples.count > 8 { ripples.removeFirst(ripples.count - 8) }
    case .move:
      active = true
      primary = p1
      secondary = p2
    case .up:
      if active {
        ripples.append(Ripple(point: p1, startedAt: now))
        if let second = p2 {
          ripples.append(Ripple(point: second, startedAt: now))
        }
      }
      active = false
      primary = p1
      secondary = nil
    }
    lock.unlock()
  }

  func snapshot(now: CFAbsoluteTime) -> (active: Bool, p1: CGPoint, p2: CGPoint?, ripples: [(CGPoint, Double)]) {
    lock.lock()
    defer { lock.unlock() }
    let maxRippleAge: CFAbsoluteTime = 0.26
    ripples.removeAll { (now - $0.startedAt) > maxRippleAge }
    let mappedRipples = ripples.map { r -> (CGPoint, Double) in
      let progress = max(0.0, min(1.0, (now - r.startedAt) / maxRippleAge))
      return (r.point, progress)
    }
    return (active, primary, secondary, mappedRipples)
  }

  func hasVisualActivity(now: CFAbsoluteTime) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if active { return true }
    return ripples.contains { (now - $0.startedAt) <= 0.26 }
  }
}

let touchOverlayTracker = TouchOverlayTracker()

func sendTouch(x: Double, y: Double, phase: TouchPhase, x2: Double? = nil, y2: Double? = nil) {
  let cx = max(0.0, min(1.0, x))
  let cy = max(0.0, min(1.0, y))
  let cx2 = x2.map { max(0.0, min(1.0, $0)) }
  let cy2 = y2.map { max(0.0, min(1.0, $0)) }
  touchOverlayTracker.update(phase: phase, x: cx, y: cy, x2: cx2, y2: cy2)
  hidQueue.async {
    if let conn = connectDTUHIDLocked() {
      let evType: UInt64
      switch phase {
      case .down:
        evType = dtuTouchActive ? 1 : 0
        dtuTouchActive = true
      case .move:
        evType = dtuTouchActive ? 1 : 0
        dtuTouchActive = true
      case .up:
        guard dtuTouchActive else { return }
        evType = 2
        dtuTouchActive = false
      }
      let pt = xpc_dictionary_create(nil, nil, 0)
      xpc_dictionary_set_double(pt, "x", cx)
      xpc_dictionary_set_double(pt, "y", cy)

      let payload = xpc_dictionary_create(nil, nil, 0)
      xpc_dictionary_set_value(payload, "pointOne", pt)
      if let px2 = cx2, let py2 = cy2 {
        let pt2 = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_double(pt2, "x", px2)
        xpc_dictionary_set_double(pt2, "y", py2)
        xpc_dictionary_set_value(payload, "pointTwo", pt2)
      }
      xpc_dictionary_set_uint64(payload, "eventType", evType)
      xpc_dictionary_set_uint64(payload, "edge", 0)
      xpc_dictionary_set_uint64(payload, "target", 0)
      sendDTUMessageLocked(conn: conn, messageType: "IndigoDigitizerEvent", payload: payload)
      return
    }

    // Legacy IndigoHID path (iOS 18–26)
    guard let fn = makeMouse else { return }
    var p = CGPoint(x: cx, y: cy)
    var p2Val = CGPoint(x: cx2 ?? 0, y: cy2 ?? 0)
    let unitSize = CGSize(width: 1.0, height: 1.0)
    let ev: UInt
    switch phase {
    case .down: ev = 1 // NSEventTypeLeftMouseDown
    case .move: ev = 6 // NSEventTypeLeftMouseDragged
    case .up: ev = 2   // NSEventTypeLeftMouseUp
    }
    let msg: UnsafeMutableRawPointer?
    if cx2 != nil && cy2 != nil {
      msg = fn(&p, &p2Val, unitSize, 0x32, ev, 0)
    } else {
      msg = fn(&p, nil, unitSize, 0x32, ev, 0)
    }
    if let msg = msg {
      sendRawHIDLocked(msg)
    }
  }
}

func sendSoftwareKeyboardAction(_ action: String) {
  hidQueue.async {
    // 1. Update CoreSimulator's hardware-keyboard attachment state:
    //    hardwareKeyboardEnabled=false -> software keyboard shows automatically when focusing text fields.
    if let imp = setHardwareKbIMP {
      var err: NSError? = nil
      if action == "show" {
        hardwareKeyboardEnabled = false
        _ = imp(targetDevice, setHardwareKbSel, false, 0, &err)
      } else if action == "hide" {
        hardwareKeyboardEnabled = true
        _ = imp(targetDevice, setHardwareKbSel, true, 40, &err)
      } else {
        // toggle: flip hardware keyboard state and also emit Consumer Eject (0xB8) for focused text fields
        hardwareKeyboardEnabled = !hardwareKeyboardEnabled
        _ = imp(targetDevice, setHardwareKbSel, hardwareKeyboardEnabled, hardwareKeyboardEnabled ? 40 : 0, &err)
      }
    }

    // 2. Also send Consumer Page Eject (0x0C / 0xB8) which toggles UIKit's on-screen keyboard
    //    immediately when a text field is already focused.
    if let conn = connectDTUHIDLocked() {
      let downPayload = xpc_dictionary_create(nil, nil, 0)
      xpc_dictionary_set_uint64(downPayload, "usagePage", 0x0C)
      xpc_dictionary_set_uint64(downPayload, "usageCode", 0xB8)
      xpc_dictionary_set_uint64(downPayload, "state", 1)
      sendDTUMessageLocked(conn: conn, messageType: "IndigoButtonEvent", payload: downPayload)

      hidQueue.asyncAfter(deadline: .now() + .milliseconds(35)) {
        guard let upConn = connectDTUHIDLocked() else { return }
        let upPayload = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_uint64(upPayload, "usagePage", 0x0C)
        xpc_dictionary_set_uint64(upPayload, "usageCode", 0xB8)
        xpc_dictionary_set_uint64(upPayload, "state", 2)
        sendDTUMessageLocked(conn: upConn, messageType: "IndigoButtonEvent", payload: upPayload)
      }
    }
  }
}

func sendButton(name: String, holdMs: UInt32 = 35) {
  hidQueue.async {
    if let conn = connectDTUHIDLocked() {
      let usageCode: UInt64
      switch name {
      case "home": usageCode = 0x40
      case "lock", "side-button": usageCode = 0x30
      case "vol-up": usageCode = 0xE9
      case "vol-down": usageCode = 0xEA
      case "siri": usageCode = 0xCF
      default: return
      }
      let downPayload = xpc_dictionary_create(nil, nil, 0)
      xpc_dictionary_set_uint64(downPayload, "usagePage", 0x0C)
      xpc_dictionary_set_uint64(downPayload, "usageCode", usageCode)
      xpc_dictionary_set_uint64(downPayload, "state", 1)
      sendDTUMessageLocked(conn: conn, messageType: "IndigoButtonEvent", payload: downPayload)

      hidQueue.asyncAfter(deadline: .now() + .milliseconds(Int(holdMs))) {
        guard let upConn = connectDTUHIDLocked() else { return }
        let upPayload = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_uint64(upPayload, "usagePage", 0x0C)
        xpc_dictionary_set_uint64(upPayload, "usageCode", usageCode)
        xpc_dictionary_set_uint64(upPayload, "state", 2)
        sendDTUMessageLocked(conn: upConn, messageType: "IndigoButtonEvent", payload: upPayload)
      }
      return
    }

    guard let fn = makeButton else { return }
    let source: UInt32
    switch name {
    case "home": source = 0
    case "lock", "side-button": source = 1
    case "vol-up": source = 2
    case "vol-down": source = 3
    case "siri": source = 4
    default: return
    }
    if let downMsg = fn(source, 1, 0x32) {
      sendRawHIDLocked(downMsg)
    }
    hidQueue.asyncAfter(deadline: .now() + .milliseconds(Int(holdMs))) {
      if let upMsg = fn(source, 2, 0x32) {
        sendRawHIDLocked(upMsg)
      }
    }
  }
}

func sendKey(keycode: UInt32) {
  hidQueue.async {
    if let conn = connectDTUHIDLocked() {
      let downPayload = xpc_dictionary_create(nil, nil, 0)
      xpc_dictionary_set_uint64(downPayload, "usageCode", UInt64(keycode))
      xpc_dictionary_set_uint64(downPayload, "state", 1)
      sendDTUMessageLocked(conn: conn, messageType: "IndigoKeyboardButtonEvent", payload: downPayload)

      hidQueue.asyncAfter(deadline: .now() + .milliseconds(18)) {
        guard let upConn = connectDTUHIDLocked() else { return }
        let upPayload = xpc_dictionary_create(nil, nil, 0)
        xpc_dictionary_set_uint64(upPayload, "usageCode", UInt64(keycode))
        xpc_dictionary_set_uint64(upPayload, "state", 2)
        sendDTUMessageLocked(conn: upConn, messageType: "IndigoKeyboardButtonEvent", payload: upPayload)
      }
      return
    }

    guard let fn = makeKey else { return }
    if let downMsg = fn(keycode, 1, 0x32) {
      sendRawHIDLocked(downMsg)
    }
    hidQueue.asyncAfter(deadline: .now() + .milliseconds(18)) {
      if let upMsg = fn(keycode, 2, 0x32) {
        sendRawHIDLocked(upMsg)
      }
    }
  }
}

// Probe initial HID transport synchronously before starting input loop
var initialTransport = "none"
hidQueue.sync {
  // Default on-screen software keyboard to ON (detach virtual hardware keyboard)
  if let imp = setHardwareKbIMP {
    var kbErr: NSError? = nil
    hardwareKeyboardEnabled = false
    _ = imp(targetDevice, setHardwareKbSel, false, 0, &kbErr)
  }
  if connectDTUHIDLocked(force: true) != nil {
    initialTransport = "dtuhid"
  } else {
    ensureLegacyHIDLocked()
    if hidClientObj != nil {
      initialTransport = "indigo"
    }
  }
}

// Shared mutable stream config protected by lock
let configLock = NSLock()
var running = true

// Metal GPU CIContext shared by streaming JPEG encoder & hardware bezeled video recorder
let ciCtx: CIContext = {
  if let mtl = MTLCreateSystemDefaultDevice() {
    return CIContext(mtlDevice: mtl, options: [.cacheIntermediates: false])
  }
  return CIContext(options: [.cacheIntermediates: false])
}()
let colorSpace = CGColorSpaceCreateDeviceRGB()

func jsonEscape(_ s: String) -> String {
  var out = ""
  for ch in s {
    switch ch {
    case "\\": out += "\\\\"
    case "\"": out += "\\\""
    case "\n": out += "\\n"
    case "\r": out += "\\r"
    case "\t": out += "\\t"
    default: out.append(ch)
    }
  }
  return out
}

// GPU-composited video recorder supporting transparent HEVC-with-Alpha (.mov), ProRes 4444 (.mov), and H.264 (.mp4)
// at up to full native 1:1 Retina resolution with official Apple DeviceKit bezel + framebufferMask.
struct RecordOptions {
  var transparent: Bool = true
  var includeBezel: Bool = true
  var showTouches: Bool = true
  var codec: String = "hevc-alpha" // "hevc-alpha" | "prores4444" | "h264"
  var resolution: String = "max"   // "max" | "1440p" | "1080p" | "720p"
  var fps: Double = 120.0
  var quality: Double = 0.95
  var bgColor: (CGFloat, CGFloat, CGFloat) = (0.075, 0.078, 0.090)
  var posterPath: String? = nil

  static func parse(jsonString: String?) -> RecordOptions {
    var opts = RecordOptions()
    guard let s = jsonString, !s.isEmpty,
          let data = s.data(using: .utf8),
          let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      return opts
    }
    if let v = dict["transparent"] as? Bool { opts.transparent = v }
    if let v = dict["includeBezel"] as? Bool { opts.includeBezel = v }
    if let v = dict["showTouches"] as? Bool { opts.showTouches = v }
    if let v = dict["codec"] as? String { opts.codec = v }
    if let v = dict["resolution"] as? String { opts.resolution = v }
    if let v = dict["fps"] as? Double { opts.fps = max(15, min(120, v)) }
    else if let v = dict["fps"] as? Int { opts.fps = max(15, min(120, Double(v))) }
    if let v = dict["quality"] as? Double { opts.quality = max(0.3, min(1.0, v)) }
    if let hex = dict["bgColor"] as? String {
      opts.bgColor = parseHexColor(hex) ?? opts.bgColor
    }
    if let p = dict["posterPath"] as? String, !p.isEmpty { opts.posterPath = p }
    // H.264 cannot carry an alpha channel
    if opts.codec == "h264" { opts.transparent = false }
    return opts
  }

  static func parseHexColor(_ hex: String) -> (CGFloat, CGFloat, CGFloat)? {
    let cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
    guard cleaned.count == 6, let val = UInt32(cleaned, radix: 16) else { return nil }
    let r = CGFloat((val >> 16) & 0xFF) / 255.0
    let g = CGFloat((val >> 8) & 0xFF) / 255.0
    let b = CGFloat(val & 0xFF) / 255.0
    return (r, g, b)
  }
}

final class BezeledVideoRecorder {
  private let lock = NSLock()
  private var writer: AVAssetWriter?
  private var videoInput: AVAssetWriterInput?
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
  private var outUrl: URL?
  private var posterPath: String?
  private var posterWritten = false
  private var startTime: CFAbsoluteTime = 0
  private var lastWriteTime: CFAbsoluteTime = 0
  private var lastPts: CMTime = .invalid
  private var lastSurfaceSeed: UInt32 = 0
  private var targetFps: Double = 120.0
  private var width: Int = 0
  private var height: Int = 0
  private var hasChrome = false
  private var transparentBg = true
  private var showTouches = true
  private var baseBgWithBezel: CIImage?
  private var maskImage: CIImage?
  private var screenDstRect: CGRect = .zero
  private(set) var isRecording = false

  var activeTargetFps: Double {
    lock.lock()
    defer { lock.unlock() }
    return isRecording ? targetFps : 0
  }

  private func makeEven(_ v: Int) -> Int {
    return max(2, (v / 2) * 2)
  }

  /// Returns exact non-transparent bounding box of a CGImage in top-left pixel coordinates.
  private func tightAlphaBounds(of cgImage: CGImage) -> CGRect {
    let w = cgImage.width
    let h = cgImage.height
    guard w > 0, h > 0 else { return .zero }
    let bytesPerRow = w * 4
    var pixels = [UInt8](repeating: 0, count: bytesPerRow * h)
    let ok = pixels.withUnsafeMutableBytes { buf -> Bool in
      guard let base = buf.baseAddress,
            let ctx = CGContext(
              data: base,
              width: w,
              height: h,
              bitsPerComponent: 8,
              bytesPerRow: bytesPerRow,
              space: colorSpace,
              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else {
        return false
      }
      ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: w, height: h))
      return true
    }
    guard ok else { return CGRect(x: 0, y: 0, width: w, height: h) }

    var minX = w
    var minY = h
    var maxX = -1
    var maxY = -1
    for y in 0..<h {
      let rowStart = y * bytesPerRow
      for x in 0..<w {
        if pixels[rowStart + x * 4 + 3] > 2 {
          if x < minX { minX = x }
          if x > maxX { maxX = x }
          if y < minY { minY = y }
          if y > maxY { maxY = y }
        }
      }
    }
    guard maxX >= minX, maxY >= minY else {
      return CGRect(x: 0, y: 0, width: w, height: h)
    }
    return CGRect(x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1)
  }

  private func buildStaticBase(
    outW: Int,
    outH: Int,
    frameCG: CGImage?,
    bezelRect: CGRect,
    transparent: Bool,
    bgColor: (CGFloat, CGFloat, CGFloat)
  ) -> CIImage? {
    guard let cgCtx = CGContext(
      data: nil,
      width: outW,
      height: outH,
      bitsPerComponent: 8,
      bytesPerRow: 0,
      space: colorSpace,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ) else {
      return nil
    }
    let fullRect = CGRect(x: 0, y: 0, width: outW, height: outH)
    if transparent {
      cgCtx.clear(fullRect)
    } else {
      cgCtx.setFillColor(red: bgColor.0, green: bgColor.1, blue: bgColor.2, alpha: 1.0)
      cgCtx.fill(fullRect)
    }

    if let bezel = frameCG {
      cgCtx.interpolationQuality = .high
      cgCtx.draw(bezel, in: bezelRect)
    }

    guard let baked = cgCtx.makeImage() else { return nil }
    return CIImage(cgImage: baked)
  }

  private func maxHeightForResolution(_ resolution: String, nativeHeight: Double) -> Double {
    switch resolution {
    case "720p": return min(nativeHeight, 840.0)
    case "1080p": return min(nativeHeight, 1280.0)
    case "1440p": return min(nativeHeight, 1720.0)
    default: return nativeHeight // "max" -> 1:1 full Retina simulator pixel resolution
    }
  }

  func start(outputPath: String, chromeDir: String?, options: RecordOptions, surfaceWidth: Int, surfaceHeight: Int) -> String? {
    lock.lock()
    defer { lock.unlock() }

    if isRecording {
      return "Already recording"
    }

    let url = URL(fileURLWithPath: outputPath)
    try? FileManager.default.removeItem(at: url)

    var outW = makeEven(surfaceWidth)
    var outH = makeEven(surfaceHeight)
    var loadedBase: CIImage? = nil
    var loadedMask: CIImage? = nil
    var dstScreenRect = CGRect(x: 0, y: 0, width: outW, height: outH)
    var usedChrome = false

    // Load Apple DeviceKit bezel + mask cropped tightly with zero empty outer padding
    if options.includeBezel, let dir = chromeDir, !dir.isEmpty, dir != "-" {
      let metaUrl = URL(fileURLWithPath: dir).appendingPathComponent("meta.json")
      let frameUrl = URL(fileURLWithPath: dir).appendingPathComponent("frame.png")
      let maskUrl = URL(fileURLWithPath: dir).appendingPathComponent("mask.png")

      if let metaData = try? Data(contentsOf: metaUrl),
         let meta = try? JSONSerialization.jsonObject(with: metaData) as? [String: Any],
         let totalW = meta["totalWidth"] as? Double,
         let totalH = meta["totalHeight"] as? Double,
         let sr = meta["screenRect"] as? [String: Any],
         let srX = sr["x"] as? Double,
         let srY = sr["y"] as? Double,
         let srW = sr["width"] as? Double,
         let srH = sr["height"] as? Double,
         totalW > 0, totalH > 0, srW > 0, srH > 0,
         let frameSrc = CGImageSourceCreateWithURL(frameUrl as CFURL, nil),
         let rawFrameCG = CGImageSourceCreateImageAtIndex(frameSrc, 0, nil) {
        // Trim any residual empty transparent border from the official PDF so output hugs the bezel tightly
        let trimPx = tightAlphaBounds(of: rawFrameCG)
        let trimmedFrameCG = rawFrameCG.cropping(to: trimPx) ?? rawFrameCG
        let fxScale = totalW / Double(max(1, rawFrameCG.width))
        let fyScale = totalH / Double(max(1, rawFrameCG.height))

        let trimLeftPt = Double(trimPx.origin.x) * fxScale
        let trimTopPt = Double(trimPx.origin.y) * fyScale
        let croppedTotalW = Double(trimPx.width) * fxScale
        let croppedTotalH = Double(trimPx.height) * fyScale

        // Compute 1:1 native pixel scale so simulator screen pixels are NEVER downscaled on "max"
        let nativeScaleX = Double(surfaceWidth) / srW
        let nativeScaleY = Double(surfaceHeight) / srH
        let nativeScale = (nativeScaleX + nativeScaleY) / 2.0
        let nativeOutH = croppedTotalH * nativeScale
        let targetH = maxHeightForResolution(options.resolution, nativeHeight: nativeOutH)
        let scale = nativeScale * (targetH / max(1.0, nativeOutH))

        outW = makeEven(Int(round(croppedTotalW * scale)))
        outH = makeEven(Int(round(croppedTotalH * scale)))

        // Map cropped bezel to exact full output dimensions (zero margin)
        let effScaleX = Double(outW) / croppedTotalW
        let effScaleY = Double(outH) / croppedTotalH
        let bezelRect = CGRect(x: 0, y: 0, width: outW, height: outH)

        // CoreImage origin is bottom-left; meta.json screenRect is top-left
        let adjSrX = srX - trimLeftPt
        let adjSrY = srY - trimTopPt
        let sx = adjSrX * effScaleX
        let sy = (croppedTotalH - adjSrY - srH) * effScaleY
        let sw = srW * effScaleX
        let sh = srH * effScaleY
        dstScreenRect = CGRect(x: sx, y: sy, width: sw, height: sh)

        if let baked = buildStaticBase(
          outW: outW,
          outH: outH,
          frameCG: trimmedFrameCG,
          bezelRect: bezelRect,
          transparent: options.transparent,
          bgColor: options.bgColor
        ) {
          loadedBase = baked
          usedChrome = true

          if FileManager.default.fileExists(atPath: maskUrl.path),
             let rawMask = CIImage(contentsOf: maskUrl),
             rawMask.extent.width > 0, rawMask.extent.height > 0 {
            let mx = sw / rawMask.extent.width
            let my = sh / rawMask.extent.height
            loadedMask = rawMask
              .transformed(by: CGAffineTransform(scaleX: mx, y: my))
              .transformed(by: CGAffineTransform(translationX: sx, y: sy))
          }
        }
      }
    } else {
      // Screen-only mode (no bezel): full native Retina resolution on "max"
      let nativeH = Double(max(1, surfaceHeight))
      let targetH = maxHeightForResolution(options.resolution, nativeHeight: nativeH)
      let scale = targetH / nativeH
      outW = makeEven(Int(round(Double(surfaceWidth) * scale)))
      outH = makeEven(Int(round(Double(surfaceHeight) * scale)))
      dstScreenRect = CGRect(x: 0, y: 0, width: outW, height: outH)
      if !options.transparent {
        loadedBase = buildStaticBase(
          outW: outW,
          outH: outH,
          frameCG: nil,
          bezelRect: .zero,
          transparent: false,
          bgColor: options.bgColor
        )
      }
    }

    do {
      let useMov = (options.codec != "h264")
      let fileType: AVFileType = useMov ? .mov : .mp4
      let w = try AVAssetWriter(outputURL: url, fileType: fileType)
      w.shouldOptimizeForNetworkUse = true

      let settings: [String: Any]
      if options.codec == "prores4444" {
        settings = [
          AVVideoCodecKey: AVVideoCodecType.proRes4444,
          AVVideoWidthKey: outW,
          AVVideoHeightKey: outH,
        ]
      } else if options.codec == "h264" {
        let baseBitrate = Int(Double(outW * outH) * (options.quality * 7.5))
        let bitrate = max(4_000_000, min(35_000_000, baseBitrate))
        settings = [
          AVVideoCodecKey: AVVideoCodecType.h264,
          AVVideoWidthKey: outW,
          AVVideoHeightKey: outH,
          AVVideoCompressionPropertiesKey: [
            AVVideoAverageBitRateKey: bitrate,
            AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
            AVVideoExpectedSourceFrameRateKey: Int(options.fps),
            AVVideoMaxKeyFrameIntervalKey: Int(options.fps),
          ],
        ]
      } else {
        // Default: HEVC with Alpha (.mov) when transparent, standard HEVC (.mov) when opaque
        let codecType: AVVideoCodecType = options.transparent ? .hevcWithAlpha : .hevc
        settings = [
          AVVideoCodecKey: codecType,
          AVVideoWidthKey: outW,
          AVVideoHeightKey: outH,
          AVVideoCompressionPropertiesKey: [
            AVVideoQualityKey: options.quality,
            AVVideoExpectedSourceFrameRateKey: Int(options.fps),
            AVVideoMaxKeyFrameIntervalKey: Int(options.fps),
          ],
        ]
      }

      let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
      input.expectsMediaDataInRealTime = true

      let pbAttrs: [String: Any] = [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: outW,
        kCVPixelBufferHeightKey as String: outH,
        kCVPixelBufferIOSurfacePropertiesKey as String: [:],
      ]
      let pbAdaptor = AVAssetWriterInputPixelBufferAdaptor(
        assetWriterInput: input,
        sourcePixelBufferAttributes: pbAttrs
      )

      guard w.canAdd(input) else {
        return "Cannot add video input to AVAssetWriter"
      }
      w.add(input)
      guard w.startWriting() else {
        return w.error?.localizedDescription ?? "AVAssetWriter failed to start"
      }
      w.startSession(atSourceTime: .zero)

      self.writer = w
      self.videoInput = input
      self.adaptor = pbAdaptor
      self.outUrl = url
      self.posterPath = options.posterPath
      self.posterWritten = false
      self.startTime = CFAbsoluteTimeGetCurrent()
      self.lastWriteTime = 0
      self.lastPts = .invalid
      self.lastSurfaceSeed = 0
      self.targetFps = options.fps
      self.width = outW
      self.height = outH
      self.hasChrome = usedChrome
      self.transparentBg = options.transparent
      self.showTouches = options.showTouches
      self.baseBgWithBezel = loadedBase
      self.maskImage = loadedMask
      self.screenDstRect = dstScreenRect
      self.isRecording = true
      return nil
    } catch {
      return error.localizedDescription
    }
  }

  private func renderTouchOverlayImage(now: CFAbsoluteTime) -> CIImage? {
    guard showTouches else { return nil }
    let snap = touchOverlayTracker.snapshot(now: now)
    guard snap.active || !snap.ripples.isEmpty else { return nil }

    // Render touch attention indicators onto a half-scale transparent CGContext (fast <0.4ms)
    // and upscale cleanly to full output canvas bounds.
    let ovScale: CGFloat = min(1.0, 720.0 / CGFloat(max(1, height)))
    let cw = max(2, Int(round(CGFloat(width) * ovScale)))
    let ch = max(2, Int(round(CGFloat(height) * ovScale)))
    guard let ctx = CGContext(
      data: nil,
      width: cw,
      height: ch,
      bitsPerComponent: 8,
      bytesPerRow: 0,
      space: colorSpace,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ) else {
      return nil
    }
    ctx.clear(CGRect(x: 0, y: 0, width: cw, height: ch))

    let sr = screenDstRect
    let baseRadius = max(14.0, sr.width * 0.044 * ovScale)

    // Convert normalized top-left (0..1) simulator point -> CoreGraphics bottom-left coords
    func toOvPoint(_ pt: CGPoint) -> CGPoint {
      let gx = (sr.origin.x + pt.x * sr.width) * ovScale
      let gy = (sr.origin.y + (1.0 - pt.y) * sr.height) * ovScale
      return CGPoint(x: gx, y: gy)
    }

    // 1. Expanding tap/release attention ripples
    for (rpt, progress) in snap.ripples {
      let c = toOvPoint(rpt)
      let alpha = CGFloat(max(0.0, (1.0 - progress) * 0.72))
      let r = baseRadius * (1.0 + CGFloat(progress) * 0.85)
      let rect = CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)
      ctx.setStrokeColor(red: 1.0, green: 1.0, blue: 1.0, alpha: alpha)
      ctx.setLineWidth(max(2.0, baseRadius * 0.14))
      ctx.strokeEllipse(in: rect)
    }

    // 2. Active single or multi-touch fingers (Touch Attention Mode)
    func drawFinger(at normPt: CGPoint) {
      let c = toOvPoint(normPt)
      let outerR = baseRadius * 1.12
      let innerR = baseRadius * 0.86

      // Subtle dark contrast shadow halo so indicator pops on both light and dark apps
      let shadowRect = CGRect(x: c.x - outerR, y: c.y - outerR, width: outerR * 2, height: outerR * 2)
      ctx.setStrokeColor(red: 0.0, green: 0.0, blue: 0.0, alpha: 0.34)
      ctx.setLineWidth(max(2.5, baseRadius * 0.22))
      ctx.strokeEllipse(in: shadowRect)

      // Translucent frosted attention fill
      let fillRect = CGRect(x: c.x - innerR, y: c.y - innerR, width: innerR * 2, height: innerR * 2)
      ctx.setFillColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.34)
      ctx.fillEllipse(in: fillRect)

      // Crisp white outer ring
      ctx.setStrokeColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.94)
      ctx.setLineWidth(max(2.0, baseRadius * 0.14))
      ctx.strokeEllipse(in: fillRect)

      // Center precision dot
      let dotR = max(3.0, baseRadius * 0.22)
      let dotRect = CGRect(x: c.x - dotR, y: c.y - dotR, width: dotR * 2, height: dotR * 2)
      ctx.setFillColor(red: 0.04, green: 0.52, blue: 1.0, alpha: 0.88)
      ctx.fillEllipse(in: dotRect)
    }

    if snap.active {
      if let p2 = snap.p2 {
        // Multi-touch connecting guide line between Finger 1 and Finger 2
        let c1 = toOvPoint(snap.p1)
        let c2 = toOvPoint(p2)
        ctx.saveGState()
        ctx.setStrokeColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.55)
        ctx.setLineWidth(max(1.5, baseRadius * 0.1))
        ctx.setLineDash(phase: 0, lengths: [baseRadius * 0.35, baseRadius * 0.25])
        ctx.move(to: c1)
        ctx.addLine(to: c2)
        ctx.strokePath()
        ctx.restoreGState()
        drawFinger(at: snap.p1)
        drawFinger(at: p2)
      } else {
        drawFinger(at: snap.p1)
      }
    }

    guard let cg = ctx.makeImage() else { return nil }
    let img = CIImage(cgImage: cg)
    if ovScale < 0.99 {
      return img.transformed(by: CGAffineTransform(scaleX: CGFloat(width) / CGFloat(cw), y: CGFloat(height) / CGFloat(ch)))
    }
    return img
  }

  private func composeFrame(surface: IOSurfaceRef, now: CFAbsoluteTime) -> CIImage? {
    let rawScreen = CIImage(ioSurface: surface)
    let sw = rawScreen.extent.width
    let sh = rawScreen.extent.height
    guard sw > 0, sh > 0 else { return nil }

    let sx = screenDstRect.width / sw
    let sy = screenDstRect.height / sh
    var placedScreen = rawScreen
      .transformed(by: CGAffineTransform(scaleX: sx, y: sy))
      .transformed(by: CGAffineTransform(translationX: screenDstRect.origin.x, y: screenDstRect.origin.y))

    if let touchOverlay = renderTouchOverlayImage(now: now) {
      placedScreen = touchOverlay.composited(over: placedScreen)
    }

    let bounds = CGRect(x: 0, y: 0, width: width, height: height)
    let composed: CIImage
    if hasChrome, let base = baseBgWithBezel {
      if let mask = maskImage,
         let blend = CIFilter(name: "CIBlendWithAlphaMask") {
        blend.setValue(placedScreen, forKey: kCIInputImageKey)
        blend.setValue(base, forKey: kCIInputBackgroundImageKey)
        blend.setValue(mask, forKey: kCIInputMaskImageKey)
        composed = blend.outputImage ?? placedScreen.composited(over: base)
      } else {
        composed = placedScreen.composited(over: base)
      }
    } else if let base = baseBgWithBezel {
      composed = placedScreen.composited(over: base)
    } else {
      composed = placedScreen
    }

    // Explicitly composite over CIImage.clear and crop to full bounds so reused pixel buffers
    // always write clean alpha=0 in transparent corners (zero stale pixel bleed).
    return composed.composited(over: CIImage.clear).cropped(to: bounds)
  }

  private func writePosterLocked(image: CIImage) {
    guard !posterWritten, let pPath = posterPath else { return }
    posterWritten = true
    let thumbScale = min(1.0, 420.0 / Double(max(1, height)))
    let thumb = thumbScale < 0.99
      ? image.transformed(by: CGAffineTransform(scaleX: thumbScale, y: thumbScale))
      : image
    if let pngData = ciCtx.pngRepresentation(of: thumb, format: .RGBA8, colorSpace: colorSpace, options: [:]) {
      try? pngData.write(to: URL(fileURLWithPath: pPath), options: .atomic)
    }
  }

  func appendFrameIfNeeded(surface: IOSurfaceRef, now: CFAbsoluteTime, force: Bool = false) {
    lock.lock()
    defer { lock.unlock() }

    guard isRecording, let input = videoInput, let pbAdaptor = adaptor, input.isReadyForMoreMediaData else {
      return
    }
    let seed = IOSurfaceGetSeed(surface)
    let sinceLast = now - lastWriteTime
    let minFrameInterval = 1.0 / (targetFps + 1.0)
    let touchAnimating = showTouches && touchOverlayTracker.hasVisualActivity(now: now)
    if !force && lastWriteTime > 0 {
      if sinceLast < minFrameInterval { return }
      if seed == lastSurfaceSeed && !touchAnimating && sinceLast < 0.25 { return }
    }

    let elapsed = max(0.0, now - startTime)
    var pts = CMTime(seconds: elapsed, preferredTimescale: 1200)
    if lastPts.isValid && pts <= lastPts {
      pts = CMTimeAdd(lastPts, CMTime(value: 1, timescale: 1200))
    }

    guard let pool = pbAdaptor.pixelBufferPool else { return }
    var pbOut: CVPixelBuffer? = nil
    guard CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &pbOut) == kCVReturnSuccess,
          let pixelBuffer = pbOut else {
      return
    }

    autoreleasepool {
      guard let finalImage = composeFrame(surface: surface, now: now) else { return }
      if !posterWritten {
        writePosterLocked(image: finalImage)
      }
      ciCtx.render(
        finalImage,
        to: pixelBuffer,
        bounds: CGRect(x: 0, y: 0, width: width, height: height),
        colorSpace: colorSpace
      )
      if pbAdaptor.append(pixelBuffer, withPresentationTime: pts) {
        lastWriteTime = now
        lastPts = pts
        lastSurfaceSeed = seed
      }
    }
  }

  func stop(finalSurface: IOSurfaceRef?) -> (path: String, durationMs: Int, width: Int, height: Int, sizeBytes: Int64)? {
    if let s = finalSurface {
      appendFrameIfNeeded(surface: s, now: CFAbsoluteTimeGetCurrent(), force: true)
    }

    lock.lock()
    guard isRecording, let w = writer, let input = videoInput, let url = outUrl else {
      lock.unlock()
      return nil
    }
    isRecording = false
    let durationMs = max(100, Int((CFAbsoluteTimeGetCurrent() - startTime) * 1000.0))
    let outW = width
    let outH = height
    // Release GPU images & references immediately after finalizing
    self.writer = nil
    self.videoInput = nil
    self.adaptor = nil
    self.outUrl = nil
    self.posterPath = nil
    self.baseBgWithBezel = nil
    self.maskImage = nil
    lock.unlock()

    input.markAsFinished()
    let sem = DispatchSemaphore(value: 0)
    w.finishWriting {
      sem.signal()
    }
    _ = sem.wait(timeout: .now() + .seconds(12))

    let attrs = try? FileManager.default.attributesOfItem(atPath: url.path)
    let sizeBytes = (attrs?[.size] as? NSNumber)?.int64Value ?? 0
    return (url.path, durationMs, outW, outH, sizeBytes)
  }
}

let videoRecorder = BezeledVideoRecorder()
let surfaceLock = NSLock()
var sharedSurface: IOSurfaceRef? = nil

func cleanupAndExit() {
  running = false
  surfaceLock.lock()
  let s = sharedSurface
  surfaceLock.unlock()
  if videoRecorder.isRecording {
    _ = videoRecorder.stop(finalSurface: s)
  }
  hidQueue.sync {
    if let conn = dtuConn {
      xpc_connection_cancel(conn)
      dtuConn = nil
    }
  }
  exit(0)
}

// Signal handling (retain DispatchSourceSignal instances so ARC doesn't cancel them)
signal(SIGPIPE, SIG_IGN)
var signalSources: [DispatchSourceSignal] = []
for sig in [SIGINT, SIGTERM] {
  signal(sig, SIG_IGN)
  let src = DispatchSource.makeSignalSource(signal: sig, queue: .global())
  src.setEventHandler {
    cleanupAndExit()
  }
  src.resume()
  signalSources.append(src)
}

// Stdin command reader thread (sub-millisecond non-blocking dispatch)
let inputThread = Thread {
  while running, let line = readLine(strippingNewline: true) {
    let trimmed = line.trimmingCharacters(in: .whitespaces)
    if trimmed.isEmpty { continue }

    // Tab-delimited record commands safely support paths with spaces:
    //   record\tstart\t<outputPath>\t<chromeDir>
    //   record\tstop
    if trimmed.hasPrefix("record\t") || trimmed == "record stop" {
      let recParts = trimmed.contains("\t")
        ? trimmed.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
        : trimmed.split(separator: " ").map(String.init)
      if recParts.count >= 2 && recParts[1] == "start" && recParts.count >= 3 {
        let outPath = recParts[2]
        let chromeDir = recParts.count >= 4 ? recParts[3] : nil
        let optsJson = recParts.count >= 5 ? recParts[4] : nil
        let recOpts = RecordOptions.parse(jsonString: optsJson)
        surfaceLock.lock()
        let curSurf = sharedSurface
        surfaceLock.unlock()
        guard let surf = curSurf else {
          logErr("{\"record\":\"error\",\"error\":\"No active simulator display surface\"}")
          continue
        }
        let sw = IOSurfaceGetWidth(surf)
        let sh = IOSurfaceGetHeight(surf)
        if let errMsg = videoRecorder.start(outputPath: outPath, chromeDir: chromeDir, options: recOpts, surfaceWidth: sw, surfaceHeight: sh) {
          logErr("{\"record\":\"error\",\"error\":\"\(jsonEscape(errMsg))\"}")
        } else {
          videoRecorder.appendFrameIfNeeded(surface: surf, now: CFAbsoluteTimeGetCurrent(), force: true)
          logErr("{\"record\":\"started\",\"path\":\"\(jsonEscape(outPath))\"}")
        }
      } else if recParts.count >= 2 && recParts[1] == "stop" {
        surfaceLock.lock()
        let curSurf = sharedSurface
        surfaceLock.unlock()
        if let res = videoRecorder.stop(finalSurface: curSurf) {
          logErr("{\"record\":\"stopped\",\"path\":\"\(jsonEscape(res.path))\",\"durationMs\":\(res.durationMs),\"width\":\(res.width),\"height\":\(res.height),\"sizeBytes\":\(res.sizeBytes)}")
        } else {
          logErr("{\"record\":\"error\",\"error\":\"Not currently recording\"}")
        }
      }
      continue
    }

    let parts = trimmed.split(separator: " ")
    guard let cmd = parts.first else { continue }

    switch cmd {
    case "touch":
      if parts.count >= 4, let x = Double(parts[2]), let y = Double(parts[3]) {
        let phase = parts[1]
        let x2: Double? = parts.count >= 6 ? Double(parts[4]) : nil
        let y2: Double? = parts.count >= 6 ? Double(parts[5]) : nil
        if phase == "down" {
          sendTouch(x: x, y: y, phase: .down, x2: x2, y2: y2)
        } else if phase == "move" {
          sendTouch(x: x, y: y, phase: .move, x2: x2, y2: y2)
        } else if phase == "up" {
          sendTouch(x: x, y: y, phase: .up, x2: x2, y2: y2)
        }
      }
    case "keyboard":
      let kbAction = parts.count >= 2 ? String(parts[1]) : "toggle"
      sendSoftwareKeyboardAction(kbAction)
    case "tap":
      if parts.count >= 3, let x = Double(parts[1]), let y = Double(parts[2]) {
        let holdMs: UInt32 = (parts.count >= 4 ? UInt32(max(20, min(4000, (Double(parts[3]) ?? 0.03) * 1000))) : 30)
        sendTouch(x: x, y: y, phase: .down)
        DispatchQueue.global(qos: .userInteractive).asyncAfter(deadline: .now() + .milliseconds(Int(holdMs))) {
          sendTouch(x: x, y: y, phase: .up)
        }
      }
    case "button":
      if parts.count >= 2 {
        let holdMs: UInt32 = parts.count >= 3 ? UInt32(max(20, min(5000, (Double(parts[2]) ?? 0.035) * 1000))) : 35
        sendButton(name: String(parts[1]), holdMs: holdMs)
      }
    case "key":
      if parts.count >= 2, let code = UInt32(parts[1]) {
        sendKey(keycode: code)
      }
    case "config":
      configLock.lock()
      if parts.count >= 2, let f = Double(parts[1]) { targetFps = max(1, min(120, f)) }
      if parts.count >= 3, let s = Double(parts[2]) { scale = CGFloat(max(0.2, min(1.0, s))) }
      if parts.count >= 4, let q = Double(parts[3]) { quality = CGFloat(max(0.2, min(1.0, q > 1 ? q / 100.0 : q))) }
      configLock.unlock()
    case "quit":
      cleanupAndExit()
    default:
      break
    }
  }
  // Parent closed stdin -> finalize any active recording & exit cleanly
  cleanupAndExit()
}
inputThread.qualityOfService = .userInteractive
inputThread.start()

// Wait for display IOSurface as simulator boots (attaches as soon as Apple boot logo appears)
var surface: IOSurfaceRef? = nil
for _ in 0..<150 {
  if let s = findDisplaySurface(device: targetDevice) {
    surface = s
    break
  }
  usleep(100_000)
}

guard var activeSurface = surface else {
  logErr("{\"ready\":false,\"error\":\"No IOSurface found on booted simulator\"}")
  exit(1)
}
surfaceLock.lock()
sharedSurface = activeSurface
surfaceLock.unlock()

if initialTransport != "dtuhid" {
  hidQueue.sync {
    if connectDTUHIDLocked(force: true) != nil {
      initialTransport = "dtuhid"
    }
  }
}

let w0 = IOSurfaceGetWidth(activeSurface)
let h0 = IOSurfaceGetHeight(activeSurface)
let hidReady = (initialTransport == "dtuhid" || hidClientObj != nil)
logErr("{\"ready\":true,\"width\":\(w0),\"height\":\(h0),\"hid\":\(hidReady),\"transport\":\"\(initialTransport)\"}")

if !streamEnabled {
  dispatchMain()
}

let stdoutFd = FileHandle.standardOutput.fileDescriptor

func writeAll(fd: Int32, ptr: UnsafeRawPointer, count: Int) -> Bool {
  var written = 0
  while written < count {
    let n = Darwin.write(fd, ptr.advanced(by: written), count - written)
    if n <= 0 {
      if errno == EINTR { continue }
      return false
    }
    written += n
  }
  return true
}

var lastSeed: UInt32 = 0
var hasSentFirst = false
var lastSendTime: CFAbsoluteTime = 0
var surfaceCheckCounter = 0

while running {
  let frameStart = CFAbsoluteTimeGetCurrent()

  configLock.lock()
  let curFps = targetFps
  let curScale = scale
  let curQuality = quality
  configLock.unlock()

  // Periodically check if simulator rotated / swapped IOSurface
  surfaceCheckCounter += 1
  if surfaceCheckCounter >= 60 {
    surfaceCheckCounter = 0
    if let fresh = findDisplaySurface(device: targetDevice) {
      let fw = IOSurfaceGetWidth(fresh)
      let fh = IOSurfaceGetHeight(fresh)
      if fw != IOSurfaceGetWidth(activeSurface) || fh != IOSurfaceGetHeight(activeSurface) {
        activeSurface = fresh
        surfaceLock.lock()
        sharedSurface = fresh
        surfaceLock.unlock()
        hasSentFirst = false
      }
    }
  }

  // Feed hardware bezeled video recorder if active (zero-copy GPU Metal composite)
  if videoRecorder.isRecording {
    videoRecorder.appendFrameIfNeeded(surface: activeSurface, now: frameStart)
  }

  let seed = IOSurfaceGetSeed(activeSurface)
  let needsFrame = !hasSentFirst || seed != lastSeed || (frameStart - lastSendTime >= 1.5)

  if needsFrame {
    autoreleasepool {
      var img = CIImage(ioSurface: activeSurface)
      if curScale < 0.99 {
        img = img.transformed(by: CGAffineTransform(scaleX: curScale, y: curScale))
      }
      let opts: [CIImageRepresentationOption: Any] = [
        kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: curQuality
      ]
      if let jpeg = ciCtx.jpegRepresentation(of: img, colorSpace: colorSpace, options: opts) {
        var lenBE = UInt32(jpeg.count).bigEndian
        let okHeader = withUnsafeBytes(of: &lenBE) { raw in
          writeAll(fd: stdoutFd, ptr: raw.baseAddress!, count: 4)
        }
        let okBody = okHeader && jpeg.withUnsafeBytes { raw in
          writeAll(fd: stdoutFd, ptr: raw.baseAddress!, count: jpeg.count)
        }
        if !okBody {
          running = false
        } else {
          lastSeed = seed
          hasSentFirst = true
          lastSendTime = frameStart
        }
      }
    }
  }

  let effectiveLoopFps = max(curFps, videoRecorder.activeTargetFps)
  let interval = 1.0 / max(1.0, effectiveLoopFps)
  let elapsed = CFAbsoluteTimeGetCurrent() - frameStart
  let remaining = interval - elapsed
  if remaining > 0.0005 {
    usleep(UInt32(remaining * 1_000_000))
  }
}
cleanupAndExit()
