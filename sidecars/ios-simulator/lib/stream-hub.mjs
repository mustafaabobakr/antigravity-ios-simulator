import { spawn } from "node:child_process";
import { AXE_BIN, getNativeBridgeBin, hasNativeBridge } from "./config.mjs";
import { ConflictError, ServiceUnavailableError, TimeoutError } from "./errors.mjs";
import { activeRecordings, bumpStateVersion, sharedState } from "./state.mjs";

const streamHubs = new Map();
const activeStreamClients = new Map(); // cid -> { hub, client, cleanup }

export function closeStreamClient(cid) {
  const entry = activeStreamClients.get(cid);
  if (!entry) return;
  activeStreamClients.delete(cid);
  entry.cleanup();
  try {
    if (!entry.client.res.writableEnded) {
      entry.client.res.end();
    }
    // Give the proxy a moment to observe clean chunked EOF before hard-destroying the socket
    setTimeout(() => {
      try {
        if (!entry.client.res.destroyed) entry.client.res.destroy();
      } catch {}
    }, 250).unref();
  } catch {}
}

export function closeAllStreamClients() {
  for (const k of [...activeStreamClients.keys()]) {
    closeStreamClient(k);
  }
}

/**
 * High-speed native CoreSimulator bridge (120fps Metal IOSurface + <1ms dtuhidd/IndigoHID).
 * Falls back to `axe stream-video` when native binary is unavailable.
 */
class VideoStreamHub {
  constructor(udid, { fps = 120, quality = 82, scale = 0.65 } = {}) {
    this.udid = udid;
    this.fps = fps;
    this.quality = quality;
    this.scale = scale;
    this.clients = new Set();
    this.proc = null;
    this.isNative = false;
    this.latestFrame = null;
    this.chunks = [];
    this.bufferedBytes = 0;
    this.stopTimer = null;
    this.touchActive = false;
    this.touchStrokeId = 0;
    this.lastTouchSeq = 0;
    this.lastTouchX = 0.5;
    this.lastTouchY = 0.5;
    this.bridgeReady = false;
    this.readyWaiters = [];
    this.stderrBuf = "";
    this.recordingActive = false;
    this.pendingRecordOp = null;
  }

  waitUntilReady(timeoutMs = 8000) {
    if (this.bridgeReady && this.proc && this.isNative) return Promise.resolve();
    this.ensureRunning();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.readyWaiters = this.readyWaiters.filter((w) => w !== waiter);
        reject(new TimeoutError("Simulator bridge timed out starting", { service: "sim-bridge", timeoutMs }));
      }, timeoutMs);
      const waiter = {
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.readyWaiters.push(waiter);
    });
  }

  startRecording(outPath, chromeDir, optionsObj = null) {
    if (!hasNativeBridge()) {
      return Promise.reject(
        new ServiceUnavailableError("Native simulator bridge unavailable for recording", {
          service: "sim-bridge",
          hint: "Ensure Xcode Command Line Tools (swiftc) are installed.",
        })
      );
    }
    return this.waitUntilReady(8000).then(
      () =>
        new Promise((resolve, reject) => {
          if (this.pendingRecordOp) {
            return reject(new ConflictError("Another recording operation is already in progress"));
          }
          const timer = setTimeout(() => {
            if (this.pendingRecordOp) {
              this.pendingRecordOp = null;
              reject(new TimeoutError("Timed out starting recording", { service: "sim-bridge", timeoutMs: 8000 }));
            }
          }, 8000);
          this.pendingRecordOp = {
            kind: "start",
            resolve: (data) => {
              clearTimeout(timer);
              this.recordingActive = true;
              resolve(data);
            },
            reject: (err) => {
              clearTimeout(timer);
              reject(err);
            },
          };
          const dirArg = chromeDir || "-";
          const optsArg = optionsObj ? JSON.stringify(optionsObj) : "{}";
          if (!this.sendNativeCommand(`record\tstart\t${outPath}\t${dirArg}\t${optsArg}`)) {
            clearTimeout(timer);
            this.pendingRecordOp = null;
            reject(new Error("Failed to send start command to simulator bridge"));
          }
        })
    );
  }

  stopRecording() {
    if (!this.proc || !this.isNative) {
      this.recordingActive = false;
      return Promise.reject(new Error("Simulator bridge is not running"));
    }
    return new Promise((resolve, reject) => {
      if (this.pendingRecordOp) {
        return reject(new Error("Another recording operation is already in progress"));
      }
      const timer = setTimeout(() => {
        if (this.pendingRecordOp) {
          this.pendingRecordOp = null;
          this.recordingActive = false;
          reject(new Error("Timed out finalizing recording"));
        }
      }, 12000);
      this.pendingRecordOp = {
        kind: "stop",
        resolve: (data) => {
          clearTimeout(timer);
          this.recordingActive = false;
          resolve(data);
        },
        reject: (err) => {
          clearTimeout(timer);
          this.recordingActive = false;
          reject(err);
        },
      };
      if (!this.sendNativeCommand("record\tstop")) {
        clearTimeout(timer);
        this.pendingRecordOp = null;
        this.recordingActive = false;
        reject(new Error("Failed to send stop command to simulator bridge"));
      }
    });
  }

  handleBridgeStderrLine(line) {
    if (!line) return;
    console.error(`[sim-bridge ${this.udid.slice(0, 8)}] ${line}`);
    if (!line.startsWith("{")) return;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      return;
    }
    if (parsed.ready === true) {
      this.bridgeReady = true;
      if (sharedState.softwareKeyboards[this.udid] === false) {
        this.sendNativeCommand("keyboard hide");
      }
      const waiters = this.readyWaiters.splice(0);
      for (const w of waiters) w.resolve();
    } else if (parsed.ready === false) {
      const waiters = this.readyWaiters.splice(0);
      for (const w of waiters) w.reject(new Error(parsed.error || "Simulator bridge not ready"));
    } else if (parsed.record === "started" && this.pendingRecordOp?.kind === "start") {
      const op = this.pendingRecordOp;
      this.pendingRecordOp = null;
      op.resolve(parsed);
    } else if (parsed.record === "stopped" && this.pendingRecordOp?.kind === "stop") {
      const op = this.pendingRecordOp;
      this.pendingRecordOp = null;
      op.resolve(parsed);
    } else if (parsed.record === "error" && this.pendingRecordOp) {
      const op = this.pendingRecordOp;
      this.pendingRecordOp = null;
      op.reject(new Error(parsed.error || "Recording error"));
    }
  }

  setConfig({ fps, quality, scale }) {
    if (fps) this.fps = fps;
    if (quality) this.quality = quality;
    if (scale) this.scale = scale;
    if (this.proc && this.isNative && this.proc.stdin?.writable) {
      const q = this.quality > 1 ? this.quality / 100 : this.quality;
      this.proc.stdin.write(`config ${this.fps} ${this.scale} ${q.toFixed(2)}\n`);
    }
  }

  sendNativeCommand(line) {
    if (!hasNativeBridge()) return false;
    if (!this.proc || !this.isNative) {
      this.ensureRunning();
    }
    if (this.proc && this.isNative && this.proc.stdin?.writable) {
      this.proc.stdin.write(`${line}\n`);
      return true;
    }
    return false;
  }

  addClient(res, { cid = "default", raw = false } = {}) {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }

    // Immediately close any prior stream socket for this pane (and cap total open
    // streams to 2 globally) so Chromium's 6-connection HTTP/1.1 pool can NEVER exhaust.
    closeStreamClient(cid);
    while (activeStreamClients.size >= 2) {
      const oldestCid = activeStreamClients.keys().next().value;
      if (!oldestCid) break;
      closeStreamClient(oldestCid);
    }

    const client = { res, busy: false, frameCount: 0, kickTimer: null, raw, cid, cleaned: false };
    this.clients.add(client);

    if (raw) {
      res.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Accel-Buffering": "no",
        "Pragma": "no-cache",
        "Connection": "close",
      });
      res.flushHeaders?.();
    } else {
      res.writeHead(200, {
        "Content-Type": "multipart/x-mixed-replace; boundary=frame",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Accel-Buffering": "no",
        "Pragma": "no-cache",
        "Connection": "close",
      });
      res.write("--frame\r\n");
    }

    const cleanup = () => {
      if (client.cleaned) return;
      client.cleaned = true;
      if (client.kickTimer) {
        clearTimeout(client.kickTimer);
        client.kickTimer = null;
      }
      this.clients.delete(client);
      const cur = activeStreamClients.get(cid);
      if (cur && cur.client === client) {
        activeStreamClients.delete(cid);
      }
      if (this.clients.size === 0) {
        if (this.touchActive) {
          this.touchActive = false;
          this.sendNativeCommand(`touch up ${this.lastTouchX.toFixed(5)} ${this.lastTouchY.toFixed(5)}`);
        }
        this.stopTimer = setTimeout(() => {
          if (this.clients.size === 0 && !this.recordingActive) this.stop();
        }, 8000);
      }
    };

    activeStreamClients.set(cid, { hub: this, client, cleanup });
    res.on("close", cleanup);
    res.on("error", cleanup);

    if (this.latestFrame) {
      this.writeFrameToClient(client, this.latestFrame);
    }

    this.ensureRunning();
  }

  writeFrameToClient(client, jpegBuf) {
    if (client.busy || client.res.destroyed || client.res.writableEnded) return;
    let payload;
    if (client.raw) {
      const lenBuf = Buffer.allocUnsafe(4);
      lenBuf.writeUInt32BE(jpegBuf.length, 0);
      payload = Buffer.concat([lenBuf, jpegBuf]);
    } else {
      const header = Buffer.from(
        `Content-Type: image/jpeg\r\nContent-Length: ${jpegBuf.length}\r\n\r\n`,
        "ascii"
      );
      const footer = Buffer.from("\r\n--frame\r\n", "ascii");
      payload = Buffer.concat([header, jpegBuf, footer]);
    }
    const ok = client.res.write(payload);
    client.frameCount += 1;
    if (!client.raw && client.frameCount === 1) {
      client.kickTimer = setTimeout(() => {
        if (client.frameCount === 1 && !client.res.destroyed && !client.res.writableEnded && this.latestFrame) {
          this.writeFrameToClient(client, this.latestFrame);
        }
      }, 120);
    } else if (client.kickTimer) {
      clearTimeout(client.kickTimer);
      client.kickTimer = null;
    }
    if (!ok) {
      client.busy = true;
      client.res.once("drain", () => {
        client.busy = false;
      });
    }
  }

  consumeStdoutChunk(chunk) {
    this.chunks.push(chunk);
    this.bufferedBytes += chunk.length;
    if (this.bufferedBytes < 4) return;

    const buf = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks, this.bufferedBytes);
    let offset = 0;

    while (buf.length - offset >= 4) {
      const frameLen = buf.readUInt32BE(offset);
      if (frameLen === 0 || frameLen > 20 * 1024 * 1024) {
        offset = buf.length;
        break;
      }
      if (buf.length - offset < 4 + frameLen) break;
      const frame = buf.subarray(offset + 4, offset + 4 + frameLen);
      offset += 4 + frameLen;
      this.latestFrame = frame;
      for (const client of this.clients) {
        this.writeFrameToClient(client, frame);
      }
    }

    if (offset >= buf.length) {
      this.chunks = [];
      this.bufferedBytes = 0;
    } else {
      const rest = buf.subarray(offset);
      this.chunks = [rest];
      this.bufferedBytes = rest.length;
    }
  }

  ensureRunning() {
    if (this.proc) return;
    this.chunks = [];
    this.bufferedBytes = 0;

    const bridgeBin = getNativeBridgeBin();
    const useNative = Boolean(bridgeBin && hasNativeBridge());
    if (!useNative && !AXE_BIN) return;
    this.isNative = useNative;

    const qVal = this.quality > 1 ? this.quality / 100 : this.quality;
    const proc = useNative
      ? spawn(
          bridgeBin,
          [
            "--udid", this.udid,
            "--fps", String(this.fps),
            "--scale", String(this.scale),
            "--quality", qVal.toFixed(2),
          ],
          { stdio: ["pipe", "pipe", "pipe"] }
        )
      : spawn(
          AXE_BIN,
          [
            "stream-video",
            "--udid", this.udid,
            "--fps", String(Math.min(30, this.fps)),
            "--quality", String(Math.round(qVal * 100)),
            "--scale", String(this.scale),
            "--format", "raw",
          ],
          { stdio: ["ignore", "pipe", "pipe"] }
        );
    this.proc = proc;
    this.bridgeReady = false;
    this.stderrBuf = "";

    proc.stdout.on("data", (chunk) => this.consumeStdoutChunk(chunk));
    proc.stderr.on("data", (d) => {
      if (!useNative) return;
      this.stderrBuf += d.toString();
      let nl;
      while ((nl = this.stderrBuf.indexOf("\n")) !== -1) {
        const line = this.stderrBuf.slice(0, nl).trim();
        this.stderrBuf = this.stderrBuf.slice(nl + 1);
        if (line) this.handleBridgeStderrLine(line);
      }
    });

    proc.on("close", () => {
      if (this.proc === proc) {
        this.proc = null;
        this.bridgeReady = false;
      }
      const waiters = this.readyWaiters.splice(0);
      for (const w of waiters) w.reject(new Error("Simulator bridge exited"));
      if (this.pendingRecordOp) {
        const op = this.pendingRecordOp;
        this.pendingRecordOp = null;
        op.reject(new Error("Simulator bridge exited during recording"));
      }
      if (this.recordingActive) {
        this.recordingActive = false;
        activeRecordings.delete(this.udid);
        bumpStateVersion();
      }
      if (this.clients.size > 0) {
        setTimeout(() => {
          if (this.clients.size > 0 && !this.proc) {
            this.ensureRunning();
          }
        }, 1200);
      }
    });
  }

  stop() {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (this.proc) {
      try {
        this.proc.stdin?.end();
        this.proc.kill("SIGTERM");
      } catch {}
      this.proc = null;
    }
    for (const client of this.clients) {
      try { client.res.end(); } catch {}
    }
    this.clients.clear();
  }
}

export function getStreamHub(udid, fps = 120, quality = 82, scale = 0.65) {
  let hub = streamHubs.get(udid);
  if (!hub) {
    hub = new VideoStreamHub(udid, { fps, quality, scale });
    streamHubs.set(udid, hub);
  } else if (fps || quality || scale) {
    hub.setConfig({ fps, quality, scale });
  }
  return hub;
}

export function stopStreamsForUdid(udid) {
  const hub = streamHubs.get(udid);
  if (hub) {
    hub.stop();
    streamHubs.delete(udid);
  }
}

export function stopAllStreamHubs() {
  for (const hub of streamHubs.values()) hub.stop();
  streamHubs.clear();
}
