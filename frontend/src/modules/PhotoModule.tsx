import { useState } from "react";
import { ImagePlus, MapPin, Trash2 } from "lucide-react";

import type { PhotoModuleContent, PhotoPin } from "../api/storybooks";
import { Lightbox } from "../components/Lightbox";
import { MediaPickerModal } from "../components/MediaPickerModal";
import { PhotoWithPins } from "../components/PhotoWithPins";
import type { ModuleEditorProps, ModuleViewerProps } from "./types";

const LAYOUTS: Array<{ value: PhotoModuleContent["layout"]; label: string }> = [
  { value: "centered", label: "Centrada" },
  { value: "full", label: "Ancho completo" },
  { value: "split_left", label: "Foto izq. + texto" },
  { value: "split_right", label: "Texto + foto der." },
];

export function PhotoModuleEditor({
  content,
  mediaMap,
  onChange,
  onRegisterMedia,
}: ModuleEditorProps<PhotoModuleContent>) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const asset = content.media_id ? mediaMap[content.media_id] : null;
  const activePin = content.pins.find((p) => p.id === selectedPinId) ?? null;

  const handleAddPin = (xPct: number, yPct: number) => {
    const newPin: PhotoPin = {
      id: crypto.randomUUID(),
      x_pct: xPct,
      y_pct: yPct,
      title: `Punto ${content.pins.length + 1}`,
      text: "",
    };
    onChange({ ...content, pins: [...content.pins, newPin] });
    setSelectedPinId(newPin.id);
  };

  const updatePin = (pinId: string, patch: Partial<PhotoPin>) => {
    onChange({
      ...content,
      pins: content.pins.map((p) => (p.id === pinId ? { ...p, ...patch } : p)),
    });
  };

  const removePin = (pinId: string) => {
    onChange({ ...content, pins: content.pins.filter((p) => p.id !== pinId) });
    if (selectedPinId === pinId) setSelectedPinId(null);
  };

  const isSplit = content.layout === "split_left" || content.layout === "split_right";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {LAYOUTS.map((l) => (
            <button
              key={l.value}
              type="button"
              onClick={() => onChange({ ...content, layout: l.value })}
              className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                content.layout === l.value
                  ? "border-accent bg-accent/15 text-accent-soft"
                  : "border-border-subtle bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-ink hover:border-accent/60 cursor-pointer"
        >
          <ImagePlus className="h-4 w-4 text-accent" />
          <span>{asset ? "Cambiar foto" : "Elegir foto"}</span>
        </button>
      </div>

      {asset ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-2">
            <PhotoWithPins
              src={asset.display_url}
              alt={content.caption || "Foto"}
              pins={content.pins}
              editable
              selectedPinId={selectedPinId}
              onSelectPin={setSelectedPinId}
              onAddPin={handleAddPin}
              imageClassName="max-h-[480px] w-full rounded-xl object-contain bg-canvas"
            />
            <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-accent" />
              Pulsa en cualquier punto de la foto para añadir un pin interactivo.
            </p>
          </div>

          <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/70 p-3.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Pines ({content.pins.length})
            </h4>

            {activePin ? (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={activePin.title}
                  onChange={(e) => updatePin(activePin.id, { title: e.target.value })}
                  placeholder="Título del pin"
                  className="w-full min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
                <textarea
                  rows={3}
                  value={activePin.text}
                  onChange={(e) => updatePin(activePin.id, { text: e.target.value })}
                  placeholder="Explicación o anécdota de este detalle…"
                  className="w-full rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                />
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>
                    Pos: {activePin.x_pct}% · {activePin.y_pct}%
                  </span>
                  <button
                    type="button"
                    onClick={() => removePin(activePin.id)}
                    className="inline-flex items-center gap-1 text-red-300 hover:text-red-200 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Borrar pin
                  </button>
                </div>
              </div>
            ) : content.pins.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Aún no hay pines. Toca sobre la imagen para señalar un detalle.
              </p>
            ) : (
              <div className="space-y-1.5">
                {content.pins.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPinId(p.id)}
                    className="w-full min-h-[40px] flex items-center justify-between rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-left text-xs hover:border-accent/60 cursor-pointer"
                  >
                    <span className="truncate text-ink">
                      {idx + 1}. {p.title || "Sin título"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="w-full rounded-xl border-2 border-dashed border-border-subtle bg-canvas/50 py-12 text-center hover:border-accent/60 transition-colors cursor-pointer space-y-2"
        >
          <ImagePlus className="mx-auto h-7 w-7 text-accent" />
          <p className="text-sm text-ink">Seleccionar foto desde tu biblioteca global</p>
        </button>
      )}

      <input
        type="text"
        value={content.caption}
        onChange={(e) => onChange({ ...content, caption: e.target.value })}
        placeholder="Pie de foto (opcional)"
        className="w-full min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
      />

      {isSplit && (
        <textarea
          rows={3}
          value={content.side_text}
          onChange={(e) => onChange({ ...content, side_text: e.target.value })}
          placeholder="Texto explicativo junto a la foto…"
          className="w-full rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
        />
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(picked) => {
          const first = picked[0];
          if (!first) return;
          onRegisterMedia([first]);
          onChange({ ...content, media_id: first.id });
        }}
      />
    </div>
  );
}

export function PhotoModuleViewer({ content, mediaMap }: ModuleViewerProps<PhotoModuleContent>) {
  const [lightboxOpen, setLightboxOpen] = useState<number | null>(null);
  const asset = content.media_id ? mediaMap[content.media_id] : null;
  if (!asset) return null;

  const isSplit = content.layout === "split_left" || content.layout === "split_right";

  if (isSplit) {
    return (
      <figure className="mx-auto max-w-5xl grid gap-6 md:grid-cols-2 md:items-center">
        <div className={content.layout === "split_right" ? "md:order-2" : ""}>
          <PhotoWithPins
            src={asset.display_url}
            alt={content.caption || "Fotografía"}
            pins={content.pins}
            imageClassName="w-full rounded-2xl object-cover shadow-xl shadow-black/40"
            onImageClick={() => setLightboxOpen(0)}
          />
        </div>
        <div className="space-y-3">
          {content.caption && (
            <h3 className="font-serif text-2xl font-medium text-ink">{content.caption}</h3>
          )}
          {content.side_text && (
            <p className="text-base leading-relaxed text-ink-muted whitespace-pre-line">
              {content.side_text}
            </p>
          )}
        </div>
        <Lightbox
          slides={[{ displayUrl: asset.display_url, caption: content.caption, pins: content.pins }]}
          index={lightboxOpen}
          onChangeIndex={setLightboxOpen}
        />
      </figure>
    );
  }

  return (
    <figure className={content.layout === "full" ? "mx-auto max-w-6xl" : "mx-auto max-w-4xl"}>
      <PhotoWithPins
        src={asset.display_url}
        alt={content.caption || "Fotografía"}
        pins={content.pins}
        imageClassName="w-full max-h-[82vh] rounded-2xl object-contain bg-black/40 shadow-2xl shadow-black/50"
        onImageClick={() => setLightboxOpen(0)}
      />
      {content.caption && (
        <figcaption className="mt-3 text-center text-sm text-ink-muted">
          {content.caption}
        </figcaption>
      )}
      <Lightbox
        slides={[{ displayUrl: asset.display_url, caption: content.caption, pins: content.pins }]}
        index={lightboxOpen}
        onChangeIndex={setLightboxOpen}
      />
    </figure>
  );
}
