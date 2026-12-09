(() => {
function cloneItems(items) {
  return items.map((item) =>
    item.type === "pen"
      ? { ...item, points: item.points.map((p) => ({ x: p.x, y: p.y })) }
      : { ...item }
  );
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

class AnnotatorController {
  constructor({ showToast, api, rawFetch, getContext, onClose }) {
    this.showToast = showToast;
    this.api = api;
    this.rawFetch = rawFetch || ((u, o) => fetch(u, o));
    this.getContext = getContext;
    this.onClose = onClose;

    this.overlay = document.getElementById("annotateOverlay");
    this.canvasWrap = document.getElementById("annoCanvasWrap");
    this.canvas = document.getElementById("annoCanvas");
    this.ctx = this.canvas.getContext("2d");
    this.inlineTextInput = document.getElementById("inlineTextInput");
    this.pinsList = document.getElementById("pinsList");
    this.undoBtn = document.getElementById("annoUndo");
    this.redoBtn = document.getElementById("annoRedo");
    this.clearBtn = document.getElementById("annoClear");
    this.closeBtn = document.getElementById("annoClose");
    this.addChatBtn = document.getElementById("annoAddChat");
    this.copyImgBtn = document.getElementById("annoCopyImg");

    this.tool = "pen";
    this.color = "#ff453a";
    this.baseImage = null;
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.items = [];
    this.undoStack = [];
    this.redoStack = [];
    this.selectedIndex = -1;
    this.hoveringDeleteHandle = false;
    this.dragState = null;
    this.draft = null;
    this.pendingTextPoint = null;
    this.isOpen = false;
    this.eventsAbort = new AbortController();

    this.bindEvents();
  }

  destroy() {
    this.close();
    try {
      this.eventsAbort.abort();
    } catch {}
  }

  bindEvents() {
    const sig = this.eventsAbort.signal;
    for (const btn of this.overlay.querySelectorAll(".tool-btn")) {
      btn.addEventListener("click", () => this.setTool(btn.dataset.tool), { signal: sig });
    }

    for (const sw of this.overlay.querySelectorAll(".swatch")) {
      sw.addEventListener("click", () => {
        this.color = sw.dataset.color;
        for (const el of this.overlay.querySelectorAll(".swatch")) {
          el.classList.toggle("active", el === sw);
        }
        // Recolor currently selected shape when in move mode
        if (this.tool === "move" && this.selectedIndex >= 0 && this.items[this.selectedIndex]) {
          this.saveUndoSnapshot();
          this.items[this.selectedIndex].color = this.color;
          this.renderPinsList();
          this.redraw();
        }
      }, { signal: sig });
    }

    this.undoBtn.addEventListener("click", () => this.undo(), { signal: sig });
    this.redoBtn.addEventListener("click", () => this.redo(), { signal: sig });
    this.clearBtn.addEventListener("click", () => this.clear(), { signal: sig });
    this.closeBtn.addEventListener("click", () => this.close(), { signal: sig });
    this.addChatBtn.addEventListener("click", () => this.save("send"), { signal: sig });
    this.copyImgBtn.addEventListener("click", () => this.save("image"), { signal: sig });

    this.canvas.addEventListener("pointerdown", (e) => this.onPointerDown(e), { signal: sig });
    this.canvas.addEventListener("pointermove", (e) => this.onPointerMove(e), { signal: sig });
    this.canvas.addEventListener("pointerup", (e) => this.onPointerUp(e), { signal: sig });
    this.canvas.addEventListener("pointercancel", () => {
      this.draft = null;
      this.dragState = null;
      this.updateCursor(null);
      this.redraw();
    }, { signal: sig });

    this.inlineTextInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.commitInlineText();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.cancelInlineText();
      }
    }, { signal: sig });
    this.inlineTextInput.addEventListener("blur", () => {
      if (!this.inlineTextInput.classList.contains("hidden")) {
        this.commitInlineText();
      }
    }, { signal: sig });

    window.addEventListener("keydown", (e) => {
      if (!this.isOpen) return;
      const inInput =
        document.activeElement === this.inlineTextInput ||
        Boolean(document.activeElement?.closest("#pinsList"));

      if (e.key === "Escape") {
        if (!this.inlineTextInput.classList.contains("hidden")) {
          this.cancelInlineText();
        } else {
          this.close();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        this.save("image");
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !inInput) {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }

      if (!inInput && (e.key === "Backspace" || e.key === "Delete") && this.selectedIndex >= 0) {
        e.preventDefault();
        this.deleteSelected();
        return;
      }

      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;
      const map = { h: "move", v: "move", a: "arrow", r: "box", p: "pen", n: "pin", t: "text" };
      const picked = map[e.key.toLowerCase()];
      if (picked) {
        e.preventDefault();
        this.setTool(picked);
      }
    }, { signal: sig });
  }

  setTool(tool) {
    this.tool = tool;
    if (tool !== "move") {
      this.selectedIndex = -1;
      this.dragState = null;
    }
    for (const btn of this.overlay.querySelectorAll(".tool-btn")) {
      btn.classList.toggle("active", btn.dataset.tool === tool);
    }
    this.updateCursor(null);
    this.redraw();
  }

  updateCursor(pt) {
    this.canvas.classList.remove("cursor-move", "cursor-grab", "cursor-grabbing", "cursor-pointer");
    if (this.tool !== "move") return;
    if (this.dragState) {
      this.canvas.classList.add("cursor-grabbing");
    } else if (pt && this.isPointInDeleteHandle(pt)) {
      this.canvas.classList.add("cursor-pointer");
    } else if (pt && this.hitTest(pt) !== -1) {
      this.canvas.classList.add("cursor-grab");
    } else {
      this.canvas.classList.add("cursor-move");
    }
  }

  async open(udid) {
    const res = await this.rawFetch(`/api/screenshot?udid=${encodeURIComponent(udid)}&t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    let img;
    try {
      img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Failed to decode screenshot"));
        image.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }

    this.baseImage = img;
    this.canvas.width = img.naturalWidth;
    this.canvas.height = img.naturalHeight;
    this.items = [];
    this.undoStack = [];
    this.redoStack = [];
    this.selectedIndex = -1;
    this.hoveringDeleteHandle = false;
    this.dragState = null;
    this.draft = null;
    this.cancelInlineText();
    this.isOpen = true;
    window.__IOS_SIM_ANNOTATING__ = true;
    this.overlay.classList.remove("hidden");
    this.setTool("pen");
    this.syncHistoryUi();
    this.renderPinsList();
    this.updateCursor(null);
    this.redraw();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    window.__IOS_SIM_ANNOTATING__ = false;
    this.cancelInlineText();
    this.overlay.classList.add("hidden");
    this.baseImage = null;
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.items = [];
    this.undoStack = [];
    this.redoStack = [];
    this.selectedIndex = -1;
    this.dragState = null;
    this.onClose?.();
  }

  scaleFactor() {
    return Math.max(1, (this.canvas.width || 1170) / 400);
  }

  eventToCanvasPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
    return {
      x: Math.max(0, Math.min(this.canvas.width, x)),
      y: Math.max(0, Math.min(this.canvas.height, y)),
    };
  }

  getTextBounds(item, s) {
    const fontSize = Math.round(15 * s);
    this.ctx.save();
    this.ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    const metrics = this.ctx.measureText(item.text);
    this.ctx.restore();
    const padX = 9 * s;
    const padY = 6 * s;
    const w = metrics.width + padX * 2;
    const h = fontSize + padY * 2;
    const x = Math.min(this.canvas.width - w - 4 * s, Math.max(4 * s, item.x));
    const y = Math.min(this.canvas.height - h - 4 * s, Math.max(4 * s, item.y - h / 2));
    return { x, y, w, h };
  }

  getItemBounds(item, s) {
    if (item.type === "pin") {
      const r = 16 * s;
      return { x: item.x - r, y: item.y - r, w: r * 2, h: r * 2 };
    }
    if (item.type === "text") {
      return this.getTextBounds(item, s);
    }
    if (item.type === "box" || item.type === "arrow") {
      const x = Math.min(item.x1, item.x2);
      const y = Math.min(item.y1, item.y2);
      const w = Math.abs(item.x2 - item.x1);
      const h = Math.abs(item.y2 - item.y1);
      const pad = 8 * s;
      return { x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2 };
    }
    if (item.type === "pen" && item.points.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of item.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = 8 * s;
      return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    }
    return null;
  }

  hitTest(pt) {
    const s = this.scaleFactor();
    const tol = 14 * s;
    // Check topmost item first
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.type === "pin") {
        if (Math.hypot(pt.x - item.x, pt.y - item.y) <= 20 * s) return i;
      } else if (item.type === "text") {
        const b = this.getTextBounds(item, s);
        if (pt.x >= b.x - 6 * s && pt.x <= b.x + b.w + 6 * s && pt.y >= b.y - 6 * s && pt.y <= b.y + b.h + 6 * s) {
          return i;
        }
      } else if (item.type === "arrow") {
        if (pointToSegmentDist(pt.x, pt.y, item.x1, item.y1, item.x2, item.y2) <= tol) return i;
      } else if (item.type === "box") {
        const x1 = Math.min(item.x1, item.x2);
        const y1 = Math.min(item.y1, item.y2);
        const x2 = Math.max(item.x1, item.x2);
        const y2 = Math.max(item.y1, item.y2);
        if (pt.x >= x1 - tol && pt.x <= x2 + tol && pt.y >= y1 - tol && pt.y <= y2 + tol) return i;
      } else if (item.type === "pen") {
        for (let k = 1; k < item.points.length; k++) {
          const a = item.points[k - 1];
          const b = item.points[k];
          if (pointToSegmentDist(pt.x, pt.y, a.x, a.y, b.x, b.y) <= tol) return i;
        }
      }
    }
    return -1;
  }

  translateItem(item, dx, dy) {
    if (item.type === "pin" || item.type === "text") {
      item.x = Math.max(0, Math.min(this.canvas.width, item.x + dx));
      item.y = Math.max(0, Math.min(this.canvas.height, item.y + dy));
    } else if (item.type === "arrow" || item.type === "box") {
      item.x1 += dx;
      item.y1 += dy;
      item.x2 += dx;
      item.y2 += dy;
    } else if (item.type === "pen") {
      for (const p of item.points) {
        p.x += dx;
        p.y += dy;
      }
    }
  }

  saveUndoSnapshot() {
    this.undoStack.push(cloneItems(this.items));
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack = [];
    this.syncHistoryUi();
  }

  onPointerDown(e) {
    if (e.button !== 0 || !this.baseImage) return;
    e.preventDefault();
    const pt = this.eventToCanvasPoint(e);

    if (this.tool === "move") {
      if (this.isPointInDeleteHandle(pt)) {
        this.deleteSelectedItem();
        this.updateCursor(pt);
        return;
      }
      const hitIdx = this.hitTest(pt);
      this.selectedIndex = hitIdx;
      this.hoveringDeleteHandle = false;
      if (hitIdx !== -1) {
        this.canvas.setPointerCapture(e.pointerId);
        this.dragState = {
          index: hitIdx,
          lastX: pt.x,
          lastY: pt.y,
          snapshotBefore: cloneItems(this.items),
          moved: false,
        };
      } else {
        this.dragState = null;
      }
      this.updateCursor(pt);
      this.redraw();
      return;
    }

    if (this.tool === "pin") {
      const pinsCount = this.items.filter((i) => i.type === "pin").length;
      const item = {
        type: "pin",
        x: pt.x,
        y: pt.y,
        color: this.color,
        index: pinsCount + 1,
        note: "",
      };
      this.pushItem(item);
      this.renderPinsList(true);
      this.redraw();
      return;
    }

    if (this.tool === "text") {
      const wrapRect = this.canvasWrap.getBoundingClientRect();
      this.pendingTextPoint = pt;
      this.inlineTextInput.value = "";
      this.inlineTextInput.style.left = `${Math.max(8, Math.min(wrapRect.width - 170, e.clientX - wrapRect.left))}px`;
      this.inlineTextInput.style.top = `${Math.max(8, Math.min(wrapRect.height - 40, e.clientY - wrapRect.top))}px`;
      this.inlineTextInput.classList.remove("hidden");
      requestAnimationFrame(() => this.inlineTextInput.focus());
      return;
    }

    this.canvas.setPointerCapture(e.pointerId);
    if (this.tool === "pen") {
      this.draft = { type: "pen", color: this.color, points: [pt] };
    } else if (this.tool === "arrow") {
      this.draft = { type: "arrow", color: this.color, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    } else if (this.tool === "box") {
      this.draft = { type: "box", color: this.color, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    }
    this.redraw();
  }

  onPointerMove(e) {
    const pt = this.eventToCanvasPoint(e);

    if (this.tool === "move") {
      if (this.dragState) {
        const item = this.items[this.dragState.index];
        if (item) {
          const dx = pt.x - this.dragState.lastX;
          const dy = pt.y - this.dragState.lastY;
          if (Math.hypot(dx, dy) > 0.5) {
            this.dragState.moved = true;
            this.translateItem(item, dx, dy);
            this.dragState.lastX = pt.x;
            this.dragState.lastY = pt.y;
            this.redraw();
          }
        }
      } else {
        const overDel = this.isPointInDeleteHandle(pt);
        if (overDel !== this.hoveringDeleteHandle) {
          this.hoveringDeleteHandle = overDel;
          this.redraw();
        }
      }
      this.updateCursor(pt);
      return;
    }

    if (!this.draft) return;
    if (this.draft.type === "pen") {
      this.draft.points.push(pt);
    } else {
      this.draft.x2 = pt.x;
      this.draft.y2 = pt.y;
    }
    this.redraw();
  }

  onPointerUp(e) {
    if (this.dragState) {
      if (this.dragState.moved) {
        this.undoStack.push(this.dragState.snapshotBefore);
        if (this.undoStack.length > 60) this.undoStack.shift();
        this.redoStack = [];
        this.syncHistoryUi();
      }
      this.dragState = null;
      this.updateCursor(this.eventToCanvasPoint(e));
      this.redraw();
      return;
    }

    if (!this.draft) return;
    const item = this.draft;
    this.draft = null;

    const valid =
      item.type === "pen"
        ? item.points.length > 1
        : Math.hypot(item.x2 - item.x1, item.y2 - item.y1) > 4 * this.scaleFactor();

    if (valid) {
      this.pushItem(item);
    }
    this.redraw();
  }

  commitInlineText() {
    const text = this.inlineTextInput.value.trim();
    const pt = this.pendingTextPoint;
    this.cancelInlineText();
    if (!text || !pt) return;
    this.pushItem({ type: "text", x: pt.x, y: pt.y, color: this.color, text });
    this.redraw();
  }

  cancelInlineText() {
    this.pendingTextPoint = null;
    this.inlineTextInput.classList.add("hidden");
    this.inlineTextInput.value = "";
  }

  pushItem(item) {
    this.saveUndoSnapshot();
    this.items.push(item);
    this.renumberPins();
    this.syncHistoryUi();
  }

  deleteSelected() {
    if (this.selectedIndex < 0 || this.selectedIndex >= this.items.length) return;
    this.saveUndoSnapshot();
    this.items.splice(this.selectedIndex, 1);
    this.selectedIndex = -1;
    this.renumberPins();
    this.syncHistoryUi();
    this.renderPinsList();
    this.redraw();
  }

  renumberPins() {
    let idx = 1;
    for (const item of this.items) {
      if (item.type === "pin") {
        item.index = idx++;
      }
    }
  }

  undo() {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(cloneItems(this.items));
    this.items = this.undoStack.pop();
    this.selectedIndex = -1;
    this.renumberPins();
    this.syncHistoryUi();
    this.renderPinsList();
    this.redraw();
  }

  redo() {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(cloneItems(this.items));
    this.items = this.redoStack.pop();
    this.selectedIndex = -1;
    this.renumberPins();
    this.syncHistoryUi();
    this.renderPinsList();
    this.redraw();
  }

  clear() {
    if (this.items.length === 0) return;
    this.saveUndoSnapshot();
    this.items = [];
    this.selectedIndex = -1;
    this.syncHistoryUi();
    this.renderPinsList();
    this.redraw();
  }

  syncHistoryUi() {
    this.undoBtn.disabled = this.undoStack.length === 0;
    this.redoBtn.disabled = this.redoStack.length === 0;
  }

  renderPinsList(focusLast = false) {
    const pins = this.items.filter((i) => i.type === "pin");
    this.pinsList.innerHTML = "";
    if (pins.length === 0) {
      this.pinsList.classList.add("hidden");
      return;
    }
    this.pinsList.classList.remove("hidden");
    let lastInput = null;
    for (const pin of pins) {
      const row = document.createElement("div");
      row.className = "pin-row";

      const badge = document.createElement("span");
      badge.className = "pin-badge";
      badge.style.background = pin.color;
      badge.style.color = pin.color === "#ffffff" ? "#111" : "#fff";
      badge.textContent = String(pin.index);

      const input = document.createElement("input");
      input.type = "text";
      input.className = "input";
      input.placeholder = `Describe callout #${pin.index} for the agent…`;
      input.value = pin.note || "";
      input.addEventListener("input", () => {
        pin.note = input.value;
      });
      lastInput = input;

      const del = document.createElement("button");
      del.className = "btn btn-icon btn-subtle";
      del.textContent = "×";
      del.title = "Remove pin";
      del.addEventListener("click", () => {
        const idx = this.items.indexOf(pin);
        if (idx !== -1) {
          this.saveUndoSnapshot();
          this.items.splice(idx, 1);
          this.selectedIndex = -1;
          this.renumberPins();
          this.syncHistoryUi();
          this.renderPinsList();
          this.redraw();
        }
      });

      row.append(badge, input, del);
      this.pinsList.appendChild(row);
    }

    if (focusLast && lastInput) {
      requestAnimationFrame(() => lastInput.focus());
    }
  }

  drawItem(ctx, item, s) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (item.type === "pen") {
      if (item.points.length < 2) return ctx.restore();
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(item.points[0].x, item.points[0].y);
        for (let i = 1; i < item.points.length; i++) {
          ctx.lineTo(item.points[i].x, item.points[i].y);
        }
      };
      trace();
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 6 * s;
      ctx.stroke();

      trace();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3.5 * s;
      ctx.stroke();
    } else if (item.type === "box") {
      const x = Math.min(item.x1, item.x2);
      const y = Math.min(item.y1, item.y2);
      const w = Math.abs(item.x2 - item.x1);
      const h = Math.abs(item.y2 - item.y1);
      const r = Math.min(10 * s, w / 4, h / 4);

      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = `${item.color}22`;
      ctx.fill();

      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 5.5 * s;
      ctx.stroke();

      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3.2 * s;
      ctx.stroke();
    } else if (item.type === "arrow") {
      const { x1, y1, x2, y2 } = item;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 15 * s;
      const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.65);
      const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.65);

      const drawHead = () => {
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
      };

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(shaftEndX, shaftEndY);
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 6.2 * s;
      ctx.stroke();

      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3.8 * s;
      ctx.stroke();

      drawHead();
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 2.5 * s;
      ctx.stroke();
      ctx.fillStyle = item.color;
      ctx.fill();
    } else if (item.type === "pin") {
      const radius = 14 * s;
      ctx.beginPath();
      ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = item.color;
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 8 * s;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.lineWidth = 2.5 * s;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.fillStyle = item.color === "#ffffff" ? "#111111" : "#ffffff";
      ctx.font = `700 ${Math.round(14 * s)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(item.index), item.x, item.y + 0.8 * s);
    } else if (item.type === "text") {
      const fontSize = Math.round(15 * s);
      const b = this.getTextBounds(item, s);
      const padX = 9 * s;

      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 7 * s);
      ctx.fillStyle = "rgba(17, 18, 20, 0.88)";
      ctx.fill();
      ctx.lineWidth = 2 * s;
      ctx.strokeStyle = item.color;
      ctx.stroke();

      ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = item.color === "#ffffff" ? "#ffffff" : item.color;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(item.text, b.x + padX, b.y + b.h / 2 + 0.5 * s);
    }

    ctx.restore();
  }

  getDeleteHandle(item, s) {
    const b = this.getItemBounds(item, s);
    if (!b) return null;
    const r = 11 * s;
    const margin = 3 * s;
    const cx = Math.min(this.canvas.width - r - margin, Math.max(r + margin, b.x + b.w));
    const cy = Math.min(this.canvas.height - r - margin, Math.max(r + margin, b.y));
    return { cx, cy, r };
  }

  isPointInDeleteHandle(pt) {
    if (!pt || this.tool !== "move" || this.selectedIndex < 0) return false;
    const item = this.items[this.selectedIndex];
    if (!item) return false;
    const h = this.getDeleteHandle(item, this.scaleFactor());
    if (!h) return false;
    return Math.hypot(pt.x - h.cx, pt.y - h.cy) <= h.r * 1.4;
  }

  deleteSelectedItem() {
    if (this.selectedIndex < 0 || !this.items[this.selectedIndex]) return;
    this.saveUndoSnapshot();
    this.items.splice(this.selectedIndex, 1);
    this.selectedIndex = -1;
    this.hoveringDeleteHandle = false;
    this.dragState = null;
    this.renumberPins();
    this.syncHistoryUi();
    this.renderPinsList();
    this.redraw();
  }

  drawSelectionOutline(ctx, item, s) {
    const b = this.getItemBounds(item, s);
    if (!b) return;
    ctx.save();
    ctx.setLineDash([6 * s, 4 * s]);
    ctx.strokeStyle = "#0a84ff";
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 6 * s);
    ctx.stroke();
    ctx.restore();

    // Top-right circular "×" delete handle
    const h = this.getDeleteHandle(item, s);
    if (h) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(h.cx, h.cy, h.r, 0, Math.PI * 2);
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 6 * s;
      ctx.fillStyle = this.hoveringDeleteHandle ? "#ff5a52" : "#ff3b30";
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.lineWidth = 1.8 * s;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      const d = h.r * 0.42;
      ctx.beginPath();
      ctx.moveTo(h.cx - d, h.cy - d);
      ctx.lineTo(h.cx + d, h.cy + d);
      ctx.moveTo(h.cx + d, h.cy - d);
      ctx.lineTo(h.cx - d, h.cy + d);
      ctx.lineCap = "round";
      ctx.lineWidth = 2.1 * s;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    }
  }

  redraw(includeSelection = true) {
    if (!this.baseImage) return;
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.baseImage, 0, 0, canvas.width, canvas.height);

    const s = this.scaleFactor();
    for (let i = 0; i < this.items.length; i++) {
      this.drawItem(ctx, this.items[i], s);
      if (includeSelection && this.tool === "move" && i === this.selectedIndex) {
        this.drawSelectionOutline(ctx, this.items[i], s);
      }
    }
    if (this.draft) {
      this.drawItem(ctx, this.draft, s);
    }
  }

  buildExportDataUrl(pins) {
    // Re-render without selection dashes before exporting
    this.redraw(false);
    const s = this.scaleFactor();
    const lines = [];
    for (const p of pins) {
      if (p.note?.trim()) {
        lines.push({ badge: String(p.index), text: p.note.trim(), color: p.color });
      }
    }

    if (lines.length === 0) {
      const url = this.canvas.toDataURL("image/png");
      this.redraw(true);
      return url;
    }

    const padX = Math.round(18 * s);
    const padY = Math.round(14 * s);
    const fontSize = Math.round(14 * s);
    const lineH = Math.round(24 * s);
    const footerH = padY * 2 + lines.length * lineH;

    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height + footerH;
    const octx = out.getContext("2d");

    octx.drawImage(this.canvas, 0, 0);
    octx.fillStyle = "#14161a";
    octx.fillRect(0, this.canvas.height, out.width, footerH);
    octx.fillStyle = "rgba(255,255,255,0.12)";
    octx.fillRect(0, this.canvas.height, out.width, Math.max(1, Math.round(1.5 * s)));

    octx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    octx.textBaseline = "middle";

    lines.forEach((entry, idx) => {
      const cy = this.canvas.height + padY + idx * lineH + lineH / 2;
      const r = Math.round(9 * s);
      octx.beginPath();
      octx.arc(padX + r, cy, r, 0, Math.PI * 2);
      octx.fillStyle = entry.color;
      octx.fill();
      octx.fillStyle = entry.color === "#ffffff" ? "#111" : "#fff";
      octx.font = `700 ${Math.round(11 * s)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      octx.textAlign = "center";
      octx.fillText(entry.badge, padX + r, cy + 0.5 * s);
      const tx = padX + r * 2 + Math.round(10 * s);
      octx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      octx.textAlign = "left";
      octx.fillStyle = "#f2f4f8";
      octx.fillText(entry.text, tx, cy, out.width - tx - padX);
    });

    this.redraw(true);
    return out.toDataURL("image/png");
  }

  async save(mode) {
    if (!this.baseImage) return;
    const { device, screen } = this.getContext();
    const pins = this.items
      .filter((i) => i.type === "pin")
      .map((p) => ({
        index: p.index,
        note: p.note || "",
        color: p.color,
        ptX: screen ? (p.x / this.canvas.width) * screen.width : null,
        ptY: screen ? (p.y / this.canvas.height) * screen.height : null,
      }));

    this.addChatBtn.disabled = true;
    this.copyImgBtn.disabled = true;
    try {
      const imageDataUrl = this.buildExportDataUrl(pins);
      const res = await this.api("/api/annotations", {
        method: "POST",
        body: {
          imageDataUrl,
          udid: device?.udid || "",
          deviceName: device?.displayName || device?.name || "",
          screen: screen || null,
          note: "",
          pins,
          copyMode: mode,
        },
      });

      const deviceTitle = device?.displayName || device?.name || "iOS Simulator";
      const screenLabel = screen ? `${screen.width}×${screen.height} pt` : "";

      if (mode === "send") {
        if (window.sidecar?.agent?.sendMessage) {
          await window.sidecar.agent.sendMessage(res.promptText);
          this.showToast("Sent annotated screenshot to chat", false, 3000);
        } else {
          this.showToast("Copied PNG — press ⌘V in chat to attach", false, 3200);
        }
      } else {
        this.showToast("Copied PNG — press ⌘V in chat to attach", false, 3200);
      }

      this.close();
      return res;
    } catch (err) {
      this.showToast(`Save failed: ${err.message}`, true, 4000);
    } finally {
      this.addChatBtn.disabled = false;
      this.copyImgBtn.disabled = false;
    }
  }
}

window.AnnotatorController = AnnotatorController;
})();
