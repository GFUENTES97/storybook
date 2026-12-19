import { useEffect, useState } from "react";
import { BookOpen, Camera, MapPin, ShieldCheck } from "lucide-react";

interface HealthResponse {
  status: string;
  app: string;
  env: string;
  version: string;
  db: string;
  journal_mode: string;
  r2_configured: boolean;
}

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<HealthResponse>;
      })
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Error de conexión");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-canvas text-ink flex flex-col justify-between px-5 py-10 sm:px-8">
      <div className="mx-auto w-full max-w-3xl space-y-10">
        <header className="space-y-4 border-b border-border-subtle pb-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-3 py-1 text-xs uppercase tracking-widest text-accent-soft">
            <BookOpen className="h-3.5 w-3.5" />
            <span>Fase 0 · Cimientos listos</span>
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium tracking-tight text-ink">
            Storybook
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-ink-muted">
            Álbumes fotográficos narrativos e interactivos con estética de galería oscura, pines
            sobre imágenes y mapas vectoriales impulsados por tus fotos.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2">
            <Camera className="h-5 w-5 text-accent" />
            <h2 className="text-sm font-semibold">Biblioteca global</h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Subida optimizada a WebP compatible con Android y HEIC, con lectura automática de GPS.
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2">
            <MapPin className="h-5 w-5 text-accent" />
            <h2 className="text-sm font-semibold">Mapas oscuros</h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              MapLibre GL + OpenFreeMap Dark con recorrido automático y enlace directo a cada foto.
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2">
            <ShieldCheck className="h-5 w-5 text-accent" />
            <h2 className="text-sm font-semibold">Privado y ligero</h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Acceso por invitación, borrador autoguardado y publicación controlada por enlace.
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-border-subtle bg-surface p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-3">
            Estado del backend
          </h2>
          {health ? (
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <dt className="text-xs text-ink-muted">API</dt>
                <dd className="font-medium text-emerald-400">{health.status.toUpperCase()}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">SQLite</dt>
                <dd className="font-medium">{health.journal_mode.toUpperCase()}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Entorno</dt>
                <dd className="font-medium">{health.env}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Cloudflare R2</dt>
                <dd className="font-medium">
                  {health.r2_configured ? "Configurado" : "Pendiente"}
                </dd>
              </div>
            </dl>
          ) : error ? (
            <p className="text-sm text-ink-muted">
              Backend local no iniciado todavía ({error}). Ejecuta{" "}
              <code className="rounded bg-surface-elevated px-1.5 py-0.5 text-xs text-ink">
                uvicorn app.main:app --reload
              </code>
              .
            </p>
          ) : (
            <p className="text-sm text-ink-muted">Comprobando conexión con /api/health…</p>
          )}
        </section>
      </div>

      <footer className="mx-auto mt-12 w-full max-w-3xl border-t border-border-subtle pt-4 text-xs text-ink-muted">
        Storybook v0.1.0 · Tema oscuro de galería fotográfica
      </footer>
    </main>
  );
}
