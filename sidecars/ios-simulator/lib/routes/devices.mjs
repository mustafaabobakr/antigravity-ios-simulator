import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getServeSession } from "../axe-session.mjs";
import {
  ANNOTATIONS_DIR,
  AXE_BIN,
  DESKTOP_DIR,
  getPublicVersion,
  hasChromeRender,
  hasNativeBridge,
  reloadClients,
  SERVER_BOOT_ID,
} from "../config.mjs";
import { withFallback } from "../resilience.mjs";
import {
  ensureChromeAssets,
  getSimctlCircuitSnapshot,
  killCoreDeviceService,
  listSimulators,
  startBootJob,
  startShutdownJob,
} from "../simulators.mjs";
import {
  activeDeviceJobs,
  activeRecordings,
  bumpStateVersion,
  busyDevices,
  emitStateEvent,
  getPublicState,
  getStateVersion,
  patchSharedState,
  sharedState,
} from "../state.mjs";
import { closeAllStreamClients, closeStreamClient, getStreamHub } from "../stream-hub.mjs";
import {
  copyPngToClipboard,
  execFileAsync,
  isValidUdid,
  readJsonBody,
  sendJson,
} from "../utils.mjs";

export async function handleDeviceRoutes(req, res, url) {
  const { pathname } = url;

  if (req.method === "GET" && pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      nativeBridge: hasNativeBridge(),
      nativeChrome: hasChromeRender(),
      axeAvailable: Boolean(AXE_BIN),
      axeBin: AXE_BIN,
      bootId: SERVER_BOOT_ID,
      publicVersion: getPublicVersion(),
      stateVersion: getStateVersion(),
      busyCount: busyDevices.size,
      recordingCount: activeRecordings.size,
      simctlCircuit: getSimctlCircuitSnapshot(),
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/state") {
    sendJson(res, 200, { ok: true, state: getPublicState() });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/state") {
    const patch = await readJsonBody(req, 64 * 1024);
    patchSharedState(patch);
    sendJson(res, 200, { ok: true, state: getPublicState() });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/dev-events") {
    for (const oldRes of [...reloadClients]) {
      reloadClients.delete(oldRes);
      try { oldRes.end(); oldRes.destroy(); } catch {}
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-cache",
      "Connection": "close",
    });
    res.write(`event: hello\ndata: ${JSON.stringify({ bootId: SERVER_BOOT_ID })}\n\n`);
    reloadClients.add(res);
    const keepalive = setInterval(() => {
      if (!res.destroyed && !res.writableEnded) {
        res.write(": ping\n\n");
      }
    }, 20000);
    const cleanup = () => {
      clearInterval(keepalive);
      reloadClients.delete(res);
    };
    req.on("close", cleanup);
    res.on("error", cleanup);
    return true;
  }

  if (req.method === "GET" && pathname === "/api/simulators") {
    const { devices, groups } = await listSimulators();
    if (!sharedState.hasHydratedTabs && devices.length > 0) {
      const booted = devices.filter((d) => d.state === "Booted" && busyDevices.get(d.udid)?.action !== "stopping");
      sharedState.hasHydratedTabs = true;
      if (booted.length > 0) {
        sharedState.openTabs = booted.map((d) => d.udid);
        sharedState.activeTab = booted[0].udid;
      } else {
        sharedState.openTabs = [];
        sharedState.activeTab = "devices";
      }
      bumpStateVersion({ persist: true });
    } else if (devices.length > 0) {
      const validSet = new Set(devices.map((d) => d.udid));
      const filtered = sharedState.openTabs.filter((u) => validSet.has(u));
      if (filtered.length !== sharedState.openTabs.length) {
        sharedState.openTabs = filtered;
        if (sharedState.activeTab !== "devices" && !filtered.includes(sharedState.activeTab)) {
          sharedState.activeTab = filtered[0] || "devices";
        }
        bumpStateVersion({ persist: true });
      }
    }
    sendJson(res, 200, {
      devices,
      groups,
      axeAvailable: Boolean(AXE_BIN),
      nativeChrome: hasChromeRender(),
      state: getPublicState(),
    });
    return true;
  }

  if (req.method === "GET" && (pathname === "/api/chrome/meta" || pathname === "/api/chrome/frame" || pathname === "/api/chrome/mask")) {
    const deviceType = url.searchParams.get("deviceType") || "";
    if (!/^com\.apple\.CoreSimulator\.SimDeviceType\.[A-Za-z0-9._-]+$/.test(deviceType)) {
      sendJson(res, 400, { error: "Invalid deviceType" });
      return true;
    }
    if (!hasChromeRender()) {
      sendJson(res, 404, { error: "Chrome renderer unavailable" });
      return true;
    }
    try {
      const assets = await ensureChromeAssets(deviceType);
      if (pathname === "/api/chrome/meta") {
        const q = encodeURIComponent(deviceType);
        sendJson(res, 200, {
          ...assets.meta,
          frameUrl: `/api/chrome/frame?deviceType=${q}`,
          maskUrl: `/api/chrome/mask?deviceType=${q}`,
        });
        return true;
      }
      const filePath = pathname === "/api/chrome/frame" ? assets.framePath : assets.maskPath;
      const buf = readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
        "Content-Length": buf.length,
      });
      res.end(buf);
      return true;
    } catch (err) {
      sendJson(res, 404, { error: err.message });
      return true;
    }
  }

  if (req.method === "GET" && pathname === "/api/displays") {
    const udid = url.searchParams.get("udid");
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    try {
      const session = getServeSession(udid);
      const reply = await session.send("displays");
      sendJson(res, 200, {
        activeScreen: reply.data?.result?.activeScreen || null,
        name: reply.data?.result?.name || null,
      });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return true;
  }

  if (req.method === "GET" && pathname === "/api/stream") {
    const udid = url.searchParams.get("udid");
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (!hasNativeBridge() && !AXE_BIN) {
      sendJson(res, 503, { error: "No capture backend available", hint: "Install Xcode Command Line Tools or AXe CLI." });
      return true;
    }
    const fps = Math.max(1, Math.min(120, Number(url.searchParams.get("fps") || 120)));
    const quality = Math.max(20, Math.min(100, Number(url.searchParams.get("quality") || 84)));
    const scale = Math.max(0.2, Math.min(1, Number(url.searchParams.get("scale") || 0.68)));
    const cid = (url.searchParams.get("cid") || "default").slice(0, 64);
    const raw = url.searchParams.get("format") === "raw";
    const hub = getStreamHub(udid, fps, quality, scale);
    hub.addClient(res, { cid, raw });
    return true;
  }

  if ((req.method === "POST" || req.method === "GET") && pathname === "/api/stream/stop") {
    let cid = url.searchParams.get("cid") || "";
    if (!cid && req.method === "POST") {
      const body = await readJsonBody(req, 8 * 1024).catch(() => ({}));
      cid = typeof body.cid === "string" ? body.cid : "";
    }
    if (cid) closeStreamClient(cid.slice(0, 64));
    else closeAllStreamClients();
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/screenshot") {
    const udid = url.searchParams.get("udid");
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const tmpPath = join(tmpdir(), `ios-sim-shot-${randomUUID()}.png`);
    try {
      await execFileAsync("/usr/bin/xcrun", ["simctl", "io", udid, "screenshot", "--type=png", tmpPath]);
      const pngBuffer = readFileSync(tmpPath);
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        "Content-Length": pngBuffer.length,
      });
      res.end(pngBuffer);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    } finally {
      try { unlinkSync(tmpPath); } catch {}
    }
    return true;
  }

  if (req.method === "POST" && pathname === "/api/screenshot/copy") {
    const { udid } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const tmpPath = join(tmpdir(), `ios-sim-copy-${randomUUID()}.png`);
    try {
      await execFileAsync("/usr/bin/xcrun", ["simctl", "io", udid, "screenshot", "--type=png", tmpPath]);
      await copyPngToClipboard(tmpPath);
      sendJson(res, 200, { ok: true });
    } finally {
      try { unlinkSync(tmpPath); } catch {}
    }
    return true;
  }

  if (req.method === "POST" && pathname === "/api/screenshot/save-framed") {
    const { imageDataUrl, deviceName } = await readJsonBody(req);
    if (typeof imageDataUrl !== "string" || !imageDataUrl.startsWith("data:image/png;base64,")) {
      sendJson(res, 400, { error: "Expected PNG data URL" });
      return true;
    }
    const targetDir = existsSync(DESKTOP_DIR) ? DESKTOP_DIR : ANNOTATIONS_DIR;
    mkdirSync(targetDir, { recursive: true });
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, "0");
    const datePart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const timePart = `${pad2(now.getHours())}.${pad2(now.getMinutes())}.${pad2(now.getSeconds())}`;
    const safeName = String(deviceName || "iOS Simulator")
      .replace(/[/\\:?*"<>|]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const filename = `Simulator Screen Shot - ${safeName} - ${datePart} at ${timePart}.png`;
    const outPath = join(targetDir, filename);
    const base64 = imageDataUrl.slice("data:image/png;base64,".length);
    writeFileSync(outPath, Buffer.from(base64, "base64"));
    await copyPngToClipboard(outPath);
    sendJson(res, 200, { ok: true, path: outPath, filename, savedToDesktop: targetDir === DESKTOP_DIR });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/boot") {
    const { udid, deviceName, openTab = true, activate = true, sync = false } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const job = startBootJob(udid, { deviceName, openTab, activate });
    if (sync) await job.promise;
    sendJson(res, 200, {
      ok: true,
      udid,
      queued: job.queued,
      alreadyRunning: job.alreadyRunning,
      state: getPublicState(),
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/shutdown") {
    const { udid, deviceName, sync = false } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const job = startShutdownJob(udid, { deviceName });
    if (sync) await job.promise;
    sendJson(res, 200, {
      ok: true,
      udid,
      queued: job.queued,
      alreadyRunning: job.alreadyRunning,
      state: getPublicState(),
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/device/reset-services") {
    await killCoreDeviceService();
    busyDevices.clear();
    activeDeviceJobs.clear();
    emitStateEvent("Simulator services restarted", false);
    sendJson(res, 200, { ok: true, state: getPublicState() });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/open-simulator-app") {
    await withFallback(
      () => execFileAsync("/usr/bin/open", ["-a", "Simulator"]),
      () => execFileAsync("/usr/bin/open", ["-a", "DeviceHub"]),
      { label: "open-simulator-app", logError: false }
    );
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/device/keyboard") {
    const { udid, action } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const kbAction = action === "show" || action === "hide" ? action : "toggle";
    const hub = getStreamHub(udid);
    if (hub.sendNativeCommand(`keyboard ${kbAction}`)) {
      const prev = sharedState.softwareKeyboards[udid] !== false;
      const next = kbAction === "show" ? true : kbAction === "hide" ? false : !prev;
      sharedState.softwareKeyboards[udid] = next;
      bumpStateVersion({ persist: true });
      sendJson(res, 200, { ok: true, action: kbAction, enabled: next, state: getPublicState() });
      return true;
    }
    sendJson(res, 501, { error: "Native keyboard bridge unavailable" });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/device/appearance") {
    const udid = url.searchParams.get("udid");
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    try {
      const { stdout } = await execFileAsync("/usr/bin/xcrun", ["simctl", "ui", udid, "appearance"], { timeout: 5000 });
      const raw = stdout.trim().toLowerCase();
      const mode = raw === "dark" ? "dark" : "light";
      if (sharedState.appearances[udid] !== mode) {
        sharedState.appearances[udid] = mode;
        bumpStateVersion({ persist: true });
      }
      sendJson(res, 200, { ok: true, mode });
    } catch (err) {
      sendJson(res, 200, { ok: false, mode: sharedState.appearances[udid] || "light", error: err.message });
    }
    return true;
  }

  if (req.method === "POST" && pathname === "/api/device/appearance") {
    const { udid, mode } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (mode !== "dark" && mode !== "light") {
      sendJson(res, 400, { error: "Invalid appearance mode" });
      return true;
    }
    await execFileAsync("/usr/bin/xcrun", ["simctl", "ui", udid, "appearance", mode]);
    sharedState.appearances[udid] = mode;
    bumpStateVersion({ persist: true });
    sendJson(res, 200, { ok: true, mode, state: getPublicState() });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/device/open-url") {
    const { udid, url: targetUrl } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (typeof targetUrl !== "string" || !targetUrl.trim()) {
      sendJson(res, 400, { error: "Invalid URL" });
      return true;
    }
    await execFileAsync("/usr/bin/xcrun", ["simctl", "openurl", udid, targetUrl.trim()]);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/device/shake") {
    const { udid } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    await execFileAsync("/usr/bin/xcrun", ["simctl", "notify_post", udid, "com.apple.UIKit.SimulatorShake"]);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/device/clipboard") {
    const { udid, text } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (typeof text !== "string") {
      sendJson(res, 400, { error: "Invalid text" });
      return true;
    }
    await execFileAsync(AXE_BIN, ["clipboard", text, "--udid", udid]);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}
