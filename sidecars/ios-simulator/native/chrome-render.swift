import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

struct RenderError: Error, CustomStringConvertible {
  let description: String
}

func fail(_ msg: String) -> Never {
  FileHandle.standardError.write(Data((msg + "\n").utf8))
  exit(1)
}

func savePNG(_ img: CGImage, to path: String) throws {
  let url = URL(fileURLWithPath: path) as CFURL
  guard let dst = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil) else {
    throw RenderError(description: "Could not create PNG destination: \(path)")
  }
  CGImageDestinationAddImage(dst, img, nil)
  if !CGImageDestinationFinalize(dst) {
    throw RenderError(description: "Could not finalize PNG: \(path)")
  }
}

func loadPDF(_ path: String) -> (CGPDFDocument, CGPDFPage, CGRect)? {
  guard FileManager.default.fileExists(atPath: path),
        let doc = CGPDFDocument(URL(fileURLWithPath: path) as CFURL),
        let page = doc.page(at: 1) else {
    return nil
  }
  return (doc, page, page.getBoxRect(.mediaBox))
}

func drawPDF(_ ctx: CGContext, _ path: String, rect: CGRect, canvasH: CGFloat) {
  guard let (_, page, box) = loadPDF(path), box.width > 0, box.height > 0 else { return }
  ctx.saveGState()
  let cgY = canvasH - rect.origin.y - rect.size.height
  ctx.clip(to: CGRect(x: rect.origin.x, y: cgY, width: rect.size.width, height: rect.size.height))
  ctx.translateBy(x: rect.origin.x, y: cgY)
  ctx.scaleBy(x: rect.size.width / box.width, y: rect.size.height / box.height)
  ctx.translateBy(x: -box.origin.x, y: -box.origin.y)
  ctx.drawPDFPage(page)
  ctx.restoreGState()
}

func readPlist(_ path: String) -> [String: Any]? {
  guard let data = try? Data(contentsOf: URL(fileURLWithPath: path)),
        let obj = try? PropertyListSerialization.propertyList(from: data, format: nil),
        let dict = obj as? [String: Any] else {
    return nil
  }
  return dict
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

let resolvedDevDir = resolveDeveloperDir()
let resolvedXcodeContents = URL(fileURLWithPath: resolvedDevDir).deletingLastPathComponent().path

func findDeviceTypeBundle(identifier: String) -> String? {
  let roots = [
    "/Library/Developer/CoreSimulator/Profiles/DeviceTypes",
    "\(resolvedDevDir)/Platforms/iPhoneOS.platform/Library/Developer/CoreSimulator/Profiles/DeviceTypes",
    "\(resolvedDevDir)/Platforms/WatchOS.platform/Library/Developer/CoreSimulator/Profiles/DeviceTypes",
    "\(resolvedDevDir)/Platforms/AppleTVOS.platform/Library/Developer/CoreSimulator/Profiles/DeviceTypes",
  ]
  let fm = FileManager.default
  for root in roots {
    guard let entries = try? fm.contentsOfDirectory(atPath: root) else { continue }
    for entry in entries where entry.hasSuffix(".simdevicetype") {
      let bundlePath = "\(root)/\(entry)"
      if let info = readPlist("\(bundlePath)/Contents/Info.plist"),
         let bid = info["CFBundleIdentifier"] as? String,
         bid == identifier {
        return bundlePath
      }
    }
  }
  return nil
}

func findChromeBundle(identifier: String) -> String? {
  let roots = [
    "/Library/Developer/DeviceKit/Chrome",
    "\(resolvedXcodeContents)/SharedFrameworks/DeviceKit.framework/Versions/A/Resources/Chrome",
    "\(resolvedXcodeContents)/SharedFrameworks/SimulatorKit.framework/Versions/A/Resources/Chrome",
    "\(resolvedDevDir)/Library/PrivateFrameworks/SimulatorKit.framework/Versions/A/Resources/Chrome",
  ]
  let shortName = identifier.split(separator: ".").last.map(String.init)
  let fm = FileManager.default

  // Fast direct lookup first
  if let shortName = shortName {
    for root in roots {
      let direct = "\(root)/\(shortName).devicechrome/Contents/Resources"
      if fm.fileExists(atPath: "\(direct)/chrome.json") {
        return direct
      }
    }
  }

  // Fallback scan all *.devicechrome bundles by identifier inside chrome.json
  for root in roots {
    guard let entries = try? fm.contentsOfDirectory(atPath: root) else { continue }
    for entry in entries where entry.hasSuffix(".devicechrome") {
      let resDir = "\(root)/\(entry)/Contents/Resources"
      let jsonPath = "\(resDir)/chrome.json"
      if let data = try? Data(contentsOf: URL(fileURLWithPath: jsonPath)),
         let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
         let id = obj["identifier"] as? String,
         id == identifier {
        return resDir
      }
    }
  }
  return nil
}

func mapButtonAction(_ name: String) -> String? {
  switch name.lowercased() {
  case "power", "sleep-wake", "lock": return "lock"
  case "volume-up": return "volume-up"
  case "volume-down": return "volume-down"
  case "home": return "home"
  case "action", "mute": return "siri"
  default: return nil
  }
}

func computeInputRect(
  anchor: String,
  align: String,
  ox: CGFloat,
  oy: CGFloat,
  btnW: CGFloat,
  btnH: CGFloat,
  padL: CGFloat,
  padT: CGFloat,
  padR: CGFloat,
  padB: CGFloat,
  totalW: CGFloat,
  totalH: CGFloat,
  onTop: Bool
) -> CGRect {
  var bx: CGFloat = 0
  var by: CGFloat = 0

  if anchor == "left" {
    bx = onTop ? (padL + ox) : (ox - 4)
    if align == "trailing" {
      by = totalH - padB - btnH + oy
    } else if align == "center" {
      by = (totalH - btnH) / 2 + oy
    } else {
      by = padT + oy
    }
  } else if anchor == "right" {
    bx = onTop ? (totalW - padR - btnW + ox) : (totalW - btnW + ox + 4)
    if align == "trailing" {
      by = totalH - padB - btnH + oy
    } else if align == "center" {
      by = (totalH - btnH) / 2 + oy
    } else {
      by = padT + oy
    }
  } else if anchor == "top" {
    by = onTop ? (padT + oy) : (oy - 4)
    if align == "trailing" {
      bx = totalW - btnW + ox
    } else if align == "center" {
      bx = (totalW - btnW) / 2 + ox
    } else {
      bx = padL + ox
    }
  } else if anchor == "bottom" {
    by = onTop ? (totalH + oy) : (totalH - btnH + oy + 4)
    if align == "trailing" {
      bx = totalW - btnW + ox
    } else if align == "center" {
      bx = (totalW - btnW) / 2 + ox
    } else {
      bx = padL + ox
    }
  } else {
    bx = padL + ox
    by = padT + oy
  }

  return CGRect(x: bx, y: by, width: btnW, height: btnH)
}

// Parse arguments
var deviceTypeId = ""
var outDir = ""
var renderScale: CGFloat = 2.0

var argIdx = 1
let argv = CommandLine.arguments
while argIdx < argv.count {
  switch argv[argIdx] {
  case "--device-type":
    argIdx += 1
    if argIdx < argv.count { deviceTypeId = argv[argIdx] }
  case "--out-dir":
    argIdx += 1
    if argIdx < argv.count { outDir = argv[argIdx] }
  case "--scale":
    argIdx += 1
    if argIdx < argv.count, let v = Double(argv[argIdx]) { renderScale = CGFloat(max(1.0, min(3.0, v))) }
  default:
    break
  }
  argIdx += 1
}

if deviceTypeId.isEmpty || outDir.isEmpty {
  fail("Usage: chrome-render --device-type <SimDeviceTypeIdentifier> --out-dir <dir> [--scale 2]")
}

guard let dtBundle = findDeviceTypeBundle(identifier: deviceTypeId) else {
  fail("DeviceType bundle not found for: \(deviceTypeId)")
}

let dtResDir = "\(dtBundle)/Contents/Resources"
let profilePlist = readPlist("\(dtResDir)/profile.plist") ?? [:]
let capsRoot = readPlist("\(dtResDir)/capabilities.plist") ?? [:]
let capsPlist = (capsRoot["capabilities"] as? [String: Any]) ?? capsRoot

// Extract integrated display specs from capabilities.plist
var screenPxW: CGFloat = 1170
var screenPxH: CGFloat = 2532
var screenScale: CGFloat = 3
var chromeId = (profilePlist["chromeIdentifier"] as? String) ?? ""
var maskId = (profilePlist["framebufferMask"] as? String) ?? ""

if let displays = capsPlist["displays"] as? [[String: Any]] {
  let integrated = displays.first(where: { ($0["displayType"] as? String) == "integrated" }) ?? displays.first
  if let d = integrated {
    if let w = (d["width"] as? NSNumber)?.doubleValue, w > 0 { screenPxW = CGFloat(w) }
    if let h = (d["height"] as? NSNumber)?.doubleValue, h > 0 { screenPxH = CGFloat(h) }
    if let s = (d["scale"] as? NSNumber)?.doubleValue, s > 0 { screenScale = CGFloat(s) }
    if let cid = d["chromeIdentifier"] as? String, !cid.isEmpty { chromeId = cid }
    if let mid = d["framebufferMaskIdentifier"] as? String, !mid.isEmpty { maskId = mid }
  }
}

if let sd = capsPlist["ScreenDimensionsCapability"] as? [String: Any] {
  if let w = (sd["main-screen-width"] as? NSNumber)?.doubleValue, w > 0 { screenPxW = CGFloat(w) }
  if let h = (sd["main-screen-height"] as? NSNumber)?.doubleValue, h > 0 { screenPxH = CGFloat(h) }
  if let s = (sd["main-screen-scale"] as? NSNumber)?.doubleValue, s > 0 { screenScale = CGFloat(s) }
}

guard !chromeId.isEmpty, let chromeResDir = findChromeBundle(identifier: chromeId) else {
  fail("Chrome bundle not found for: \(chromeId)")
}

guard let chromeData = try? Data(contentsOf: URL(fileURLWithPath: "\(chromeResDir)/chrome.json")),
      let chromeJson = try? JSONSerialization.jsonObject(with: chromeData) as? [String: Any],
      let images = chromeJson["images"] as? [String: Any],
      let sizing = images["sizing"] as? [String: Any] else {
  fail("Invalid chrome.json in \(chromeResDir)")
}

let screenW = screenPxW / screenScale
let screenH = screenPxH / screenScale

let dp = (images["devicePadding"] as? [String: Any]) ?? [:]
let leftW = CGFloat((sizing["leftWidth"] as? NSNumber)?.doubleValue ?? 18)
let rightW = CGFloat((sizing["rightWidth"] as? NSNumber)?.doubleValue ?? 18)
let topH = CGFloat((sizing["topHeight"] as? NSNumber)?.doubleValue ?? 18)
let botH = CGFloat((sizing["bottomHeight"] as? NSNumber)?.doubleValue ?? 18)
let padL = CGFloat((dp["left"] as? NSNumber)?.doubleValue ?? 0)
let padR = CGFloat((dp["right"] as? NSNumber)?.doubleValue ?? 0)
let padT = CGFloat((dp["top"] as? NSNumber)?.doubleValue ?? 0)
let padB = CGFloat((dp["bottom"] as? NSNumber)?.doubleValue ?? 0)

let bodyW = screenW + leftW + rightW
let bodyH = screenH + topH + botH
let totalW = bodyW + padL + padR
let totalH = bodyH + padT + padB

let pxTotalW = max(1, Int(round(totalW * renderScale)))
let pxTotalH = max(1, Int(round(totalH * renderScale)))

let cs = CGColorSpaceCreateDeviceRGB()
guard let ctx = CGContext(
  data: nil,
  width: pxTotalW,
  height: pxTotalH,
  bitsPerComponent: 8,
  bytesPerRow: 0,
  space: cs,
  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
  fail("Failed to create frame CGContext")
}

ctx.scaleBy(x: CGFloat(pxTotalW) / totalW, y: CGFloat(pxTotalH) / totalH)

let rawInputs = (chromeJson["inputs"] as? [[String: Any]]) ?? []
var mappedInputs: [[String: Any]] = []

func drawInputs(onTopFilter: Bool) {
  for inp in rawInputs {
    let isOnTop = (inp["onTop"] as? Bool) ?? false
    if isOnTop != onTopFilter { continue }
    guard let imgName = inp["image"] as? String,
          let (_, _, bBox) = loadPDF("\(chromeResDir)/\(imgName).pdf") else {
      continue
    }
    let anchor = (inp["anchor"] as? String) ?? "left"
    let align = (inp["align"] as? String) ?? "leading"
    let offsets = (inp["offsets"] as? [String: Any])?["normal"] as? [String: Any]
    let ox = CGFloat((offsets?["x"] as? NSNumber)?.doubleValue ?? 0)
    let oy = CGFloat((offsets?["y"] as? NSNumber)?.doubleValue ?? 0)

    let rect = computeInputRect(
      anchor: anchor,
      align: align,
      ox: ox,
      oy: oy,
      btnW: bBox.width,
      btnH: bBox.height,
      padL: padL,
      padT: padT,
      padR: padR,
      padB: padB,
      totalW: totalW,
      totalH: totalH,
      onTop: isOnTop
    )

    drawPDF(ctx, "\(chromeResDir)/\(imgName).pdf", rect: rect, canvasH: totalH)

    let name = (inp["name"] as? String) ?? ""
    if let action = mapButtonAction(name) {
      let title = (inp["accessibilityTitle"] as? String) ?? name
      // Expand thin side-button hitboxes slightly outward for comfortable clicking
      let hitRect: CGRect
      if isOnTop {
        hitRect = rect
      } else if anchor == "left" {
        hitRect = CGRect(x: 0, y: rect.origin.y - 2, width: max(14, padL + 5), height: rect.size.height + 4)
      } else if anchor == "right" {
        let w = max(14, padR + 5)
        hitRect = CGRect(x: totalW - w, y: rect.origin.y - 2, width: w, height: rect.size.height + 4)
      } else if anchor == "top" {
        hitRect = CGRect(x: rect.origin.x - 2, y: 0, width: rect.size.width + 4, height: max(14, padT + 5))
      } else {
        hitRect = rect
      }
      mappedInputs.append([
        "name": name,
        "title": title,
        "action": action,
        "anchor": anchor,
        "onTop": isOnTop,
        "leftPct": (hitRect.origin.x / totalW) * 100.0,
        "topPct": (hitRect.origin.y / totalH) * 100.0,
        "widthPct": (hitRect.size.width / totalW) * 100.0,
        "heightPct": (hitRect.size.height / totalH) * 100.0,
      ])
    }
  }
}

// 1. Side buttons behind the body
drawInputs(onTopFilter: false)

// 2. 9-slice Apple device chrome body
let tlName = (images["topLeft"] as? String) ?? ""
let trName = (images["topRight"] as? String) ?? ""
let blName = (images["bottomLeft"] as? String) ?? ""
let brName = (images["bottomRight"] as? String) ?? ""
let topName = (images["top"] as? String) ?? ""
let botName = (images["bottom"] as? String) ?? ""
let leftName = (images["left"] as? String) ?? ""
let rightName = (images["right"] as? String) ?? ""

guard let (_, _, tl) = loadPDF("\(chromeResDir)/\(tlName).pdf"),
      let (_, _, tr) = loadPDF("\(chromeResDir)/\(trName).pdf"),
      let (_, _, bl) = loadPDF("\(chromeResDir)/\(blName).pdf"),
      let (_, _, br) = loadPDF("\(chromeResDir)/\(brName).pdf") else {
  fail("Missing corner PDFs in \(chromeResDir)")
}

// Fill pure black center between corners so there are never hairline seams
let midX = padL + tl.width
let midW = max(0, bodyW - tl.width - tr.width)
let midTopY = padT + tl.height
let midH = max(0, bodyH - tl.height - bl.height)
if midW > 0 && midH > 0 {
  ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
  ctx.fill(CGRect(x: midX - 1, y: totalH - (midTopY + midH) - 1, width: midW + 2, height: midH + 2))
}

// Corners
drawPDF(ctx, "\(chromeResDir)/\(tlName).pdf", rect: CGRect(x: padL, y: padT, width: tl.width, height: tl.height), canvasH: totalH)
drawPDF(ctx, "\(chromeResDir)/\(trName).pdf", rect: CGRect(x: padL + bodyW - tr.width, y: padT, width: tr.width, height: tr.height), canvasH: totalH)
drawPDF(ctx, "\(chromeResDir)/\(blName).pdf", rect: CGRect(x: padL, y: padT + bodyH - bl.height, width: bl.width, height: bl.height), canvasH: totalH)
drawPDF(ctx, "\(chromeResDir)/\(brName).pdf", rect: CGRect(x: padL + bodyW - br.width, y: padT + bodyH - br.height, width: br.width, height: br.height), canvasH: totalH)

// Stretched edges
if midW > 0 {
  drawPDF(ctx, "\(chromeResDir)/\(topName).pdf", rect: CGRect(x: padL + tl.width, y: padT, width: midW, height: tl.height), canvasH: totalH)
  drawPDF(ctx, "\(chromeResDir)/\(botName).pdf", rect: CGRect(x: padL + bl.width, y: padT + bodyH - bl.height, width: bodyW - bl.width - br.width, height: bl.height), canvasH: totalH)
}
if midH > 0 {
  drawPDF(ctx, "\(chromeResDir)/\(leftName).pdf", rect: CGRect(x: padL, y: padT + tl.height, width: tl.width, height: midH), canvasH: totalH)
  drawPDF(ctx, "\(chromeResDir)/\(rightName).pdf", rect: CGRect(x: padL + bodyW - tr.width, y: padT + tr.height, width: tr.width, height: bodyH - tr.height - br.height), canvasH: totalH)
}

// 3. Front-facing buttons (e.g. Home button on SE / iPhone 8)
drawInputs(onTopFilter: true)

// 4. Render framebuffer mask PNG at exact screen aspect
let pxScreenW = max(1, Int(round(screenW * renderScale)))
let pxScreenH = max(1, Int(round(screenH * renderScale)))
guard let maskCtx = CGContext(
  data: nil,
  width: pxScreenW,
  height: pxScreenH,
  bitsPerComponent: 8,
  bytesPerRow: 0,
  space: cs,
  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
  fail("Failed to create mask CGContext")
}
maskCtx.scaleBy(x: CGFloat(pxScreenW) / screenW, y: CGFloat(pxScreenH) / screenH)

let maskPdfPath = "\(dtResDir)/\(maskId).pdf"
var hasMaskPdf = false
if !maskId.isEmpty && FileManager.default.fileExists(atPath: maskPdfPath) {
  drawPDF(maskCtx, maskPdfPath, rect: CGRect(x: 0, y: 0, width: screenW, height: screenH), canvasH: screenH)
  hasMaskPdf = true
} else {
  maskCtx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
  maskCtx.fill(CGRect(x: 0, y: 0, width: screenW, height: screenH))
}

do {
  try FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)
  guard let frameImg = ctx.makeImage(), let maskImg = maskCtx.makeImage() else {
    fail("Failed to snapshot CGImages")
  }
  try savePNG(frameImg, to: "\(outDir)/frame.png")
  try savePNG(maskImg, to: "\(outDir)/mask.png")

  let screenX = padL + leftW
  let screenY = padT + topH
  let meta: [String: Any] = [
    "deviceTypeId": deviceTypeId,
    "chromeId": chromeId,
    "hasMask": hasMaskPdf,
    "totalWidth": totalW,
    "totalHeight": totalH,
    "renderScale": renderScale,
    "screenPx": [
      "width": screenPxW,
      "height": screenPxH,
      "scale": screenScale,
    ],
    "screenRect": [
      "x": screenX,
      "y": screenY,
      "width": screenW,
      "height": screenH,
      "leftPct": (screenX / totalW) * 100.0,
      "topPct": (screenY / totalH) * 100.0,
      "widthPct": (screenW / totalW) * 100.0,
      "heightPct": (screenH / totalH) * 100.0,
    ],
    "inputs": mappedInputs,
  ]
  let metaData = try JSONSerialization.data(withJSONObject: meta, options: [.prettyPrinted, .sortedKeys])
  try metaData.write(to: URL(fileURLWithPath: "\(outDir)/meta.json"))
  print(String(data: metaData, encoding: .utf8) ?? "{}")
} catch {
  fail("Render failed: \(error)")
}
