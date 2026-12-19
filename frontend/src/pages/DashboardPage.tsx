import { BookOpen, Images, Shield } from "lucide-react";
import { Link } from "react-router-dom";

import { formatBytes } from "../api/client";
import { useAuth } from "../context/AuthContext";

export function DashboardPage() {
  const { user } = useAuth();

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border-subtle pb-6">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-widest text-accent-soft">Tus historias</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-medium">
            Hola, {user?.display_name}
          </h1>
          <p className="text-sm text-ink-muted">
            Espacio utilizado: {formatBytes(user?.storage_used_bytes ?? 0)} de{" "}
            {formatBytes(user?.storage_quota_bytes ?? 0)}.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface/60 p-6 space-y-3">
          <BookOpen className="h-6 w-6 text-accent" />
          <h2 className="text-base font-semibold">Editor de Storybooks</h2>
          <p className="text-sm text-ink-muted">
            Llegará en la Fase 3: bloques modulares, borrador autoguardado, pines interactivos y
            mapas oscuros.
          </p>
        </div>

        <Link
          to="/biblioteca"
          className="rounded-2xl border border-border-subtle bg-surface p-6 space-y-3 hover:border-accent/60 transition-colors"
        >
          <Images className="h-6 w-6 text-accent" />
          <h2 className="text-base font-semibold">Biblioteca global de fotos</h2>
          <p className="text-sm text-ink-muted">
            Próxima fase (Fase 2): sube lotes de Android y HEIC con extracción automática de GPS.
          </p>
        </Link>

        {user?.role === "admin" && (
          <Link
            to="/admin"
            className="rounded-2xl border border-border-subtle bg-surface p-6 space-y-3 hover:border-accent/60 transition-colors"
          >
            <Shield className="h-6 w-6 text-accent" />
            <h2 className="text-base font-semibold">Panel de administración</h2>
            <p className="text-sm text-ink-muted">
              Genera invitaciones, ajusta cuotas por usuario y crea enlaces de reseteo de
              contraseña.
            </p>
          </Link>
        )}
      </div>
    </div>
  );
}
