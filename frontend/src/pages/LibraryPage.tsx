import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Loader2,
  MapPin,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { ApiError, formatBytes } from "../api/client";
import { mediaApi, type MediaAsset, type MediaUsage } from "../api/media";
import { useAuth } from "../context/AuthContext";
import { searchPlaces, type PlaceSuggestion } from "../lib/geocoding";
import { runWithConcurrency } from "../lib/imageProcessor";

interface UploadItem {
  id: string;
  filename: string;
  stage: "queued" | "processing" | "uploading" | "confirming" | "done" | "error";
  error?: string;
}

function parseTagInput(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function LibraryPage() {
  const { refreshUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<MediaAsset[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [usedBytes, setUsedBytes] = useState(0);
  const [quotaBytes, setQuotaBytes] = useState(1_073_741_824);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTag, setSelectedTag] = useState<string>("");
  const [gpsFilter, setGpsFilter] = useState<"all" | "with" | "without">("all");
  const [sortBy, setSortBy] = useState<"taken_at" | "created_at">("taken_at");
  const [searchText, setSearchText] = useState("");

  const [batchTagsInput, setBatchTagsInput] = useState("");
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const [activePhoto, setActivePhoto] = useState<MediaAsset | null>(null);
  const [editTags, setEditTags] = useState("");
  const [editLat, setEditLat] = useState("");
  const [editLng, setEditLng] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [savingDetail, setSavingDetail] = useState(false);
  const [usageInfo, setUsageInfo] = useState<MediaUsage | null>(null);

  const fetchMedia = useCallback(async () => {
    setError(null);
    try {
      const res = await mediaApi.list({
        tag: selectedTag || undefined,
        has_gps: gpsFilter === "all" ? null : gpsFilter === "with",
        q: searchText.trim() || undefined,
        sort: sortBy,
        limit: 120,
      });
      setItems(res.items);
      setTotal(res.total);
      setAllTags(res.all_tags);
      setUsedBytes(res.storage_used_bytes);
      setQuotaBytes(res.storage_quota_bytes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error cargando la biblioteca.");
    } finally {
      setLoading(false);
    }
  }, [selectedTag, gpsFilter, sortBy, searchText]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchMedia();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchMedia]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const tags = parseTagInput(batchTagsInput);
    const batchItems: UploadItem[] = files.map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      filename: file.name,
      stage: "queued",
    }));
    setUploads((prev) => [...batchItems, ...prev].slice(0, 30));

    await runWithConcurrency(files, 2, async (file, idx) => {
      const itemId = batchItems[idx].id;
      const updateStage = (stage: UploadItem["stage"], errMsg?: string) => {
        setUploads((prev) =>
          prev.map((u) => (u.id === itemId ? { ...u, stage, error: errMsg } : u))
        );
      };
      try {
        await mediaApi.uploadPhoto(file, tags, (s) => updateStage(s));
        updateStage("done");
      } catch (err) {
        updateStage("error", err instanceof Error ? err.message : "Error al subir foto");
      }
    });

    await Promise.all([fetchMedia(), refreshUser()]);
  };

  const openPhotoDetail = async (photo: MediaAsset) => {
    setActivePhoto(photo);
    setEditTags(photo.tags.join(", "));
    setEditLat(photo.gps_lat !== null ? String(photo.gps_lat) : "");
    setEditLng(photo.gps_lng !== null ? String(photo.gps_lng) : "");
    setPlaceQuery("");
    setPlaceSuggestions([]);
    setUsageInfo(null);
    try {
      const u = await mediaApi.usage(photo.id);
      setUsageInfo(u);
    } catch {
      setUsageInfo(null);
    }
  };

  const handleSearchPlace = async () => {
    const results = await searchPlaces(placeQuery);
    setPlaceSuggestions(results);
  };

  const handleSaveDetail = async () => {
    if (!activePhoto) return;
    setSavingDetail(true);
    setError(null);
    try {
      const hasCoords = editLat.trim() !== "" && editLng.trim() !== "";
      const clearGps = editLat.trim() === "" && editLng.trim() === "";
      const updated = await mediaApi.update(activePhoto.id, {
        tags: parseTagInput(editTags),
        gps_lat: hasCoords ? Number(editLat) : undefined,
        gps_lng: hasCoords ? Number(editLng) : undefined,
        clear_gps: clearGps,
      });
      setActivePhoto(updated);
      await fetchMedia();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudieron guardar los cambios.");
    } finally {
      setSavingDetail(false);
    }
  };

  const handleDeletePhoto = async () => {
    if (!activePhoto) return;
    const msg = usageInfo?.in_use
      ? `Esta foto se usa en ${usageInfo.references.length} storybook(s). ¿Seguro que quieres enviarla a la papelera?`
      : "¿Enviar esta foto a la papelera (30 días)?";
    if (!window.confirm(msg)) return;
    try {
      await mediaApi.remove(activePhoto.id);
      setActivePhoto(null);
      await Promise.all([fetchMedia(), refreshUser()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar la foto.");
    }
  };

  const quotaPct = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Cabecera + cuota */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-widest text-accent-soft">Biblioteca global</p>
          <h1 className="font-serif text-3xl font-medium">Tus fotos ({total})</h1>
          <p className="text-sm text-ink-muted">
            Sube lotes de Android o iPhone (.HEIC): extraemos GPS automáticamente y comprimimos en
            tu navegador a WebP.
          </p>
        </div>

        <div className="rounded-xl border border-border-subtle bg-surface px-4 py-3 min-w-[220px] space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-ink-muted">Cuota usada</span>
            <span className="font-medium text-ink">{quotaPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${quotaPct}%` }} />
          </div>
          <p className="text-[11px] text-ink-muted">
            {formatBytes(usedBytes)} de {formatBytes(quotaBytes)}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Zona de subida en lote */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files.length > 0) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-2xl border-2 border-dashed p-5 sm:p-6 transition-colors space-y-4 ${
          isDragging
            ? "border-accent bg-accent/10"
            : "border-border-subtle bg-surface/80 hover:border-ink-muted/40"
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="batch-tags" className="block text-xs font-medium text-ink-muted">
              Etiquetas para el lote (opcional, separadas por comas)
            </label>
            <div className="relative">
              <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="batch-tags"
                type="text"
                value={batchTagsInput}
                onChange={(e) => setBatchTagsInput(e.target.value)}
                placeholder="Ej. Japón 2026, Kioto, Familia"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="md:pt-5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full md:w-auto inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft transition-colors cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>Seleccionar o soltar fotos</span>
            </button>
          </div>
        </div>

        {uploads.length > 0 && (
          <div className="space-y-2 border-t border-border-subtle pt-3">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>Cola de subida ({uploads.length})</span>
              <button
                type="button"
                onClick={() => setUploads([])}
                className="hover:text-ink cursor-pointer"
              >
                Limpiar lista
              </button>
            </div>
            <div className="grid gap-1.5 max-h-40 overflow-y-auto pr-1">
              {uploads.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-canvas/80 px-3 py-2 text-xs"
                >
                  <span className="truncate text-ink">{u.filename}</span>
                  <span className="shrink-0 flex items-center gap-1.5">
                    {u.stage === "done" && (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Lista
                      </span>
                    )}
                    {u.stage === "error" && (
                      <span className="text-red-300">{u.error || "Error"}</span>
                    )}
                    {(u.stage === "queued" ||
                      u.stage === "processing" ||
                      u.stage === "uploading" ||
                      u.stage === "confirming") && (
                      <span className="inline-flex items-center gap-1 text-accent-soft">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {u.stage === "queued" && "En cola…"}
                        {u.stage === "processing" && "EXIF + WebP…"}
                        {u.stage === "uploading" && "Subiendo a R2…"}
                        {u.stage === "confirming" && "Guardando…"}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Filtros */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar por nombre o etiqueta…"
              className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-surface pl-10 pr-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="inline-flex rounded-lg border border-border-subtle bg-surface p-1">
              {(
                [
                  ["all", "Todas"],
                  ["with", "Con GPS"],
                  ["without", "Sin GPS"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setGpsFilter(value)}
                  className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
                    gpsFilter === value
                      ? "bg-surface-elevated text-accent-soft"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "taken_at" | "created_at")}
              className="min-h-[44px] rounded-lg border border-border-subtle bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="taken_at">Ordenar por fecha de captura</option>
              <option value="created_at">Ordenar por fecha de subida</option>
            </select>
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedTag("")}
              className={`min-h-[34px] rounded-full border px-3 text-xs transition-colors cursor-pointer ${
                selectedTag === ""
                  ? "border-accent bg-accent/15 text-accent-soft"
                  : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              Todas las etiquetas
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(selectedTag === tag ? "" : tag)}
                className={`min-h-[34px] rounded-full border px-3 text-xs transition-colors cursor-pointer ${
                  selectedTag === tag
                    ? "border-accent bg-accent/15 text-accent-soft"
                    : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Cuadrícula de fotos */}
      {loading ? (
        <p className="text-sm text-ink-muted">Cargando fotos…</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-surface p-10 text-center space-y-2">
          <p className="text-sm font-medium text-ink">No hay fotos con estos filtros todavía.</p>
          <p className="text-xs text-ink-muted">
            Sube tus primeras imágenes arriba para empezar a crear storybooks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {items.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => void openPhotoDetail(photo)}
              className="group relative aspect-square overflow-hidden rounded-xl border border-border-subtle bg-surface text-left focus:outline-none focus:ring-2 focus:ring-accent cursor-pointer"
            >
              <img
                src={photo.thumb_url}
                alt={photo.original_filename}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              {photo.gps_lat !== null && photo.gps_lng !== null && (
                <span
                  className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-canvas/80 text-accent backdrop-blur-sm"
                  title="Tiene ubicación GPS"
                >
                  <MapPin className="h-3.5 w-3.5" />
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-2.5 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                <p className="truncate text-[11px] font-medium text-white">
                  {photo.original_filename}
                </p>
                {photo.tags.length > 0 && (
                  <p className="truncate text-[10px] text-zinc-300">
                    {photo.tags.map((t) => `#${t}`).join(" ")}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Modal / Bottom sheet detalle de foto */}
      {activePhoto && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-border-subtle bg-surface shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border-subtle bg-surface/95 px-5 py-3.5 backdrop-blur">
              <h2 className="truncate text-sm font-semibold text-ink">
                {activePhoto.original_filename}
              </h2>
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-6 p-5 sm:grid-cols-2">
              <div className="space-y-3">
                <div className="overflow-hidden rounded-xl border border-border-subtle bg-canvas">
                  <img
                    src={activePhoto.display_url}
                    alt={activePhoto.original_filename}
                    className="max-h-[45vh] w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-ink-muted">
                  <span>
                    {activePhoto.width} × {activePhoto.height}px
                  </span>
                  <span>· {formatBytes(activePhoto.total_bytes)} WebP</span>
                  {activePhoto.taken_at && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(activePhoto.taken_at).toLocaleDateString("es-ES")}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-muted">
                    Etiquetas (separadas por comas)
                  </label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas/60 p-3.5">
                  <p className="text-xs font-medium text-ink flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-accent" />
                    Ubicación GPS (candidata a mapas)
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={placeQuery}
                      onChange={(e) => setPlaceQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSearchPlace();
                        }
                      }}
                      placeholder="Buscar lugar (ej. Kioto, Japón)…"
                      className="flex-1 min-h-[40px] rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSearchPlace()}
                      className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-elevated px-3 text-xs text-ink hover:border-accent/60 cursor-pointer"
                    >
                      Buscar
                    </button>
                  </div>

                  {placeSuggestions.length > 0 && (
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {placeSuggestions.map((s, idx) => (
                        <button
                          key={`${s.lat}-${s.lng}-${idx}`}
                          type="button"
                          onClick={() => {
                            setEditLat(s.lat.toFixed(6));
                            setEditLng(s.lng.toFixed(6));
                            setPlaceSuggestions([]);
                          }}
                          className="w-full rounded-lg bg-surface px-2.5 py-2 text-left text-xs hover:bg-surface-elevated cursor-pointer"
                        >
                          <span className="font-medium text-ink">{s.label}</span>
                          {s.sublabel && (
                            <span className="ml-1.5 text-ink-muted">{s.sublabel}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editLat}
                      onChange={(e) => setEditLat(e.target.value)}
                      placeholder="Latitud"
                      className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-mono text-ink"
                    />
                    <input
                      type="text"
                      value={editLng}
                      onChange={(e) => setEditLng(e.target.value)}
                      placeholder="Longitud"
                      className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-mono text-ink"
                    />
                  </div>
                </div>

                {usageInfo?.in_use && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Usada en:{" "}
                      {usageInfo.references.map((r) => r.storybook_title).join(", ")}.
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <button
                    type="button"
                    disabled={savingDetail}
                    onClick={() => void handleSaveDetail()}
                    className="flex-1 min-h-[44px] rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 cursor-pointer"
                  >
                    {savingDetail ? "Guardando…" : "Guardar cambios"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePhoto()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-200 hover:bg-red-500/20 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Eliminar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
