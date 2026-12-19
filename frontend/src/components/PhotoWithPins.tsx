import { useState, type MouseEvent } from "react";
import { MapPin, X } from "lucide-react";

import type { PhotoPin } from "../api/storybooks";

interface PhotoWithPinsProps {
  src: string;
  alt: string;
  pins: PhotoPin[];
  editable?: boolean;
  selectedPinId?: string | null;
  onSelectPin?: (pinId: string | null) => void;
  onAddPin?: (xPct: number, yPct: number) => void;
  imageClassName?: string;
  onImageClick?: () => void;
}

export function PhotoWithPins({
  src,
  alt,
  pins,
  editable = false,
  selectedPinId,
  onSelectPin,
  onAddPin,
  imageClassName = "w-full rounded-xl object-cover",
  onImageClick,
}: PhotoWithPinsProps) {
  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const activeId = editable ? (selectedPinId ?? null) : openPinId;
  const activePin = pins.find((p) => p.id === activeId) ?? null;

  const handleContainerClick = (e: MouseEvent<HTMLDivElement>) => {
    if (editable && onAddPin) {
      const rect = e.currentTarget.getBoundingClientRect();
      const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      onAddPin(Number(xPct.toFixed(2)), Number(yPct.toFixed(2)));
      return;
    }
    if (openPinId) {
      setOpenPinId(null);
    } else {
      onImageClick?.();
    }
  };

  return (
    <div className="space-y-2">
      <div
        className={`relative inline-block w-full overflow-hidden rounded-xl ${
          editable ? "cursor-crosshair" : onImageClick ? "cursor-zoom-in" : ""
        }`}
        onClick={handleContainerClick}
      >
        <img src={src} alt={alt} loading="lazy" className={imageClassName} />

        {pins.map((pin, idx) => {
          const isSelected = activeId === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (editable) {
                  onSelectPin?.(isSelected ? null : pin.id);
                } else {
                  setOpenPinId(isSelected ? null : pin.id);
                }
              }}
              style={{ left: `${pin.x_pct}%`, top: `${pin.y_pct}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center focus:outline-none cursor-pointer group"
              aria-label={pin.title || `Nota ${idx + 1}`}
            >
              <span
                className={`relative flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-bold shadow-lg transition-transform ${
                  isSelected
                    ? "scale-115 border-white bg-accent text-canvas"
                    : "border-white/90 bg-canvas/85 text-accent-soft group-hover:scale-110"
                }`}
              >
                {idx + 1}
              </span>
            </button>
          );
        })}

        {/* Tarjeta flotante en escritorio para modo lectura */}
        {!editable && activePin && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="hidden sm:block absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm rounded-xl border border-border-subtle bg-canvas/92 p-3.5 shadow-2xl backdrop-blur-md z-10"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-accent-soft">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{activePin.title || "Detalle"}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenPinId(null)}
                className="text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {activePin.text && (
              <p className="mt-1.5 text-xs leading-relaxed text-ink">{activePin.text}</p>
            )}
          </div>
        )}
      </div>

      {/* Tarjeta inferior accesible en móvil para que nunca se corte */}
      {!editable && activePin && (
        <div className="sm:hidden rounded-xl border border-accent/30 bg-surface-elevated p-3.5 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-accent-soft">
              {activePin.title || "Detalle"}
            </span>
            <button
              type="button"
              onClick={() => setOpenPinId(null)}
              className="text-ink-muted hover:text-ink p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {activePin.text && (
            <p className="text-xs leading-relaxed text-ink">{activePin.text}</p>
          )}
        </div>
      )}
    </div>
  );
}
