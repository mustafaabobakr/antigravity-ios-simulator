import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureNativeBinary, resolveExistingNativeBin } from "./native-build.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const ROOT_DIR = dirname(__dirname);
export const LIB_DIR = __dirname;
export const PUBLIC_DIR = join(ROOT_DIR, "public");
export const CHROME_CACHE_DIR = join(tmpdir(), "ios-sim-chrome-cache-v2");
export const RECORDINGS_DIR = join(tmpdir(), "ios-sim-recordings");
export const SIDECAR_DATA_DIR =
  process.env.ANTIGRAVITY_SIDECAR_DATA_DIR ||
  join(homedir(), ".gemini", "antigravity", "sidecar_data", "ios-simulator", "ios-simulator");
export const STATE_FILE = join(SIDECAR_DATA_DIR, "ui-state.json");
export const DESKTOP_DIR = join(homedir(), "Desktop");
export const DOCUMENTS_DIR = join(homedir(), "Documents");
export const ANNOTATIONS_DIR = join(homedir(), ".gemini", "antigravity", "ios-simulator-annotations");
export const SIDECAR_PRELOAD_PATH = join(
  homedir(),
  ".gemini",
  "antigravity",
  "lib",
  "node_modules",
  "sidecar_sdk",
  "preload.js"
);

let resolvedNativeBridgeBin = resolveExistingNativeBin("sim-bridge", {
  rootDir: ROOT_DIR,
  dataDir: SIDECAR_DATA_DIR,
});
let resolvedChromeRenderBin = resolveExistingNativeBin("chrome-render", {
  rootDir: ROOT_DIR,
  dataDir: SIDECAR_DATA_DIR,
});

export function getNativeBridgeBin() {
  return resolvedNativeBridgeBin;
}

export function hasNativeBridge() {
  return Boolean(resolvedNativeBridgeBin && existsSync(resolvedNativeBridgeBin));
}

export function getChromeRenderBin() {
  return resolvedChromeRenderBin;
}

export function hasChromeRender() {
  return Boolean(resolvedChromeRenderBin && existsSync(resolvedChromeRenderBin));
}

export async function warmupNativeBinaries() {
  const [bridge, chrome] = await Promise.all([
    ensureNativeBinary("sim-bridge", { rootDir: ROOT_DIR, dataDir: SIDECAR_DATA_DIR }),
    ensureNativeBinary("chrome-render", { rootDir: ROOT_DIR, dataDir: SIDECAR_DATA_DIR }),
  ]);
  if (bridge) resolvedNativeBridgeBin = bridge;
  if (chrome) resolvedChromeRenderBin = chrome;
}

export const PORT = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || process.env.PORT || 0);
export const SERVER_BOOT_ID = randomUUID();

export const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

const AXE_CANDIDATES = [
  process.env.AXE_BIN,
  "/opt/homebrew/bin/axe",
  "/usr/local/bin/axe",
  "axe",
].filter(Boolean);

function findAxe() {
  for (const candidate of AXE_CANDIDATES) {
    if (candidate === "axe" || existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export const AXE_BIN = findAxe();

let publicVersion = 1;
export const reloadClients = new Set();

export function getPublicVersion() {
  return publicVersion;
}

export function bumpPublicVersion() {
  publicVersion += 1;
  return publicVersion;
}

export function notifyReloadClients(reason) {
  for (const res of reloadClients) {
    if (!res.destroyed && !res.writableEnded) {
      res.write(`event: reload\ndata: ${JSON.stringify({ reason })}\n\n`);
    }
  }
}
