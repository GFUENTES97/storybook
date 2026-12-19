import { useState, type FormEvent } from "react";
import { BookOpen, Lock, Mail } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border-subtle bg-surface text-accent">
            <BookOpen className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight">Storybook</h1>
          <p className="text-sm text-ink-muted">
            Acceso privado por invitación para crear y compartir historias fotográficas.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8 space-y-5 shadow-2xl shadow-black/40"
        >
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? "Entrando…" : "Iniciar sesión"}
          </button>

          <div className="pt-2 text-center text-xs text-ink-muted space-y-1.5">
            <p>
              ¿Tienes un código de invitación?{" "}
              <Link to="/registro" className="text-accent-soft hover:underline">
                Crear cuenta
              </Link>
            </p>
            <p className="text-[11px] opacity-80">
              Si olvidaste tu contraseña, pide al administrador un enlace temporal de reseteo.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
