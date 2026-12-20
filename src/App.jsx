import { useCallback, useEffect, useRef, useState } from 'react';
import { CANVAS_WIDTH, CANVAS_HEIGHT, PALETTE } from '../shared/constants.js';
import PixelCanvas from './components/PixelCanvas.jsx';
import TopBar from './components/TopBar.jsx';
import PaletteBar from './components/PaletteBar.jsx';
import { playPopSound } from './utils/sound.js';

const POLL_INTERVAL_MS = 1000;
const PALETTE_RGB = PALETTE.map((c) => {
  const clean = c.hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
});

function findNearestColorIndex(r, g, b) {
  let bestIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < PALETTE_RGB.length; i += 1) {
    const [pr, pg, pb] = PALETTE_RGB[i];
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

async function fileToPixels(file, width, height) {
  const total = width * height;
  if (file.name.toLowerCase().endsWith('.json') || file.type === 'application/json') {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.pixels) || parsed.pixels.length !== total) {
      throw new Error('Invalid JSON canvas');
    }
    return parsed.pixels.map((v) =>
      Number.isInteger(v) && v >= 0 && v < PALETTE.length ? v : 0
    );
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = bitmapUrl;
    });
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const ctx = off.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = PALETTE[0].hex;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const result = new Array(total);
    for (let i = 0; i < total; i += 1) {
      const idx = i * 4;
      const a = data[idx + 3];
      if (a < 128) {
        result[i] = 0;
      } else {
        result[i] = findNearestColorIndex(data[idx], data[idx + 1], data[idx + 2]);
      }
    }
    return result;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function createClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function App() {
  const canvasRef = useRef(null);
  const clientIdRef = useRef(createClientId());
  const versionRef = useRef(0);
  const pendingWritesRef = useRef(0);
  const selectedColorRef = useRef(5);
  const soundEnabledRef = useRef(true);
  const cooldownEndRef = useRef(0);
  const cooldownTotalRef = useRef(150);

  const [selectedColor, setSelectedColor] = useState(5);
  const [onlineCount, setOnlineCount] = useState(1);
  const [isConnected, setIsConnected] = useState(false);
  const [hoveredCoord, setHoveredCoord] = useState(null);
  const [scale, setScale] = useState(6);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [canvasSize, setCanvasSize] = useState({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
  const [cooldownTotalMs, setCooldownTotalMs] = useState(150);
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);

  useEffect(() => {
    selectedColorRef.current = selectedColor;
  }, [selectedColor]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    cooldownTotalRef.current = cooldownTotalMs;
  }, [cooldownTotalMs]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, cooldownEndRef.current - Date.now());
      setCooldownRemainingMs((prev) => (prev === remaining ? prev : remaining));
    }, 50);
    return () => window.clearInterval(timer);
  }, []);

  const startCooldown = useCallback((remainingMs, totalMs) => {
    if (typeof totalMs === 'number' && totalMs > 0) {
      cooldownTotalRef.current = totalMs;
      setCooldownTotalMs(totalMs);
    }
    const safeRemaining = Math.max(0, remainingMs || 0);
    cooldownEndRef.current = Date.now() + safeRemaining;
    setCooldownRemainingMs(safeRemaining);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const syncCanvas = async () => {
      if (cancelled || inFlight) {
        return;
      }
      inFlight = true;
      try {
        const params = new URLSearchParams({
          clientId: clientIdRef.current,
          since: String(versionRef.current)
        });
        const res = await fetch(`/api/canvas?${params.toString()}`, {
          cache: 'no-store'
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (cancelled) {
          return;
        }
        setIsConnected(true);
        if (typeof data.onlineCount === 'number') {
          setOnlineCount(data.onlineCount);
        }
        if (typeof data.cooldownMs === 'number') {
          cooldownTotalRef.current = data.cooldownMs;
          setCooldownTotalMs(data.cooldownMs);
        }
        if (data.remainingCooldownMs > 0) {
          startCooldown(data.remainingCooldownMs, data.cooldownMs);
        }
        if (!data.unchanged && Array.isArray(data.pixels) && pendingWritesRef.current === 0) {
          setCanvasSize({ width: data.width, height: data.height });
          canvasRef.current?.setFullCanvas(data.pixels, data.width, data.height);
          if (typeof data.version === 'number') {
            versionRef.current = data.version;
          }
        }
      } catch {
        if (!cancelled) {
          setIsConnected(false);
        }
      } finally {
        inFlight = false;
      }
    };

    syncCanvas();
    const pollTimer = window.setInterval(syncCanvas, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
    };
  }, [startCooldown]);

  const handlePlacePixel = useCallback(
    async (x, y) => {
      if (cooldownEndRef.current > Date.now()) {
        return;
      }
      const colorIndex = selectedColorRef.current;
      canvasRef.current?.updatePixel(x, y, colorIndex);
      if (soundEnabledRef.current) {
        playPopSound();
      }
      startCooldown(cooldownTotalRef.current, cooldownTotalRef.current);

      pendingWritesRef.current += 1;
      try {
        const res = await fetch('/api/pixel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            x,
            y,
            colorIndex,
            clientId: clientIdRef.current
          })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          if (
            data &&
            typeof data.x === 'number' &&
            typeof data.y === 'number' &&
            typeof data.prevColorIndex === 'number'
          ) {
            canvasRef.current?.updatePixel(data.x, data.y, data.prevColorIndex);
          }
          if (data && data.reason === 'cooldown' && typeof data.remainingMs === 'number') {
            startCooldown(data.remainingMs);
          }
          return;
        }
        setIsConnected(true);
        if (data && typeof data.version === 'number' && data.version > versionRef.current) {
          versionRef.current = data.version;
        }
        if (data && typeof data.onlineCount === 'number') {
          setOnlineCount(data.onlineCount);
        }
      } catch {
        setIsConnected(false);
      } finally {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      }
    },
    [startCooldown]
  );

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const handleZoomIn = useCallback(() => {
    canvasRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    canvasRef.current?.zoomOut();
  }, []);

  const handleResetView = useCallback(() => {
    canvasRef.current?.resetView();
  }, []);

  const handleDownload = useCallback(() => {
    canvasRef.current?.downloadPng();
  }, []);

  const handleUpload = useCallback(async (file) => {
    try {
      const pixels = await fileToPixels(file, canvasSize.width, canvasSize.height);
      pendingWritesRef.current += 1;
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pixels,
          clientId: clientIdRef.current
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        return;
      }
      canvasRef.current?.setFullCanvas(pixels, data.width, data.height);
      if (typeof data.version === 'number') {
        versionRef.current = data.version;
      }
      if (typeof data.onlineCount === 'number') {
        setOnlineCount(data.onlineCount);
      }
      setIsConnected(true);
    } catch {
    } finally {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
    }
  }, [canvasSize.height, canvasSize.width]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0d11]">
      <TopBar
        onlineCount={onlineCount}
        isConnected={isConnected}
        hoveredCoord={hoveredCoord}
        scale={scale}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetView={handleResetView}
        onDownload={handleDownload}
        onUpload={handleUpload}
      />

      <PixelCanvas
        ref={canvasRef}
        width={canvasSize.width}
        height={canvasSize.height}
        onPlacePixel={handlePlacePixel}
        onHoverChange={setHoveredCoord}
        onScaleChange={setScale}
      />

      <PaletteBar
        selectedColor={selectedColor}
        onSelectColor={setSelectedColor}
        cooldownRemainingMs={cooldownRemainingMs}
        cooldownTotalMs={cooldownTotalMs}
      />
    </main>
  );
}
