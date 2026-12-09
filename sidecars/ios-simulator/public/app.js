(() => {
const els = {
  simTabBar: document.getElementById("simTabBar"),
  devicesTabBtn: document.getElementById("devicesTabBtn"),
  simTabsContainer: document.getElementById("simTabsContainer"),
  devicePicker: document.getElementById("devicePicker"),
  devicePickerBtn: document.getElementById("devicePickerBtn"),
  devicePickerMenu: document.getElementById("devicePickerMenu"),
  refreshBtn: document.getElementById("refreshBtn"),
  annotateBtn: document.getElementById("annotateBtn"),
  deviceListPanel: document.getElementById("deviceListPanel"),
  deviceListSubtitle: document.getElementById("deviceListSubtitle"),
  deviceListRows: document.getElementById("deviceListRows"),
  repairServicesBtn: document.getElementById("repairServicesBtn"),
  floatingInfoPopover: document.getElementById("floatingInfoPopover"),
  sortPicker: document.getElementById("sortPicker"),
  sortPickerBtn: document.getElementById("sortPickerBtn"),
  sortPickerMenu: document.getElementById("sortPickerMenu"),
  emptyState: document.getElementById("emptyState"),
  emptyTitle: document.getElementById("emptyTitle"),
  emptyDesc: document.getElementById("emptyDesc"),
  deviceWrapper: document.getElementById("deviceWrapper"),
  bezelChassis: document.getElementById("bezelChassis"),
  chromeFrameImg: document.getElementById("chromeFrameImg"),
  chromeInputsLayer: document.getElementById("chromeInputsLayer"),
  bezelScreen: document.getElementById("bezelScreen"),
  streamImg: document.getElementById("streamImg"),
  streamLoading: document.getElementById("streamLoading"),
  streamLoadingLabel: document.getElementById("streamLoadingLabel"),
  touchOverlay: document.getElementById("touchOverlay"),
  themeControl: document.getElementById("themeControl"),
  themePopover: document.getElementById("themePopover"),
  themeBtn: document.getElementById("themeBtn"),
  themeBtnIcon: document.getElementById("themeBtnIcon"),
  urlControl: document.getElementById("urlControl"),
  urlPopover: document.getElementById("urlPopover"),
  popoverInput: document.getElementById("popoverInput"),
  popoverSubmit: document.getElementById("popoverSubmit"),
  shakeBtn: document.getElementById("shakeBtn"),
  urlBtn: document.getElementById("urlBtn"),
  shotBtn: document.getElementById("shotBtn"),
  recordControl: document.getElementById("recordControl"),
  recordBtn: document.getElementById("recordBtn"),
  recordTimerPopover: document.getElementById("recordTimerPopover"),
  recordTimerValue: document.getElementById("recordTimerValue"),
  keyboardControl: document.getElementById("keyboardControl"),
  keyboardBtn: document.getElementById("keyboardBtn"),
  keyboardPopover: document.getElementById("keyboardPopover"),
  kbToggleSwitch: document.getElementById("kbToggleSwitch"),
  kbStatusLabel: document.getElementById("kbStatusLabel"),
  kbRepairBtn: document.getElementById("kbRepairBtn"),
  liveToolbar: document.getElementById("liveToolbar"),
  recordingPreview: document.getElementById("recordingPreview"),
  recPreviewCard: document.getElementById("recPreviewCard"),
  recPreviewPoster: document.getElementById("recPreviewPoster"),
  recPreviewVideo: document.getElementById("recPreviewVideo"),
  recPreviewDuration: document.getElementById("recPreviewDuration"),
  recPreviewCloseBtn: document.getElementById("recPreviewCloseBtn"),
  recPreviewMenuBtn: document.getElementById("recPreviewMenuBtn"),
  recPreviewMenu: document.getElementById("recPreviewMenu"),
  settingsBtn: document.getElementById("settingsBtn"),
  settingsModal: document.getElementById("settingsModal"),
  settingsCloseBtn: document.getElementById("settingsCloseBtn"),
  settingsResetBtn: document.getElementById("settingsResetBtn"),
  settingsDoneBtn: document.getElementById("settingsDoneBtn"),
  streamSetFps: document.getElementById("streamSetFps"),
  recSetTransparent: document.getElementById("recSetTransparent"),
  recTransparentHint: document.getElementById("recTransparentHint"),
  recSetBezel: document.getElementById("recSetBezel"),
  recSetShowTouches: document.getElementById("recSetShowTouches"),
  recSetResolution: document.getElementById("recSetResolution"),
  recSetFps: document.getElementById("recSetFps"),
  recSetCodec: document.getElementById("recSetCodec"),
  recCodecHint: document.getElementById("recCodecHint"),
  recSetQuality: document.getElementById("recSetQuality"),
  recBgColorRow: document.getElementById("recBgColorRow"),
  recSetBgColor: document.getElementById("recSetBgColor"),
  recSizeRate: document.getElementById("recSizeRate"),
  recSizeShort: document.getElementById("recSizeShort"),
  recSizeSpecs: document.getElementById("recSizeSpecs"),
  openSimAppBtn: document.getElementById("openSimAppBtn"),
  toast: document.getElementById("toast"),
};

// Unified lifecycle AbortController so every global window/document listener is cleanly torn down on unload
const appLifecycleAbort = new AbortController();
const lifecycleSignal = appLifecycleAbort.signal;

const HID_KEYCODES = {
  Enter: 40,
  Escape: 41,
  Backspace: 42,
  Tab: 43,
  ArrowRight: 79,
  ArrowLeft: 80,
  ArrowDown: 81,
  ArrowUp: 82,
  Delete: 76,
};

const FPS_OPTIONS = [
  { value: 120, label: "120 fps", sub: "ProMotion" },
  { value: 60, label: "60 fps", sub: "Smooth" },
  { value: 30, label: "30 fps", sub: "Balanced" },
  { value: 15, label: "15 fps", sub: "Low CPU" },
];

const CHECK_SVG = `<svg class="picker-option-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5L6.5 11.5L12.5 4.5"/></svg>`;
const SORT_CHECK_SVG = `<svg class="sort-option-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5L6.5 11.5L12.5 4.5"/></svg>`;

const SORT_MENU_SECTIONS = [
  [{ id: "availability", label: "Availability" }],
  [
    { id: "recent", label: "Recent" },
    { id: "name", label: "Name" },
    { id: "platform", label: "Platform" },
    { id: "os", label: "Operating System" },
  ],
];

function readPref(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function writePref(key, val) {
  try {
    window.localStorage.setItem(key, String(val));
  } catch {}
}

const DEFAULT_STREAM_FPS = 120;
function loadStreamFps() {
  const n = Number(readPref("ios-sim-stream-fps", DEFAULT_STREAM_FPS));
  return [15, 30, 60, 120].includes(n) ? n : DEFAULT_STREAM_FPS;
}

const DEFAULT_RECORD_SETTINGS = {
  transparent: true,
  includeBezel: true,
  showTouches: true,
  resolution: "max",
  fps: 120,
  codec: "hevc-alpha",
  quality: 0.95,
  bgColor: "#131417",
};

function loadRecordSettings() {
  try {
    const raw = window.localStorage.getItem("ios-sim-record-settings");
    if (!raw) return { ...DEFAULT_RECORD_SETTINGS };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_RECORD_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    if (!["hevc-alpha", "prores4444", "h264"].includes(merged.codec)) merged.codec = "hevc-alpha";
    if (!["max", "1440p", "1080p", "720p"].includes(merged.resolution)) merged.resolution = "max";
    if (![24, 30, 60, 120].includes(Number(merged.fps))) merged.fps = 120;
    merged.fps = Number(merged.fps);
    merged.quality = Number.isFinite(Number(merged.quality)) ? Number(merged.quality) : 0.95;
    merged.transparent = merged.codec === "h264" ? false : Boolean(merged.transparent);
    merged.includeBezel = Boolean(merged.includeBezel);
    merged.showTouches = merged.showTouches !== undefined ? Boolean(merged.showTouches) : true;
    return merged;
  } catch {
    return { ...DEFAULT_RECORD_SETTINGS };
  }
}

function saveRecordSettings(settings) {
  try {
    window.localStorage.setItem("ios-sim-record-settings", JSON.stringify(settings));
  } catch {}
}

const state = {
  devices: [],
  groups: [],
  openTabs: [],
  activeTab: "devices",
  hasHydratedTabs: false,
  stateVersion: 0,
  lastEventSeq: null,
  pendingStatePushCount: 0,
  activeScreen: null,
  appearance: "light",
  appearances: new Map(), // udid -> "light" | "dark"
  softwareKeyboards: new Map(), // udid -> boolean (true = on-screen keyboard enabled)
  fps: loadStreamFps(),
  nativeBridge: true,
  sortBy: readPref("ios-sim-sort", "os"),
  showGroups: readPref("ios-sim-show-groups", "true") !== "false",
  initialLoading: true,
  refreshing: false,
  busyDevices: new Map(), // udid -> "booting" | "stopping"
  bootTransitionUdids: new Set(), // udids that just finished booting while /api/simulators refreshes
  stopTransitionUdids: new Set(), // udids that just finished stopping while /api/simulators refreshes
  recordings: new Map(), // udid -> { id, startedAt }
  recordingBusy: false,
  previewRecording: null, // { id, udid, deviceName, filename, durationMs, videoUrl, posterUrl }
  recordSettings: loadRecordSettings(),
  settingsOpen: false,
  activeSettingsTab: "display",
  streamingKey: null,
  streamNonce: 0,
  streamConnected: false,
  pointer: null,
};

let stateSyncInFlight = false;
let jobPollTimer = null;
let lastFocusSyncAt = 0;

function pushSharedState(patch) {
  state.pendingStatePushCount += 1;
  return api("/api/state", { method: "POST", body: patch, timeoutMs: 8000 })
    .then((res) => {
      if (res?.state?.version && res.state.version > state.stateVersion) {
        state.stateVersion = res.state.version;
      }
      return res;
    })
    .catch(() => null)
    .finally(() => {
      state.pendingStatePushCount = Math.max(0, state.pendingStatePushCount - 1);
    });
}

function persistTabs() {
  pushSharedState({
    openTabs: state.openTabs,
    activeTab: state.activeTab,
    hasHydratedTabs: state.hasHydratedTabs,
  });
}

function ensureJobPoller() {
  const needsFastPoll = state.busyDevices.size > 0;
  if (needsFastPoll && !jobPollTimer) {
    jobPollTimer = setInterval(() => {
      syncStateFromServer({ forceSimulators: false });
    }, 650);
  } else if (!needsFastPoll && jobPollTimer) {
    clearInterval(jobPollTimer);
    jobPollTimer = null;
  }
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function applyServerState(serverState, { isInitial = false, skipRender = false } = {}) {
  if (!serverState || typeof serverState !== "object") return { needsSimRefresh: false };
  const incomingVer = Number(serverState.version || 0);
  if (incomingVer > 0 && incomingVer < state.stateVersion && !isInitial) {
    return { needsSimRefresh: false };
  }
  if (incomingVer > state.stateVersion) {
    state.stateVersion = incomingVer;
  }

  let tabsChanged = false;
  let sortChanged = false;
  let fpsChanged = false;
  let recSettingsChanged = false;
  let needsSimRefresh = false;

  // Sync user-controlled UI preferences & tabs unless a local state push is still in flight
  if (state.pendingStatePushCount === 0 || isInitial) {
    if (Array.isArray(serverState.openTabs) && !arraysEqual(state.openTabs, serverState.openTabs)) {
      state.openTabs = [...serverState.openTabs];
      tabsChanged = true;
    }
    if (typeof serverState.activeTab === "string" && serverState.activeTab !== state.activeTab) {
      state.activeTab = serverState.activeTab;
      state.activeScreen = null;
      tabsChanged = true;
    }
    if (serverState.hasHydratedTabs !== undefined) {
      state.hasHydratedTabs = Boolean(serverState.hasHydratedTabs);
    }
    if (typeof serverState.sortBy === "string" && serverState.sortBy !== state.sortBy) {
      state.sortBy = serverState.sortBy;
      writePref("ios-sim-sort", state.sortBy);
      sortChanged = true;
    }
    if (serverState.showGroups !== undefined && Boolean(serverState.showGroups) !== state.showGroups) {
      state.showGroups = Boolean(serverState.showGroups);
      writePref("ios-sim-show-groups", state.showGroups);
      sortChanged = true;
    }
    if (serverState.streamFps && Number(serverState.streamFps) !== state.fps) {
      state.fps = Number(serverState.streamFps);
      writePref("ios-sim-stream-fps", state.fps);
      fpsChanged = true;
    }
    if (serverState.recordSettings && typeof serverState.recordSettings === "object") {
      const nextJson = JSON.stringify(serverState.recordSettings);
      if (nextJson !== JSON.stringify(state.recordSettings)) {
        state.recordSettings = { ...DEFAULT_RECORD_SETTINGS, ...serverState.recordSettings };
        saveRecordSettings(state.recordSettings);
        recSettingsChanged = true;
      }
    }
  }

  // Always reconcile server-authoritative device & runtime state
  if (serverState.softwareKeyboards && typeof serverState.softwareKeyboards === "object") {
    state.softwareKeyboards.clear();
    for (const [u, val] of Object.entries(serverState.softwareKeyboards)) {
      state.softwareKeyboards.set(u, Boolean(val));
    }
  }
  if (serverState.appearances && typeof serverState.appearances === "object") {
    for (const [u, mode] of Object.entries(serverState.appearances)) {
      if (mode === "light" || mode === "dark") state.appearances.set(u, mode);
    }
  }

  const prevBusy = new Map(state.busyDevices);
  state.busyDevices.clear();
  if (serverState.busyDevices && typeof serverState.busyDevices === "object") {
    for (const [u, info] of Object.entries(serverState.busyDevices)) {
      const act = typeof info === "string" ? info : info?.action;
      if (act === "booting" || act === "stopping") {
        state.busyDevices.set(u, act);
      }
    }
  }
  for (const [prevUdid, prevAct] of prevBusy.entries()) {
    if (!state.busyDevices.has(prevUdid)) {
      needsSimRefresh = true;
      // Preserve bezel + spinner during the brief /api/simulators refresh so the Devices list never flashes
      if (prevAct === "booting" && !serverState.lastEvent?.isError) {
        state.bootTransitionUdids.add(prevUdid);
      } else if (prevAct === "stopping" && !serverState.lastEvent?.isError) {
        state.stopTransitionUdids.add(prevUdid);
      }
    }
  }
  let busyChanged = prevBusy.size !== state.busyDevices.size;
  if (!busyChanged) {
    for (const [u, act] of state.busyDevices.entries()) {
      if (prevBusy.get(u) !== act) {
        busyChanged = true;
        break;
      }
    }
  }

  // Reconcile active recordings across all chats
  state.recordings.clear();
  if (Array.isArray(serverState.activeRecordings)) {
    for (const rec of serverState.activeRecordings) {
      if (rec?.udid) {
        state.recordings.set(rec.udid, { id: rec.id, startedAt: rec.startedAt || Date.now() });
      }
    }
  }

  // Reconcile shared floating recording preview card across all chats
  const serverPreview = serverState.previewRecording || null;
  if (serverPreview && state.previewRecording?.id !== serverPreview.id) {
    showRecordingPreview(serverPreview);
  } else if (!serverPreview && state.previewRecording) {
    closeRecordingPreview({ dismissOnServer: false });
  }

  // Reconcile server-emitted lifecycle completion toasts (without replaying stale toasts on initial load)
  const evt = serverState.lastEvent;
  if (evt && typeof evt.seq === "number") {
    if (state.lastEventSeq === null || isInitial) {
      state.lastEventSeq = evt.seq;
    } else if (evt.seq > state.lastEventSeq) {
      state.lastEventSeq = evt.seq;
      if (Date.now() - (evt.ts || 0) < 12000 && evt.message) {
        showToast(evt.message, Boolean(evt.isError));
      }
      needsSimRefresh = true;
    }
  } else if (state.lastEventSeq === null) {
    state.lastEventSeq = 0;
  }

  ensureJobPoller();

  // When a device just finished booting/stopping, defer full view render to the immediate
  // loadSimulators(true) call so state.devices & busyDevices commit in ONE atomic frame (zero flash).
  if (!skipRender) {
    if (sortChanged) renderSortMenu();
    if (fpsChanged) renderStreamSettingsUi();
    if (recSettingsChanged) renderRecordSettingsUi();
    syncKeyboardUi();
    const activeDev = getSelectedDevice();
    if (activeDev && state.appearances.has(activeDev.udid)) {
      renderThemeState(state.appearances.get(activeDev.udid));
    }
    syncRecordButtonUi();
    if (!needsSimRefresh) {
      if (tabsChanged || busyChanged || sortChanged) {
        renderTabStrip();
        renderDevicePicker();
        if (!state.initialLoading) renderDeviceListRows();
        updateViewForActiveTab();
      } else if (fpsChanged && isMirroring()) {
        startStream();
      }
    }
  }

  return { needsSimRefresh };
}

async function syncStateFromServer({ forceSimulators = false } = {}) {
  if (stateSyncInFlight || unloaded) return;
  stateSyncInFlight = true;
  try {
    if (forceSimulators) {
      await loadSimulators(true);
      return;
    }
    const res = await api("/api/state", { timeoutMs: 8000 });
    const { needsSimRefresh } = applyServerState(res.state, { isInitial: false });
    if (needsSimRefresh) {
      await loadSimulators(true);
    }
  } catch {
    // Ignore transient poll errors
  } finally {
    stateSyncInFlight = false;
  }
}

let toastTimer = null;
function showToast(message, isError = false, duration = 2600) {
  els.toast.textContent = message;
  els.toast.classList.toggle("error", isError);
  els.toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), duration);
}

function hostFetch(url, options = {}) {
  const f =
    window.sidecar && typeof window.sidecar.fetch === "function"
      ? window.sidecar.fetch.bind(window.sidecar)
      : window.fetch.bind(window);
  return f(url, options);
}

function isRetryableEndpoint(path, method) {
  if (method === "GET") return true;
  return /^\/api\/(state|boot|shutdown|device\/(reset-services|keyboard|appearance)|recording\/dismiss)(\?|$)/.test(path);
}

async function api(path, options = {}) {
  const method = options.method || "GET";
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxRetries = options.retries ?? (isRetryableEndpoint(path, method) ? 2 : 0);
  const externalSignal = options.signal;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const ctrl = new AbortController();
    const onExternalAbort = () => ctrl.abort();
    if (externalSignal) {
      if (externalSignal.aborted) ctrl.abort();
      else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
    const timer = timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await hostFetch(path, {
        method,
        headers: options.body ? { "Content-Type": "application/json" } : undefined,
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: ctrl.signal,
      });
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const baseMsg = data.error || `Request failed (${res.status})`;
        const fullMsg = data.hint && !baseMsg.includes(data.hint) ? `${baseMsg} — ${data.hint}` : baseMsg;
        const err = new Error(fullMsg);
        err.code = data.code;
        err.hint = data.hint;
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.name === "AbortError") {
        if (!externalSignal || !externalSignal.aborted) {
          throw new Error("Request timed out");
        }
        throw err;
      }
      const isNetworkErr = err && (err.name === "TypeError" || /failed to fetch|network/i.test(err.message || ""));
      if (isNetworkErr && attempt < maxRetries && (!externalSignal || !externalSignal.aborted)) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function getActiveUdid() {
  return state.activeTab && state.activeTab !== "devices" ? state.activeTab : null;
}

function getSelectedDevice() {
  const udid = getActiveUdid();
  return udid ? state.devices.find((d) => d.udid === udid) || null : null;
}

function hasBootedSelected() {
  const dev = getSelectedDevice();
  return Boolean(dev && dev.state === "Booted" && getDeviceAction(dev.udid) !== "stopping");
}

function isMirroring() {
  return hasBootedSelected() && state.activeTab !== "devices";
}

function openSimTab(udid, { autoBoot = false } = {}) {
  if (!udid) return;
  const dev = state.devices.find((d) => d.udid === udid);
  const willAutoBoot = Boolean(autoBoot && dev && dev.state !== "Booted" && !isDeviceBusy(udid));

  if (!state.openTabs.includes(udid)) {
    state.openTabs.push(udid);
  }
  state.activeTab = udid;
  state.activeScreen = null;
  if (!willAutoBoot) {
    persistTabs();
  }
  closeAllPickers();
  renderTabStrip();
  renderDevicePicker();
  updateViewForActiveTab();

  if (willAutoBoot) {
    bootDevice(dev);
  }
}

function closeSimTab(udid) {
  const idx = state.openTabs.indexOf(udid);
  if (idx === -1) return;
  state.openTabs.splice(idx, 1);

  if (state.activeTab === udid) {
    stopStream();
    if (state.openTabs.length > 0) {
      const nextIdx = Math.min(idx, state.openTabs.length - 1);
      state.activeTab = state.openTabs[nextIdx];
    } else {
      state.activeTab = "devices";
    }
    state.activeScreen = null;
  }
  persistTabs();
  renderTabStrip();
  renderDevicePicker();
  updateViewForActiveTab();
}

function switchToDevicesTab() {
  state.activeTab = "devices";
  persistTabs();
  closeAllPickers();
  renderTabStrip();
  updateViewForActiveTab();
}

// Custom Select-Model & Device-Hub style picker helpers
function closeAllPickers() {
  els.devicePickerMenu.classList.add("hidden");
  els.devicePickerBtn.setAttribute("aria-expanded", "false");
  els.sortPickerMenu.classList.add("hidden");
  els.sortPickerBtn.setAttribute("aria-expanded", "false");
}

function recentBucket(isoString) {
  if (!isoString) return { rank: 3, label: "Never Used" };
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return { rank: 3, label: "Never Used" };
  const ageMs = Date.now() - ts;
  if (ageMs < 24 * 60 * 60 * 1000) return { rank: 0, label: "Today" };
  if (ageMs < 7 * 24 * 60 * 60 * 1000) return { rank: 1, label: "This Week" };
  return { rank: 2, label: "Earlier" };
}

function platformLabel(kind) {
  if (kind === "iphone") return "iPhone";
  if (kind === "ipad") return "iPad";
  return "Other";
}

function buildSortedGroups() {
  const list = [...state.devices];
  if (list.length === 0) return [];

  const cmpName = (a, b) =>
    (a.displayName || a.name).localeCompare(b.displayName || b.name) || a.udid.localeCompare(b.udid);
  const cmpOsDesc = (a, b) => (b.iosKey || 0) - (a.iosKey || 0) || cmpName(a, b);
  const cmpBootedFirst = (a, b) => Number(b.state === "Booted") - Number(a.state === "Booted");
  const cmpRecentDesc = (a, b) => {
    const ta = a.lastUsedAt ? Date.parse(a.lastUsedAt) || 0 : 0;
    const tb = b.lastUsedAt ? Date.parse(b.lastUsedAt) || 0 : 0;
    return tb - ta || cmpOsDesc(a, b);
  };

  let sorted = list;
  let groups = [];

  if (state.sortBy === "availability") {
    sorted = list.sort((a, b) => cmpBootedFirst(a, b) || cmpOsDesc(a, b));
    const running = sorted.filter((d) => d.state === "Booted");
    const shutdown = sorted.filter((d) => d.state !== "Booted");
    if (running.length) groups.push({ id: "running", label: "Running", devices: running });
    if (shutdown.length) groups.push({ id: "shutdown", label: "Shut Down", devices: shutdown });
  } else if (state.sortBy === "recent") {
    sorted = list.sort(cmpRecentDesc);
    const byBucket = new Map();
    for (const d of sorted) {
      const b = recentBucket(d.lastUsedAt);
      if (!byBucket.has(b.label)) byBucket.set(b.label, { id: `recent-${b.rank}`, label: b.label, devices: [] });
      byBucket.get(b.label).devices.push(d);
    }
    groups = [...byBucket.values()];
  } else if (state.sortBy === "name") {
    sorted = list.sort((a, b) => cmpName(a, b) || cmpOsDesc(a, b));
    const byName = new Map();
    for (const d of sorted) {
      const key = d.displayName || d.name;
      if (!byName.has(key)) byName.set(key, { id: `name-${key}`, label: key, devices: [] });
      byName.get(key).devices.push(d);
    }
    groups = [...byName.values()];
  } else if (state.sortBy === "platform") {
    const order = { iphone: 0, ipad: 1, other: 2 };
    sorted = list.sort((a, b) => (order[a.kind] ?? 2) - (order[b.kind] ?? 2) || cmpOsDesc(a, b));
    const byKind = new Map();
    for (const d of sorted) {
      const label = platformLabel(d.kind);
      if (!byKind.has(label)) byKind.set(label, { id: `platform-${d.kind}`, label, devices: [] });
      byKind.get(label).devices.push(d);
    }
    groups = [...byKind.values()];
  } else {
    // Operating System (default): always group strictly by iOS version (newest-first)
    // without moving Booted simulators into a separate RUNNING group, preventing layout shift on stop/boot.
    sorted = list.sort(cmpOsDesc);
    const byVersion = new Map();
    for (const d of sorted) {
      const ver = d.iosVersion || "Unknown";
      if (!byVersion.has(ver)) byVersion.set(ver, { id: `ios-${ver}`, label: `iOS ${ver}`, devices: [] });
      byVersion.get(ver).devices.push(d);
    }
    groups = [...byVersion.values()];
  }

  if (!state.showGroups) {
    return [{ id: "flat", label: null, devices: sorted }];
  }
  return groups;
}

function renderSortMenu() {
  els.sortPickerMenu.innerHTML = "";

  SORT_MENU_SECTIONS.forEach((section, idx) => {
    if (idx > 0) {
      const div = document.createElement("div");
      div.className = "sort-divider";
      els.sortPickerMenu.appendChild(div);
    }
    for (const item of section) {
      const active = state.sortBy === item.id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "menuitemradio";
      btn.setAttribute("aria-checked", String(active));
      btn.className = `sort-option${active ? " active" : ""}`;

      const checkWrap = document.createElement("span");
      checkWrap.innerHTML = SORT_CHECK_SVG;
      const label = document.createElement("span");
      label.textContent = item.label;

      btn.append(checkWrap.firstElementChild, label);
      btn.addEventListener("click", () => {
        state.sortBy = item.id;
        writePref("ios-sim-sort", item.id);
        pushSharedState({ sortBy: item.id });
        renderSortMenu();
        renderDevicePicker();
        renderDeviceListRows();
        closeAllPickers();
      });
      els.sortPickerMenu.appendChild(btn);
    }
  });

  const divider = document.createElement("div");
  divider.className = "sort-divider";
  els.sortPickerMenu.appendChild(divider);

  const groupToggle = document.createElement("button");
  groupToggle.type = "button";
  groupToggle.role = "menuitemcheckbox";
  groupToggle.setAttribute("aria-checked", String(state.showGroups));
  groupToggle.className = `sort-option${state.showGroups ? " active" : ""}`;

  const checkWrap = document.createElement("span");
  checkWrap.innerHTML = SORT_CHECK_SVG;
  const label = document.createElement("span");
  label.textContent = "Show Groups";

  groupToggle.append(checkWrap.firstElementChild, label);
  groupToggle.addEventListener("click", () => {
    state.showGroups = !state.showGroups;
    writePref("ios-sim-show-groups", state.showGroups);
    pushSharedState({ showGroups: state.showGroups });
    renderSortMenu();
    renderDevicePicker();
    renderDeviceListRows();
  });
  els.sortPickerMenu.appendChild(groupToggle);
}

function togglePicker(btn, menu) {
  const isOpen = !menu.classList.contains("hidden");
  closeAllPickers();
  if (!isOpen && !btn.disabled) {
    menu.classList.remove("hidden");
    btn.setAttribute("aria-expanded", "true");
  }
}

document.addEventListener(
  "pointerdown",
  (e) => {
    if (!e.target.closest(".picker")) {
      closeAllPickers();
    }
    if (!e.target.closest("#recordingPreview")) {
      closeRecordingMenu();
    }
  },
  { signal: lifecycleSignal }
);

document.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape") {
      if (state.settingsOpen) {
        closeSettingsModal();
        return;
      }
      closeAllPickers();
      closeRecordingMenu();
      hideInfoPopover();
    }
  },
  { signal: lifecycleSignal }
);

function isDeviceBusy(udid) {
  return Boolean(udid && state.busyDevices.has(udid));
}

function getDeviceAction(udid) {
  return udid ? state.busyDevices.get(udid) || null : null;
}

function syncBusyChrome() {
  els.refreshBtn.disabled = state.refreshing;
  els.devicePickerBtn.disabled = state.devices.length === 0;
  renderTabStrip();
  if (!state.initialLoading) {
    renderDeviceListRows();
  }
}

function setDeviceBusy(udid, action) {
  if (action) state.busyDevices.set(udid, action);
  else state.busyDevices.delete(udid);
  syncBusyChrome();
}

function setRefreshing(isRefreshing) {
  state.refreshing = isRefreshing;
  syncBusyChrome();
}

function renderTabStrip() {
  const isDevicesActive = state.activeTab === "devices";
  els.devicesTabBtn.classList.toggle("active", isDevicesActive);
  els.devicesTabBtn.setAttribute("aria-selected", String(isDevicesActive));

  els.simTabsContainer.innerHTML = "";

  for (const udid of state.openTabs) {
    const dev = state.devices.find((d) => d.udid === udid);
    if (!dev) continue;

    const isActive = state.activeTab === udid;
    const action = getDeviceAction(udid);
    const isTransitioning = state.bootTransitionUdids.has(udid);
    const isBooted = dev.state === "Booted" && action !== "stopping";
    const displayName = dev.displayName || dev.name;

    const tab = document.createElement("div");
    tab.role = "tab";
    tab.tabIndex = 0;
    tab.setAttribute("aria-selected", String(isActive));
    tab.className = `sim-tab sim-tab-with-close${isActive ? " active" : ""}`;
    tab.title = `${displayName} · ${dev.runtime} (${action || (isTransitioning ? "booting" : dev.state)})`;

    const dot = document.createElement("span");
    dot.className = `status-dot${isBooted ? " booted" : ""}${action || isTransitioning ? " busy" : ""}`;

    const label = document.createElement("span");
    label.className = "sim-tab-label";
    label.textContent = displayName;

    tab.append(dot, label);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "sim-tab-close";
    closeBtn.textContent = "×";
    closeBtn.title = `Close ${displayName} tab`;
    closeBtn.setAttribute("aria-label", `Close ${displayName} tab`);
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeSimTab(udid);
    });

    tab.appendChild(closeBtn);

    tab.addEventListener("click", () => {
      openSimTab(udid, { autoBoot: false });
    });
    tab.addEventListener("auxclick", (e) => {
      if (e.button === 1) {
        e.preventDefault();
        closeSimTab(udid);
      }
    });
    tab.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openSimTab(udid, { autoBoot: false });
      }
    });

    els.simTabsContainer.appendChild(tab);
  }
}

function renderDevicePicker() {
  const activeUdid = getActiveUdid();
  els.devicePickerMenu.innerHTML = "";
  const groups = buildSortedGroups();

  for (const group of groups) {
    const groupEl = document.createElement("div");
    groupEl.className = "picker-group";

    if (group.label) {
      const header = document.createElement("div");
      header.className = "picker-group-label";
      header.textContent = group.label;
      groupEl.appendChild(header);
    }

    for (const d of group.devices) {
      const isSelected = d.udid === activeUdid;
      const isBooted = d.state === "Booted";
      const isOpenTab = state.openTabs.includes(d.udid);

      const opt = document.createElement("button");
      opt.type = "button";
      opt.role = "option";
      opt.setAttribute("aria-selected", String(isSelected));
      opt.className = `picker-option${isSelected ? " selected" : ""}`;

      const left = document.createElement("span");
      left.className = "picker-option-left";

      const dot = document.createElement("span");
      dot.className = `status-dot${isBooted ? " booted" : ""}`;

      const title = document.createElement("span");
      title.className = "picker-option-title";
      title.textContent = d.displayName || d.name;

      left.append(dot, title);

      const sub = document.createElement("span");
      sub.className = "picker-option-sub";
      sub.textContent = isOpenTab ? `${d.runtime} · Open` : d.runtime;

      const checkWrap = document.createElement("span");
      checkWrap.innerHTML = CHECK_SVG;

      opt.append(left, sub, checkWrap.firstElementChild);
      opt.addEventListener("click", () => {
        openSimTab(d.udid, { autoBoot: !isBooted });
      });

      groupEl.appendChild(opt);
    }

    els.devicePickerMenu.appendChild(groupEl);
  }
}

function renderStreamSettingsUi() {
  if (!els.streamSetFps) return;
  syncSegmented(els.streamSetFps, state.fps);
}

function renderDevices() {
  const validUdids = new Set(state.devices.map((d) => d.udid));
  state.openTabs = state.openTabs.filter((u) => validUdids.has(u));

  // On initial load with no saved tabs, auto-open booted simulators like Device Hub
  if (!state.hasHydratedTabs) {
    state.hasHydratedTabs = true;
    const booted = state.devices.filter((d) => d.state === "Booted");
    if (booted.length > 0) {
      state.openTabs = booted.map((d) => d.udid);
      state.activeTab = booted[0].udid;
    } else {
      state.activeTab = "devices";
    }
    persistTabs();
  } else if (state.activeTab !== "devices" && !state.openTabs.includes(state.activeTab)) {
    state.activeTab = state.openTabs[0] || "devices";
    persistTabs();
  }

  els.devicePickerBtn.disabled = state.devices.length === 0;
  renderTabStrip();
  renderDevicePicker();
  renderDeviceListRows();
  updateViewForActiveTab();
}

const deviceGroupNodes = new Map(); // groupId -> HTMLElement
const deviceRowNodes = new Map(); // udid -> { row, dot, nameEl, runtimeSpan, pill, actions, mode, openBtn, stopBtn, bootBtn }

function getOrCreateGroupHeader(group) {
  let header = deviceGroupNodes.get(group.id);
  if (!header) {
    header = document.createElement("div");
    header.className = "device-group-header";
    header.dataset.groupId = group.id;
    deviceGroupNodes.set(group.id, header);
  }
  if (header.textContent !== group.label) {
    header.textContent = group.label;
  }
  return header;
}

function getOrCreateDeviceRow(udid) {
  let entry = deviceRowNodes.get(udid);
  if (entry) return entry;

  const row = document.createElement("div");
  row.className = "device-row";
  row.dataset.udid = udid;

  const info = document.createElement("div");
  info.className = "device-row-info";

  const dot = document.createElement("span");
  dot.className = "status-dot";

  const text = document.createElement("div");
  text.className = "device-row-text";

  const nameEl = document.createElement("div");
  nameEl.className = "device-row-name";

  const metaEl = document.createElement("div");
  metaEl.className = "device-row-meta";

  const runtimeSpan = document.createElement("span");
  const pill = document.createElement("span");
  pill.className = "state-pill";

  metaEl.append(runtimeSpan, pill);
  text.append(nameEl, metaEl);
  info.append(dot, text);

  const actions = document.createElement("div");
  actions.className = "device-row-actions";

  // Pre-create action buttons once per card so stopping/booting updates in-place with zero DOM churn
  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "btn btn-primary";
  openBtn.addEventListener("click", () => {
    openSimTab(udid, { autoBoot: false });
  });

  const stopBtn = document.createElement("button");
  stopBtn.type = "button";
  stopBtn.className = "btn btn-danger";
  stopBtn.addEventListener("click", () => {
    const cur = state.devices.find((x) => x.udid === udid);
    if (cur) shutdownDevice(cur);
  });

  const bootBtn = document.createElement("button");
  bootBtn.type = "button";
  bootBtn.className = "btn btn-primary";
  bootBtn.addEventListener("click", () => {
    openSimTab(udid, { autoBoot: true });
  });

  row.append(info, actions);

  entry = { row, dot, nameEl, runtimeSpan, pill, actions, mode: null, openBtn, stopBtn, bootBtn };
  deviceRowNodes.set(udid, entry);
  return entry;
}

function updateDeviceRowInPlace(entry, d) {
  const isBooted = d.state === "Booted";
  const rawAction = getDeviceAction(d.udid);
  const rowAction =
    rawAction ||
    d.transition ||
    (isBooted && state.stopTransitionUdids.has(d.udid) ? "stopping" : null);
  const rowBusy = Boolean(rowAction);
  const showBootedBorder = isBooted && rowAction !== "stopping";

  entry.row.classList.toggle("booted", showBootedBorder);
  entry.dot.classList.toggle("booted", showBootedBorder);
  entry.dot.classList.toggle("busy", rowBusy);

  const displayName = d.displayName || d.name;
  if (entry.nameEl.textContent !== displayName) entry.nameEl.textContent = displayName;
  if (entry.runtimeSpan.textContent !== d.runtime) entry.runtimeSpan.textContent = d.runtime;

  entry.pill.classList.toggle("booted", showBootedBorder);
  const pillText = rowAction === "stopping" ? "Stopping…" : rowAction === "booting" ? "Booting…" : d.state;
  if (entry.pill.textContent !== pillText) entry.pill.textContent = pillText;

  const targetMode = isBooted ? "booted" : "shutdown";
  if (entry.mode !== targetMode) {
    entry.mode = targetMode;
    entry.actions.replaceChildren(
      ...(targetMode === "booted" ? [entry.openBtn, entry.stopBtn] : [entry.bootBtn])
    );
  }

  if (targetMode === "booted") {
    const openLabel = state.openTabs.includes(d.udid) ? "Focus" : "Open";
    if (entry.openBtn.textContent !== openLabel) entry.openBtn.textContent = openLabel;
    entry.openBtn.disabled = rowBusy;

    const stopLabel = rowAction === "stopping" ? "Stopping…" : "Stop";
    if (entry.stopBtn.textContent !== stopLabel) entry.stopBtn.textContent = stopLabel;
    entry.stopBtn.disabled = rowBusy;
  } else {
    const bootLabel = rowAction === "booting" ? "Booting…" : "Boot & Open";
    if (entry.bootBtn.textContent !== bootLabel) entry.bootBtn.textContent = bootLabel;
    entry.bootBtn.disabled = rowBusy;
  }
}

function renderDeviceListRows() {
  if (state.initialLoading) return;
  const container = els.deviceListRows;
  container.removeAttribute("aria-busy");

  const bootedCount = state.devices.filter((d) => d.state === "Booted").length;
  const subtitle =
    bootedCount > 0
      ? `${bootedCount} running · ${state.devices.length} available`
      : `${state.devices.length} available · none running`;
  if (els.deviceListSubtitle.textContent !== subtitle) {
    els.deviceListSubtitle.textContent = subtitle;
  }

  const groups = buildSortedGroups();
  const desiredNodes = [];
  const activeGroupIds = new Set();
  const activeUdids = new Set();

  for (const group of groups) {
    if (group.label) {
      activeGroupIds.add(group.id);
      desiredNodes.push(getOrCreateGroupHeader(group));
    }
    for (const d of group.devices) {
      activeUdids.add(d.udid);
      const entry = getOrCreateDeviceRow(d.udid);
      updateDeviceRowInPlace(entry, d);
      desiredNodes.push(entry.row);
    }
  }

  // Reconcile container children in-place without ever removing/re-adding unchanged cards
  const desiredSet = new Set(desiredNodes);
  for (const child of [...container.children]) {
    if (!desiredSet.has(child)) {
      child.remove();
    }
  }
  for (let i = 0; i < desiredNodes.length; i++) {
    const target = desiredNodes[i];
    if (container.children[i] !== target) {
      container.insertBefore(target, container.children[i] || null);
    }
  }

  // Prune cached DOM nodes for deleted simulators/groups to prevent leaks
  for (const gid of [...deviceGroupNodes.keys()]) {
    if (!activeGroupIds.has(gid)) deviceGroupNodes.delete(gid);
  }
  for (const udid of [...deviceRowNodes.keys()]) {
    if (!activeUdids.has(udid)) deviceRowNodes.delete(udid);
  }
}

const BLANK_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const chromeCache = new Map();
let activeChromeDeviceType = null;

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function loadChromeAssets(deviceTypeId) {
  if (!deviceTypeId) return Promise.resolve(null);
  const existing = chromeCache.get(deviceTypeId);
  if (existing) {
    return existing instanceof Promise ? existing : Promise.resolve(existing);
  }
  const promise = (async () => {
    try {
      const meta = await api(`/api/chrome/meta?deviceType=${encodeURIComponent(deviceTypeId)}`);
      const [frameImg, maskImg] = await Promise.all([
        loadImageElement(meta.frameUrl),
        meta.hasMask ? loadImageElement(meta.maskUrl) : Promise.resolve(null),
      ]);
      const assets = { meta, frameImg, maskImg };
      chromeCache.set(deviceTypeId, assets);
      return assets;
    } catch {
      chromeCache.delete(deviceTypeId);
      return null;
    }
  })();
  chromeCache.set(deviceTypeId, promise);
  return promise;
}

function applyNativeChrome(assets) {
  const { meta } = assets;
  const sr = meta.screenRect;
  els.deviceWrapper.dataset.chromeMode = "native";
  els.bezelChassis.style.setProperty("--chrome-aspect", `${meta.totalWidth} / ${meta.totalHeight}`);
  els.bezelChassis.style.setProperty("--chrome-ratio", String(meta.totalWidth / meta.totalHeight));
  els.bezelScreen.style.setProperty("--screen-left", `${sr.leftPct}%`);
  els.bezelScreen.style.setProperty("--screen-top", `${sr.topPct}%`);
  els.bezelScreen.style.setProperty("--screen-w", `${sr.widthPct}%`);
  els.bezelScreen.style.setProperty("--screen-h", `${sr.heightPct}%`);
  els.bezelScreen.style.setProperty("--screen-mask", meta.hasMask ? `url("${meta.maskUrl}")` : "none");
  if (els.chromeFrameImg.getAttribute("src") !== meta.frameUrl) {
    els.chromeFrameImg.src = meta.frameUrl;
  }

  // Render interactive hardware button hitboxes from Apple's exact chrome.json coordinates
  els.chromeInputsLayer.innerHTML = "";
  for (const inp of meta.inputs || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `chrome-hw-hit${inp.name === "home" ? " is-home" : ""}`;
    btn.style.left = `${inp.leftPct}%`;
    btn.style.top = `${inp.topPct}%`;
    btn.style.width = `${inp.widthPct}%`;
    btn.style.height = `${inp.heightPct}%`;
    btn.title = inp.title || inp.name;
    btn.setAttribute("aria-label", inp.title || inp.name);
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!isMirroring()) return;
      const dev = getSelectedDevice();
      const mapped = inp.action === "volume-up" ? "vol-up" : inp.action === "volume-down" ? "vol-down" : inp.action;
      try {
        await api("/api/input/button", {
          method: "POST",
          body: { udid: dev.udid, button: mapped },
        });
      } catch (err) {
        showToast(err.message, true);
      }
    });
    els.chromeInputsLayer.appendChild(btn);
  }
}

const STREAM_CLIENT_ID = `pane-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const streamCtx = els.streamImg.getContext("2d", { alpha: false, desynchronized: true });
let streamAbortController = null;
let activeStreamReader = null;
let tabMetaAbort = null;
let streamRetryTimer = null;
let streamDecoding = false;
let streamPendingJpeg = null;

function clearStreamWatchers() {
  if (streamRetryTimer) {
    clearTimeout(streamRetryTimer);
    streamRetryTimer = null;
  }
}

function notifyServerStreamStop(useBeacon = false) {
  const url = `/api/stream/stop?cid=${encodeURIComponent(STREAM_CLIENT_ID)}`;
  if (useBeacon && navigator.sendBeacon) {
    try {
      navigator.sendBeacon(url);
      return;
    } catch {}
  }
  hostFetch(url, { method: "POST", cache: "no-store" }).catch(() => {});
}

function stopStream({ notifyServer = true } = {}) {
  clearStreamWatchers();
  state.streamingKey = null;
  state.streamConnected = false;
  state.streamNonce += 1;
  streamPendingJpeg = null;
  if (activeStreamReader) {
    const r = activeStreamReader;
    activeStreamReader = null;
    try { r.cancel().catch(() => {}); } catch {}
  }
  if (streamAbortController) {
    try {
      streamAbortController.abort();
    } catch {}
    streamAbortController = null;
  }
  if (tabMetaAbort) {
    try { tabMetaAbort.abort(); } catch {}
    tabMetaAbort = null;
  }
  if (notifyServer) {
    notifyServerStreamStop(false);
  }
  els.streamLoading.classList.add("hidden");
}

function renderStreamFrame(jpegBytes, nonce) {
  if (state.streamNonce !== nonce) return;
  if (streamDecoding) {
    // Always keep only the latest frame so latency never builds up
    streamPendingJpeg = jpegBytes;
    return;
  }
  streamDecoding = true;
  const blob = new Blob([jpegBytes], { type: "image/jpeg" });
  createImageBitmap(blob)
    .then((bitmap) => {
      if (state.streamNonce !== nonce) {
        bitmap.close();
        return;
      }
      if (els.streamImg.width !== bitmap.width || els.streamImg.height !== bitmap.height) {
        els.streamImg.width = bitmap.width;
        els.streamImg.height = bitmap.height;
      }
      streamCtx.drawImage(bitmap, 0, 0);
      bitmap.close();
      els.streamLoading.classList.add("hidden");
      if (!state.streamConnected) {
        state.streamConnected = true;
        syncToolbarControls();
      }
    })
    .catch(() => {})
    .finally(() => {
      streamDecoding = false;
      if (streamPendingJpeg && state.streamNonce === nonce) {
        const next = streamPendingJpeg;
        streamPendingJpeg = null;
        renderStreamFrame(next, nonce);
      }
    });
}

async function pumpBinaryStream(url, nonce, controller) {
  try {
    const res = await hostFetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok || !res.body) {
      throw new Error(`Stream HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    activeStreamReader = reader;
    let buf = new Uint8Array(0);

    while (state.streamNonce === nonce && !controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (buf.byteLength === 0) {
        buf = value;
      } else {
        const merged = new Uint8Array(buf.byteLength + value.byteLength);
        merged.set(buf, 0);
        merged.set(value, buf.byteLength);
        buf = merged;
      }

      let offset = 0;
      let latestFrame = null;
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      while (buf.byteLength - offset >= 4) {
        const frameLen = view.getUint32(offset, false);
        if (frameLen === 0 || frameLen > 20 * 1024 * 1024) {
          offset = buf.byteLength;
          break;
        }
        if (buf.byteLength - offset < 4 + frameLen) break;
        latestFrame = buf.slice(offset + 4, offset + 4 + frameLen);
        offset += 4 + frameLen;
      }

      if (offset > 0) {
        buf = offset >= buf.byteLength ? new Uint8Array(0) : buf.slice(offset);
      }
      if (latestFrame) {
        renderStreamFrame(latestFrame, nonce);
      }
    }
    if (activeStreamReader === reader) {
      activeStreamReader = null;
    }
    try {
      reader.releaseLock();
    } catch {}
  } catch (err) {
    if (controller.signal.aborted || state.streamNonce !== nonce) return;
    // Brief single reconnect after transient drop (never stacks sockets because server closes prior cid)
    streamRetryTimer = setTimeout(() => {
      if (state.streamNonce === nonce && isMirroring() && !isDeviceBusy(getActiveUdid())) {
        startStream(true);
      }
    }, 900);
  }
}

function applyBezelProfile(dev) {
  const bezel = dev?.bezel || { style: "dynamic-island", finish: "midnight", hasCameraControl: false };
  els.deviceWrapper.dataset.bezel = bezel.style || "dynamic-island";
  els.deviceWrapper.dataset.finish = bezel.finish || "midnight";
  els.deviceWrapper.dataset.cameraControl = bezel.hasCameraControl ? "true" : "false";

  const dtId = dev?.deviceTypeIdentifier || null;
  activeChromeDeviceType = dtId;
  if (!dtId) {
    els.deviceWrapper.dataset.chromeMode = "css";
    return;
  }

  const cached = chromeCache.get(dtId);
  if (cached && !(cached instanceof Promise)) {
    applyNativeChrome(cached);
    return;
  }

  // Load official Apple chrome asynchronously (cached after first ~40ms render)
  loadChromeAssets(dtId).then((assets) => {
    if (assets && activeChromeDeviceType === dtId) {
      applyNativeChrome(assets);
    }
  });
}

function startStream(force = false) {
  const dev = getSelectedDevice();
  if (!dev || dev.state !== "Booted" || state.activeTab === "devices" || getDeviceAction(dev.udid) === "stopping") {
    stopStream();
    return;
  }
  const key = `${dev.udid}:${state.fps}`;
  if (!force && state.streamingKey === key && streamAbortController) {
    return;
  }
  // Abort previous stream client-side (server also immediately closes prior cid socket on new request)
  const prevUdid = state.streamingKey ? state.streamingKey.split(":")[0] : null;
  stopStream({ notifyServer: false });
  if (prevUdid !== dev.udid) {
    // Clear previous simulator's pixels immediately so a stale frame never flashes inside the new bezel
    els.streamImg.width = 0;
    els.streamImg.height = 0;
  }
  state.streamingKey = key;
  applyBezelProfile(dev);
  els.streamLoadingLabel.textContent = `Connecting to ${dev.displayName || dev.name}…`;
  els.streamLoading.classList.remove("hidden");

  const nonce = state.streamNonce;
  const controller = new AbortController();
  streamAbortController = controller;
  tabMetaAbort = new AbortController();
  const url = `/api/stream?udid=${encodeURIComponent(dev.udid)}&cid=${encodeURIComponent(STREAM_CLIENT_ID)}&format=raw&fps=${state.fps}&quality=84&scale=0.68&n=${nonce}`;
  pumpBinaryStream(url, nonce, controller);
  refreshDisplayMetrics(dev.udid, tabMetaAbort.signal);
  refreshAppearance(dev.udid, tabMetaAbort.signal);
  syncRecordingStatusFromServer(dev.udid, tabMetaAbort.signal);
}

let unloaded = false;
function cleanupAllResources() {
  if (unloaded) return;
  unloaded = true;
  cancelActivePointer();
  stopStream({ notifyServer: false });
  notifyServerStreamStop(true);
  // Release local preview decoder memory WITHOUT dismissing the shared preview for other chats
  closeRecordingPreview({ dismissOnServer: false });
  if (jobPollTimer) { clearInterval(jobPollTimer); jobPollTimer = null; }
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  if (touchClearTimer) { clearTimeout(touchClearTimer); touchClearTimer = null; }
  if (wheelResetTimer) { clearTimeout(wheelResetTimer); wheelResetTimer = null; }
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (themeHideTimer) { clearTimeout(themeHideTimer); themeHideTimer = null; }
  if (urlHideTimer) { clearTimeout(urlHideTimer); urlHideTimer = null; }
  if (kbHideTimer) { clearTimeout(kbHideTimer); kbHideTimer = null; }
  if (infoPopoverHideTimer) { clearTimeout(infoPopoverHideTimer); infoPopoverHideTimer = null; }
  if (recordTickTimer) { clearInterval(recordTickTimer); recordTickTimer = null; }
  try { annotator.destroy(); } catch {}
  try { appLifecycleAbort.abort(); } catch {}
  deviceGroupNodes.clear();
  deviceRowNodes.clear();
  state.bootTransitionUdids.clear();
  state.stopTransitionUdids.clear();
}

window.addEventListener("pagehide", cleanupAllResources, { once: true });
window.addEventListener("beforeunload", cleanupAllResources, { once: true });

async function refreshDisplayMetrics(udid, signal) {
  try {
    const data = await api(`/api/displays?udid=${encodeURIComponent(udid)}`, { signal });
    if (getActiveUdid() === udid && data.activeScreen) {
      state.activeScreen = data.activeScreen;
      const w = data.activeScreen.width;
      const h = data.activeScreen.height;
      if (w > 0 && h > 0 && els.bezelScreen) {
        els.bezelScreen.style.setProperty("--screen-aspect", `${w} / ${h}`);
      }
    }
  } catch {
    // Will retry on next interaction if still booting
  }
}

function syncToolbarControls() {
  const isDevicesTab = state.activeTab === "devices";
  const dev = getSelectedDevice();
  const action = getDeviceAction(dev?.udid);
  const isBooted = Boolean(dev && dev.state === "Booted" && action !== "stopping");
  const isBooting = action === "booting";
  const isBootTransition = Boolean(dev && !isBooted && state.bootTransitionUdids.has(dev.udid));
  const showDeviceStage = !isDevicesTab && Boolean(dev) && (isBooted || isBooting || isBootTransition);
  const interactive = !isDevicesTab && isBooted && state.streamConnected;

  // Keep footer dock visible on the simulator stage while booting/connecting (disabled with low opacity & pointer-events: none)
  els.liveToolbar.classList.toggle("hidden", !showDeviceStage);
  els.liveToolbar.classList.toggle("is-disabled", !interactive);
  els.liveToolbar.setAttribute("aria-disabled", String(!interactive));

  for (const btn of els.liveToolbar.querySelectorAll("button")) {
    btn.disabled = !interactive;
  }
  syncRecordButtonUi();
  syncKeyboardUi();
  if (!interactive) {
    closeToolbarPopovers();
  }
}

function updateViewForActiveTab() {
  const isDevicesTab = state.activeTab === "devices";
  const dev = getSelectedDevice();
  const action = getDeviceAction(dev?.udid);
  const isBooted = Boolean(dev && dev.state === "Booted" && action !== "stopping");
  const isBooting = action === "booting";
  const isBootTransition = Boolean(dev && !isBooted && state.bootTransitionUdids.has(dev.udid));
  const anyDevices = state.devices.length > 0;
  const live = !isDevicesTab && isBooted;

  if (live) {
    els.emptyState.classList.add("hidden");
    els.deviceListPanel.classList.add("hidden");
    els.deviceWrapper.classList.remove("hidden");
    startStream();
  } else if (!isDevicesTab && dev && (isBooting || isBootTransition)) {
    // Keep the simulator tab open with its hardware bezel + smooth Booting/Connecting spinner (zero Devices list flash)
    stopStream();
    els.streamImg.width = 0;
    els.streamImg.height = 0;
    applyBezelProfile(dev);
    els.emptyState.classList.add("hidden");
    els.deviceListPanel.classList.add("hidden");
    els.deviceWrapper.classList.remove("hidden");
    els.streamLoadingLabel.textContent = isBootTransition
      ? `Connecting to ${dev.displayName || dev.name}…`
      : `Booting ${dev.displayName || dev.name}…`;
    els.streamLoading.classList.remove("hidden");
  } else {
    stopStream();
    els.deviceWrapper.classList.add("hidden");
    if (anyDevices) {
      els.emptyState.classList.add("hidden");
      els.deviceListPanel.classList.remove("hidden");
    } else {
      els.deviceListPanel.classList.add("hidden");
      els.emptyState.classList.remove("hidden");
      els.emptyTitle.textContent = "No iOS Simulators Found";
      els.emptyDesc.textContent = "Install an iOS Simulator runtime in Xcode, then click Refresh.";
    }
  }

  syncToolbarControls();
}

async function loadSimulators(silent = false) {
  if (!silent) setRefreshing(true);
  const wasInitial = state.initialLoading;
  try {
    const data = await api("/api/simulators");
    state.initialLoading = false;
    const incoming = data.devices || [];

    // On silent background syncs (boot/stop/focus/health), NEVER remove or add simulator cards:
    // only patch status fields in-place. Full list membership changes ONLY on initial load or explicit Refresh.
    if (silent && !wasInitial && state.devices.length > 0) {
      const incomingByUdid = new Map(incoming.map((d) => [d.udid, d]));
      state.devices = state.devices.map((existing) => {
        const fresh = incomingByUdid.get(existing.udid);
        if (!fresh) return existing;
        return {
          ...existing,
          state: fresh.state,
          rawState: fresh.rawState,
          transition: fresh.transition || null,
          booted: fresh.booted,
          lastUsedAt: fresh.lastUsedAt ?? existing.lastUsedAt,
        };
      });
    } else {
      state.devices = incoming;
      state.groups = data.groups || [];
    }

    state.bootTransitionUdids.clear();
    state.stopTransitionUdids.clear();
    if (data.state) {
      applyServerState(data.state, { isInitial: wasInitial, skipRender: true });
    }
    if (!data.axeAvailable) {
      showToast("AXe CLI not found. Run: brew install cameroncooke/axe/axe", true, 6000);
    }
    renderSortMenu();
    renderStreamSettingsUi();
    renderRecordSettingsUi();
    renderDevices();
  } catch (err) {
    state.initialLoading = false;
    state.bootTransitionUdids.clear();
    state.stopTransitionUdids.clear();
    renderDevices();
    showToast(err.message, true, 5000);
    reportClientError(`loadSimulators failed: ${err.message}`);
  } finally {
    if (!silent) setRefreshing(false);
  }
}

async function bootDevice(dev) {
  if (!dev || isDeviceBusy(dev.udid)) return;
  const label = dev.displayName || dev.name;
  if (!state.openTabs.includes(dev.udid)) {
    state.openTabs.push(dev.udid);
  }
  state.activeTab = dev.udid;
  setDeviceBusy(dev.udid, "booting");
  updateViewForActiveTab();
  showToast(`Booting ${label}…`, false, 4000);
  state.pendingStatePushCount += 1;
  try {
    const res = await api("/api/boot", {
      method: "POST",
      body: { udid: dev.udid, deviceName: label, openTab: true, activate: true },
      timeoutMs: 12000,
    });
    state.pendingStatePushCount = Math.max(0, state.pendingStatePushCount - 1);
    if (res?.state) {
      applyServerState(res.state, { isInitial: false });
    } else {
      ensureJobPoller();
    }
  } catch (err) {
    state.pendingStatePushCount = Math.max(0, state.pendingStatePushCount - 1);
    setDeviceBusy(dev.udid, null);
    updateViewForActiveTab();
    showToast(err.message, true);
    loadSimulators(true);
  }
}

async function shutdownDevice(dev) {
  if (!dev || isDeviceBusy(dev.udid)) return;
  const label = dev.displayName || dev.name;
  setDeviceBusy(dev.udid, "stopping");
  // Close its tab locally right away (server also closes it atomically) so user can stop another simulator immediately
  const idx = state.openTabs.indexOf(dev.udid);
  if (idx !== -1) {
    state.openTabs.splice(idx, 1);
    if (state.activeTab === dev.udid) {
      stopStream();
      state.activeTab = state.openTabs.length > 0 ? state.openTabs[Math.min(idx, state.openTabs.length - 1)] : "devices";
      state.activeScreen = null;
    }
    renderTabStrip();
    renderDevicePicker();
    updateViewForActiveTab();
  }
  if (state.recordings.has(dev.udid)) {
    state.recordings.delete(dev.udid);
    syncRecordButtonUi();
  }
  state.pendingStatePushCount += 1;
  try {
    const res = await api("/api/shutdown", {
      method: "POST",
      body: { udid: dev.udid, deviceName: label },
      timeoutMs: 12000,
    });
    state.pendingStatePushCount = Math.max(0, state.pendingStatePushCount - 1);
    if (res?.state) {
      applyServerState(res.state, { isInitial: false });
    } else {
      ensureJobPoller();
    }
  } catch (err) {
    state.pendingStatePushCount = Math.max(0, state.pendingStatePushCount - 1);
    setDeviceBusy(dev.udid, null);
    showToast(err.message, true);
    loadSimulators(true);
  }
}

// Coordinate mapping from rendered <img> rect to iOS logical points
function clientToSimPoint(clientX, clientY) {
  const rect = els.streamImg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const ry = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const screenW = state.activeScreen?.width || 393;
  const screenH = state.activeScreen?.height || 852;
  return {
    x: rx * screenW,
    y: ry * screenH,
    rx,
    ry,
  };
}

function drawTouchFeedback(points, secondPoint = null) {
  const canvas = els.touchOverlay;
  const rect = els.streamImg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  if (!points || points.length === 0) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  const first = points[0];
  const last = points[points.length - 1];

  const drawFingerRing = (pt) => {
    const cx = pt.rx * rect.width;
    const cy = pt.ry * rect.height;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 1.75;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10, 132, 255, 0.9)";
    ctx.fill();
  };

  if (secondPoint) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(last.rx * rect.width, last.ry * rect.height);
    ctx.lineTo(secondPoint.rx * rect.width, secondPoint.ry * rect.height);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    drawFingerRing(last);
    drawFingerRing(secondPoint);
  } else {
    if (points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(first.rx * rect.width, first.ry * rect.height);
      ctx.lineTo(last.rx * rect.width, last.ry * rect.height);
      ctx.strokeStyle = "rgba(10, 132, 255, 0.75)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    drawFingerRing(last);
  }
  ctx.restore();
}

let touchClearTimer = null;
function flashTouchClear() {
  if (touchClearTimer) clearTimeout(touchClearTimer);
  touchClearTimer = setTimeout(() => {
    touchClearTimer = null;
    if (!state.pointer) drawTouchFeedback([]);
  }, 160);
}

// Strictly ordered real-time touch queue (prevents out-of-order HTTP move arriving after up)
let touchStrokeCounter = 0;
let touchSeqCounter = 0;
const touchQueue = [];
let touchFlushing = false;

function enqueueNativeTouch(udid, phase, rx, ry, strokeId, secondPt = null) {
  const seq = ++touchSeqCounter;
  const rx2 = secondPt ? secondPt.rx : undefined;
  const ry2 = secondPt ? secondPt.ry : undefined;
  if (phase === "move") {
    // Coalesce pending move for the same stroke so moves never lag behind pointerup
    for (let i = touchQueue.length - 1; i >= 0; i--) {
      if (touchQueue[i].strokeId === strokeId && touchQueue[i].phase === "move") {
        touchQueue[i].rx = rx;
        touchQueue[i].ry = ry;
        touchQueue[i].rx2 = rx2;
        touchQueue[i].ry2 = ry2;
        touchQueue[i].seq = seq;
        return;
      }
    }
  } else if (phase === "up") {
    // Drop any queued moves for this stroke so release is immediate and final
    for (let i = touchQueue.length - 1; i >= 0; i--) {
      if (touchQueue[i].strokeId === strokeId && touchQueue[i].phase === "move") {
        touchQueue.splice(i, 1);
      }
    }
  }
  const payload = { udid, phase, rx, ry, strokeId, seq };
  if (rx2 !== undefined && ry2 !== undefined) {
    payload.rx2 = rx2;
    payload.ry2 = ry2;
  }
  touchQueue.push(payload);
  flushTouchQueue();
}

async function flushTouchQueue() {
  if (touchFlushing) return;
  touchFlushing = true;
  try {
    while (touchQueue.length > 0) {
      const item = touchQueue.shift();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const r = await hostFetch("/api/input/touch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
          signal: ctrl.signal,
        });
        if (r.status === 501) state.nativeBridge = false;
      } catch {
        // Keep draining so a transient timeout/error never deadlocks or drops a trailing "up"
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    touchFlushing = false;
    if (touchQueue.length > 0) flushTouchQueue();
  }
}

els.streamImg.addEventListener("dragstart", (e) => e.preventDefault());

els.streamImg.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !isMirroring()) return;
  // If a prior gesture somehow remained open, cleanly end it first
  if (state.pointer) {
    cancelActivePointer();
  }
  const dev = getSelectedDevice();
  els.deviceWrapper.focus();
  const pt = clientToSimPoint(e.clientX, e.clientY);
  if (!pt) return;
  e.preventDefault();
  try {
    els.streamImg.setPointerCapture(e.pointerId);
  } catch {}
  const now = performance.now();
  const strokeId = ++touchStrokeCounter;
  const multiTouch = Boolean(e.altKey);
  const secondPt = multiTouch
    ? { rx: Math.max(0, Math.min(1, 1 - pt.rx)), ry: Math.max(0, Math.min(1, 1 - pt.ry)) }
    : null;
  state.pointer = {
    id: e.pointerId,
    strokeId,
    udid: dev.udid,
    start: pt,
    last: pt,
    multiTouch,
    lastSecond: secondPt,
    startedAt: now,
    lastMoveSentAt: now,
    startClientX: e.clientX,
    startClientY: e.clientY,
    usedNative: state.nativeBridge,
  };
  drawTouchFeedback([pt], secondPt);
  if (state.nativeBridge) {
    enqueueNativeTouch(dev.udid, "down", pt.rx, pt.ry, strokeId, secondPt);
  } else if (!state.activeScreen) {
    refreshDisplayMetrics(dev.udid);
  }
});

function handlePointerMove(e) {
  if (!state.pointer || state.pointer.id !== e.pointerId) return;
  // If the primary mouse button was released outside the pane/window, end gesture immediately
  if (e.pointerType === "mouse" && (e.buttons & 1) === 0) {
    finishPointer(e);
    return;
  }
  const pt = clientToSimPoint(e.clientX, e.clientY);
  if (!pt) return;
  state.pointer.last = pt;
  const secondPt =
    state.pointer.multiTouch || e.altKey
      ? { rx: Math.max(0, Math.min(1, 1 - pt.rx)), ry: Math.max(0, Math.min(1, 1 - pt.ry)) }
      : null;
  state.pointer.lastSecond = secondPt;
  drawTouchFeedback([pt], secondPt);

  if (state.pointer.usedNative) {
    const now = performance.now();
    if (now - state.pointer.lastMoveSentAt >= 8) {
      state.pointer.lastMoveSentAt = now;
      enqueueNativeTouch(state.pointer.udid, "move", pt.rx, pt.ry, state.pointer.strokeId, secondPt);
    }
  }
}

async function finishPointer(e) {
  if (!state.pointer) return;
  if (e && typeof e.pointerId === "number" && state.pointer.id !== e.pointerId) return;
  const p = state.pointer;
  state.pointer = null;
  try {
    if (els.streamImg.hasPointerCapture(p.id)) {
      els.streamImg.releasePointerCapture(p.id);
    }
  } catch {}
  flashTouchClear();

  const endPt = (e && typeof e.clientX === "number" ? clientToSimPoint(e.clientX, e.clientY) : null) || p.last;
  const endSecond = p.lastSecond
    ? { rx: Math.max(0, Math.min(1, 1 - endPt.rx)), ry: Math.max(0, Math.min(1, 1 - endPt.ry)) }
    : null;

  if (p.usedNative) {
    enqueueNativeTouch(p.udid, "up", endPt.rx, endPt.ry, p.strokeId, endSecond);
    return;
  }

  if (!isMirroring()) return;
  const dev = getSelectedDevice();

  const clientX = e && typeof e.clientX === "number" ? e.clientX : p.startClientX;
  const clientY = e && typeof e.clientY === "number" ? e.clientY : p.startClientY;
  const dx = clientX - p.startClientX;
  const dy = clientY - p.startClientY;
  const distPx = Math.hypot(dx, dy);
  const elapsedSec = (performance.now() - p.startedAt) / 1000;

  try {
    if (distPx < 8) {
      const hold = elapsedSec >= 0.45 ? Math.min(2.5, elapsedSec) : 0;
      await api("/api/input/tap", {
        method: "POST",
        body: { udid: dev.udid, x: endPt.x, y: endPt.y, rx: endPt.rx, ry: endPt.ry, hold },
      });
    } else {
      const duration = Math.max(0.1, Math.min(0.45, elapsedSec));
      await api("/api/input/swipe", {
        method: "POST",
        body: {
          udid: dev.udid,
          startX: p.start.x,
          startY: p.start.y,
          endX: endPt.x,
          endY: endPt.y,
          startRx: p.start.rx,
          startRy: p.start.ry,
          endRx: endPt.rx,
          endRy: endPt.ry,
          duration,
        },
      });
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function cancelActivePointer() {
  if (!state.pointer) return;
  const p = state.pointer;
  state.pointer = null;
  try {
    if (els.streamImg.hasPointerCapture(p.id)) {
      els.streamImg.releasePointerCapture(p.id);
    }
  } catch {}
  if (p.usedNative) {
    enqueueNativeTouch(p.udid, "up", p.last.rx, p.last.ry, p.strokeId);
  }
  drawTouchFeedback([]);
}

window.addEventListener("pointermove", handlePointerMove, { capture: true, signal: lifecycleSignal });
window.addEventListener("pointerup", finishPointer, { capture: true, signal: lifecycleSignal });
window.addEventListener("pointercancel", cancelActivePointer, { capture: true, signal: lifecycleSignal });
window.addEventListener(
  "mouseup",
  (e) => {
    if (state.pointer && e.button === 0) finishPointer(e);
  },
  { capture: true, signal: lifecycleSignal }
);
els.streamImg.addEventListener("lostpointercapture", cancelActivePointer, { signal: lifecycleSignal });
window.addEventListener("blur", cancelActivePointer, { signal: lifecycleSignal });
document.addEventListener(
  "visibilitychange",
  () => {
    if (document.hidden) cancelActivePointer();
  },
  { signal: lifecycleSignal }
);

// Mouse wheel / trackpad -> fast native scroll swipe
let wheelBusy = false;
let wheelResetTimer = null;
els.streamImg.addEventListener(
  "wheel",
  async (e) => {
    if (!isMirroring()) return;
    const dev = getSelectedDevice();
    e.preventDefault();
    if (wheelBusy) return;
    const pt = clientToSimPoint(e.clientX, e.clientY);
    if (!pt) return;
    wheelBusy = true;
    try {
      const screenH = state.activeScreen?.height || 852;
      const screenW = state.activeScreen?.width || 393;
      const deltaY = Math.max(-240, Math.min(240, -e.deltaY * 1.6));
      const deltaX = Math.max(-180, Math.min(180, -e.deltaX * 1.6));
      const endX = Math.max(5, Math.min(screenW - 5, pt.x + deltaX));
      const endY = Math.max(5, Math.min(screenH - 5, pt.y + deltaY));
      await api("/api/input/swipe", {
        method: "POST",
        body: {
          udid: dev.udid,
          startX: pt.x,
          startY: pt.y,
          endX,
          endY,
          startRx: pt.rx,
          startRy: pt.ry,
          endRx: Math.max(0.02, Math.min(0.98, pt.rx + deltaX / screenW)),
          endRy: Math.max(0.02, Math.min(0.98, pt.ry + deltaY / screenH)),
          duration: 0.08,
        },
        timeoutMs: 3000,
      });
    } catch {
      // ignore transient wheel drops
    } finally {
      if (wheelResetTimer) clearTimeout(wheelResetTimer);
      wheelResetTimer = setTimeout(() => {
        wheelResetTimer = null;
        wheelBusy = false;
      }, 90);
    }
  },
  { passive: false, signal: lifecycleSignal }
);

// Always-on keyboard passthrough whenever mirroring a simulator (unless typing in an input or Annotate mode)
let typingQueue = Promise.resolve();
let bufferedChars = "";
let flushTimer = null;

function enqueueType(udid, ch) {
  bufferedChars += ch;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    const text = bufferedChars;
    bufferedChars = "";
    flushTimer = null;
    if (!text) return;
    typingQueue = typingQueue.then(() =>
      api("/api/input/type", { method: "POST", body: { udid, text } }).catch((err) => showToast(err.message, true))
    );
  }, 60);
}

window.addEventListener(
  "keydown",
  async (e) => {
    if (!isMirroring() || annotator.isOpen || state.settingsOpen) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;

    const dev = getSelectedDevice();
    if (!dev) return;

    if (e.metaKey || e.ctrlKey || e.altKey) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
        try {
          const clip = await navigator.clipboard.readText();
          if (clip) {
            e.preventDefault();
            await api("/api/input/type", { method: "POST", body: { udid: dev.udid, text: clip } });
            showToast("Typed clipboard into simulator");
          }
        } catch {}
      }
      return;
    }

    if (HID_KEYCODES[e.key] !== undefined) {
      e.preventDefault();
      const keycode = HID_KEYCODES[e.key];
      typingQueue = typingQueue.then(() =>
        api("/api/input/key", { method: "POST", body: { udid: dev.udid, keycode } }).catch((err) =>
          showToast(err.message, true)
        )
      );
      return;
    }

    if (e.key.length === 1) {
      e.preventDefault();
      enqueueType(dev.udid, e.key);
    }
  },
  { signal: lifecycleSignal }
);

// Picker, Tab & Toolbar Events
els.devicesTabBtn.addEventListener("click", switchToDevicesTab);
els.devicePickerBtn.addEventListener("click", () => togglePicker(els.devicePickerBtn, els.devicePickerMenu));
els.sortPickerBtn.addEventListener("click", () => togglePicker(els.sortPickerBtn, els.sortPickerMenu));

els.refreshBtn.addEventListener("click", () => {
  hideInfoPopover();
  loadSimulators(false);
});

// Unified Viewport-Clamped Hover Info Popover (never clipped by overflow containers)
let infoPopoverHideTimer = null;
let infoPopoverOwner = null;

function hideInfoPopover() {
  if (infoPopoverHideTimer) {
    clearTimeout(infoPopoverHideTimer);
    infoPopoverHideTimer = null;
  }
  infoPopoverOwner = null;
  els.floatingInfoPopover.classList.add("hidden");
}

function scheduleHideInfoPopover() {
  if (infoPopoverHideTimer) clearTimeout(infoPopoverHideTimer);
  infoPopoverHideTimer = setTimeout(hideInfoPopover, 150);
}

function showInfoPopover(anchorEl, { title, descHtml = "", whenTitle, bullets = [], align = "left", compact = false }) {
  if (!anchorEl || anchorEl.disabled || state.settingsOpen) return;
  if (infoPopoverHideTimer) {
    clearTimeout(infoPopoverHideTimer);
    infoPopoverHideTimer = null;
  }
  infoPopoverOwner = anchorEl;
  const pop = els.floatingInfoPopover;
  const isCompact = compact || (!descHtml && bullets.length === 0);
  pop.classList.toggle("info-popover-compact", isCompact);

  const descPart = descHtml ? `<p class="info-popover-desc">${descHtml}</p>` : "";
  const listHtml =
    bullets.length > 0
      ? `<div class="info-popover-sub">${whenTitle || "When to use"}</div><ul class="info-popover-list">${bullets
          .map((b) => `<li>${b}</li>`)
          .join("")}</ul>`
      : "";
  pop.innerHTML = `<div class="info-popover-title">${title}</div>${descPart}${listHtml}`;
  pop.classList.remove("hidden");

  const anchorRect = anchorEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const margin = 8;
  let left =
    align === "right"
      ? anchorRect.right - popRect.width
      : align === "center"
        ? anchorRect.left + (anchorRect.width - popRect.width) / 2
        : anchorRect.left;
  left = Math.max(margin, Math.min(window.innerWidth - popRect.width - margin, left));

  let top = anchorRect.bottom + 8;
  if (top + popRect.height > window.innerHeight - margin) {
    top = Math.max(margin, anchorRect.top - popRect.height - 8);
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function bindInfoPopover(el, spec) {
  if (!el) return;
  el.addEventListener("pointerenter", () => showInfoPopover(el, spec), { signal: lifecycleSignal });
  el.addEventListener("pointerleave", scheduleHideInfoPopover, { signal: lifecycleSignal });
  el.addEventListener("focus", () => showInfoPopover(el, spec), { signal: lifecycleSignal });
  el.addEventListener("blur", scheduleHideInfoPopover, { signal: lifecycleSignal });
  el.addEventListener("click", hideInfoPopover, { signal: lifecycleSignal });
}

els.floatingInfoPopover.addEventListener(
  "pointerenter",
  () => {
    if (infoPopoverHideTimer) {
      clearTimeout(infoPopoverHideTimer);
      infoPopoverHideTimer = null;
    }
  },
  { signal: lifecycleSignal }
);
els.floatingInfoPopover.addEventListener("pointerleave", scheduleHideInfoPopover, { signal: lifecycleSignal });

bindInfoPopover(els.devicesTabBtn, {
  title: "Home",
  compact: true,
  align: "left",
});

bindInfoPopover(els.refreshBtn, {
  title: "Refresh Simulators",
  descHtml: "Re-scans Xcode's available iOS simulators and syncs their live running status.",
  whenTitle: "When to use",
  bullets: [
    "After creating, deleting, or booting a simulator outside Antigravity",
    "After installing or updating an Xcode iOS runtime",
    "If a device's <strong>Booted</strong> / <strong>Shutdown</strong> status looks out of sync",
  ],
  align: "right",
});

bindInfoPopover(els.repairServicesBtn, {
  title: "Restart Simulator Services",
  descHtml: "Force-restarts macOS <code>CoreDeviceService</code> so Xcode &amp; CoreSimulator reconnect cleanly.",
  whenTitle: "When to use",
  bullets: [
    "A simulator is stuck on <strong>Booting…</strong> or <strong>Stopping…</strong>",
    "Devices disappear or freeze after sleep or an Xcode update",
    "Streaming, touch gestures, or <code>simctl</code> stop responding",
  ],
  align: "right",
});

async function runRepairServices(triggerBtn = null) {
  hideInfoPopover();
  closeKeyboardPopover();
  if (triggerBtn) triggerBtn.disabled = true;
  showToast("Restarting simulator services…");
  try {
    const res = await api("/api/device/reset-services", { method: "POST", body: {} });
    if (res?.state) applyServerState(res.state, { isInitial: false });
    await loadSimulators(false);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

els.repairServicesBtn.addEventListener("click", () => runRepairServices(els.repairServicesBtn));

for (const btn of document.querySelectorAll("[data-button], [data-hw-button]")) {
  btn.addEventListener("click", async () => {
    if (!isMirroring()) return;
    const dev = getSelectedDevice();
    const button = btn.dataset.button || btn.dataset.hwButton;
    try {
      await api("/api/input/button", {
        method: "POST",
        body: { udid: dev.udid, button },
      });
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

let themeHideTimer = null;
let urlHideTimer = null;
let kbHideTimer = null;

function clampPopoverToViewport(popover) {
  popover.style.left = "50%";
  popover.style.right = "auto";
  popover.style.transform = "translateX(-50%)";
  const rect = popover.getBoundingClientRect();
  const margin = 8;
  let shift = 0;
  if (rect.left < margin) {
    shift = margin - rect.left;
  } else if (rect.right > window.innerWidth - margin) {
    shift = (window.innerWidth - margin) - rect.right;
  }
  if (shift !== 0) {
    popover.style.transform = `translateX(calc(-50% + ${Math.round(shift)}px))`;
  }
}

function renderThemeState(mode) {
  const activeMode = mode === "dark" ? "dark" : "light";
  state.appearance = activeMode;
  for (const opt of els.themePopover.querySelectorAll("[data-theme-option]")) {
    const isSel = opt.dataset.themeOption === activeMode;
    opt.classList.toggle("active", isSel);
    opt.setAttribute("aria-checked", String(isSel));
  }
  if (els.themeBtnIcon) {
    els.themeBtnIcon.innerHTML =
      activeMode === "dark"
        ? `<path d="M12.8 9.9A5.3 5.3 0 0 1 6.1 3.2a5.3 5.3 0 1 0 6.7 6.7z"/>`
        : `<circle cx="8" cy="8" r="3"/><path d="M8 2v1.3M8 12.7V14M2 8h1.3M12.7 8H14M3.76 3.76l.92.92M11.32 11.32l.92.92M12.24 3.76l-.92.92M4.68 11.32l-.92.92"/>`;
  }
}

async function refreshAppearance(udid, signal) {
  const cached = state.appearances.get(udid);
  if (cached) renderThemeState(cached);
  try {
    const data = await api(`/api/device/appearance?udid=${encodeURIComponent(udid)}`, { signal });
    if (data.mode === "dark" || data.mode === "light") {
      state.appearances.set(udid, data.mode);
      if (getActiveUdid() === udid) {
        renderThemeState(data.mode);
      }
    }
  } catch {
    // Ignore transient errors while booting
  }
}

async function applyAppearance(mode) {
  if (!isMirroring()) return;
  const dev = getSelectedDevice();
  if (!dev || (mode !== "light" && mode !== "dark")) return;
  const prev = state.appearances.get(dev.udid) || state.appearance;
  state.appearances.set(dev.udid, mode);
  renderThemeState(mode);
  try {
    const res = await api("/api/device/appearance", {
      method: "POST",
      body: { udid: dev.udid, mode },
    });
    if (res?.state?.version && res.state.version > state.stateVersion) {
      state.stateVersion = res.state.version;
    }
    showToast(`Switched to ${mode} mode`);
  } catch (err) {
    state.appearances.set(dev.udid, prev);
    renderThemeState(prev);
    showToast(err.message, true);
  }
}

function openThemePopover() {
  if (!isMirroring()) return;
  if (themeHideTimer) {
    clearTimeout(themeHideTimer);
    themeHideTimer = null;
  }
  closeUrlPopover();
  closeKeyboardPopover();
  const dev = getSelectedDevice();
  if (dev) {
    renderThemeState(state.appearances.get(dev.udid) || state.appearance);
  }
  els.themePopover.classList.remove("hidden");
  els.themeBtn.setAttribute("aria-expanded", "true");
  clampPopoverToViewport(els.themePopover);
}

function closeThemePopover() {
  if (themeHideTimer) {
    clearTimeout(themeHideTimer);
    themeHideTimer = null;
  }
  els.themePopover.classList.add("hidden");
  els.themeBtn.setAttribute("aria-expanded", "false");
}

function scheduleCloseThemePopover() {
  if (themeHideTimer) clearTimeout(themeHideTimer);
  themeHideTimer = setTimeout(closeThemePopover, 150);
}

function openUrlPopover(focusInput = false) {
  if (!isMirroring()) return;
  if (urlHideTimer) {
    clearTimeout(urlHideTimer);
    urlHideTimer = null;
  }
  closeThemePopover();
  closeKeyboardPopover();
  els.urlPopover.classList.remove("hidden");
  els.urlBtn.setAttribute("aria-expanded", "true");
  clampPopoverToViewport(els.urlPopover);
  if (focusInput) {
    els.popoverInput.focus();
  }
}

function closeUrlPopover() {
  if (urlHideTimer) {
    clearTimeout(urlHideTimer);
    urlHideTimer = null;
  }
  els.urlPopover.classList.add("hidden");
  els.urlBtn.setAttribute("aria-expanded", "false");
}

function scheduleCloseUrlPopover() {
  if (document.activeElement === els.popoverInput) return;
  if (urlHideTimer) clearTimeout(urlHideTimer);
  urlHideTimer = setTimeout(() => {
    if (document.activeElement !== els.popoverInput) {
      closeUrlPopover();
    }
  }, 160);
}

function isSoftwareKeyboardEnabled(udid = getActiveUdid()) {
  if (!udid) return true;
  return state.softwareKeyboards.has(udid) ? state.softwareKeyboards.get(udid) : true;
}

function syncKeyboardUi() {
  const enabled = isSoftwareKeyboardEnabled();
  els.keyboardBtn.classList.toggle("kb-off", !enabled);
  els.keyboardBtn.setAttribute("aria-pressed", String(enabled));
  els.kbToggleSwitch.checked = enabled;
  els.kbStatusLabel.textContent = enabled ? "Enabled" : "Disabled";
}

function openKeyboardPopover() {
  if (!isMirroring()) return;
  if (kbHideTimer) {
    clearTimeout(kbHideTimer);
    kbHideTimer = null;
  }
  closeThemePopover();
  closeUrlPopover();
  syncKeyboardUi();
  els.keyboardPopover.classList.remove("hidden");
  els.keyboardBtn.setAttribute("aria-expanded", "true");
  clampPopoverToViewport(els.keyboardPopover);
}

function closeKeyboardPopover() {
  if (kbHideTimer) {
    clearTimeout(kbHideTimer);
    kbHideTimer = null;
  }
  els.keyboardPopover.classList.add("hidden");
  els.keyboardBtn.setAttribute("aria-expanded", "false");
}

function scheduleCloseKeyboardPopover() {
  if (kbHideTimer) clearTimeout(kbHideTimer);
  kbHideTimer = setTimeout(closeKeyboardPopover, 160);
}

function closeToolbarPopovers() {
  closeThemePopover();
  closeUrlPopover();
  closeKeyboardPopover();
}

async function setSoftwareKeyboardEnabled(enabled) {
  if (!isMirroring()) return;
  const dev = getSelectedDevice();
  if (!dev) return;
  const prev = isSoftwareKeyboardEnabled(dev.udid);
  const next = Boolean(enabled);
  state.softwareKeyboards.set(dev.udid, next);
  syncKeyboardUi();
  try {
    const res = await api("/api/device/keyboard", {
      method: "POST",
      body: { udid: dev.udid, action: next ? "show" : "hide" },
    });
    if (res?.state?.version && res.state.version > state.stateVersion) {
      state.stateVersion = res.state.version;
    }
    showToast(next ? "On-screen keyboard enabled" : "On-screen keyboard disabled");
  } catch (err) {
    state.softwareKeyboards.set(dev.udid, prev);
    syncKeyboardUi();
    showToast(err.message, true);
  }
}

els.keyboardControl.addEventListener("pointerenter", openKeyboardPopover);
els.keyboardControl.addEventListener("pointerleave", scheduleCloseKeyboardPopover);
els.keyboardBtn.addEventListener("click", () => setSoftwareKeyboardEnabled(!isSoftwareKeyboardEnabled()));
els.kbToggleSwitch.addEventListener("change", (e) => {
  e.stopPropagation();
  setSoftwareKeyboardEnabled(els.kbToggleSwitch.checked);
});
els.kbRepairBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  runRepairServices(els.kbRepairBtn);
});

// Theme hover & click popover
els.themeControl.addEventListener("pointerenter", openThemePopover);
els.themeControl.addEventListener("pointerleave", scheduleCloseThemePopover);

els.themeBtn.addEventListener("click", () => {
  if (!isMirroring()) return;
  const dev = getSelectedDevice();
  const cur = (dev && state.appearances.get(dev.udid)) || state.appearance;
  applyAppearance(cur === "dark" ? "light" : "dark");
});

for (const opt of els.themePopover.querySelectorAll("[data-theme-option]")) {
  opt.addEventListener("click", (e) => {
    e.stopPropagation();
    applyAppearance(opt.dataset.themeOption);
  });
}

els.shakeBtn.addEventListener("click", async () => {
  if (!isMirroring()) return;
  const dev = getSelectedDevice();
  try {
    await api("/api/device/shake", { method: "POST", body: { udid: dev.udid } });
    showToast("Sent shake gesture");
  } catch (err) {
    showToast(err.message, true);
  }
});

// URL hover & click popover
els.urlControl.addEventListener("pointerenter", () => openUrlPopover(false));
els.urlControl.addEventListener("pointerleave", scheduleCloseUrlPopover);

els.urlBtn.addEventListener("click", () => {
  if (!isMirroring()) return;
  const isHidden = els.urlPopover.classList.contains("hidden");
  if (isHidden) {
    openUrlPopover(true);
  } else {
    els.popoverInput.focus();
  }
});

async function submitUrl() {
  if (!isMirroring()) return;
  const dev = getSelectedDevice();
  const targetUrl = els.popoverInput.value.trim();
  if (!dev || !targetUrl) return;
  try {
    await api("/api/device/open-url", {
      method: "POST",
      body: { udid: dev.udid, url: targetUrl },
    });
    els.popoverInput.value = "";
    els.popoverInput.blur();
    closeUrlPopover();
    showToast("Opened URL on simulator");
  } catch (err) {
    showToast(err.message, true);
  }
}

els.popoverSubmit.addEventListener("click", submitUrl);
els.popoverInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitUrl();
  if (e.key === "Escape") {
    els.popoverInput.blur();
    closeUrlPopover();
  }
});
els.popoverInput.addEventListener("blur", () => {
  if (!els.urlControl.matches(":hover")) {
    scheduleCloseUrlPopover();
  }
});

document.addEventListener(
  "pointerdown",
  (e) => {
    if (!els.urlControl.contains(e.target)) closeUrlPopover();
    if (!els.themeControl.contains(e.target)) closeThemePopover();
    if (!els.keyboardControl.contains(e.target)) closeKeyboardPopover();
  },
  { signal: lifecycleSignal }
);

els.shotBtn.addEventListener("click", async () => {
  if (!isMirroring()) return;
  const dev = getSelectedDevice();
  els.shotBtn.disabled = true;
  try {
    const shotRes = await hostFetch(`/api/screenshot?udid=${encodeURIComponent(dev.udid)}&t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!shotRes.ok) throw new Error(`Screenshot failed (${shotRes.status})`);
    const blob = await shotRes.blob();
    const objUrl = URL.createObjectURL(blob);
    let img;
    try {
      img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Failed to decode screenshot"));
        image.src = objUrl;
      });
    } finally {
      URL.revokeObjectURL(objUrl);
    }

    const chromeAssets = await loadChromeAssets(dev.deviceTypeIdentifier);
    const framedDataUrl = window.renderBezeledScreenshot
      ? window.renderBezeledScreenshot(img, dev.bezel, chromeAssets)
      : null;

    if (framedDataUrl) {
      const saved = await api("/api/screenshot/save-framed", {
        method: "POST",
        body: {
          imageDataUrl: framedDataUrl,
          deviceName: dev.displayName || dev.name,
        },
      });
      showToast(saved.savedToDesktop ? "Saved to Desktop & copied (⌘V to paste)" : "Bezeled screenshot copied to clipboard");
    } else {
      await api("/api/screenshot/copy", { method: "POST", body: { udid: dev.udid } });
      showToast("Screenshot copied to clipboard (⌘V to paste)");
    }
  } catch (err) {
    showToast(err.message, true);
  } finally {
    els.shotBtn.disabled = !isMirroring();
  }
});

// Video Recording (GPU-composited with official Apple device bezel) + macOS Floating Preview Card
let recordTickTimer = null;

function formatDurationMs(ms) {
  const totalSec = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function syncRecordButtonUi() {
  const udid = getActiveUdid();
  const activeRec = udid ? state.recordings.get(udid) : null;
  const isRec = Boolean(activeRec);
  window.__IOS_SIM_RECORDING__ = state.recordings.size > 0;
  els.recordBtn.classList.toggle("is-recording", isRec);
  els.recordBtn.setAttribute("aria-pressed", String(isRec));

  if (isRec && isMirroring()) {
    const elapsed = formatDurationMs(Date.now() - activeRec.startedAt);
    els.recordTimerValue.textContent = elapsed;
    els.recordTimerPopover.classList.remove("hidden");
    clampPopoverToViewport(els.recordTimerPopover);
    els.recordBtn.dataset.tooltip = `Stop recording (${elapsed})`;
    if (!recordTickTimer) {
      recordTickTimer = setInterval(() => {
        const curUdid = getActiveUdid();
        const cur = curUdid ? state.recordings.get(curUdid) : null;
        if (!cur) {
          clearInterval(recordTickTimer);
          recordTickTimer = null;
          els.recordTimerPopover.classList.add("hidden");
          return;
        }
        const t = formatDurationMs(Date.now() - cur.startedAt);
        els.recordTimerValue.textContent = t;
        els.recordBtn.dataset.tooltip = `Stop recording (${t})`;
      }, 250);
    }
  } else {
    els.recordTimerPopover.classList.add("hidden");
    els.recordBtn.dataset.tooltip = "Record video (with bezel)";
    if (recordTickTimer && state.recordings.size === 0) {
      clearInterval(recordTickTimer);
      recordTickTimer = null;
    }
  }
}

async function syncRecordingStatusFromServer(udid, signal) {
  try {
    const data = await api(`/api/recording/status?udid=${encodeURIComponent(udid)}`, { signal });
    if (data.recording && data.active) {
      state.recordings.set(udid, { id: data.active.id, startedAt: data.active.startedAt });
    } else {
      state.recordings.delete(udid);
    }
    syncRecordButtonUi();
  } catch {}
}

function closeRecordingMenu() {
  els.recPreviewMenu.classList.add("hidden");
  els.recPreviewMenuBtn.setAttribute("aria-expanded", "false");
}

function openRecordingMenu() {
  if (!state.previewRecording) return;
  closeAllPickers();
  closeToolbarPopovers();
  els.recPreviewMenu.classList.remove("hidden");
  els.recPreviewMenuBtn.setAttribute("aria-expanded", "true");
}

function toggleRecordingMenu() {
  if (els.recPreviewMenu.classList.contains("hidden")) openRecordingMenu();
  else closeRecordingMenu();
}

function releasePreviewVideoMemory() {
  try {
    els.recPreviewVideo.pause();
    els.recPreviewVideo.removeAttribute("src");
    els.recPreviewVideo.load();
    els.recPreviewPoster.removeAttribute("src");
    els.recPreviewPoster.classList.add("hidden");
    els.recPreviewVideo.classList.remove("hidden");
  } catch {}
}

function closeRecordingPreview({ dismissOnServer = false } = {}) {
  const prevId = state.previewRecording?.id || null;
  closeRecordingMenu();
  releasePreviewVideoMemory();
  state.previewRecording = null;
  els.recordingPreview.classList.add("hidden");
  if (dismissOnServer && prevId) {
    api("/api/recording/dismiss", { method: "POST", body: { id: prevId }, timeoutMs: 5000 })
      .then((res) => {
        if (res?.state?.version && res.state.version > state.stateVersion) {
          state.stateVersion = res.state.version;
        }
      })
      .catch(() => {});
  }
}

function showRecordingPreview(recording) {
  if (!recording) return;
  // Release any previous preview decoder before loading the new video
  releasePreviewVideoMemory();
  closeRecordingMenu();
  state.previewRecording = recording;
  els.recPreviewDuration.textContent = formatDurationMs(recording.durationMs);
  els.recordingPreview.classList.remove("hidden");

  // Show transparent PNG poster immediately; swap to live looping video once decoded,
  // or keep crisp poster if the browser cannot decode the chosen codec (e.g. ProRes 4444).
  if (recording.posterUrl) {
    els.recPreviewPoster.src = recording.posterUrl;
    els.recPreviewPoster.classList.remove("hidden");
    els.recPreviewVideo.classList.add("hidden");
  }
  els.recPreviewVideo.onloadeddata = () => {
    if (state.previewRecording?.id !== recording.id) return;
    els.recPreviewPoster.classList.add("hidden");
    els.recPreviewVideo.classList.remove("hidden");
  };
  els.recPreviewVideo.onerror = () => {
    if (state.previewRecording?.id !== recording.id) return;
    if (recording.posterUrl) {
      els.recPreviewVideo.classList.add("hidden");
      els.recPreviewPoster.classList.remove("hidden");
    }
  };
  els.recPreviewVideo.src = recording.videoUrl;
  els.recPreviewVideo.currentTime = 0;
  els.recPreviewVideo.play().catch(() => {
    if (recording.posterUrl && state.previewRecording?.id === recording.id) {
      els.recPreviewVideo.classList.add("hidden");
      els.recPreviewPoster.classList.remove("hidden");
    }
  });
}

async function toggleRecording() {
  if (!isMirroring() || state.recordingBusy) return;
  const dev = getSelectedDevice();
  if (!dev) return;

  const isCurrentlyRec = state.recordings.has(dev.udid);
  state.recordingBusy = true;
  els.recordBtn.disabled = true;

  try {
    if (!isCurrentlyRec) {
      const res = await api("/api/recording/start", {
        method: "POST",
        body: {
          udid: dev.udid,
          deviceName: dev.displayName || dev.name,
          deviceTypeIdentifier: dev.deviceTypeIdentifier || null,
          settings: state.recordSettings,
        },
        timeoutMs: 12000,
      });
      state.recordings.set(dev.udid, { id: res.id, startedAt: res.startedAt || Date.now() });
      if (res?.state?.version && res.state.version > state.stateVersion) {
        state.stateVersion = res.state.version;
      }
      syncRecordButtonUi();
      showToast("Recording started…");
    } else {
      const res = await api("/api/recording/stop", {
        method: "POST",
        body: { udid: dev.udid },
        timeoutMs: 15000,
      });
      state.recordings.delete(dev.udid);
      if (res?.state?.version && res.state.version > state.stateVersion) {
        state.stateVersion = res.state.version;
      }
      syncRecordButtonUi();
      if (res.recording) {
        showRecordingPreview(res.recording);
      }
    }
  } catch (err) {
    state.recordings.delete(dev.udid);
    syncRecordButtonUi();
    showToast(err.message, true);
  } finally {
    state.recordingBusy = false;
    els.recordBtn.disabled = !isMirroring();
  }
}

els.recordBtn.addEventListener("click", toggleRecording);

els.recPreviewCloseBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  closeRecordingPreview({ dismissOnServer: true });
});

els.recPreviewMenuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleRecordingMenu();
});

els.recPreviewCard.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openRecordingMenu();
});

els.recPreviewCard.addEventListener("click", async () => {
  if (!state.previewRecording) return;
  if (!els.recPreviewMenu.classList.contains("hidden")) {
    closeRecordingMenu();
    return;
  }
  try {
    await api("/api/recording/open", {
      method: "POST",
      body: { id: state.previewRecording.id, app: "quicktime" },
    });
  } catch (err) {
    showToast(err.message, true);
  }
});

for (const item of els.recPreviewMenu.querySelectorAll("[data-rec-action]")) {
  item.addEventListener("click", async (e) => {
    e.stopPropagation();
    const rec = state.previewRecording;
    if (!rec) return;
    const action = item.dataset.recAction;
    closeRecordingMenu();

    try {
      if (action === "save-desktop") {
        const res = await api("/api/recording/save", {
          method: "POST",
          body: { id: rec.id, destination: "desktop", copyPath: false },
        });
        if (res?.state?.version && res.state.version > state.stateVersion) state.stateVersion = res.state.version;
        closeRecordingPreview({ dismissOnServer: false });
        showToast("Saved recording to Desktop");
      } else if (action === "save-desktop-copy") {
        const res = await api("/api/recording/save", {
          method: "POST",
          body: { id: rec.id, destination: "desktop", copyPath: true },
        });
        if (res?.state?.version && res.state.version > state.stateVersion) state.stateVersion = res.state.version;
        closeRecordingPreview({ dismissOnServer: false });
        showToast("Saved to Desktop & copied path (⌘V to paste)");
      } else if (action === "save-documents") {
        const res = await api("/api/recording/save", {
          method: "POST",
          body: { id: rec.id, destination: "documents", copyPath: false },
        });
        if (res?.state?.version && res.state.version > state.stateVersion) state.stateVersion = res.state.version;
        closeRecordingPreview({ dismissOnServer: false });
        showToast("Saved recording to Documents");
      } else if (action === "copy-path") {
        await api("/api/recording/copy-path", {
          method: "POST",
          body: { id: rec.id },
        });
        showToast("Recording path copied (⌘V to paste in chat)");
      } else if (action === "open-quicktime") {
        await api("/api/recording/open", {
          method: "POST",
          body: { id: rec.id, app: "quicktime" },
        });
      } else if (action === "show-finder") {
        await api("/api/recording/open", {
          method: "POST",
          body: { id: rec.id, app: "finder" },
        });
      } else if (action === "delete") {
        const res = await api("/api/recording/delete", {
          method: "POST",
          body: { id: rec.id },
        });
        if (res?.state?.version && res.state.version > state.stateVersion) state.stateVersion = res.state.version;
        closeRecordingPreview({ dismissOnServer: false });
        showToast("Recording deleted");
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

els.openSimAppBtn.addEventListener("click", async () => {
  try {
    await api("/api/open-simulator-app", { method: "POST", body: {} });
  } catch (err) {
    showToast(err.message, true);
  }
});

// Annotator setup
const annotator = new window.AnnotatorController({
  showToast,
  api,
  rawFetch: hostFetch,
  getContext: () => ({
    device: getSelectedDevice(),
    screen: state.activeScreen,
  }),
  onClose: () => {
    startStream();
  },
});

els.annotateBtn.addEventListener("click", async () => {
  if (!isMirroring()) return;
  closeAllPickers();
  closeToolbarPopovers();
  closeRecordingMenu();
  closeSettingsModal();
  hideInfoPopover();
  const dev = getSelectedDevice();
  els.annotateBtn.disabled = true;
  try {
    if (!state.activeScreen) {
      await refreshDisplayMetrics(dev.udid);
    }
    // Keep the live screen visible until the Annotate overlay is rendered on top (zero black flash)
    await annotator.open(dev.udid);
    stopStream();
  } catch (err) {
    showToast(`Failed to capture screenshot: ${err.message}`, true);
  } finally {
    els.annotateBtn.disabled = !isMirroring();
  }
});

function reportClientError(message) {
  try {
    hostFetch("/api/client-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level: "error", message: String(message || "") }),
    }).catch(() => {});
  } catch {}
}

window.addEventListener(
  "error",
  (e) => {
    const msg = e.message || "Unexpected UI error";
    showToast(msg, true, 5000);
    reportClientError(msg);
  },
  { signal: lifecycleSignal }
);
window.addEventListener(
  "unhandledrejection",
  (e) => {
    const msg = e.reason?.message || String(e.reason || "Unhandled error");
    showToast(msg, true, 5000);
    reportClientError(msg);
  },
  { signal: lifecycleSignal }
);

// Settings Modal (tabbed, currently controlling Video Recording settings)
const CODEC_HINTS = {
  "hevc-alpha": "HEVC with Alpha (.mov) — transparent & compact on macOS",
  prores4444: "ProRes 4444 (.mov) — lossless studio alpha (large files)",
  h264: "H.264 (.mp4) — opaque, universal compatibility (Web, Slack, GitHub)",
};

function syncSegmented(container, value) {
  const target = String(value);
  for (const btn of container.querySelectorAll(".seg-btn")) {
    const active = btn.dataset.value === target;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  }
}

// Calibrated against real iPhone 17 hardware encode (1492x2854 HEVC Alpha Q=0.95 -> ~93.6 MB/min)
function getRecordingBaseDimensions(includeBezel) {
  const dev = getSelectedDevice() || state.devices.find((d) => d.state === "Booted") || state.devices[0];
  const cachedChrome = dev?.deviceTypeIdentifier ? chromeCache.get(dev.deviceTypeIdentifier) : null;
  const meta = cachedChrome && !(cachedChrome instanceof Promise) ? cachedChrome.meta : null;

  const screenW = meta?.screenPx?.width || (state.activeScreen?.width ? Math.round(state.activeScreen.width * 3) : 1206);
  const screenH = meta?.screenPx?.height || (state.activeScreen?.height ? Math.round(state.activeScreen.height * 3) : 2622);
  if (!includeBezel) {
    return { w: screenW, h: screenH };
  }
  if (meta?.totalWidth && meta?.totalHeight && meta?.screenRect?.width > 0) {
    const scale = screenW / meta.screenRect.width;
    // Account for tight alpha trim (~98% width / ~99.8% height of Apple PDF)
    return {
      w: Math.round(meta.totalWidth * scale * 0.982),
      h: Math.round(meta.totalHeight * scale * 0.998),
    };
  }
  return { w: Math.round(screenW * 1.114), h: Math.round(screenH * 1.039) };
}

function estimateRecordingOutput(settings) {
  const base = getRecordingBaseDimensions(settings.includeBezel);
  const maxHMap = { "720p": 840, "1080p": 1280, "1440p": 1720, max: base.h };
  const targetH = Math.min(base.h, maxHMap[settings.resolution] || base.h);
  const scale = targetH / Math.max(1, base.h);
  const outW = Math.max(2, Math.floor((base.w * scale) / 2) * 2);
  const outH = Math.max(2, Math.floor((base.h * scale) / 2) * 2);
  const pixels = outW * outH;
  const fps = Number(settings.fps) || 60;
  const quality = Number(settings.quality) || 0.95;
  const codec = settings.codec || "hevc-alpha";
  const transparent = codec !== "h264" && Boolean(settings.transparent);

  let mbPerMin;
  if (codec === "prores4444") {
    // Hardware ProRes 4444 intra-frame (~0.145 bytes/pixel/frame compressed 4:4:4:4)
    const bytesPerFrame = pixels * (transparent ? 0.145 : 0.115);
    // Simulator recordings average ~35 active frames/sec at 60fps cap
    const effFps = fps * 0.62;
    mbPerMin = (bytesPerFrame * effFps * 60) / (1024 * 1024);
  } else if (codec === "h264") {
    // Exact AVAssetWriter bitrate target from sim-bridge.swift
    const bitrate = Math.max(4_000_000, Math.min(35_000_000, pixels * quality * 7.5));
    const fpsFactor = Math.pow(fps / 60, 0.45);
    mbPerMin = ((bitrate * fpsFactor) / 8 / (1024 * 1024)) * 60;
  } else {
    // HEVC / HEVC-with-Alpha calibrated directly to measured 93.6 MB/min @ 4.26MP, Q=0.95, 60fps
    const refPixels = 1492 * 2854;
    const pixelFactor = pixels / refPixels;
    const fpsFactor = Math.pow(fps / 60, 0.72);
    const alphaFactor = transparent ? 1.0 : 0.78;
    const qualFactor = quality >= 0.9 ? 1.0 : quality >= 0.78 ? 0.42 : 0.22;
    mbPerMin = 93.6 * pixelFactor * fpsFactor * alphaFactor * qualFactor;
  }

  return {
    outW,
    outH,
    mbPerMin: Math.max(1, mbPerMin),
    mbPer10s: Math.max(0.2, mbPerMin / 6),
    ext: codec === "h264" ? "mp4" : "mov",
    transparent,
  };
}

function formatSizeShort(mb) {
  if (mb >= 1024) return `~${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 100) return `~${Math.round(mb)} MB`;
  if (mb >= 10) return `~${Math.round(mb)} MB`;
  return `~${mb.toFixed(1)} MB`;
}

function renderRecordSettingsUi() {
  const s = state.recordSettings;
  els.recSetTransparent.checked = Boolean(s.transparent);
  els.recSetBezel.checked = Boolean(s.includeBezel);
  els.recSetShowTouches.checked = Boolean(s.showTouches);
  syncSegmented(els.recSetResolution, s.resolution);
  syncSegmented(els.recSetFps, s.fps);
  syncSegmented(els.recSetCodec, s.codec);
  syncSegmented(els.recSetQuality, s.quality);
  els.recCodecHint.textContent = CODEC_HINTS[s.codec] || CODEC_HINTS["hevc-alpha"];
  els.recTransparentHint.textContent =
    s.codec === "h264"
      ? "H.264 (.mp4) is opaque; toggle on to switch to HEVC Alpha (.mov)"
      : "Exports alpha-transparent .mov with no solid background";
  els.recBgColorRow.classList.toggle("hidden", Boolean(s.transparent));
  for (const sw of els.recSetBgColor.querySelectorAll(".bg-swatch")) {
    const active = sw.dataset.value.toLowerCase() === String(s.bgColor).toLowerCase();
    sw.classList.toggle("active", active);
    sw.setAttribute("aria-checked", String(active));
  }

  // Update live estimated file size banner + per-option size badges
  const curEst = estimateRecordingOutput(s);
  els.recSizeRate.textContent = `${formatSizeShort(curEst.mbPerMin)} / min`;
  els.recSizeShort.textContent = `(${formatSizeShort(curEst.mbPer10s)} / 10s)`;
  els.recSizeSpecs.textContent = `${curEst.outW} × ${curEst.outH} · ${s.fps} fps · .${curEst.ext} · ${curEst.transparent ? "Transparent" : "Opaque"}`;

  const updateChoiceEstimates = (container, patchFn) => {
    for (const btn of container.querySelectorAll(".seg-btn")) {
      const estEl = btn.querySelector(".seg-est");
      if (!estEl) continue;
      const cand = { ...s, ...patchFn(btn.dataset.value) };
      if (cand.codec === "h264") cand.transparent = false;
      const est = estimateRecordingOutput(cand);
      estEl.textContent = `${formatSizeShort(est.mbPerMin)}/m`;
    }
  };

  updateChoiceEstimates(els.recSetResolution, (v) => ({ resolution: v }));
  updateChoiceEstimates(els.recSetFps, (v) => ({ fps: Number(v) }));
  updateChoiceEstimates(els.recSetCodec, (v) => ({
    codec: v,
    transparent: v === "h264" ? false : s.codec === "h264" ? true : s.transparent,
  }));
  updateChoiceEstimates(els.recSetQuality, (v) => ({ quality: Number(v) }));
}

function updateRecordSetting(patch) {
  const next = { ...state.recordSettings, ...patch };
  if (patch.codec === "h264") {
    next.transparent = false;
  } else if (patch.transparent === true && next.codec === "h264") {
    next.codec = "hevc-alpha";
  }
  state.recordSettings = next;
  saveRecordSettings(next);
  pushSharedState({ recordSettings: next });
  renderRecordSettingsUi();
}

function switchSettingsTab(tabId) {
  state.activeSettingsTab = tabId;
  for (const tab of els.settingsModal.querySelectorAll("[data-settings-tab]")) {
    const active = tab.dataset.settingsTab === tabId;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  }
  for (const panel of els.settingsModal.querySelectorAll("[data-settings-panel]")) {
    panel.classList.toggle("hidden", panel.dataset.settingsPanel !== tabId);
  }
}

function openSettingsModal() {
  closeAllPickers();
  closeToolbarPopovers();
  closeRecordingMenu();
  hideInfoPopover();
  renderStreamSettingsUi();
  renderRecordSettingsUi();
  switchSettingsTab(state.activeSettingsTab || "display");
  state.settingsOpen = true;
  els.settingsModal.classList.remove("hidden");
  els.settingsBtn.setAttribute("aria-expanded", "true");
}

function closeSettingsModal() {
  if (!state.settingsOpen) return;
  state.settingsOpen = false;
  els.settingsModal.classList.add("hidden");
  els.settingsBtn.setAttribute("aria-expanded", "false");
}

els.settingsBtn.addEventListener("click", () => {
  if (state.settingsOpen) closeSettingsModal();
  else openSettingsModal();
});
els.settingsCloseBtn.addEventListener("click", closeSettingsModal);
els.settingsDoneBtn.addEventListener("click", closeSettingsModal);
els.settingsModal.addEventListener("pointerdown", (e) => {
  if (e.target === els.settingsModal) closeSettingsModal();
});
els.settingsResetBtn.addEventListener("click", () => {
  if (state.activeSettingsTab === "display") {
    state.fps = DEFAULT_STREAM_FPS;
    writePref("ios-sim-stream-fps", state.fps);
    pushSharedState({ streamFps: state.fps });
    renderStreamSettingsUi();
    startStream();
    showToast("Display settings reset to defaults");
  } else {
    state.recordSettings = { ...DEFAULT_RECORD_SETTINGS };
    saveRecordSettings(state.recordSettings);
    pushSharedState({ recordSettings: state.recordSettings });
    renderRecordSettingsUi();
    showToast("Recording settings reset to defaults");
  }
});

for (const tab of els.settingsModal.querySelectorAll("[data-settings-tab]")) {
  tab.addEventListener("click", () => switchSettingsTab(tab.dataset.settingsTab));
}

for (const btn of els.streamSetFps.querySelectorAll(".seg-btn")) {
  btn.addEventListener("click", () => {
    state.fps = Number(btn.dataset.value);
    writePref("ios-sim-stream-fps", state.fps);
    pushSharedState({ streamFps: state.fps });
    renderStreamSettingsUi();
    startStream();
  });
}

els.recSetTransparent.addEventListener("change", () => {
  updateRecordSetting({ transparent: els.recSetTransparent.checked });
});
els.recSetBezel.addEventListener("change", () => {
  updateRecordSetting({ includeBezel: els.recSetBezel.checked });
});
els.recSetShowTouches.addEventListener("change", () => {
  updateRecordSetting({ showTouches: els.recSetShowTouches.checked });
});
for (const btn of els.recSetResolution.querySelectorAll(".seg-btn")) {
  btn.addEventListener("click", () => updateRecordSetting({ resolution: btn.dataset.value }));
}
for (const btn of els.recSetFps.querySelectorAll(".seg-btn")) {
  btn.addEventListener("click", () => updateRecordSetting({ fps: Number(btn.dataset.value) }));
}
for (const btn of els.recSetCodec.querySelectorAll(".seg-btn")) {
  btn.addEventListener("click", () => updateRecordSetting({ codec: btn.dataset.value }));
}
for (const btn of els.recSetQuality.querySelectorAll(".seg-btn")) {
  btn.addEventListener("click", () => updateRecordSetting({ quality: Number(btn.dataset.value) }));
}
for (const sw of els.recSetBgColor.querySelectorAll(".bg-swatch")) {
  sw.addEventListener("click", () => updateRecordSetting({ bgColor: sw.dataset.value }));
}

// Cross-chat live state sync: piggybacks on index.html's existing 2s /api/health poll (zero extra sockets)
// plus immediate resync whenever a chat pane becomes visible or focused again.
window.addEventListener(
  "ios-sim-health",
  (e) => {
    const info = e.detail;
    if (!info || state.initialLoading) return;
    const versionAdvanced = typeof info.stateVersion === "number" && info.stateVersion > state.stateVersion;
    const busyMismatch =
      (info.busyCount === 0 && state.busyDevices.size > 0) ||
      (info.busyCount > 0 && state.busyDevices.size === 0);
    const recMismatch =
      (info.recordingCount === 0 && state.recordings.size > 0) ||
      (info.recordingCount > 0 && state.recordings.size === 0);
    if (versionAdvanced || busyMismatch || recMismatch) {
      syncStateFromServer({ forceSimulators: false });
    }
  },
  { signal: lifecycleSignal }
);

function syncOnFocusOrVisible() {
  if (state.initialLoading || document.hidden) return;
  const now = Date.now();
  if (now - lastFocusSyncAt < 800) return;
  lastFocusSyncAt = now;
  syncStateFromServer({ forceSimulators: true });
}

document.addEventListener(
  "visibilitychange",
  () => {
    if (!document.hidden) syncOnFocusOrVisible();
  },
  { signal: lifecycleSignal }
);
window.addEventListener("focus", syncOnFocusOrVisible, { signal: lifecycleSignal });

// Boot initial load
renderStreamSettingsUi();
renderRecordSettingsUi();
renderSortMenu();
loadSimulators(false);
})();
