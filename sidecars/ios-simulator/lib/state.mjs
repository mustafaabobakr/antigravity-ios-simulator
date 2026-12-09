import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { RECORDINGS_DIR, STATE_FILE } from "./config.mjs";
import { isValidUdid } from "./utils.mjs";

const ALLOWED_SORT_BY = new Set(["os", "availability", "recent", "name", "platform"]);
const ALLOWED_STREAM_FPS = new Set([15, 30, 60, 120]);

export const recordingsStore = new Map(); // id -> recording metadata
export const activeRecordings = new Map(); // udid -> active recording metadata
export const busyDevices = new Map(); // udid -> { action: "booting" | "stopping", startedAt, deviceName }
export const activeDeviceJobs = new Map(); // udid -> { action, promise }
export const deviceNameCache = new Map(); // udid -> displayName

let latestPreviewRecordingId = null;
let stateVersion = 1;
let eventSeq = 0;
let lastStateEvent = null;

export function getStateVersion() {
  return stateVersion;
}

export function getLatestPreviewRecordingId() {
  return latestPreviewRecordingId;
}

export function setLatestPreviewRecordingId(id) {
  latestPreviewRecordingId = id || null;
}

export function cleanupStaleRecordings(maxAgeMs = 24 * 60 * 60 * 1000) {
  try {
    if (!existsSync(RECORDINGS_DIR)) return;
    const now = Date.now();
    for (const f of readdirSync(RECORDINGS_DIR)) {
      if (!f.endsWith(".mp4") && !f.endsWith(".mov") && !f.endsWith(".png")) continue;
      const full = join(RECORDINGS_DIR, f);
      try {
        const st = statSync(full);
        if (now - st.mtimeMs > maxAgeMs) unlinkSync(full);
      } catch {}
    }
  } catch {}
}
cleanupStaleRecordings();

export function normalizeRecordSettings(raw = {}) {
  const allowedCodecs = new Set(["hevc-alpha", "prores4444", "h264"]);
  const allowedRes = new Set(["max", "1440p", "1080p", "720p"]);
  const codec = allowedCodecs.has(raw.codec) ? raw.codec : "hevc-alpha";
  let transparent = raw.transparent !== undefined ? Boolean(raw.transparent) : true;
  if (codec === "h264") transparent = false;
  const includeBezel = raw.includeBezel !== undefined ? Boolean(raw.includeBezel) : true;
  const showTouches = raw.showTouches !== undefined ? Boolean(raw.showTouches) : true;
  const resolution = allowedRes.has(raw.resolution) ? raw.resolution : "max";
  const fpsNum = Number(raw.fps);
  const fps = [24, 30, 60, 120].includes(fpsNum) ? fpsNum : 120;
  const qualNum = Number(raw.quality);
  const quality = Number.isFinite(qualNum) ? Math.max(0.4, Math.min(1.0, qualNum)) : 0.95;
  const bgColor =
    typeof raw.bgColor === "string" && /^#[0-9a-fA-F]{6}$/.test(raw.bgColor) ? raw.bgColor : "#131417";
  return { transparent, includeBezel, showTouches, codec, resolution, fps, quality, bgColor };
}

function loadPersistedState() {
  const defaults = {
    openTabs: [],
    activeTab: "devices",
    hasHydratedTabs: false,
    sortBy: "os",
    showGroups: true,
    streamFps: 120,
    recordSettings: normalizeRecordSettings({}),
    softwareKeyboards: {},
    appearances: {},
  };
  try {
    if (!existsSync(STATE_FILE)) return defaults;
    const raw = JSON.parse(readFileSync(STATE_FILE, "utf8"));
    if (!raw || typeof raw !== "object") return defaults;
    const openTabs = Array.isArray(raw.openTabs)
      ? [...new Set(raw.openTabs.filter((u) => isValidUdid(u)))]
      : [];
    const activeTab =
      raw.activeTab === "devices" || (typeof raw.activeTab === "string" && openTabs.includes(raw.activeTab))
        ? raw.activeTab
        : openTabs[0] || "devices";
    const sortBy = ALLOWED_SORT_BY.has(raw.sortBy) ? raw.sortBy : "os";
    const showGroups = raw.showGroups !== undefined ? Boolean(raw.showGroups) : true;
    const fpsNum = Number(raw.streamFps);
    const streamFps = ALLOWED_STREAM_FPS.has(fpsNum) ? fpsNum : 120;
    const softwareKeyboards = {};
    if (raw.softwareKeyboards && typeof raw.softwareKeyboards === "object") {
      for (const [k, v] of Object.entries(raw.softwareKeyboards)) {
        if (isValidUdid(k)) softwareKeyboards[k] = Boolean(v);
      }
    }
    const appearances = {};
    if (raw.appearances && typeof raw.appearances === "object") {
      for (const [k, v] of Object.entries(raw.appearances)) {
        if (isValidUdid(k) && (v === "light" || v === "dark")) appearances[k] = v;
      }
    }
    return {
      openTabs,
      activeTab,
      hasHydratedTabs: Boolean(raw.hasHydratedTabs),
      sortBy,
      showGroups,
      streamFps,
      recordSettings: normalizeRecordSettings(raw.recordSettings || {}),
      softwareKeyboards,
      appearances,
    };
  } catch {
    return defaults;
  }
}

export const sharedState = loadPersistedState();

export function persistSharedState() {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    const tmp = `${STATE_FILE}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(sharedState, null, 2));
    renameSync(tmp, STATE_FILE);
  } catch (err) {
    console.error("Failed to persist shared UI state:", err.message);
  }
}

export function bumpStateVersion({ persist = false } = {}) {
  stateVersion += 1;
  if (persist) persistSharedState();
}

export function emitStateEvent(message, isError = false) {
  eventSeq += 1;
  lastStateEvent = {
    seq: eventSeq,
    message: String(message || ""),
    isError: Boolean(isError),
    ts: Date.now(),
  };
  bumpStateVersion();
}

export function serializeRecording(rec) {
  if (!rec) return null;
  const filePath = rec.savedPath || rec.tempPath;
  if (!filePath || !existsSync(filePath)) return null;
  return {
    id: rec.id,
    udid: rec.udid,
    deviceName: rec.deviceName,
    filename: rec.filename,
    ext: rec.ext,
    mime: rec.mime,
    transparent: rec.transparent,
    codec: rec.codec,
    durationMs: rec.durationMs,
    width: rec.width,
    height: rec.height,
    sizeBytes: rec.sizeBytes,
    videoUrl: `/api/recording/file?id=${encodeURIComponent(rec.id)}&t=${rec.createdAt}`,
    posterUrl:
      rec.posterPath && existsSync(rec.posterPath)
        ? `/api/recording/poster?id=${encodeURIComponent(rec.id)}&t=${rec.createdAt}`
        : null,
  };
}

export function getPublicState() {
  const previewRec = latestPreviewRecordingId
    ? serializeRecording(recordingsStore.get(latestPreviewRecordingId))
    : null;
  if (latestPreviewRecordingId && !previewRec) {
    latestPreviewRecordingId = null;
  }
  const busyObj = {};
  for (const [udid, info] of busyDevices.entries()) {
    busyObj[udid] = { action: info.action, startedAt: info.startedAt };
  }
  return {
    version: stateVersion,
    openTabs: [...sharedState.openTabs],
    activeTab: sharedState.activeTab,
    hasHydratedTabs: Boolean(sharedState.hasHydratedTabs),
    sortBy: sharedState.sortBy,
    showGroups: Boolean(sharedState.showGroups),
    streamFps: sharedState.streamFps,
    recordSettings: { ...sharedState.recordSettings },
    softwareKeyboards: { ...sharedState.softwareKeyboards },
    appearances: { ...sharedState.appearances },
    busyDevices: busyObj,
    activeRecordings: [...activeRecordings.values()].map((r) => ({
      id: r.id,
      udid: r.udid,
      startedAt: r.startedAt,
      deviceName: r.deviceName,
    })),
    previewRecording: previewRec,
    lastEvent: lastStateEvent,
  };
}

export function removeTabFromSharedState(udid) {
  const idx = sharedState.openTabs.indexOf(udid);
  if (idx === -1) return false;
  sharedState.openTabs.splice(idx, 1);
  if (sharedState.activeTab === udid) {
    if (sharedState.openTabs.length > 0) {
      const nextIdx = Math.min(idx, sharedState.openTabs.length - 1);
      sharedState.activeTab = sharedState.openTabs[nextIdx];
    } else {
      sharedState.activeTab = "devices";
    }
  }
  return true;
}

export function ensureTabInSharedState(udid, { activate = false } = {}) {
  let changed = false;
  if (!sharedState.openTabs.includes(udid)) {
    sharedState.openTabs.push(udid);
    changed = true;
  }
  if (activate && sharedState.activeTab !== udid) {
    sharedState.activeTab = udid;
    changed = true;
  }
  if (!sharedState.hasHydratedTabs) {
    sharedState.hasHydratedTabs = true;
    changed = true;
  }
  return changed;
}

export function patchSharedState(patch = {}) {
  let changed = false;
  if (Array.isArray(patch.openTabs)) {
    const nextTabs = [...new Set(patch.openTabs.filter((u) => isValidUdid(u)))];
    if (JSON.stringify(nextTabs) !== JSON.stringify(sharedState.openTabs)) {
      sharedState.openTabs = nextTabs;
      changed = true;
    }
  }
  if (typeof patch.activeTab === "string") {
    const validTarget =
      patch.activeTab === "devices" ||
      (isValidUdid(patch.activeTab) && sharedState.openTabs.includes(patch.activeTab));
    const nextActive = validTarget ? patch.activeTab : sharedState.openTabs[0] || "devices";
    if (nextActive !== sharedState.activeTab) {
      sharedState.activeTab = nextActive;
      changed = true;
    }
  } else if (sharedState.activeTab !== "devices" && !sharedState.openTabs.includes(sharedState.activeTab)) {
    sharedState.activeTab = sharedState.openTabs[0] || "devices";
    changed = true;
  }
  if (patch.hasHydratedTabs !== undefined) {
    const nextHydrated = Boolean(patch.hasHydratedTabs);
    if (nextHydrated !== sharedState.hasHydratedTabs) {
      sharedState.hasHydratedTabs = nextHydrated;
      changed = true;
    }
  }
  if (typeof patch.sortBy === "string" && ALLOWED_SORT_BY.has(patch.sortBy) && patch.sortBy !== sharedState.sortBy) {
    sharedState.sortBy = patch.sortBy;
    changed = true;
  }
  if (patch.showGroups !== undefined && Boolean(patch.showGroups) !== sharedState.showGroups) {
    sharedState.showGroups = Boolean(patch.showGroups);
    changed = true;
  }
  if (patch.streamFps !== undefined) {
    const fps = Number(patch.streamFps);
    if (ALLOWED_STREAM_FPS.has(fps) && fps !== sharedState.streamFps) {
      sharedState.streamFps = fps;
      changed = true;
    }
  }
  if (patch.recordSettings && typeof patch.recordSettings === "object") {
    const nextRec = normalizeRecordSettings({ ...sharedState.recordSettings, ...patch.recordSettings });
    if (JSON.stringify(nextRec) !== JSON.stringify(sharedState.recordSettings)) {
      sharedState.recordSettings = nextRec;
      changed = true;
    }
  }
  if (changed) {
    bumpStateVersion({ persist: true });
  }
  return changed;
}
