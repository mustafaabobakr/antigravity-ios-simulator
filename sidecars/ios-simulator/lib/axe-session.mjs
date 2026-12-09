import { spawn } from "node:child_process";
import { AXE_BIN } from "./config.mjs";

/**
 * Persistent `axe serve` session per UDID for low-latency fallback input & display metrics.
 */
class AxeServeSession {
  constructor(udid) {
    this.udid = udid;
    this.proc = null;
    this.ready = false;
    this.readyPromise = null;
    this.queue = [];
    this.buffer = "";
    this.idleTimer = null;
  }

  touch() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), 5 * 60 * 1000);
  }

  ensureStarted() {
    this.touch();
    if (this.proc && !this.proc.killed && this.readyPromise) {
      return this.readyPromise;
    }
    if (!AXE_BIN) {
      return Promise.reject(new Error("AXe CLI not found. Install with: brew install cameroncooke/axe/axe"));
    }

    this.ready = false;
    this.buffer = "";
    this.readyPromise = new Promise((resolveReady, rejectReady) => {
      const proc = spawn(AXE_BIN, ["serve", "--udid", this.udid], {
        stdio: ["pipe", "pipe", "pipe"],
      });
      this.proc = proc;
      let settled = false;

      const failAll = (err) => {
        if (!settled) {
          settled = true;
          rejectReady(err);
        }
        while (this.queue.length > 0) {
          const item = this.queue.shift();
          clearTimeout(item.timer);
          item.reject(err);
        }
        this.proc = null;
        this.ready = false;
        this.readyPromise = null;
      };

      let stderrTail = "";
      proc.stderr.on("data", (chunk) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-1000);
      });

      proc.stdout.on("data", (chunk) => {
        this.buffer += chunk.toString("utf8");
        let nl;
        while ((nl = this.buffer.indexOf("\n")) !== -1) {
          const line = this.buffer.slice(0, nl).trim();
          this.buffer = this.buffer.slice(nl + 1);
          if (!line) continue;
          let msg;
          try {
            msg = JSON.parse(line);
          } catch {
            continue;
          }
          if (!this.ready && msg.command === "serve") {
            if (msg.didError) {
              failAll(new Error(msg.error?.message || "axe serve failed"));
            } else {
              this.ready = true;
              settled = true;
              resolveReady();
            }
            continue;
          }
          const pending = this.queue.shift();
          if (pending) {
            clearTimeout(pending.timer);
            if (msg.didError) {
              pending.reject(new Error(msg.error?.message || `AXe error on ${msg.command || "command"}`));
            } else {
              pending.resolve(msg);
            }
          }
        }
      });

      proc.on("error", (err) => failAll(err));
      proc.on("close", (code) => {
        failAll(new Error(stderrTail.trim() || `axe serve exited (${code ?? "signal"})`));
      });

      setTimeout(() => {
        if (!settled) {
          failAll(new Error("Timed out waiting for axe serve"));
          try { proc.kill("SIGTERM"); } catch {}
        }
      }, 10000);
    });

    return this.readyPromise;
  }

  async send(commandLine, timeoutMs = 8000) {
    await this.ensureStarted();
    this.touch();
    return new Promise((resolveCmd, rejectCmd) => {
      if (!this.proc || !this.proc.stdin.writable) {
        rejectCmd(new Error("axe serve stdin closed"));
        return;
      }
      const timer = setTimeout(() => {
        const idx = this.queue.findIndex((q) => q.timer === timer);
        if (idx !== -1) this.queue.splice(idx, 1);
        rejectCmd(new Error(`AXe command timed out: ${commandLine}`));
      }, timeoutMs);
      this.queue.push({ resolve: resolveCmd, reject: rejectCmd, timer });
      this.proc.stdin.write(`${commandLine}\n`);
    });
  }

  stop() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.proc) {
      try {
        this.proc.stdin.end();
        this.proc.kill("SIGTERM");
      } catch {}
      this.proc = null;
    }
    this.ready = false;
    this.readyPromise = null;
  }
}

const serveSessions = new Map();

export function getServeSession(udid) {
  let session = serveSessions.get(udid);
  if (!session) {
    session = new AxeServeSession(udid);
    serveSessions.set(udid, session);
  }
  return session;
}

export function stopServeSession(udid) {
  const session = serveSessions.get(udid);
  if (session) {
    session.stop();
    serveSessions.delete(udid);
  }
}

export function stopAllServeSessions() {
  for (const session of serveSessions.values()) session.stop();
  serveSessions.clear();
}
