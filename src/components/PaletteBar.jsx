import { Clock, CheckCircle2 } from 'lucide-react';
import { PALETTE } from '../../shared/constants.js';

export default function PaletteBar({
  selectedColor,
  onSelectColor,
  cooldownRemainingMs,
  cooldownTotalMs
}) {
  const isCoolingDown = cooldownRemainingMs > 0;
  const formattedCooldown =
    cooldownTotalMs < 1000
      ? `${Math.ceil(cooldownRemainingMs)}ms`
      : `${(cooldownRemainingMs / 1000).toFixed(1)}s`;
  const progress =
    isCoolingDown && cooldownTotalMs > 0
      ? Math.max(0, Math.min(100, (cooldownRemainingMs / cooldownTotalMs) * 100))
      : 0;
  const activeColor = PALETTE[selectedColor] || PALETTE[0];

  return (
    <footer className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 flex justify-center p-2.5 sm:p-4">
      <div className="pointer-events-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/92 shadow-2xl backdrop-blur-md">
        <div className="relative flex items-center justify-between border-b border-zinc-800/80 px-3.5 py-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-medium">
            {isCoolingDown ? (
              <>
                <Clock className="h-3.5 w-3.5 text-amber-400 sm:h-4 sm:w-4" />
                <span className="text-amber-300">
                  Cooldown: <strong className="font-mono">{formattedCooldown}</strong>
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 sm:h-4 sm:w-4" />
                <span className="text-emerald-300">Ready to place pixels</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <span
              className="h-3.5 w-3.5 rounded border border-white/30 shadow-sm"
              style={{ backgroundColor: activeColor.hex }}
            />
            <span className="font-medium">{activeColor.name}</span>
          </div>

          {isCoolingDown && (
            <div
              className="absolute bottom-0 left-0 h-0.5 bg-amber-400 transition-[width] duration-75 ease-linear"
              style={{ width: `${progress}%` }}
            />
          )}
        </div>

        <div className="grid grid-cols-8 gap-1.5 p-2.5 sm:grid-cols-12 sm:gap-2 sm:p-3">
          {PALETTE.map((color, index) => {
            const isSelected = selectedColor === index;
            return (
              <button
                key={color.hex}
                type="button"
                title={color.name}
                aria-label={color.name}
                aria-pressed={isSelected}
                onClick={() => onSelectColor(index)}
                className={`group relative h-7 w-full rounded-lg border transition-transform duration-100 sm:h-8 ${
                  isSelected
                    ? 'z-10 scale-110 border-white ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                    : 'border-white/15 hover:scale-105 hover:border-white/60'
                }`}
                style={{ backgroundColor: color.hex }}
              />
            );
          })}
        </div>
      </div>
    </footer>
  );
}
