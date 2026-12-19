import { useEffect, useState } from "react";
import { Check, MapPin, Search, X } from "lucide-react";

import { mediaApi, type MediaAsset } from "../api/media";

interface MediaPickerModalProps {
  open: boolean;
  multiple?: boolean;
  onlyWithGps?: boolean;
  title?: string;
  onClose: () => void;
  onSelect: (selected: MediaAsset[]) => void;
}

export function MediaPickerModal({
  open,
  multiple = false,
  onlyWithGps = false,
  title = "Elegir foto de tu biblioteca",
  onClose,
  onSelect,
}: MediaPickerModalProps) {
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");
  const [gpsOnly, setGpsOnly] = useState(onlyWithGps);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setSelectedIds([]);
    setGpsOnly(onlyWithGps);
  }, [open, onlyWithGps]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      mediaApi
        .list({
          tag: tag || undefined,
          q: q.trim() || undefined,
          has_gps: gpsOnly ? true : null,
          limit: 120,
        })
        .then((res) => {
          if (!active) return;
          setItems(res.items);
          setAllTags(res.all_tags);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, tag, q, gpsOnly]);

  if (!open) return null;

  const toggleItem = (asset: MediaAsset) => {
    if (!multiple) {
      onSelect([asset]);
      onClose();
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(asset.id) ? prev.filter((id) => id !== asset.id) : [...prev, asset.id]
    );
  };

  const confirmMultiple = () => {
    const byId = new Map(items.map((i) => [i.id, i]));
    const picked = selectedIds
      .map((id) => byId.get(id))
      .filter((a): a is MediaAsset => Boolean(a));
    if (picked.length > 0) {
      onSelect(picked);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-border-subtle bg-surface shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-border-subtle px-5 py-3 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar por nombre o etiqueta…"
                className="w-full min-h-[42px] rounded-lg border border-border-subtle bg-canvas pl-9 pr-3 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setGpsOnly((v) => !v)}
              className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium cursor-pointer ${
                gpsOnly
                  ? "border-accent bg-accent/15 text-accent-soft"
                  : "border-border-subtle bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>Solo con GPS</span>
            </button>
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setTag("")}
                className={`rounded-full border px-2.5 py-1 text-[11px] cursor-pointer ${
                  tag === ""
                    ? "border-accent bg-accent/15 text-accent-soft"
                    : "border-border-subtle text-ink-muted"
                }`}
              >
                Todas
              </button>
              {allTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTag(tag === t ? "" : t)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] cursor-pointer ${
                    tag === t
                      ? "border-accent bg-accent/15 text-accent-soft"
                      : "border-border-subtle text-ink-muted"
                  }`}
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <p className="py-12 text-center text-sm text-ink-muted">Cargando biblioteca…</p>
          ) : items.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-muted">
              No hay fotos disponibles con este filtro. Sube fotos primero en la sección Biblioteca.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {items.map((asset) => {
                const isSelected = selectedIds.includes(asset.id);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => toggleItem(asset)}
                    className={`relative aspect-square overflow-hidden rounded-lg border-2 transition-all cursor-pointer ${
                      isSelected
                        ? "border-accent ring-2 ring-accent/40"
                        : "border-transparent hover:border-ink-muted/40"
                    }`}
                  >
                    <img
                      src={asset.thumb_url}
                      alt={asset.original_filename}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    {asset.gps_lat !== null && asset.gps_lng !== null && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-canvas/80 text-accent">
                        <MapPin className="h-3 w-3" />
                      </span>
                    )}
                    {isSelected && (
                      <span className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-canvas">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {multiple && (
          <div className="flex items-center justify-between border-t border-border-subtle px-5 py-3 bg-surface-elevated/60">
            <span className="text-xs text-ink-muted">
              {selectedIds.length} foto(s) seleccionada(s)
            </span>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={confirmMultiple}
              className="min-h-[44px] rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-50 cursor-pointer"
            >
              Añadir seleccionadas
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
