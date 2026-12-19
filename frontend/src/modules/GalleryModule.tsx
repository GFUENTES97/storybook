import { useState } from "react";
import { ArrowLeft, ArrowRight, Images, Trash2 } from "lucide-react";

import type { GalleryItem, GalleryModuleContent } from "../api/storybooks";
import { Lightbox } from "../components/Lightbox";
import { MediaPickerModal } from "../components/MediaPickerModal";
import type { ModuleEditorProps, ModuleViewerProps } from "./types";

const GALLERY_LAYOUTS: Array<{ value: GalleryModuleContent["layout"]; label: string }> = [
  { value: "grid", label: "Cuadrícula" },
  { value: "masonry", label: "Mosaico" },
  { value: "carousel", label: "Carrusel" },
];

export function GalleryModuleEditor({
  content,
  mediaMap,
  onChange,
  onRegisterMedia,
}: ModuleEditorProps<GalleryModuleContent>) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const moveItem = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= content.items.length) return;
    const copy = [...content.items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    onChange({ ...content, items: copy });
  };

  const removeItem = (id: string) => {
    onChange({ ...content, items: content.items.filter((i) => i.id !== id) });
  };

  const updateCaption = (id: string, caption: string) => {
    onChange({
      ...content,
      items: content.items.map((i) => (i.id === id ? { ...i, caption } : i)),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {GALLERY_LAYOUTS.map((l) => (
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
          <Images className="h-4 w-4 text-accent" />
          <span>Añadir fotos ({content.items.length})</span>
        </button>
      </div>

      {content.items.length === 0 ? (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="w-full rounded-xl border-2 border-dashed border-border-subtle bg-canvas/50 py-10 text-center hover:border-accent/60 cursor-pointer space-y-2"
        >
          <Images className="mx-auto h-7 w-7 text-accent" />
          <p className="text-sm text-ink">Seleccionar varias fotos para la galería</p>
        </button>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {content.items.map((item, idx) => {
            const asset = mediaMap[item.media_id];
            return (
              <div
                key={item.id}
                className="rounded-xl border border-border-subtle bg-canvas p-2.5 space-y-2"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface">
                  {asset ? (
                    <img
                      src={asset.thumb_url}
                      alt={item.caption || "Foto"}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-ink-muted">
                      Foto eliminada
                    </div>
                  )}
                  <div className="absolute top-1.5 right-1.5 flex gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-canvas/85 text-ink disabled:opacity-40 cursor-pointer"
                      title="Mover antes"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === content.items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-canvas/85 text-ink disabled:opacity-40 cursor-pointer"
                      title="Mover después"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-md bg-red-950/90 text-red-200 cursor-pointer"
                      title="Quitar de la galería"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={item.caption}
                  onChange={(e) => updateCaption(item.id, e.target.value)}
                  placeholder="Pie de foto…"
                  className="w-full min-h-[38px] rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      )}

      <input
        type="text"
        value={content.caption}
        onChange={(e) => onChange({ ...content, caption: e.target.value })}
        placeholder="Descripción general de la galería (opcional)"
        className="w-full min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
      />

      <MediaPickerModal
        open={pickerOpen}
        multiple
        title="Añadir fotos a la galería"
        onClose={() => setPickerOpen(false)}
        onSelect={(picked) => {
          onRegisterMedia(picked);
          const added: GalleryItem[] = picked.map((a) => ({
            id: crypto.randomUUID(),
            media_id: a.id,
            caption: "",
            pins: [],
          }));
          onChange({ ...content, items: [...content.items, ...added] });
        }}
      />
    </div>
  );
}

export function GalleryModuleViewer({ content, mediaMap }: ModuleViewerProps<GalleryModuleContent>) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const validItems = content.items
    .map((item) => ({ item, asset: mediaMap[item.media_id] }))
    .filter((entry): entry is { item: GalleryItem; asset: NonNullable<typeof entry.asset> } =>
      Boolean(entry.asset)
    );

  if (validItems.length === 0) return null;

  const slides = validItems.map(({ item, asset }) => ({
    displayUrl: asset.display_url,
    caption: item.caption,
    pins: item.pins,
  }));

  return (
    <div className="mx-auto max-w-5xl space-y-3">
      {content.layout === "carousel" ? (
        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-3 -mx-2 px-2">
          {validItems.map(({ item, asset }, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="snap-center shrink-0 w-[82vw] sm:w-[420px] overflow-hidden rounded-2xl border border-border-subtle bg-surface text-left cursor-zoom-in group"
            >
              <div className="aspect-[4/3] overflow-hidden">
                <img
                  src={asset.display_url}
                  alt={item.caption || "Foto"}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              {item.caption && (
                <p className="px-3.5 py-2.5 text-xs text-ink-muted line-clamp-2">{item.caption}</p>
              )}
            </button>
          ))}
        </div>
      ) : content.layout === "masonry" ? (
        <div className="columns-2 md:columns-3 gap-3 space-y-3">
          {validItems.map(({ item, asset }, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="block w-full break-inside-avoid overflow-hidden rounded-xl border border-border-subtle bg-surface text-left cursor-zoom-in group"
            >
              <img
                src={asset.thumb_url}
                alt={item.caption || "Foto"}
                loading="lazy"
                className="w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              {item.caption && (
                <p className="px-3 py-2 text-xs text-ink-muted">{item.caption}</p>
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {validItems.map(({ item, asset }, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="group relative aspect-square overflow-hidden rounded-xl border border-border-subtle bg-surface text-left cursor-zoom-in"
            >
              <img
                src={asset.thumb_url}
                alt={item.caption || "Foto"}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              {item.caption && (
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2.5">
                  <p className="truncate text-xs text-zinc-200">{item.caption}</p>
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {content.caption && (
        <p className="text-center text-sm text-ink-muted">{content.caption}</p>
      )}

      <Lightbox slides={slides} index={lightboxIdx} onChangeIndex={setLightboxIdx} />
    </div>
  );
}
