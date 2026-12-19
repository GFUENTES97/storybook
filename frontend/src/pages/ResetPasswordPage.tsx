import { useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Lock } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { authApi } from "../api/auth";
import { ApiError } from "../api/client";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get("token") ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.resetPassword(token.trim(), newPassword);
      setSuccess(res.detail);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo restablecer la contraseña."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border-subtle bg-surface text-accent">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-3xl font-medium tracking-tight">
            Restablecer contraseña
          </h1>
          <p className="text-sm text-ink-muted">
            Usa el enlace temporal de un solo uso facilitado por el administrador.
          </p>
        </div>

        {success ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-surface p-6 text-center space-y-4">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
            <p className="text-sm text-ink">{success}</p>
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft"
            >
              Ir a iniciar sesión
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8 space-y-4 shadow-2xl shadow-black/40"
          >
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            {!searchParams.get("token") && (
              <div className="space-y-1.5">
                <label htmlFor="token" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
                  Código de restablecimiento
                </label>
                <input
                  id="token"
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="newPassword" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
                Nueva contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="newPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirmPassword" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
                Confirmar contraseña
              </label>
              <input
                id="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite la nueva contraseña"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Guardando…" : "Guardar nueva contraseña"}
            </button>

            <p className="text-center text-xs text-ink-muted">
              <Link to="/login" className="text-accent-soft hover:underline">
                Volver a iniciar sesión
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
