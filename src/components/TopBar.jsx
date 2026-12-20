import { useRef } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Volume2,
  VolumeX,
  Download,
  Upload,
  Crosshair
} from 'lucide-react';

export default function TopBar({
  onlineCount,
  isConnected,
  hoveredCoord,
  scale,
  soundEnabled,
  onToggleSound,
  onZoomIn,
  onZoomOut,
  onResetView,
  onDownload,
  onUpload
}) {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file && onUpload) {
      onUpload(file);
    }
    e.target.value = '';
  };

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-4">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/90 px-3.5 py-2 shadow-xl backdrop-blur-md">
        <span className="text-sm font-semibold tracking-tight text-white sm:text-base">
          lplace
        </span>
        <span className="h-4 w-px bg-zinc-700/80" />
        <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200 sm:text-sm">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              isConnected ? 'animate-pulse bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-amber-400'
            }`}
          />
          <span>{isConnected ? `${onlineCount} online` : 'Connecting...'}</span>
        </div>
      </div>

      <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/90 px-3 py-2 font-mono text-xs font-semibold text-zinc-100 shadow-xl backdrop-blur-md sm:text-sm">
        <Crosshair className="h-3.5 w-3.5 text-zinc-400 sm:h-4 sm:w-4" />
        <span>
          {hoveredCoord ? `(${hoveredCoord.x}, ${hoveredCoord.y})` : '(-, -)'}
        </span>
        <span className="ml-1 rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 sm:text-xs">
          {Math.round(scale * 10)}%
        </span>
      </div>

      <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-zinc-800/90 bg-zinc-900/90 p-1.5 shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-white active:scale-95"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In"
          aria-label="Zoom In"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-white active:scale-95"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onResetView}
          title="Reset View"
          aria-label="Reset View"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-white active:scale-95"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <span className="mx-0.5 h-5 w-px bg-zinc-700/80" />
        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute' : 'Unmute'}
          aria-label={soundEnabled ? 'Mute' : 'Unmute'}
          className={`flex h-8 w-8 items-center justify-center rounded-xl transition active:scale-95 ${
            soundEnabled
              ? 'text-zinc-200 hover:bg-zinc-800 hover:text-white'
              : 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-300'
          }`}
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.json"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Upload Canvas"
          aria-label="Upload Canvas"
          className="flex h-8 items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 active:scale-95 sm:px-3"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Upload Canvas</span>
          <span className="sm:hidden">Upload</span>
        </button>
        <button
          type="button"
          onClick={onDownload}
          title="Download Canvas (PNG)"
          aria-label="Download Canvas (PNG)"
          className="flex h-8 items-center gap-1.5 rounded-xl bg-indigo-600 px-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95 sm:px-3"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Download Canvas (PNG)</span>
          <span className="sm:hidden">PNG</span>
        </button>
      </div>
    </header>
  );
}
