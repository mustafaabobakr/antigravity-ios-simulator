import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { DESKTOP_DIR, DOCUMENTS_DIR, hasChromeRender, RECORDINGS_DIR } from "../config.mjs";
import { ensureChromeAssets } from "../simulators.mjs";
import {
  activeRecordings,
  bumpStateVersion,
  getLatestPreviewRecordingId,
  getPublicState,
  normalizeRecordSettings,
  recordingsStore,
  serializeRecording,
  setLatestPreviewRecordingId,
} from "../state.mjs";
import { getStreamHub } from "../stream-hub.mjs";
import {
  buildRecordingFilename,
  copyTextToClipboard,
  execFileAsync,
  isValidUdid,
  moveFileSafe,
  readJsonBody,
  sendJson,
} from "../utils.mjs";

export async function handleRecordingRoutes(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith("/api/recording/")) return false;

  if (req.method === "POST" && pathname === "/api/recording/start") {
    const { udid, deviceName, deviceTypeIdentifier, settings } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (activeRecordings.has(udid)) {
      const existing = activeRecordings.get(udid);
      sendJson(res, 200, {
        ok: true,
        id: existing.id,
        udid,
        startedAt: existing.startedAt,
        alreadyRecording: true,
        state: getPublicState(),
      });
      return true;
    }
    mkdirSync(RECORDINGS_DIR, { recursive: true });
    const opts = normalizeRecordSettings(settings || {});
    const ext = opts.codec === "h264" ? "mp4" : "mov";
    const mime = ext === "mov" ? "video/quicktime" : "video/mp4";
    const id = randomUUID();
    const filename = buildRecordingFilename(deviceName, ext);
    const tempPath = join(RECORDINGS_DIR, `${id}.${ext}`);
    const posterPath = join(RECORDINGS_DIR, `${id}.poster.png`);

    let chromeDir = null;
    if (
      opts.includeBezel &&
      hasChromeRender() &&
      deviceTypeIdentifier &&
      /^com\.apple\.CoreSimulator\.SimDeviceType\.[A-Za-z0-9._-]+$/.test(deviceTypeIdentifier)
    ) {
      try {
        const assets = await ensureChromeAssets(deviceTypeIdentifier);
        chromeDir = dirname(assets.framePath);
      } catch {
        chromeDir = null;
      }
    }

    const hub = getStreamHub(udid);
    const startedAt = Date.now();
    await hub.startRecording(tempPath, chromeDir, { ...opts, posterPath });
    activeRecordings.set(udid, {
      id,
      udid,
      deviceName: deviceName || "iOS Simulator",
      filename,
      ext,
      mime,
      tempPath,
      posterPath,
      transparent: opts.transparent,
      codec: opts.codec,
      startedAt,
    });
    bumpStateVersion();
    sendJson(res, 200, { ok: true, id, udid, startedAt, state: getPublicState() });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/recording/stop") {
    const { udid } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const active = activeRecordings.get(udid);
    const hub = getStreamHub(udid);
    if (!active && !hub.recordingActive) {
      sendJson(res, 400, { error: "No active recording for this simulator" });
      return true;
    }
    activeRecordings.delete(udid);
    const result = await hub.stopRecording();
    const id = active?.id || randomUUID();
    const ext = active?.ext || "mov";
    const mime = active?.mime || (ext === "mov" ? "video/quicktime" : "video/mp4");
    const filename = active?.filename || buildRecordingFilename(active?.deviceName, ext);
    const tempPath = result.path || active?.tempPath;
    const posterPath = active?.posterPath && existsSync(active.posterPath) ? active.posterPath : null;
    const rec = {
      id,
      udid,
      deviceName: active?.deviceName || "iOS Simulator",
      filename,
      ext,
      mime,
      tempPath,
      posterPath,
      savedPath: null,
      transparent: Boolean(active?.transparent),
      codec: active?.codec || "hevc-alpha",
      durationMs: result.durationMs || Math.max(100, Date.now() - (active?.startedAt || Date.now())),
      width: result.width || 0,
      height: result.height || 0,
      sizeBytes: result.sizeBytes || (tempPath && existsSync(tempPath) ? statSync(tempPath).size : 0),
      createdAt: Date.now(),
    };
    recordingsStore.set(id, rec);
    setLatestPreviewRecordingId(id);
    bumpStateVersion();
    sendJson(res, 200, {
      ok: true,
      recording: serializeRecording(rec),
      state: getPublicState(),
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/recording/dismiss") {
    const { id } = await readJsonBody(req, 8 * 1024).catch(() => ({}));
    if (!id || getLatestPreviewRecordingId() === id) {
      setLatestPreviewRecordingId(null);
      bumpStateVersion();
    }
    sendJson(res, 200, { ok: true, state: getPublicState() });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/recording/status") {
    const udid = url.searchParams.get("udid");
    if (udid && isValidUdid(udid)) {
      const active = activeRecordings.get(udid) || null;
      sendJson(res, 200, { ok: true, recording: Boolean(active), active });
      return true;
    }
    sendJson(res, 200, { ok: true, active: [...activeRecordings.values()] });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/recording/poster") {
    const id = url.searchParams.get("id") || "";
    const rec = recordingsStore.get(id);
    if (!rec?.posterPath || !existsSync(rec.posterPath)) {
      sendJson(res, 404, { error: "Poster not found" });
      return true;
    }
    const buf = readFileSync(rec.posterPath);
    res.writeHead(200, {
      "Content-Type": "image/png",
      "Content-Length": buf.length,
      "Cache-Control": "no-store",
    });
    res.end(buf);
    return true;
  }

  if (req.method === "GET" && pathname === "/api/recording/file") {
    const id = url.searchParams.get("id") || "";
    const rec = recordingsStore.get(id);
    const filePath = rec ? rec.savedPath || rec.tempPath : null;
    if (!filePath || !existsSync(filePath)) {
      sendJson(res, 404, { error: "Recording not found" });
      return true;
    }
    const stat = statSync(filePath);
    const total = stat.size;
    const contentType = rec.mime || (filePath.endsWith(".mov") ? "video/quicktime" : "video/mp4");
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
        if (start >= total || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${total}` });
          res.end();
          return true;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Content-Length": chunkSize,
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        });
        const stream = createReadStream(filePath, { start, end });
        stream.on("error", () => { if (!res.destroyed) res.end(); });
        res.on("close", () => stream.destroy());
        stream.pipe(res);
        return true;
      }
    }
    res.writeHead(200, {
      "Content-Length": total,
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    });
    const stream = createReadStream(filePath);
    stream.on("error", () => { if (!res.destroyed) res.end(); });
    res.on("close", () => stream.destroy());
    stream.pipe(res);
    return true;
  }

  if (req.method === "POST" && pathname === "/api/recording/save") {
    const { id, destination, copyPath } = await readJsonBody(req);
    const rec = recordingsStore.get(id);
    if (!rec) {
      sendJson(res, 404, { error: "Recording not found" });
      return true;
    }
    const srcPath = rec.savedPath || rec.tempPath;
    if (!srcPath || !existsSync(srcPath)) {
      sendJson(res, 404, { error: "Recording file no longer exists" });
      return true;
    }
    const targetDir = destination === "documents" ? DOCUMENTS_DIR : DESKTOP_DIR;
    mkdirSync(targetDir, { recursive: true });
    let dstPath = join(targetDir, rec.filename);
    if (dstPath !== srcPath && existsSync(dstPath)) {
      const extRe = new RegExp(`\\.${rec.ext || "mov"}$`, "i");
      const stem = rec.filename.replace(extRe, "");
      dstPath = join(targetDir, `${stem}-${Date.now().toString().slice(-4)}.${rec.ext || "mov"}`);
    }
    if (dstPath !== srcPath) {
      moveFileSafe(srcPath, dstPath);
    }
    rec.savedPath = dstPath;
    rec.tempPath = null;
    if (getLatestPreviewRecordingId() === id) {
      setLatestPreviewRecordingId(null);
      bumpStateVersion();
    }
    if (copyPath) {
      await copyTextToClipboard(dstPath);
    }
    sendJson(res, 200, {
      ok: true,
      path: dstPath,
      filename: rec.filename,
      copiedPath: Boolean(copyPath),
      destination: destination === "documents" ? "Documents" : "Desktop",
      state: getPublicState(),
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/recording/copy-path") {
    const { id } = await readJsonBody(req);
    const rec = recordingsStore.get(id);
    const filePath = rec ? rec.savedPath || rec.tempPath : null;
    if (!filePath || !existsSync(filePath)) {
      sendJson(res, 404, { error: "Recording not found" });
      return true;
    }
    await copyTextToClipboard(filePath);
    sendJson(res, 200, { ok: true, path: filePath });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/recording/open") {
    const { id, app } = await readJsonBody(req);
    const rec = recordingsStore.get(id);
    const filePath = rec ? rec.savedPath || rec.tempPath : null;
    if (!filePath || !existsSync(filePath)) {
      sendJson(res, 404, { error: "Recording not found" });
      return true;
    }
    if (app === "finder") {
      await execFileAsync("/usr/bin/open", ["-R", filePath], { timeout: 5000 });
    } else if (app === "quicktime") {
      await execFileAsync("/usr/bin/open", ["-a", "QuickTime Player", filePath], { timeout: 5000 });
    } else {
      await execFileAsync("/usr/bin/open", [filePath], { timeout: 5000 });
    }
    sendJson(res, 200, { ok: true, path: filePath });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/recording/delete") {
    const { id } = await readJsonBody(req);
    const rec = recordingsStore.get(id);
    if (rec) {
      const filePath = rec.savedPath || rec.tempPath;
      if (filePath && existsSync(filePath)) {
        try { unlinkSync(filePath); } catch {}
      }
      if (rec.posterPath && existsSync(rec.posterPath)) {
        try { unlinkSync(rec.posterPath); } catch {}
      }
      recordingsStore.delete(id);
    }
    if (getLatestPreviewRecordingId() === id) {
      setLatestPreviewRecordingId(null);
      bumpStateVersion();
    }
    sendJson(res, 200, { ok: true, state: getPublicState() });
    return true;
  }

  return false;
}
