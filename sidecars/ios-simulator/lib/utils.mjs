import { execFile, spawn } from "node:child_process";
import { copyFileSync, renameSync, unlinkSync } from "node:fs";
import { basename } from "node:path";
import { ExternalToolError, ValidationError } from "./errors.mjs";

function hintForToolError(cmd, message, timedOut) {
  const tool = basename(String(cmd || ""));
  if (timedOut) {
    return tool === "xcrun"
      ? "Xcode CoreDeviceService may be unresponsive — try clicking Repair Services."
      : `${tool} timed out — try again or restart Simulator services.`;
  }
  if (/ENOENT|not found|No such file/i.test(message)) {
    if (/axe/i.test(tool)) return "Install AXe CLI with: brew install cameroncooke/axe/axe";
    if (/xcrun/i.test(tool)) return "Install Xcode and run: xcode-select --install";
  }
  if (/Connection invalid|Connection interrupted|CoreDeviceService/i.test(message)) {
    return "Click Repair Services to restart macOS CoreDeviceService.";
  }
  return undefined;
}

export function execFileAsync(cmd, args, options = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(cmd, args, { maxBuffer: 25 * 1024 * 1024, ...options }, (err, stdout, stderr) => {
      if (err) {
        const message = (stderr || stdout || err.message || "").toString().trim();
        const timedOut = Boolean(err.killed || /timed? ?out|ETIMEDOUT/i.test(message));
        const toolErr = new ExternalToolError(message || `${basename(String(cmd))} exited with code ${err.code}`, {
          service: basename(String(cmd)),
          exitCode: err.code,
          timedOut,
          hint: hintForToolError(cmd, message, timedOut),
          cause: err,
        });
        toolErr.killed = Boolean(err.killed);
        rejectPromise(toolErr);
        return;
      }
      resolvePromise({ stdout, stderr });
    });
  });
}

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

export function readJsonBody(req, maxBytes = 35 * 1024 * 1024) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        rejectPromise(
          new ValidationError("Request body too large", {
            details: { maxBytes },
            hint: "Reduce payload size and try again.",
          })
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolvePromise(raw ? JSON.parse(raw) : {});
      } catch {
        rejectPromise(new ValidationError("Invalid JSON request body"));
      }
    });
    req.on("error", rejectPromise);
  });
}

export function isValidUdid(udid) {
  return typeof udid === "string" && /^[0-9A-Fa-f-]{8,64}$/.test(udid);
}

export function validateSidecarToken(req, url) {
  const expected = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN;
  if (!expected) return true;
  const provided = req.headers["x-sidecar-token"] || url.searchParams.get("token");
  return provided === expected;
}

export function moveFileSafe(src, dst) {
  try {
    renameSync(src, dst);
  } catch (err) {
    if (err && err.code === "EXDEV") {
      copyFileSync(src, dst);
      try { unlinkSync(src); } catch {}
    } else {
      throw err;
    }
  }
}

export function buildRecordingFilename(deviceName, ext = "mov") {
  const now = new Date();
  const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timePart = `${String(now.getHours()).padStart(2, "0")}.${String(now.getMinutes()).padStart(2, "0")}.${String(now.getSeconds()).padStart(2, "0")}`;
  const safeDev = String(deviceName || "iPhone").replace(/[/\\:*?"<>|]/g, "").trim() || "iPhone";
  return `Simulator Screen Recording - ${safeDev} - ${datePart} at ${timePart}.${ext}`;
}

export async function copyPngToClipboard(pngPath) {
  const script = `set the clipboard to (read (POSIX file ${JSON.stringify(pngPath)}) as «class PNGf»)`;
  await execFileAsync("/usr/bin/osascript", ["-e", script]);
}

export async function copyTextToClipboard(text) {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn("/usr/bin/pbcopy");
    proc.on("error", rejectPromise);
    proc.on("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`pbcopy exited with ${code}`));
    });
    proc.stdin.end(text);
  });
}

export async function execAgentApi(args, { projectId } = {}) {
  const env = { ...process.env };
  if (projectId) env.ANTIGRAVITY_PROJECT_ID = projectId;
  const exe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  const file = exe || "agentapi";
  const execArgs = exe ? ["agentapi", ...args] : args;
  const { stdout } = await execFileAsync(file, execArgs, { env, timeout: 15000 });
  const trimmed = (stdout || "").trim();
  return trimmed ? JSON.parse(trimmed) : {};
}
