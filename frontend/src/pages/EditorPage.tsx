import { useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Globe,
  GripVertical,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "../api/client";
import type { MediaAsset } from "../api/media";
import {
  storybooksApi,
  type StorybookDetail,
  type StorybookModule,
} from "../api/storybooks";
import { MediaPickerModal } from "../components/MediaPickerModal";
import { MODULE_DEFINITIONS, MODULE_REGISTRY } from "../modules/registry";

interface SortableModuleCardProps {
  storybookId: string;
  module: StorybookModule;
  index: number;
  total: number;
  mediaMap: StorybookDetail["media_map"];
  allModules: StorybookModule[];
  onContentChange: (moduleId: string, content: Record<string, unknown>) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onDelete: (moduleId: string) => void;
  onRegisterMedia: (assets: MediaAsset[]) => void;
}

function SortableModuleCard({
  storybookId,
  module,
  index,
  total,
  mediaMap,
  allModules,
  onContentChange,
  onMove,
  onDelete,
  onRegisterMedia,
}: SortableModuleCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: module.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const def = MODULE_REGISTRY[module.type];
  const Icon = def?.icon;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-2xl border bg-surface transition-shadow ${
        isDragging ? "border-accent shadow-2xl shadow-black/70 z-20" : "border-border-subtle"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {/* Drag handle dedicado para no interferir con scroll táctil en móvil */}
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink touch-none cursor-grab active:cursor-grabbing"
            title="Arrastrar para reordenar"
            aria-label="Arrastrar módulo"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          {Icon && <Icon className="h-4 w-4 text-accent shrink-0" />}
          <span className="text-xs font-semibold text-ink truncate">
            {def?.label ?? module.type}
          </span>
          <span className="text-[11px] text-ink-muted">#{index + 1}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink disabled:opacity-30 cursor-pointer"
            title="Subir bloque"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink disabled:opacity-30 cursor-pointer"
            title="Bajar bloque"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(module.id)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-red-500/15 hover:text-red-300 cursor-pointer"
            title="Eliminar bloque"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {def ? (
          <def.Editor
            storybookId={storybookId}
            moduleId={module.id}
            content={module.content}
            mediaMap={mediaMap}
            allModules={allModules}
            onChange={(next) => onContentChange(module.id, next)}
            onRegisterMedia={onRegisterMedia}
          />
        ) : (
          <p className="text-xs text-ink-muted">
            Módulo desconocido ({module.type}). Actualiza la aplicación para editarlo.
          </p>
        )}
      </div>
    </div>
  );
}

export function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const [sb, setSb] = useState<StorybookDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [publishing, setPublishing] = useState(false);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const headerTimerRef = useRef<number | null>(null);
  const moduleTimersRef = useRef<Record<string, number>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } })
  );

  const loadStorybook = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const data = await storybooksApi.get(id);
      setSb(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el storybook.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadStorybook();
    return () => {
      if (headerTimerRef.current) window.clearTimeout(headerTimerRef.current);
      Object.values(moduleTimersRef.current).forEach((t) => window.clearTimeout(t));
    };
  }, [loadStorybook]);

  const registerMedia = useCallback((assets: MediaAsset[]) => {
    setSb((prev) => {
      if (!prev) return prev;
      const nextMap = { ...prev.media_map };
      for (const a of assets) nextMap[a.id] = a;
      return { ...prev, media_map: nextMap };
    });
  }, []);

  const scheduleHeaderSave = (patch: Partial<StorybookDetail>) => {
    if (!sb) return;
    setSb((prev) =>
      prev
        ? {
            ...prev,
            ...patch,
            publish_status: prev.published_version ? "unpublished_changes" : "draft",
          }
        : prev
    );
    setSaveState("saving");
    if (headerTimerRef.current) window.clearTimeout(headerTimerRef.current);
    headerTimerRef.current = window.setTimeout(async () => {
      try {
        const updated = await storybooksApi.update(sb.id, {
          title: (patch.title ?? sb.title) || "Sin título",
          subtitle: patch.subtitle !== undefined ? patch.subtitle ?? "" : undefined,
          location_label:
            patch.location_label !== undefined ? patch.location_label ?? "" : undefined,
          date_label: patch.date_label !== undefined ? patch.date_label ?? "" : undefined,
        });
        setSb((prev) =>
          prev
            ? {
                ...prev,
                draft_version: updated.draft_version,
                publish_status: updated.publish_status,
              }
            : prev
        );
        setSaveState("saved");
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Error al autoguardar portada.");
        setSaveState("idle");
      }
    }, 750);
  };

  const handleSelectCover = async (asset: MediaAsset) => {
    if (!sb) return;
    registerMedia([asset]);
    setSaveState("saving");
    try {
      const updated = await storybooksApi.update(sb.id, { cover_media_id: asset.id });
      setSb(updated);
      setSaveState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error al guardar portada.");
      setSaveState("idle");
    }
  };

  const handleAddModule = async (type: string) => {
    if (!sb) return;
    const def = MODULE_REGISTRY[type];
    if (!def) return;
    setAddMenuOpen(false);
    setSaveState("saving");
    try {
      const created = await storybooksApi.addModule(sb.id, {
        type: def.type,
        content: def.createDefault(),
      });
      setSb((prev) =>
        prev
          ? {
              ...prev,
              modules: [...prev.modules, created],
              publish_status: prev.published_version ? "unpublished_changes" : "draft",
            }
          : prev
      );
      setSaveState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo añadir el módulo.");
      setSaveState("idle");
    }
  };

  const handleModuleContentChange = (moduleId: string, nextContent: Record<string, unknown>) => {
    if (!sb) return;
    setSb((prev) =>
      prev
        ? {
            ...prev,
            publish_status: prev.published_version ? "unpublished_changes" : "draft",
            modules: prev.modules.map((m) =>
              m.id === moduleId ? { ...m, content: nextContent } : m
            ),
          }
        : prev
    );
    setSaveState("saving");

    if (moduleTimersRef.current[moduleId]) {
      window.clearTimeout(moduleTimersRef.current[moduleId]);
    }
    const storybookId = sb.id;
    moduleTimersRef.current[moduleId] = window.setTimeout(async () => {
      try {
        await storybooksApi.updateModule(storybookId, moduleId, nextContent);
        setSaveState("saved");
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Error autoguardando módulo.");
        setSaveState("idle");
      }
    }, 800);
  };

  const commitReorder = async (ordered: StorybookModule[]) => {
    if (!sb) return;
    setSb((prev) =>
      prev
        ? {
            ...prev,
            modules: ordered.map((m, idx) => ({ ...m, position: idx })),
            publish_status: prev.published_version ? "unpublished_changes" : "draft",
          }
        : prev
    );
    setSaveState("saving");
    try {
      await storybooksApi.reorderModules(
        sb.id,
        ordered.map((m) => m.id)
      );
      setSaveState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error al reordenar módulos.");
      await loadStorybook();
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (!sb || !event.over || event.active.id === event.over.id) return;
    const oldIndex = sb.modules.findIndex((m) => m.id === event.active.id);
    const newIndex = sb.modules.findIndex((m) => m.id === event.over?.id);
    if (oldIndex < 0 || newIndex < 0) return;
    void commitReorder(arrayMove(sb.modules, oldIndex, newIndex));
  };

  const handleMoveButton = (index: number, delta: -1 | 1) => {
    if (!sb) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= sb.modules.length) return;
    void commitReorder(arrayMove(sb.modules, index, nextIdx));
  };

  const handleDeleteModule = async (moduleId: string) => {
    if (!sb || !window.confirm("¿Eliminar este bloque del storybook?")) return;
    setSaveState("saving");
    try {
      await storybooksApi.deleteModule(sb.id, moduleId);
      setSb((prev) =>
        prev
          ? {
              ...prev,
              modules: prev.modules.filter((m) => m.id !== moduleId),
              publish_status: prev.published_version ? "unpublished_changes" : "draft",
            }
          : prev
      );
      setSaveState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar el bloque.");
    }
  };

  const handlePublish = async () => {
    if (!sb) return;
    setPublishing(true);
    setError(null);
    try {
      const published = await storybooksApi.publish(sb.id);
      setSb(published);
      setSaveState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error al publicar el storybook.");
    } finally {
      setPublishing(false);
    }
  };

  const handleCreateShare = async () => {
    if (!sb) return;
    try {
      const link = await storybooksApi.createShare(sb.id);
      setSb((prev) =>
        prev ? { ...prev, share_links: [link, ...prev.share_links] } : prev
      );
      const url = `${window.location.origin}${link.share_path}`;
      await navigator.clipboard.writeText(url).catch(() => undefined);
      setCopiedId(link.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear el enlace.");
    }
  };

  const handleRevokeShare = async (shareId: string) => {
    if (!sb) return;
    try {
      const updated = await storybooksApi.revokeShare(sb.id, shareId);
      setSb((prev) =>
        prev
          ? {
              ...prev,
              share_links: prev.share_links.map((l) => (l.id === shareId ? updated : l)),
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo revocar el enlace.");
    }
  };

  if (loading) {
    return <p className="py-16 text-center text-sm text-ink-muted">Abriendo editor…</p>;
  }
  if (!sb) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-sm text-red-200">{error || "Storybook no encontrado."}</p>
        <Link to="/" className="text-sm text-accent-soft hover:underline">
          Volver a tus storybooks
        </Link>
      </div>
    );
  }

  const coverAsset = sb.cover_media_id ? sb.media_map[sb.cover_media_id] : null;
  const activeShares = sb.share_links.filter((s) => s.is_active);

  return (
    <div className="space-y-6 pb-20">
      {/* Barra superior del editor (sticky, paridad móvil + escritorio) */}
      <div className="sticky top-[61px] z-20 -mx-4 sm:-mx-6 border-y border-border-subtle bg-canvas/95 px-4 sm:px-6 py-2.5 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to="/"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink-muted hover:text-ink"
              title="Volver"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{sb.title}</p>
              <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
                {saveState === "saving" ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-accent" />
                    <span>Guardando borrador…</span>
                  </>
                ) : sb.publish_status === "published" ? (
                  <span className="text-emerald-400">Publicado al día</span>
                ) : sb.publish_status === "unpublished_changes" ? (
                  <span className="text-amber-300">Borrador guardado · Cambios sin publicar</span>
                ) : (
                  <span>Borrador sin publicar</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={`/preview/${sb.id}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-ink hover:border-ink-muted/50"
            >
              <Eye className="h-4 w-4" />
              <span className="hidden sm:inline">Vista previa</span>
            </Link>

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-ink hover:border-accent/60 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden sm:inline">
                Compartir{activeShares.length > 0 ? ` (${activeShares.length})` : ""}
              </span>
            </button>

            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublish()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 cursor-pointer"
            >
              <Globe className="h-4 w-4" />
              <span>{publishing ? "Publicando…" : "Publicar"}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Editor de Portada */}
      <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        <div className="relative min-h-[220px] sm:min-h-[280px] bg-canvas flex items-end p-5 sm:p-8">
          {coverAsset && (
            <img
              src={coverAsset.display_url}
              alt="Portada"
              className="absolute inset-0 h-full w-full object-cover opacity-50"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/55 to-transparent" />

          <button
            type="button"
            onClick={() => setCoverPickerOpen(true)}
            className="absolute right-4 top-4 z-10 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/20 bg-canvas/80 px-3 text-xs font-medium text-ink backdrop-blur-md hover:border-accent cursor-pointer"
          >
            <ImagePlus className="h-4 w-4 text-accent" />
            <span>{coverAsset ? "Cambiar portada" : "Añadir foto de portada"}</span>
          </button>

          <div className="relative z-10 w-full space-y-3">
            <input
              type="text"
              value={sb.title}
              onChange={(e) => scheduleHeaderSave({ title: e.target.value })}
              placeholder="Título del storybook"
              className="w-full bg-transparent font-serif text-3xl sm:text-4xl font-medium text-ink placeholder:text-ink-muted/60 focus:outline-none"
            />
            <input
              type="text"
              value={sb.subtitle ?? ""}
              onChange={(e) => scheduleHeaderSave({ subtitle: e.target.value })}
              placeholder="Subtítulo o introducción corta…"
              className="w-full bg-transparent text-sm sm:text-base text-ink-muted placeholder:text-ink-muted/50 focus:outline-none"
            />
            <div className="grid gap-2 sm:grid-cols-2 max-w-lg pt-1">
              <input
                type="text"
                value={sb.location_label ?? ""}
                onChange={(e) => scheduleHeaderSave({ location_label: e.target.value })}
                placeholder="Lugar (ej. Tokio y Kioto)"
                className="min-h-[38px] rounded-lg border border-border-subtle/80 bg-canvas/70 px-3 text-xs text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={sb.date_label ?? ""}
                onChange={(e) => scheduleHeaderSave({ date_label: e.target.value })}
                placeholder="Fecha (ej. Agosto 2026)"
                className="min-h-[38px] rounded-lg border border-border-subtle/80 bg-canvas/70 px-3 text-xs text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Lista de módulos ordenables */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={sb.modules.map((m) => m.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-4">
            {sb.modules.map((mod, idx) => (
              <SortableModuleCard
                key={mod.id}
                storybookId={sb.id}
                module={mod}
                index={idx}
                total={sb.modules.length}
                mediaMap={sb.media_map}
                allModules={sb.modules}
                onContentChange={handleModuleContentChange}
                onMove={handleMoveButton}
                onDelete={handleDeleteModule}
                onRegisterMedia={registerMedia}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {/* Menú extensible "Añadir módulo" alimentado por MODULE_REGISTRY */}
      <div className="rounded-2xl border border-dashed border-border-subtle bg-surface/60 p-4 sm:p-5 space-y-3">
        <button
          type="button"
          onClick={() => setAddMenuOpen((v) => !v)}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-4 text-sm font-semibold text-accent-soft hover:bg-accent/20 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Añadir módulo</span>
        </button>

        {addMenuOpen && (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 pt-1">
            {MODULE_DEFINITIONS.map((def) => {
              const Icon = def.icon;
              return (
                <button
                  key={def.type}
                  type="button"
                  onClick={() => void handleAddModule(def.type)}
                  className="rounded-xl border border-border-subtle bg-canvas p-3.5 text-left hover:border-accent/60 transition-colors cursor-pointer space-y-1.5"
                >
                  <Icon className="h-5 w-5 text-accent" />
                  <p className="text-sm font-semibold text-ink">{def.label}</p>
                  <p className="text-xs text-ink-muted leading-snug">{def.description}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <MediaPickerModal
        open={coverPickerOpen}
        title="Elegir foto de portada"
        onClose={() => setCoverPickerOpen(false)}
        onSelect={(picked) => {
          if (picked[0]) void handleSelectCover(picked[0]);
        }}
      />

      {/* Modal de compartición por enlace privado */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-border-subtle bg-surface p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-medium">Compartir storybook</h2>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {sb.publish_status === "draft" && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-2">
                <p>
                  Este storybook aún está en <strong>borrador</strong>. Recuerda pulsar{" "}
                  <strong>Publicar</strong> para que las personas con el enlace puedan verlo.
                </p>
                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  className="min-h-[38px] rounded-lg bg-accent px-3.5 text-xs font-semibold text-canvas cursor-pointer"
                >
                  Publicar ahora
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCreateShare()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:bg-accent-soft cursor-pointer"
            >
              <Link2 className="h-4 w-4" />
              <span>Generar nuevo enlace privado</span>
            </button>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {sb.share_links.length === 0 ? (
                <p className="text-xs text-ink-muted text-center py-4">
                  Todavía no has generado ningún enlace compartido.
                </p>
              ) : (
                sb.share_links.map((link) => {
                  const fullUrl = `${window.location.origin}${link.share_path}`;
                  return (
                    <div
                      key={link.id}
                      className="rounded-xl border border-border-subtle bg-canvas p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span
                          className={`text-[11px] font-medium ${
                            link.is_active ? "text-emerald-400" : "text-red-300"
                          }`}
                        >
                          {link.is_active ? "Activo" : "Revocado"}
                        </span>
                        <p className="truncate text-xs font-mono text-ink-muted">{fullUrl}</p>
                      </div>
                      {link.is_active && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(fullUrl);
                              setCopiedId(link.id);
                              window.setTimeout(() => setCopiedId(null), 2000);
                            }}
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-ink cursor-pointer"
                          >
                            {copiedId === link.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedId === link.id ? "Copiado" : "Copiar"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRevokeShare(link.id)}
                            className="min-h-[38px] rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs text-red-200 cursor-pointer"
                            title="Revocar enlace"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
