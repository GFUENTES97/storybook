import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BookOpen, Eye, Layers, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { storybooksApi, type PublishStatus, type StorybookSummary } from "../api/storybooks";
import { useAuth } from "../context/AuthContext";

const PUBLISH_BADGES: Record<PublishStatus, { label: string; className: string }> = {
  draft: {
    label: "Borrador",
    className: "border-zinc-500/30 bg-zinc-500/15 text-zinc-300",
  },
  unpublished_changes: {
    label: "Cambios sin publicar",
    className: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  },
  published: {
    label: "Publicado",
    className: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  },
};

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [storybooks, setStorybooks] = useState<StorybookSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [creating, setCreating] = useState(false);

  const loadList = useCallback(async () => {
    setError(null);
    try {
      const list = await storybooksApi.list();
      setStorybooks(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error cargando tus storybooks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await storybooksApi.create({
        title: newTitle.trim(),
        subtitle: newSubtitle.trim() || undefined,
      });
      navigate(`/editar/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear el storybook.");
      setCreating(false);
    }
  };

  const handleDelete = async (sb: StorybookSummary) => {
    if (
      !window.confirm(
        `¿Eliminar "${sb.title}"? Las fotos permanecerán intactas en tu Biblioteca global.`
      )
    ) {
      return;
    }
    try {
      await storybooksApi.remove(sb.id);
      setStorybooks((prev) => prev.filter((item) => item.id !== sb.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar.");
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border-subtle pb-6">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-widest text-accent-soft">Tus historias</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-medium">
            Hola, {user?.display_name}
          </h1>
          <p className="text-sm text-ink-muted">
            Edita en borrador con autoguardado y publica cuando quieras compartir tu historia.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="w-full sm:w-auto inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Nuevo storybook</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-ink-muted">Cargando tus storybooks…</p>
      ) : storybooks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface/60 p-10 text-center space-y-4">
          <BookOpen className="mx-auto h-9 w-9 text-accent" />
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-medium">Crea tu primer storybook</h2>
            <p className="mx-auto max-w-md text-sm text-ink-muted">
              Sube tus fotos en la Biblioteca y combínalas aquí con textos, pines interactivos y
              mapas oscuros con recorrido GPS.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-canvas hover:bg-accent-soft cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Crear ahora</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {storybooks.map((sb) => {
            const badge = PUBLISH_BADGES[sb.publish_status];
            return (
              <article
                key={sb.id}
                className="group overflow-hidden rounded-2xl border border-border-subtle bg-surface flex flex-col justify-between transition-colors hover:border-ink-muted/40"
              >
                <div>
                  <Link to={`/editar/${sb.id}`} className="block relative aspect-[16/10] bg-canvas overflow-hidden">
                    {sb.cover_thumb_url ? (
                      <img
                        src={sb.cover_thumb_url}
                        alt={sb.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-surface-elevated to-canvas text-accent/40">
                        <BookOpen className="h-10 w-10" />
                      </div>
                    )}
                    <span
                      className={`absolute left-3 top-3 rounded-full border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-md ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </Link>

                  <div className="p-4 space-y-1.5">
                    <Link to={`/editar/${sb.id}`} className="block">
                      <h2 className="font-serif text-xl font-medium text-ink group-hover:text-accent-soft transition-colors line-clamp-1">
                        {sb.title}
                      </h2>
                    </Link>
                    {sb.subtitle && (
                      <p className="text-xs text-ink-muted line-clamp-2">{sb.subtitle}</p>
                    )}
                    <div className="flex items-center gap-3 pt-2 text-[11px] text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3.5 w-3.5" />
                        {sb.module_count} bloque(s)
                      </span>
                      {sb.active_share_count > 0 && (
                        <span className="inline-flex items-center gap-1 text-accent-soft">
                          <Link2 className="h-3.5 w-3.5" />
                          Compartido
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-border-subtle px-4 py-3">
                  <Link
                    to={`/editar/${sb.id}`}
                    className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-surface-elevated px-3 text-xs font-medium text-ink hover:bg-accent hover:text-canvas transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </Link>
                  <Link
                    to={`/preview/${sb.id}`}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs text-ink-muted hover:text-ink"
                    title="Vista previa del borrador"
                  >
                    <Eye className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDelete(sb)}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-border-subtle px-3 text-xs text-ink-muted hover:border-red-500/40 hover:text-red-300 cursor-pointer"
                    title="Eliminar storybook"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal crear storybook */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-border-subtle bg-surface p-6 space-y-4 shadow-2xl"
          >
            <h2 className="font-serif text-2xl font-medium">Nuevo storybook</h2>
            <div className="space-y-1.5">
              <label htmlFor="sb-title" className="block text-xs text-ink-muted">
                Título
              </label>
              <input
                id="sb-title"
                type="text"
                required
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ej. Verano en Japón 2026"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sb-sub" className="block text-xs text-ink-muted">
                Subtítulo (opcional)
              </label>
              <textarea
                id="sb-sub"
                rows={2}
                value={newSubtitle}
                onChange={(e) => setNewSubtitle(e.target.value)}
                placeholder="Un breve resumen de esta historia…"
                className="w-full rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="flex-1 min-h-[44px] rounded-lg border border-border-subtle px-4 text-sm text-ink-muted hover:text-ink cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 min-h-[44px] rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 cursor-pointer"
              >
                {creating ? "Creando…" : "Crear"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
