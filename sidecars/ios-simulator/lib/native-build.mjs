/**
 * On-demand native Swift helper compiler with graceful degradation.
 *
 * When the plugin is installed from GitHub or the Antigravity Marketplace (read-only dir),
 * pre-compiled Mach-O binaries are not committed to git. On first startup, this module compiles
 * `sim-bridge.swift` and `chrome-render.swift` into the writable sidecar data directory
 * (`SIDECAR_DATA_DIR/bin/`), keyed by source SHA-256 + CPU architecture so rebuilds happen
 * automatically only when the Swift source changes.
 */
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileAsync } from "./utils.mjs";

const NATIVE_SPECS = {
  "sim-bridge": {
    src: "sim-bridge.swift",
    frameworks: [
      "Foundation",
      "AppKit",
      "CoreGraphics",
      "CoreImage",
      "CoreMedia",
      "CoreVideo",
      "IOSurface",
      "ImageIO",
      "UniformTypeIdentifiers",
      "AVFoundation",
      "VideoToolbox",
    ],
  },
  "chrome-render": {
    src: "chrome-render.swift",
    frameworks: ["Foundation", "AppKit", "CoreGraphics", "ImageIO", "UniformTypeIdentifiers"],
  },
};

function hashFile(filePath) {
  const buf = readFileSync(filePath);
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

function isFreshBinary(binPath, srcPath, stampPath, expectedStamp) {
  if (!existsSync(binPath)) return false;
  if (stampPath && existsSync(stampPath)) {
    try {
      return readFileSync(stampPath, "utf8").trim() === expectedStamp;
    } catch {
      return false;
    }
  }
  try {
    return statSync(binPath).mtimeMs >= statSync(srcPath).mtimeMs;
  } catch {
    return false;
  }
}

export function resolveExistingNativeBin(name, { rootDir, dataDir }) {
  const localBin = join(rootDir, "native", name);
  const srcPath = join(rootDir, "native", NATIVE_SPECS[name].src);
  if (existsSync(localBin) && (!existsSync(srcPath) || isFreshBinary(localBin, srcPath))) {
    return localBin;
  }
  const cacheDir = join(dataDir, "bin");
  const cachedBin = join(cacheDir, name);
  const stampPath = join(cacheDir, `${name}.stamp`);
  if (existsSync(srcPath)) {
    const expectedStamp = `${process.arch}-${hashFile(srcPath)}`;
    if (isFreshBinary(cachedBin, srcPath, stampPath, expectedStamp)) {
      return cachedBin;
    }
  }
  return existsSync(localBin) ? localBin : existsSync(cachedBin) ? cachedBin : null;
}

const buildPromises = new Map();

export async function ensureNativeBinary(name, { rootDir, dataDir }) {
  const spec = NATIVE_SPECS[name];
  if (!spec) return null;

  const srcPath = join(rootDir, "native", spec.src);
  const localBin = join(rootDir, "native", name);
  if (!existsSync(srcPath)) {
    return existsSync(localBin) ? localBin : null;
  }

  // If a fresh local binary already exists (dev checkout), reuse it immediately
  if (isFreshBinary(localBin, srcPath)) {
    return localBin;
  }

  const cacheDir = join(dataDir, "bin");
  const outBin = join(cacheDir, name);
  const stampPath = join(cacheDir, `${name}.stamp`);
  const expectedStamp = `${process.arch}-${hashFile(srcPath)}`;

  if (isFreshBinary(outBin, srcPath, stampPath, expectedStamp)) {
    return outBin;
  }

  let pending = buildPromises.get(name);
  if (!pending) {
    pending = (async () => {
      mkdirSync(cacheDir, { recursive: true });
      const tmpBin = `${outBin}.${process.pid}.tmp`;
      const args = ["swiftc", "-O", srcPath, "-o", tmpBin];
      for (const fw of spec.frameworks) {
        args.push("-framework", fw);
      }
      console.error(`[native-build] Compiling ${spec.src} for ${process.arch}...`);
      const started = Date.now();
      await execFileAsync("/usr/bin/xcrun", args, { timeout: 60000 });
      chmodSync(tmpBin, 0o755);
      const { renameSync } = await import("node:fs");
      renameSync(tmpBin, outBin);
      writeFileSync(stampPath, expectedStamp, "utf8");
      console.error(`[native-build] Built ${name} in ${Date.now() - started}ms -> ${outBin}`);
      return outBin;
    })()
      .catch((err) => {
        console.error(`[native-build] Failed to compile ${name}: ${err.message} (will degrade gracefully)`);
        return existsSync(localBin) ? localBin : null;
      })
      .finally(() => {
        buildPromises.delete(name);
      });
    buildPromises.set(name, pending);
  }
  return pending;
}
