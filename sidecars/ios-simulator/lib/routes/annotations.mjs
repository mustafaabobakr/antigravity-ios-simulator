import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ANNOTATIONS_DIR } from "../config.mjs";
import {
  copyPngToClipboard,
  copyTextToClipboard,
  execAgentApi,
  readJsonBody,
  sendJson,
  validateSidecarToken,
} from "../utils.mjs";

function listRecentAnnotations(limit = 10) {
  if (!existsSync(ANNOTATIONS_DIR)) return [];
  return readdirSync(ANNOTATIONS_DIR)
    .filter((f) => f.startsWith("annotation-") && f.endsWith(".png"))
    .map((f) => {
      const fullPath = join(ANNOTATIONS_DIR, f);
      const st = statSync(fullPath);
      const mdPath = fullPath.replace(/\.png$/, ".md");
      return {
        filename: f,
        path: fullPath,
        markdownPath: existsSync(mdPath) ? mdPath : null,
        mtimeMs: st.mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

export async function handleAnnotationAndSidecarRoutes(req, res, url) {
  const { pathname } = url;

  if (req.method === "POST" && pathname === "/api/annotations") {
    const { imageDataUrl, udid, deviceName, screen, note, pins, copyMode } = await readJsonBody(req);
    if (typeof imageDataUrl !== "string" || !imageDataUrl.startsWith("data:image/png;base64,")) {
      sendJson(res, 400, { error: "Expected PNG data URL" });
      return true;
    }

    const base64 = imageDataUrl.slice("data:image/png;base64,".length);
    const pngBuffer = Buffer.from(base64, "base64");

    if (copyMode === "image") {
      const tmpPath = join(tmpdir(), `ios-sim-anno-${randomUUID()}.png`);
      try {
        writeFileSync(tmpPath, pngBuffer);
        await copyPngToClipboard(tmpPath);
      } finally {
        try { unlinkSync(tmpPath); } catch {}
      }
      sendJson(res, 200, { ok: true, copied: "image" });
      return true;
    }

    const pngPath = join(tmpdir(), "ios-sim-annotate-latest.png");
    writeFileSync(pngPath, pngBuffer);

    const deviceLabel = deviceName || udid || "iOS Simulator";
    const screenInfo = screen ? `${screen.width}×${screen.height} pt (${screen.orientation || "portrait"})` : "";
    const calloutLines =
      Array.isArray(pins) && pins.length > 0
        ? pins.map((p) => {
            const coords =
              typeof p.ptX === "number" && typeof p.ptY === "number"
                ? ` (${Math.round(p.ptX)}, ${Math.round(p.ptY)} pt)`
                : "";
            return `${p.index}. ${p.note?.trim() || "(see numbered pin on screenshot)"}${coords}`;
          })
        : [];

    const promptText = [
      `![iOS Simulator Annotation](file://${pngPath})`,
      note?.trim() ? `\n${note.trim()}` : "",
      calloutLines.length > 0 ? `\nCallouts:\n${calloutLines.join("\n")}` : "",
      `\nAnnotated ${deviceLabel}${screenInfo ? ` (${screenInfo})` : ""} — inspect \`${pngPath}\` with read_file.`,
    ]
      .filter(Boolean)
      .join("\n");

    let copied = "none";
    if (copyMode === "prompt") {
      await copyTextToClipboard(promptText);
      copied = "prompt";
    } else if (copyMode === "session" || copyMode === "send") {
      await copyPngToClipboard(pngPath).catch(() => {});
      copied = "image";
    }

    sendJson(res, 200, {
      ok: true,
      path: pngPath,
      fileUri: `file://${pngPath}`,
      copied,
      promptText,
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/annotations") {
    sendJson(res, 200, { annotations: listRecentAnnotations(), dir: ANNOTATIONS_DIR });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/client-log") {
    const body = await readJsonBody(req, 64 * 1024).catch(() => ({}));
    console.error("[client]", body.level || "error", body.message || "");
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "POST" && pathname === "/_sidecar/get-conversation-metadata") {
    if (!validateSidecarToken(req, url)) {
      sendJson(res, 401, { error: "unauthorized" });
      return true;
    }
    const data = await readJsonBody(req, 64 * 1024);
    try {
      const result = await execAgentApi(["get-conversation-metadata", data.conversationId || ""]);
      sendJson(res, 200, result);
    } catch {
      sendJson(res, 200, {});
    }
    return true;
  }

  if (req.method === "POST" && pathname === "/_sidecar/send-message") {
    if (!validateSidecarToken(req, url)) {
      sendJson(res, 401, { error: "unauthorized" });
      return true;
    }
    const data = await readJsonBody(req, 256 * 1024);
    const convId = data.conversationId || process.env.ANTIGRAVITY_CONVERSATION_ID || "";
    if (!convId || !data.message) {
      sendJson(res, 400, { error: "Missing conversationId or message" });
      return true;
    }
    try {
      const args = ["send-message", "--as-user"];
      if (data.title) args.push("--title", String(data.title));
      args.push(String(convId), String(data.message));
      const result = await execAgentApi(args, { projectId: data.projectId });
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return true;
  }

  return false;
}
