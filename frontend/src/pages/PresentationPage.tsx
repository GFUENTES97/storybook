import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Calendar, List, MapPin } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { shareApi, storybooksApi, type PublicStorybook } from "../api/storybooks";
import { MODULE_REGISTRY } from "../modules/registry";

interface PresentationPageProps {
  mode: "public" | "preview";
}

export function PresentationPage({ mode }: PresentationPageProps) {
  const { token, id } = useParams<{ token?: string; id?: string }>();
  const [data, setData] = useState<PublicStorybook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const req =
      mode === "public" && token
        ? shareApi.getPublic(token)
        : mode === "preview" && id
          ? storybooksApi.previewDraft(id)
          : Promise.reject(new Error("Enlace no válido."));

    req
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError ? err.message : "No se pudo cargar este storybook."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [mode, token, id]);

  const jumpToModule = (moduleId: string) => {
    const el = document.getElementById(`mod-${moduleId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedId(moduleId);
    setTocOpen(false);
    window.setTimeout(() => {
      setHighlightedId((prev) => (prev === moduleId ? null : prev));
    }, 1800);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas text-ink-muted flex items-center justify-center text-sm">
        Cargando historia…
      </div>
    );
  }

  if (!data || error) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4 rounded-2xl border border-border-subtle bg-surface p-8">
          <BookOpen className="mx-auto h-9 w-9 text-accent" />
          <h1 className="font-serif text-2xl font-medium">Historia no disponible</h1>
          <p className="text-sm text-ink-muted">
            {error || "Este enlace no existe, fue revocado o el storybook aún no está publicado."}
          </p>
        </div>
      </div>
    );
  }

  const coverAsset = data.cover_media_id ? data.media_map[data.cover_media_id] : null;
  const chapters = data.modules.filter(
    (m) =>
      m.type === "text" &&
      m.content.style === "chapter" &&
      typeof m.content.heading === "string" &&
      m.content.heading.trim() !== ""
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {data.is_draft_preview && (
        <div className="sticky top-0 z-40 border-b border-amber-500/30 bg-amber-950/85 px-4 py-2.5 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 text-xs text-amber-200">
            <span>Vista previa del borrador (solo visible para ti)</span>
            <Link
              to={`/editar/${data.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400/20 px-3 py-1.5 font-semibold text-amber-100 hover:bg-amber-400/30"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al editor</span>
            </Link>
          </div>
        </div>
      )}

      {/* Portada editorial a pantalla completa */}
      <header className="relative min-h-[68vh] sm:min-h-[78vh] flex items-end overflow-hidden bg-surface">
        {coverAsset ? (
          <img
            src={coverAsset.display_url}
            alt={data.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-surface-elevated via-canvas to-black" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/55 to-black/25" />

        <div className="relative z-10 mx-auto w-full max-w-4xl px-5 pb-14 pt-28 sm:px-8 space-y-4">
          {(data.location_label || data.date_label) && (
            <div className="flex flex-wrap items-center gap-4 text-xs uppercase tracking-widest text-accent-soft">
              {data.location_label && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" />
                  {data.location_label}
                </span>
              )}
              {data.date_label && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  {data.date_label}
                </span>
              )}
            </div>
          )}

          <h1 className="font-serif text-4xl sm:text-6xl font-medium tracking-tight leading-tight text-white">
            {data.title}
          </h1>

          {data.subtitle && (
            <p className="max-w-2xl text-base sm:text-xl leading-relaxed text-zinc-200/90">
              {data.subtitle}
            </p>
          )}
        </div>
      </header>

      {/* Índice flotante discreto de capítulos */}
      {chapters.length > 0 && (
        <div className="fixed bottom-5 right-5 z-30">
          {tocOpen && (
            <div className="mb-2 w-64 rounded-2xl border border-border-subtle bg-surface/95 p-3 shadow-2xl backdrop-blur-md space-y-1">
              <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Capítulos
              </p>
              {chapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => jumpToModule(ch.id)}
                  className="w-full rounded-lg px-2.5 py-2 text-left text-xs text-ink hover:bg-surface-elevated hover:text-accent-soft cursor-pointer truncate"
                >
                  {String(ch.content.heading)}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            className="ml-auto flex h-12 w-12 items-center justify-center rounded-full border border-border-subtle bg-surface/90 text-accent-soft shadow-xl backdrop-blur-md hover:border-accent cursor-pointer"
            title="Capítulos"
            aria-label="Índice de capítulos"
          >
            <List className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Contenido en scroll vertical continuo */}
      <main className="mx-auto max-w-6xl px-4 sm:px-8 py-12 sm:py-16 space-y-14 sm:space-y-20">
        {data.modules.map((mod) => {
          const def = MODULE_REGISTRY[mod.type];
          if (!def) return null;
          const isHighlighted = highlightedId === mod.id;
          return (
            <div
              key={mod.id}
              id={`mod-${mod.id}`}
              className={`scroll-mt-20 rounded-2xl transition-all duration-500 ${
                isHighlighted ? "ring-2 ring-accent/80 ring-offset-4 ring-offset-canvas" : ""
              }`}
            >
              <def.Viewer
                moduleId={mod.id}
                content={mod.content}
                mediaMap={data.media_map}
                onJumpToModule={jumpToModule}
              />
            </div>
          );
        })}
      </main>

      <footer className="border-t border-border-subtle py-10 text-center text-xs text-ink-muted">
        Hecho con Storybook
      </footer>
    </div>
  );
}
