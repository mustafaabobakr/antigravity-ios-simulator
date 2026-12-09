import { getServeSession } from "../axe-session.mjs";
import { AXE_BIN, hasNativeBridge } from "../config.mjs";
import { getStreamHub } from "../stream-hub.mjs";
import { execFileAsync, isValidUdid, readJsonBody, sendJson } from "../utils.mjs";

export async function handleInputRoutes(req, res, url) {
  const { pathname } = url;
  if (req.method !== "POST" || !pathname.startsWith("/api/input/")) return false;

  if (pathname === "/api/input/touch") {
    const { udid, phase, rx, ry, rx2, ry2, strokeId, seq } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const x = Number(rx);
    const y = Number(ry);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      sendJson(res, 400, { error: "Invalid coordinates" });
      return true;
    }
    const hasSecond =
      rx2 !== undefined &&
      ry2 !== undefined &&
      Number.isFinite(Number(rx2)) &&
      Number.isFinite(Number(ry2));
    if (phase !== "down" && phase !== "move" && phase !== "up") {
      sendJson(res, 400, { error: "Invalid touch phase" });
      return true;
    }
    const hub = getStreamHub(udid);
    const sId = Number.isFinite(Number(strokeId)) ? Number(strokeId) : null;
    const sSeq = Number.isFinite(Number(seq)) ? Number(seq) : null;

    if (phase === "down") {
      hub.touchActive = true;
      if (sId !== null) hub.touchStrokeId = sId;
      hub.lastTouchSeq = sSeq ?? 0;
      hub.lastTouchX = x;
      hub.lastTouchY = y;
    } else if (phase === "move") {
      if (!hub.touchActive) {
        sendJson(res, 200, { ok: true, dropped: "inactive" });
        return true;
      }
      if (sId !== null && hub.touchStrokeId && sId !== hub.touchStrokeId) {
        sendJson(res, 200, { ok: true, dropped: "stale-stroke" });
        return true;
      }
      if (sSeq !== null && sSeq <= hub.lastTouchSeq) {
        sendJson(res, 200, { ok: true, dropped: "stale-seq" });
        return true;
      }
      if (sSeq !== null) hub.lastTouchSeq = sSeq;
      hub.lastTouchX = x;
      hub.lastTouchY = y;
    } else if (phase === "up") {
      if (sId !== null && hub.touchStrokeId && sId < hub.touchStrokeId) {
        sendJson(res, 200, { ok: true, dropped: "stale-up" });
        return true;
      }
      hub.touchActive = false;
      if (sSeq !== null) hub.lastTouchSeq = Math.max(hub.lastTouchSeq, sSeq);
      hub.lastTouchX = x;
      hub.lastTouchY = y;
    }

    const cmdLine = hasSecond
      ? `touch ${phase} ${x.toFixed(5)} ${y.toFixed(5)} ${Number(rx2).toFixed(5)} ${Number(ry2).toFixed(5)}`
      : `touch ${phase} ${x.toFixed(5)} ${y.toFixed(5)}`;
    if (hub.sendNativeCommand(cmdLine)) {
      sendJson(res, 200, { ok: true, native: true });
      return true;
    }
    sendJson(res, 501, { error: "Native touch bridge unavailable" });
    return true;
  }

  if (pathname === "/api/input/tap") {
    const { udid, x, y, rx, ry, hold, count } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (hasNativeBridge() && Number.isFinite(Number(rx)) && Number.isFinite(Number(ry)) && (!count || Number(count) <= 1)) {
      const holdSec = hold && Number(hold) > 0 ? Math.min(5, Number(hold)) : 0.03;
      if (getStreamHub(udid).sendNativeCommand(`tap ${Number(rx).toFixed(5)} ${Number(ry).toFixed(5)} ${holdSec.toFixed(3)}`)) {
        sendJson(res, 200, { ok: true, native: true });
        return true;
      }
    }
    const nx = Math.round(Number(x));
    const ny = Math.round(Number(y));
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
      sendJson(res, 400, { error: "Invalid coordinates" });
      return true;
    }
    let cmd = `tap -x ${nx} -y ${ny}`;
    if (hold && Number(hold) > 0) cmd += ` --hold ${Math.min(5, Number(hold)).toFixed(2)}`;
    if (count && Number(count) > 1) cmd += ` --count ${Math.min(3, Math.round(Number(count)))}`;
    await getServeSession(udid).send(cmd);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === "/api/input/swipe") {
    const { udid, startX, startY, endX, endY, startRx, startRy, endRx, endRy, duration } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (hasNativeBridge() && [startRx, startRy, endRx, endRy].every((v) => Number.isFinite(Number(v)))) {
      const hub = getStreamHub(udid);
      const srx = Number(startRx);
      const sry = Number(startRy);
      const erx = Number(endRx);
      const ery = Number(endRy);
      const steps = 8;
      const stepDelayMs = Math.max(6, Math.min(18, Math.round((Number(duration || 0.1) * 1000) / steps)));
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const cx = srx + (erx - srx) * f;
        const cy = sry + (ery - sry) * f;
        const ph = i === 0 ? "down" : i === steps ? "up" : "move";
        setTimeout(() => hub.sendNativeCommand(`touch ${ph} ${cx.toFixed(5)} ${cy.toFixed(5)}`), i * stepDelayMs);
      }
      sendJson(res, 200, { ok: true, native: true });
      return true;
    }
    const sx = Math.round(Number(startX));
    const sy = Math.round(Number(startY));
    const ex = Math.round(Number(endX));
    const ey = Math.round(Number(endY));
    const dur = Math.max(0.08, Math.min(3, Number(duration || 0.25)));
    if (![sx, sy, ex, ey].every(Number.isFinite)) {
      sendJson(res, 400, { error: "Invalid coordinates" });
      return true;
    }
    await getServeSession(udid).send(
      `swipe --start-x ${sx} --start-y ${sy} --end-x ${ex} --end-y ${ey} --duration ${dur.toFixed(2)}`
    );
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === "/api/input/type") {
    const { udid, text } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    if (typeof text !== "string" || !text.length) {
      sendJson(res, 400, { error: "Empty text" });
      return true;
    }
    await execFileAsync(AXE_BIN, ["type", text, "--udid", udid]);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === "/api/input/key") {
    const { udid, keycode, modifiers } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const code = Math.round(Number(keycode));
    if (!Number.isFinite(code) || code < 0 || code > 255) {
      sendJson(res, 400, { error: "Invalid keycode" });
      return true;
    }
    if (hasNativeBridge() && (!Array.isArray(modifiers) || modifiers.length === 0)) {
      if (getStreamHub(udid).sendNativeCommand(`key ${code}`)) {
        sendJson(res, 200, { ok: true, native: true });
        return true;
      }
    }
    if (Array.isArray(modifiers) && modifiers.length > 0) {
      const mods = modifiers.map((m) => Math.round(Number(m))).filter((m) => Number.isFinite(m) && m >= 0 && m <= 255);
      await getServeSession(udid).send(`key-combo --modifiers ${mods.join(",")} --key ${code}`);
    } else {
      await getServeSession(udid).send(`key ${code}`);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === "/api/input/button") {
    const { udid, button } = await readJsonBody(req);
    if (!isValidUdid(udid)) {
      sendJson(res, 400, { error: "Invalid udid" });
      return true;
    }
    const allowed = new Set(["home", "lock", "vol-up", "vol-down", "siri", "side-button", "apple-pay"]);
    if (!allowed.has(button)) {
      sendJson(res, 400, { error: "Unsupported button" });
      return true;
    }
    if (hasNativeBridge() && button !== "apple-pay") {
      if (getStreamHub(udid).sendNativeCommand(`button ${button}`)) {
        sendJson(res, 200, { ok: true, native: true });
        return true;
      }
    }
    await getServeSession(udid).send(`button ${button}`);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}
