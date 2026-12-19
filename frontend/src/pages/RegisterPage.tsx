import { useEffect, useState, type FormEvent } from "react";
import { BookOpen, CheckCircle2, KeyRound, Lock, Mail, User } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { authApi, type InvitationPublicInfo } from "../api/auth";
import { ApiError, formatBytes } from "../api/client";
import { useAuth } from "../context/AuthContext";

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [code, setCode] = useState(searchParams.get("code") ?? "");
  const [inviteInfo, setInviteInfo] = useState<InvitationPublicInfo | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const trimmed = code.trim();
    if (trimmed.length < 6) {
      setInviteInfo(null);
      return;
    }
    let active = true;
    setCheckingCode(true);
    const timer = window.setTimeout(() => {
      authApi
        .checkInvitation(trimmed)
        .then((info) => {
          if (active) setInviteInfo(info);
        })
        .catch(() => {
          if (active) setInviteInfo(null);
        })
        .finally(() => {
          if (active) setCheckingCode(false);
        });
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [code]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setSubmitting(true);
    try {
      await register({
        code: code.trim(),
        email: email.trim(),
        display_name: displayName.trim(),
        password,
      });
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo completar el registro.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border-subtle bg-surface text-accent">
            <BookOpen className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-3xl font-medium tracking-tight">Crear cuenta</h1>
          <p className="text-sm text-ink-muted">
            Introduce tu invitación para empezar a crear tus storybooks.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8 space-y-4 shadow-2xl shadow-black/40"
        >
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="code" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
              Código de invitación
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Pega aquí tu código"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3.5 py-2.5 text-sm font-mono text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
            {checkingCode && <p className="text-xs text-ink-muted">Comprobando código…</p>}
            {!checkingCode && inviteInfo?.valid && (
              <p className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Invitación válida · Cuota asignada:{" "}
                {formatBytes(inviteInfo.default_quota_bytes ?? 0)}
              </p>
            )}
            {!checkingCode && inviteInfo && !inviteInfo.valid && (
              <p className="text-xs text-red-300">{inviteInfo.reason}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="displayName" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
              Tu nombre
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="displayName"
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ej. María García"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
          </div>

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

          <div className="grid gap-4 sm:grid-cols-2">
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
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mín. 8 caracteres"
                  className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas pl-10 pr-3 py-2.5 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirmPassword" className="block text-xs font-medium uppercase tracking-wider text-ink-muted">
                Repetir contraseña
              </label>
              <input
                id="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repítela"
                className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || (inviteInfo !== null && !inviteInfo.valid)}
            className="w-full min-h-[46px] rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? "Creando cuenta…" : "Crear cuenta y entrar"}
          </button>

          <p className="pt-1 text-center text-xs text-ink-muted">
            ¿Ya tienes cuenta?{" "}
            <Link to="/login" className="text-accent-soft hover:underline">
              Iniciar sesión
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
