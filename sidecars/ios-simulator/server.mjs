import { existsSync, readFileSync, watch } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { stopAllServeSessions } from "./lib/axe-session.mjs";
import {
  bumpPublicVersion,
  LIB_DIR,
  MIME_TYPES,
  notifyReloadClients,
  PORT,
  PUBLIC_DIR,
  reloadClients,
  ROOT_DIR,
  SIDECAR_PRELOAD_PATH,
  warmupNativeBinaries,
} from "./lib/config.mjs";
import { normalizeHttpError } from "./lib/errors.mjs";
import { handleApi } from "./lib/routes/index.mjs";
import { stopAllStreamHubs } from "./lib/stream-hub.mjs";
import { sendJson } from "./lib/utils.mjs";

function serveStatic(res, pathname) {
  if (pathname === "/preload.js") {
    const content = existsSync(SIDECAR_PRELOAD_PATH)
      ? readFileSync(SIDECAR_PRELOAD_PATH, "utf8")
      : "// standalone fallback when outside Antigravity sidecar proxy\n";
    res.writeHead(200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(content);
    return;
  }
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const fullPath = resolve(PUBLIC_DIR, rel);
  if (!fullPath.startsWith(PUBLIC_DIR) || !existsSync(fullPath)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const ext = extname(fullPath);
  const content = readFileSync(fullPath);
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  res.end(content);
}

const server = createServer(async (req, res) => {
  const startedAt = Date.now();
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname !== "/api/stream" && url.pathname !== "/api/dev-events") {
      res.on("finish", () => {
        console.error(`[http] ${req.method} ${url.pathname} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
      });
    }
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_sidecar/")) {
      await handleApi(req, res, url);
    } else {
      serveStatic(res, url.pathname);
    }
  } catch (err) {
    const pathname = req.url ? req.url.split("?")[0] : "/";
    const { status, body } = normalizeHttpError(err, { method: req.method, pathname });
    if (!res.headersSent) {
      sendJson(res, status, body);
    }
  }
});

const watchers = [];

function setupAutoReload() {
  let publicTimer = null;
  let serverTimer = null;

  const scheduleServerRestart = (label) => {
    if (serverTimer) clearTimeout(serverTimer);
    serverTimer = setTimeout(() => {
      console.error(`${label} changed; exiting so Antigravity auto-restarts sidecar`);
      notifyReloadClients("server-restarting");
      shutdown(0);
    }, 250);
  };

  try {
    const pubWatcher = watch(PUBLIC_DIR, { recursive: false }, () => {
      if (publicTimer) clearTimeout(publicTimer);
      publicTimer = setTimeout(() => {
        const nextVer = bumpPublicVersion();
        console.error(`public/ changed (v${nextVer}); triggering live UI reload`);
        notifyReloadClients("public-changed");
      }, 650);
    });
    watchers.push(pubWatcher);
  } catch (err) {
    console.error("Failed to watch public/:", err.message);
  }

  try {
    const srvWatcher = watch(ROOT_DIR, { recursive: false }, (_event, filename) => {
      if (filename && filename !== "server.mjs" && filename !== "sidecar.json") return;
      scheduleServerRestart(filename || "server.mjs");
    });
    watchers.push(srvWatcher);
  } catch (err) {
    console.error("Failed to watch server dir:", err.message);
  }

  try {
    const libWatcher = watch(LIB_DIR, { recursive: true }, (_event, filename) => {
      if (filename && !filename.endsWith(".mjs")) return;
      scheduleServerRestart(`lib/${filename || ""}`);
    });
    watchers.push(libWatcher);
  } catch (err) {
    console.error("Failed to watch lib/:", err.message);
  }
}

function shutdown(code = 0) {
  for (const w of watchers) {
    try { w.close(); } catch {}
  }
  watchers.length = 0;
  for (const res of reloadClients) {
    try { res.end(); } catch {}
  }
  reloadClients.clear();
  stopAllStreamHubs();
  stopAllServeSessions();
  server.close(() => process.exit(code));
  setTimeout(() => process.exit(code), 1500).unref();
}

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => shutdown(0));
}

// Keep Node keep-alive timeout well above Antigravity's reverse proxy idle timeout
// so pooled sockets are never closed mid-request (eliminates transient 502 Bad Gateway).
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

server.listen(PORT, "127.0.0.1", () => {
  const addr = server.address();
  console.error(`iOS Simulator sidecar listening on http://127.0.0.1:${addr.port}`);
  setupAutoReload();
  warmupNativeBinaries().catch((err) => {
    console.error("[native-build] Background warmup error:", err.message);
  });
});
