import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { stopServeSession } from "./axe-session.mjs";
import { CHROME_CACHE_DIR, getChromeRenderBin } from "./config.mjs";
import { ServiceUnavailableError } from "./errors.mjs";
import { CircuitBreaker, retryAsync } from "./resilience.mjs";
import {
  activeDeviceJobs,
  activeRecordings,
  bumpStateVersion,
  busyDevices,
  deviceNameCache,
  emitStateEvent,
  ensureTabInSharedState,
  removeTabFromSharedState,
} from "./state.mjs";
import { stopStreamsForUdid } from "./stream-hub.mjs";
import { execFileAsync } from "./utils.mjs";

const chromeRenderInFlight = new Map();
let repairInFlight = null;

// Circuit breaker prevents cascading simctl hangs when macOS CoreDeviceService wedges
const simctlBreaker = new CircuitBreaker({
  name: "CoreSimulator (simctl)",
  failureThreshold: 3,
  resetTimeoutMs: 12000,
  successThreshold: 1,
  hint: "CoreSimulator stopped responding — click Repair Services to restart CoreDeviceService.",
});

export function getSimctlCircuitSnapshot() {
  return simctlBreaker.snapshot();
}

function iosVersionKey(ver) {
  const m = String(ver || "").match(/^(\d+)\.(\d+)/);
  if (!m) return 0;
  return Number(m[1]) * 1000 + Number(m[2]);
}

function simKindFromName(rawName) {
  const stripped = String(rawName || "")
    .replace(/^★\s*/, "")
    .replace(/^\([0-9.]+\)\s*-\s*/, "");
  if (/^iPhone/i.test(stripped)) return "iphone";
  if (/^iPad/i.test(stripped)) return "ipad";
  return "other";
}

function stripVersionPrefix(name) {
  return String(name || "").replace(/^\([0-9.]+\)\s*-\s*/, "");
}

export function inferBezelProfile(displayName, deviceTypeId, kind) {
  const s = `${displayName || ""} ${deviceTypeId || ""}`.toLowerCase();
  if (kind === "ipad" || s.includes("ipad")) {
    return {
      style: "ipad",
      cutout: "none",
      hasActionButton: false,
      hasCameraControl: false,
      finish: "space-gray",
    };
  }
  if (/\bse\b|iphone-?8|iphone-?7|iphone-?6/i.test(s)) {
    return {
      style: "home-button",
      cutout: "chin",
      hasActionButton: false,
      hasCameraControl: false,
      finish: "midnight",
    };
  }
  const hasIsland = /iphone[- ]?(15|16|17|18|air)|iphone[- ]?14[- ]?pro/i.test(s);
  const hasAction = /iphone[- ]?(16|17|18|air)|iphone[- ]?15[- ]?pro/i.test(s);
  const hasCameraControl = /iphone[- ]?(16|17|18)/i.test(s);
  const isPro = /\bpro\b/i.test(s);

  return {
    style: hasIsland ? "dynamic-island" : "notch",
    cutout: hasIsland ? "island" : "notch",
    hasActionButton: hasAction,
    hasCameraControl,
    finish: isPro ? "titanium" : "midnight",
  };
}

/**
 * Parses `xcrun simctl list devices available` (same ranking & deduplication as `myi.zsh`),
 * enriched with JSON metadata (`lastUsedAt`, `deviceTypeIdentifier`).
 */
export async function listSimulators() {
  const [{ stdout }, jsonResult] = await simctlBreaker.call(
    () =>
      Promise.all([
        execFileAsync("/usr/bin/xcrun", ["simctl", "list", "devices", "available"], { timeout: 15000 }),
        execFileAsync("/usr/bin/xcrun", ["simctl", "list", "devices", "available", "--json"], { timeout: 15000 }).catch(
          () => null
        ),
      ]),
    { countsAsFailure: (err) => isTransientSimctlError(err) }
  );

  const metaByUdid = new Map();
  if (jsonResult?.stdout) {
    try {
      const parsed = JSON.parse(jsonResult.stdout);
      for (const list of Object.values(parsed.devices || {})) {
        for (const d of list) {
          if (d?.udid) {
            metaByUdid.set(d.udid, {
              lastUsedAt: d.lastUsedAt || null,
              deviceTypeIdentifier: d.deviceTypeIdentifier || null,
            });
          }
        }
      }
    } catch {}
  }

  const lines = stdout.split(/\r?\n/);
  let currentRuntime = null;
  let currentIosVer = null;
  const rawRows = [];

  for (const line of lines) {
    const headerMatch = line.match(/^--\s+(.+?)\s+--\s*$/);
    if (headerMatch) {
      currentRuntime = headerMatch[1];
      currentIosVer = currentRuntime.startsWith("iOS ") ? currentRuntime.slice(4).trim() : null;
      continue;
    }

    if (!currentIosVer) continue;

    // Match ALL CoreSimulator states including transitional Booting / Shutting Down / Creating
    // so a simulator NEVER disappears from the list mid-boot or mid-shutdown.
    const devMatch = line.match(
      /^\s+(.+?)\s+\(([0-9A-F-]+)\)\s+\((Booted|Shutdown|Shutting Down|Booting|Creating)\)\s*$/i
    );
    if (!devMatch) continue;

    let label = devMatch[1].trim();
    const udid = devMatch[2];
    const rawState = devMatch[3];
    const lowerState = rawState.toLowerCase();
    const isShuttingDown = lowerState === "shutting down";
    const isBootingState = lowerState === "booting";
    const booted = lowerState === "booted" || isShuttingDown;
    const state = booted ? "Booted" : "Shutdown";
    const transition = isShuttingDown ? "stopping" : isBootingState ? "booting" : null;

    if (!/^\([^)]+\)\s*-\s*/.test(label)) {
      label = `(${currentIosVer}) - ${label}`;
    }

    const kind = simKindFromName(label);
    const iosKey = iosVersionKey(currentIosVer);
    const rank = iosKey * 10 + (booted ? 1 : 0);
    const meta = metaByUdid.get(udid) || {};
    const displayName = stripVersionPrefix(label);

    rawRows.push({
      udid,
      name: label,
      displayName,
      state,
      rawState,
      transition,
      booted,
      kind,
      iosVersion: currentIosVer,
      runtime: `iOS ${currentIosVer}`,
      iosKey,
      rank,
      lastUsedAt: meta.lastUsedAt || null,
      deviceTypeIdentifier: meta.deviceTypeIdentifier || null,
      bezel: inferBezelProfile(displayName, meta.deviceTypeIdentifier, kind),
    });
  }

  // Highest iOS version first, booted wins twin-label dedup, then stable alphabetical order
  rawRows.sort((a, b) => b.rank - a.rank || a.displayName.localeCompare(b.displayName) || a.udid.localeCompare(b.udid));

  const seenLabels = new Set();
  const deduped = [];
  for (const row of rawRows) {
    if (seenLabels.has(row.name)) continue;
    seenLabels.add(row.name);
    deduped.push(row);
  }

  // Keep a deterministic order independent of Booted/Shutdown state so booting or
  // stopping a simulator never shifts rows or headers in the Devices list.
  deduped.sort(
    (a, b) =>
      b.iosKey - a.iosKey ||
      a.displayName.localeCompare(b.displayName) ||
      a.udid.localeCompare(b.udid)
  );

  const byVersion = new Map();
  for (const row of deduped) {
    const key = row.iosVersion;
    if (!byVersion.has(key)) {
      byVersion.set(key, { id: `ios-${key}`, label: `iOS ${key}`, devices: [] });
    }
    byVersion.get(key).devices.push(row);
  }
  const groups = [...byVersion.values()];

  for (const d of deduped) {
    deviceNameCache.set(d.udid, d.displayName || d.name);
  }
  return { devices: deduped, groups };
}

export async function ensureChromeAssets(deviceTypeId) {
  const safeId = deviceTypeId.replace(/[^A-Za-z0-9._-]/g, "_");
  const dir = join(CHROME_CACHE_DIR, safeId);
  const metaPath = join(dir, "meta.json");
  const framePath = join(dir, "frame.png");
  const maskPath = join(dir, "mask.png");

  if (existsSync(metaPath) && existsSync(framePath) && existsSync(maskPath)) {
    return {
      meta: JSON.parse(readFileSync(metaPath, "utf8")),
      framePath,
      maskPath,
    };
  }

  const chromeBin = getChromeRenderBin();
  if (!chromeBin) {
    throw new ServiceUnavailableError("Native chrome renderer is still building or unavailable", {
      service: "chrome-render",
      hint: "Falling back to CSS hardware bezel.",
    });
  }

  let pending = chromeRenderInFlight.get(safeId);
  if (!pending) {
    pending = (async () => {
      mkdirSync(dir, { recursive: true });
      await execFileAsync(
        chromeBin,
        ["--device-type", deviceTypeId, "--out-dir", dir, "--scale", "3"],
        { timeout: 15000 }
      );
      return {
        meta: JSON.parse(readFileSync(metaPath, "utf8")),
        framePath,
        maskPath,
      };
    })().finally(() => {
      chromeRenderInFlight.delete(safeId);
    });
    chromeRenderInFlight.set(safeId, pending);
  }
  return pending;
}

export async function killCoreDeviceService() {
  if (repairInFlight) return repairInFlight;
  repairInFlight = (async () => {
    console.error("Resetting CoreDeviceService via killall -9 CoreDeviceService");
    await execFileAsync("/usr/bin/killall", ["-9", "CoreDeviceService"]).catch(() => {});
    await new Promise((r) => setTimeout(r, 500));
    simctlBreaker.reset();
  })().finally(() => {
    repairInFlight = null;
  });
  return repairInFlight;
}

function isTimeoutError(err) {
  return Boolean(err && (err.timedOut || err.killed || /timed? ?out|ETIMEDOUT/i.test(err.message || "")));
}

function isTransientSimctlError(err) {
  if (isTimeoutError(err)) return true;
  const msg = String(err?.message || "");
  return /Connection invalid|Connection interrupted|CoreDeviceService|busy|temporarily unavailable/i.test(msg);
}

export function startBootJob(udid, { deviceName, openTab = true, activate = true } = {}) {
  const label = deviceName || deviceNameCache.get(udid) || "Simulator";
  if (deviceName) deviceNameCache.set(udid, deviceName);

  let stateDirty = false;
  if (openTab && ensureTabInSharedState(udid, { activate })) {
    stateDirty = true;
  }

  const existing = activeDeviceJobs.get(udid);
  if (existing && existing.action === "booting") {
    if (stateDirty) bumpStateVersion({ persist: true });
    return { queued: false, alreadyRunning: true, promise: existing.promise };
  }

  busyDevices.set(udid, { action: "booting", startedAt: Date.now(), deviceName: label });
  bumpStateVersion({ persist: stateDirty });

  const runBoot = async () => {
    try {
      await execFileAsync("/usr/bin/xcrun", ["simctl", "boot", udid], { timeout: 20000 });
    } catch (err) {
      if (!/Unable to boot device in current state: (Booted|Booting)/i.test(err.message)) {
        throw err;
      }
    }
  };

  const promise = (async () => {
    if (existing && existing.action === "stopping") {
      await existing.promise.catch(() => {});
    }
    await retryAsync(runBoot, {
      maxAttempts: 2,
      baseDelayMs: 300,
      shouldRetry: (err) => isTransientSimctlError(err),
      onRetry: async () => {
        await killCoreDeviceService();
      },
    });
  })()
    .then(() => {
      if (activeDeviceJobs.get(udid)?.promise === promise) activeDeviceJobs.delete(udid);
      if (busyDevices.get(udid)?.action === "booting") busyDevices.delete(udid);
      emitStateEvent(`${label} booted`, false);
    })
    .catch((err) => {
      if (activeDeviceJobs.get(udid)?.promise === promise) activeDeviceJobs.delete(udid);
      if (busyDevices.get(udid)?.action === "booting") busyDevices.delete(udid);
      console.error(`[job boot ${udid.slice(0, 8)}] failed:`, err.message);
      emitStateEvent(`Failed to boot ${label}: ${err.message}`, true);
    });

  activeDeviceJobs.set(udid, { action: "booting", promise });
  return { queued: true, alreadyRunning: false, promise };
}

export function startShutdownJob(udid, { deviceName } = {}) {
  const label = deviceName || deviceNameCache.get(udid) || "Simulator";
  if (deviceName) deviceNameCache.set(udid, deviceName);

  const tabRemoved = removeTabFromSharedState(udid);
  const recRemoved = activeRecordings.delete(udid);
  stopStreamsForUdid(udid);
  stopServeSession(udid);

  const existing = activeDeviceJobs.get(udid);
  if (existing && existing.action === "stopping") {
    if (tabRemoved || recRemoved) bumpStateVersion({ persist: tabRemoved });
    return { queued: false, alreadyRunning: true, promise: existing.promise };
  }

  busyDevices.set(udid, { action: "stopping", startedAt: Date.now(), deviceName: label });
  bumpStateVersion({ persist: tabRemoved });

  const runShutdown = async () => {
    try {
      await execFileAsync("/usr/bin/xcrun", ["simctl", "shutdown", udid], { timeout: 20000 });
    } catch (err) {
      if (!/Unable to shutdown device in current state: Shutdown/i.test(err.message)) {
        throw err;
      }
    }
  };

  const promise = (async () => {
    if (existing && existing.action === "booting") {
      await existing.promise.catch(() => {});
    }
    await retryAsync(runShutdown, {
      maxAttempts: 2,
      baseDelayMs: 300,
      shouldRetry: (err) => isTransientSimctlError(err),
      onRetry: async () => {
        await killCoreDeviceService();
      },
    });
  })()
    .then(() => {
      if (activeDeviceJobs.get(udid)?.promise === promise) activeDeviceJobs.delete(udid);
      if (busyDevices.get(udid)?.action === "stopping") busyDevices.delete(udid);
      emitStateEvent(`${label} shut down`, false);
    })
    .catch((err) => {
      if (activeDeviceJobs.get(udid)?.promise === promise) activeDeviceJobs.delete(udid);
      if (busyDevices.get(udid)?.action === "stopping") busyDevices.delete(udid);
      console.error(`[job shutdown ${udid.slice(0, 8)}] failed:`, err.message);
      emitStateEvent(`Failed to stop ${label}: ${err.message}`, true);
    });

  activeDeviceJobs.set(udid, { action: "stopping", promise });
  return { queued: true, alreadyRunning: false, promise };
}
