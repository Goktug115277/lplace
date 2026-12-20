import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef
} from 'react';
import { CANVAS_WIDTH, CANVAS_HEIGHT, PALETTE } from '../../shared/constants.js';

const MIN_SCALE = 2;
const MAX_SCALE = 45;
const DRAG_THRESHOLD_PX = 8;
const DOWNLOAD_SCALE = 10;

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

const PALETTE_RGB = PALETTE.map((c) => hexToRgb(c.hex));

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getTouchDistance(t1, t2) {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

function getTouchMidpoint(t1, t2) {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2
  };
}

const PixelCanvas = forwardRef(function PixelCanvas(
  { width = CANVAS_WIDTH, height = CANVAS_HEIGHT, onPlacePixel, onHoverChange, onScaleChange },
  ref
) {
  const canvasRef = useRef(null);
  const offscreenRef = useRef(null);
  const rafRef = useRef(null);
  const viewRef = useRef({
    scale: 6,
    offsetX: 0,
    offsetY: 0,
    initialized: false
  });
  const hoverRef = useRef(null);
  const pointerStateRef = useRef({
    isDown: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: 0
  });
  const touchStateRef = useRef({
    active: false,
    isPinching: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: 0,
    lastDistance: 0,
    lastMidX: 0,
    lastMidY: 0
  });
  const sizeRef = useRef({ width, height });

  useEffect(() => {
    sizeRef.current = { width, height };
  }, [width, height]);

  const ensureOffscreen = useCallback(() => {
    const { width: w, height: h } = sizeRef.current;
    if (!offscreenRef.current) {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const offCtx = off.getContext('2d');
      offCtx.fillStyle = PALETTE[0].hex;
      offCtx.fillRect(0, 0, w, h);
      offscreenRef.current = off;
    } else if (offscreenRef.current.width !== w || offscreenRef.current.height !== h) {
      offscreenRef.current.width = w;
      offscreenRef.current.height = h;
      const offCtx = offscreenRef.current.getContext('2d');
      offCtx.fillStyle = PALETTE[0].hex;
      offCtx.fillRect(0, 0, w, h);
    }
    return offscreenRef.current;
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const viewW = canvas.width / dpr;
    const viewH = canvas.height / dpr;
    const { width: cw, height: ch } = sizeRef.current;
    const { scale, offsetX, offsetY } = viewRef.current;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0b0d11';
    ctx.fillRect(0, 0, viewW, viewH);

    const drawW = cw * scale;
    const drawH = ch * scale;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 32;
    ctx.fillStyle = '#18181b';
    ctx.fillRect(offsetX - 3, offsetY - 3, drawW + 6, drawH + 6);
    ctx.restore();

    ctx.imageSmoothingEnabled = false;
    const offscreen = ensureOffscreen();
    ctx.drawImage(offscreen, offsetX, offsetY, drawW, drawH);

    ctx.strokeStyle = '#71717a';
    ctx.lineWidth = 2;
    ctx.strokeRect(offsetX - 2, offsetY - 2, drawW + 4, drawH + 4);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX - 0.5, offsetY - 0.5, drawW + 1, drawH + 1);

    if (scale >= 5) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.lineWidth = 1;
      const startX = Math.max(0, Math.floor(-offsetX / scale));
      const endX = Math.min(cw, Math.ceil((viewW - offsetX) / scale));
      const startY = Math.max(0, Math.floor(-offsetY / scale));
      const endY = Math.min(ch, Math.ceil((viewH - offsetY) / scale));

      for (let x = startX; x <= endX; x += 1) {
        const px = Math.floor(offsetX + x * scale) + 0.5;
        ctx.moveTo(px, Math.max(0, offsetY));
        ctx.lineTo(px, Math.min(viewH, offsetY + drawH));
      }
      for (let y = startY; y <= endY; y += 1) {
        const py = Math.floor(offsetY + y * scale) + 0.5;
        ctx.moveTo(Math.max(0, offsetX), py);
        ctx.lineTo(Math.min(viewW, offsetX + drawW), py);
      }
      ctx.stroke();
    }

    const hovered = hoverRef.current;
    if (hovered && hovered.x >= 0 && hovered.x < cw && hovered.y >= 0 && hovered.y < ch) {
      const hx = offsetX + hovered.x * scale;
      const hy = offsetY + hovered.y * scale;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = Math.max(1.5, scale * 0.12);
      ctx.strokeRect(hx, hy, scale, scale);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, scale * 0.06);
      ctx.strokeRect(hx, hy, scale, scale);
    }

    ctx.restore();
  }, [ensureOffscreen]);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current !== null) {
      return;
    }
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      draw();
    });
  }, [draw]);

  const applyScaleAtPoint = useCallback(
    (nextScale, screenX, screenY) => {
      const view = viewRef.current;
      const clampedScale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
      if (clampedScale === view.scale) {
        return;
      }
      const worldX = (screenX - view.offsetX) / view.scale;
      const worldY = (screenY - view.offsetY) / view.scale;
      view.scale = clampedScale;
      view.offsetX = screenX - worldX * clampedScale;
      view.offsetY = screenY - worldY * clampedScale;
      if (onScaleChange) {
        onScaleChange(clampedScale);
      }
      scheduleDraw();
    },
    [onScaleChange, scheduleDraw]
  );

  const resetView = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const viewW = canvas.clientWidth || window.innerWidth;
    const viewH = canvas.clientHeight || window.innerHeight;
    const { width: cw, height: ch } = sizeRef.current;
    const usableW = Math.max(160, viewW - 48);
    const usableH = Math.max(160, viewH - 220);
    const fitScale = clamp(Math.min(usableW / cw, usableH / ch), MIN_SCALE, 14);
    viewRef.current.scale = fitScale;
    viewRef.current.offsetX = (viewW - cw * fitScale) / 2;
    viewRef.current.offsetY = (viewH - ch * fitScale) / 2 - 24;
    viewRef.current.initialized = true;
    if (onScaleChange) {
      onScaleChange(fitScale);
    }
    scheduleDraw();
  }, [onScaleChange, scheduleDraw]);

  const getPixelCoordFromScreen = useCallback((clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { scale, offsetX, offsetY } = viewRef.current;
    const { width: cw, height: ch } = sizeRef.current;
    const px = Math.floor((x - offsetX) / scale);
    const py = Math.floor((y - offsetY) / scale);
    if (px < 0 || px >= cw || py < 0 || py >= ch) {
      return null;
    }
    return { x: px, y: py };
  }, []);

  const updateHover = useCallback(
    (coord) => {
      const prev = hoverRef.current;
      const same =
        (prev === null && coord === null) ||
        (prev !== null && coord !== null && prev.x === coord.x && prev.y === coord.y);
      if (same) {
        return;
      }
      hoverRef.current = coord;
      if (onHoverChange) {
        onHoverChange(coord);
      }
      scheduleDraw();
    },
    [onHoverChange, scheduleDraw]
  );

  useImperativeHandle(
    ref,
    () => ({
      zoomIn() {
        const canvas = canvasRef.current;
        if (!canvas) {
          return;
        }
        applyScaleAtPoint(viewRef.current.scale * 1.35, canvas.clientWidth / 2, canvas.clientHeight / 2);
      },
      zoomOut() {
        const canvas = canvasRef.current;
        if (!canvas) {
          return;
        }
        applyScaleAtPoint(viewRef.current.scale / 1.35, canvas.clientWidth / 2, canvas.clientHeight / 2);
      },
      resetView,
      setFullCanvas(pixelsArray, canvasW, canvasH) {
        if (canvasW && canvasH) {
          sizeRef.current = { width: canvasW, height: canvasH };
        }
        const off = ensureOffscreen();
        const offCtx = off.getContext('2d');
        const { width: cw, height: ch } = sizeRef.current;
        const imageData = offCtx.createImageData(cw, ch);
        const data = imageData.data;
        const total = Math.min(pixelsArray.length, cw * ch);

        for (let i = 0; i < total; i += 1) {
          const rgb = PALETTE_RGB[pixelsArray[i]] || PALETTE_RGB[0];
          const idx = i * 4;
          data[idx] = rgb[0];
          data[idx + 1] = rgb[1];
          data[idx + 2] = rgb[2];
          data[idx + 3] = 255;
        }

        offCtx.putImageData(imageData, 0, 0);
        scheduleDraw();
      },
      updatePixel(x, y, colorIndex) {
        const { width: cw, height: ch } = sizeRef.current;
        if (x < 0 || x >= cw || y < 0 || y >= ch) {
          return;
        }
        const color = PALETTE[colorIndex];
        if (!color) {
          return;
        }
        const off = ensureOffscreen();
        const offCtx = off.getContext('2d');
        offCtx.fillStyle = color.hex;
        offCtx.fillRect(x, y, 1, 1);
        scheduleDraw();
      },
      downloadPng() {
        const off = ensureOffscreen();
        const { width: cw, height: ch } = sizeRef.current;
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = cw * DOWNLOAD_SCALE;
        exportCanvas.height = ch * DOWNLOAD_SCALE;
        const exportCtx = exportCanvas.getContext('2d');
        exportCtx.imageSmoothingEnabled = false;
        exportCtx.drawImage(off, 0, 0, exportCanvas.width, exportCanvas.height);
        const link = document.createElement('a');
        link.download = 'lplace.png';
        link.href = exportCanvas.toDataURL('image/png');
        link.click();
      }
    }),
    [applyScaleAtPoint, ensureOffscreen, resetView, scheduleDraw]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const handleResize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      if (!viewRef.current.initialized) {
        resetView();
      } else {
        scheduleDraw();
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [resetView, scheduleDraw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const onWheel = (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyScaleAtPoint(viewRef.current.scale * factor, screenX, screenY);
      updateHover(getPixelCoordFromScreen(e.clientX, e.clientY));
    };

    const onTouchStart = (e) => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        touchStateRef.current = {
          active: true,
          isPinching: false,
          startX: t.clientX,
          startY: t.clientY,
          lastX: t.clientX,
          lastY: t.clientY,
          moved: 0,
          lastDistance: 0,
          lastMidX: t.clientX,
          lastMidY: t.clientY
        };
      } else if (e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const mid = getTouchMidpoint(t1, t2);
        touchStateRef.current = {
          active: true,
          isPinching: true,
          startX: mid.x,
          startY: mid.y,
          lastX: mid.x,
          lastY: mid.y,
          moved: DRAG_THRESHOLD_PX + 1,
          lastDistance: getTouchDistance(t1, t2),
          lastMidX: mid.x,
          lastMidY: mid.y
        };
      }
    };

    const onTouchMove = (e) => {
      e.preventDefault();
      const state = touchStateRef.current;
      if (!state.active) {
        return;
      }
      if (e.touches.length >= 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = getTouchDistance(t1, t2);
        const mid = getTouchMidpoint(t1, t2);
        const rect = canvas.getBoundingClientRect();

        if (!state.isPinching) {
          state.isPinching = true;
          state.lastDistance = dist;
          state.lastMidX = mid.x;
          state.lastMidY = mid.y;
          state.moved = DRAG_THRESHOLD_PX + 1;
          return;
        }

        const dx = mid.x - state.lastMidX;
        const dy = mid.y - state.lastMidY;
        viewRef.current.offsetX += dx;
        viewRef.current.offsetY += dy;

        if (state.lastDistance > 0) {
          const factor = dist / state.lastDistance;
          applyScaleAtPoint(viewRef.current.scale * factor, mid.x - rect.left, mid.y - rect.top);
        }

        state.lastDistance = dist;
        state.lastMidX = mid.x;
        state.lastMidY = mid.y;
        scheduleDraw();
      } else if (e.touches.length === 1 && !state.isPinching) {
        const t = e.touches[0];
        const dx = t.clientX - state.lastX;
        const dy = t.clientY - state.lastY;
        state.moved += Math.hypot(dx, dy);
        state.lastX = t.clientX;
        state.lastY = t.clientY;
        viewRef.current.offsetX += dx;
        viewRef.current.offsetY += dy;
        scheduleDraw();
      }
    };

    const onTouchEnd = (e) => {
      const state = touchStateRef.current;
      if (e.touches.length === 0) {
        if (state.active && !state.isPinching && state.moved < DRAG_THRESHOLD_PX) {
          const coord = getPixelCoordFromScreen(state.startX, state.startY);
          if (coord && onPlacePixel) {
            updateHover(coord);
            onPlacePixel(coord.x, coord.y);
          }
        }
        state.active = false;
        state.isPinching = false;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        state.isPinching = false;
        state.lastX = t.clientX;
        state.lastY = t.clientY;
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);

    return () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [applyScaleAtPoint, getPixelCoordFromScreen, onPlacePixel, scheduleDraw, updateHover]);

  const handlePointerDown = (e) => {
    if (e.pointerType === 'touch') {
      return;
    }
    if (e.button === 0) {
      const coord = getPixelCoordFromScreen(e.clientX, e.clientY);
      if (coord && onPlacePixel) {
        updateHover(coord);
        onPlacePixel(coord.x, coord.y);
      }
      return;
    }
    if (e.button !== 1 && e.button !== 2) {
      return;
    }
    pointerStateRef.current = {
      isDown: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: 0,
      button: e.button
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (e.pointerType === 'touch') {
      return;
    }
    const state = pointerStateRef.current;
    if (state.isDown && state.pointerId === e.pointerId) {
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.moved += Math.hypot(dx, dy);
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      viewRef.current.offsetX += dx;
      viewRef.current.offsetY += dy;
      scheduleDraw();
    }
    updateHover(getPixelCoordFromScreen(e.clientX, e.clientY));
  };

  const handlePointerUp = (e) => {
    if (e.pointerType === 'touch') {
      return;
    }
    const state = pointerStateRef.current;
    if (!state.isDown || state.pointerId !== e.pointerId) {
      return;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    state.isDown = false;
    state.pointerId = null;
  };

  const handlePointerLeave = () => {
    if (!pointerStateRef.current.isDown) {
      updateHover(null);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className="pixelated block h-full w-full cursor-crosshair"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
});

export default PixelCanvas;
