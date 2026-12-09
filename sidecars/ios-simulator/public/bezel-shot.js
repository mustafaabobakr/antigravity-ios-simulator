(() => {
  /**
   * Crops a canvas tightly to its exact non-transparent pixel bounding box (zero empty margin).
   */
  function trimTransparentBounds(srcCanvas) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    if (w <= 0 || h <= 0) return srcCanvas;
    const ctx = srcCanvas.getContext("2d", { willReadFrequently: true });
    const data = ctx.getImageData(0, 0, w, h).data;

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (data[rowOffset + x * 4 + 3] > 2) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return srcCanvas;
    if (minX === 0 && minY === 0 && maxX === w - 1 && maxY === h - 1) return srcCanvas;

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const cropped = document.createElement("canvas");
    cropped.width = cropW;
    cropped.height = cropH;
    const cctx = cropped.getContext("2d");
    cctx.drawImage(srcCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
    return cropped;
  }

  /**
   * Composites a raw simulator screenshot Image into the exact Apple DeviceKit
   * official chrome frame + framebufferMask with zero outer padding (cropped tightly to object).
   */
  function renderWithNativeChrome(img, chromeAssets) {
    const { meta, frameImg, maskImg } = chromeAssets;
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const sr = meta.screenRect;

    // Scale Apple's chrome canvas to match the raw Retina screenshot resolution
    const scaleX = sw / sr.width;
    const scaleY = sh / sr.height;
    const scale = (scaleX + scaleY) / 2;

    const chromeW = Math.round(meta.totalWidth * scale);
    const chromeH = Math.round(meta.totalHeight * scale);

    const canvas = document.createElement("canvas");
    canvas.width = chromeW;
    canvas.height = chromeH;
    const ctx = canvas.getContext("2d");

    // 1. Official Apple DeviceKit chrome frame + buttons (no drop shadow / no empty padding)
    ctx.drawImage(frameImg, 0, 0, chromeW, chromeH);

    // 2. Mask the raw Retina screenshot with Apple's exact framebufferMask PDF
    const maskedCanvas = document.createElement("canvas");
    maskedCanvas.width = sw;
    maskedCanvas.height = sh;
    const mctx = maskedCanvas.getContext("2d");
    mctx.drawImage(img, 0, 0, sw, sh);
    if (maskImg) {
      mctx.globalCompositeOperation = "destination-in";
      mctx.drawImage(maskImg, 0, 0, sw, sh);
      mctx.globalCompositeOperation = "source-over";
    }

    // 3. Composite the masked OLED screen cleanly into Apple's exact screenRect
    const sx = Math.round(sr.x * scaleX);
    const sy = Math.round(sr.y * scaleY);
    ctx.drawImage(maskedCanvas, sx, sy, sw, sh);

    // 4. Trim any residual transparent pixels around the bezel PDF so margins are 0px
    const tightCanvas = trimTransparentBounds(canvas);
    const dataUrl = tightCanvas.toDataURL("image/png");

    maskedCanvas.width = 0;
    maskedCanvas.height = 0;
    if (tightCanvas !== canvas) {
      tightCanvas.width = 0;
      tightCanvas.height = 0;
    }
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  }

  function renderProceduralBezel(img, bezelProfile = {}) {
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const style = bezelProfile.style || "dynamic-island";
    const finish = bezelProfile.finish || "midnight";

    const isIpad = style === "ipad";
    const isHome = style === "home-button";
    const isTitanium = finish === "titanium";

    const bezelSide = Math.round(sw * (isIpad ? 0.042 : 0.048));
    const bezelTop = isHome ? Math.round(sh * 0.115) : bezelSide;
    const bezelBottom = isHome ? Math.round(sh * 0.125) : bezelSide;
    const frameThick = Math.round(sw * (isIpad ? 0.011 : 0.014));

    const bodyW = sw + (bezelSide + frameThick) * 2;
    const bodyH = sh + bezelTop + bezelBottom + frameThick * 2;

    const screenRadius = isHome
      ? Math.round(sw * 0.01)
      : isIpad
        ? Math.round(sw * 0.032)
        : Math.round(sw * (style === "notch" ? 0.112 : 0.128));
    const innerGlassRadius = screenRadius + Math.round(bezelSide * 0.72);
    const outerRadius = innerGlassRadius + frameThick;

    const canvas = document.createElement("canvas");
    canvas.width = bodyW;
    canvas.height = bodyH;
    const ctx = canvas.getContext("2d");

    const sx = frameThick + bezelSide;
    const sy = frameThick + bezelTop;

    const frameColors = isTitanium
      ? ["#686c75", "#3c3f47", "#23252b", "#4f535d"]
      : ["#3f434d", "#22252c", "#121419", "#30343d"];

    ctx.save();
    const frameGrad = ctx.createLinearGradient(0, 0, bodyW, bodyH);
    frameGrad.addColorStop(0, frameColors[0]);
    frameGrad.addColorStop(0.32, frameColors[1]);
    frameGrad.addColorStop(0.68, frameColors[2]);
    frameGrad.addColorStop(1, frameColors[3]);
    ctx.beginPath();
    ctx.roundRect(0, 0, bodyW, bodyH, outerRadius);
    ctx.fillStyle = frameGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(frameThick, frameThick, bodyW - frameThick * 2, bodyH - frameThick * 2, innerGlassRadius);
    ctx.fillStyle = "#060709";
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, screenRadius);
    ctx.clip();
    ctx.drawImage(img, sx, sy, sw, sh);
    ctx.restore();

    const dataUrl = canvas.toDataURL("image/png");
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  }

  function renderBezeledScreenshot(img, bezelProfile = {}, chromeAssets = null) {
    if (chromeAssets && chromeAssets.meta && chromeAssets.frameImg) {
      return renderWithNativeChrome(img, chromeAssets);
    }
    return renderProceduralBezel(img, bezelProfile);
  }

  window.renderBezeledScreenshot = renderBezeledScreenshot;
})();
