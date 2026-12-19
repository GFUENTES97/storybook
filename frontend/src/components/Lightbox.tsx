import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import type { PhotoPin } from "../api/storybooks";
import { PhotoWithPins } from "./PhotoWithPins";

export interface LightboxSlide {
  displayUrl: string;
  caption?: string;
  pins?: PhotoPin[];
}

interface LightboxProps {
  slides: LightboxSlide[];
  index: number | null;
  onChangeIndex: (next: number | null) => void;
}

export function Lightbox({ slides, index, onChangeIndex }: LightboxProps) {
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (index === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onChangeIndex(null);
      if (e.key === "ArrowRight") onChangeIndex((index + 1) % slides.length);
      if (e.key === "ArrowLeft") onChangeIndex((index - 1 + slides.length) % slides.length);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, slides.length, onChangeIndex]);

  if (index === null || !slides[index]) return null;
  const current = slides[index];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 backdrop-blur-md p-4"
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || slides.length <= 1) return;
        const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        if (delta < -45) onChangeIndex((index + 1) % slides.length);
        if (delta > 45) onChangeIndex((index - 1 + slides.length) % slides.length);
        touchStartX.current = null;
      }}
    >
      <div className="absolute top-4 right-4 left-4 flex items-center justify-between z-20">
        <span className="text-xs text-zinc-400">
          {index + 1} / {slides.length}
        </span>
        <button
          type="button"
          onClick={() => onChangeIndex(null)}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          aria-label="Cerrar galería"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => onChangeIndex((index - 1 + slides.length) % slides.length)}
            className="hidden sm:flex fixed left-4 top-1/2 -translate-y-1/2 z-20 h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            aria-label="Anterior"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => onChangeIndex((index + 1) % slides.length)}
            className="hidden sm:flex fixed right-4 top-1/2 -translate-y-1/2 z-20 h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            aria-label="Siguiente"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}

      <div className="max-h-[82vh] max-w-5xl w-full flex flex-col items-center justify-center gap-3">
        <PhotoWithPins
          src={current.displayUrl}
          alt={current.caption || "Fotografía"}
          pins={current.pins || []}
          imageClassName="max-h-[75vh] w-auto max-w-full rounded-lg object-contain mx-auto"
        />
        {current.caption && (
          <p className="max-w-2xl text-center text-sm text-zinc-300 px-4">{current.caption}</p>
        )}
      </div>
    </div>
  );
}
