import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Plus, Shield, Trash2, UserCheck, UserX } from "lucide-react";

import { adminApi, type Invitation, type User } from "../api/auth";
import { ApiError, formatBytes } from "../api/client";
import { useAuth } from "../context/AuthContext";

const STATUS_BADGES: Record<Invitation["status"], { label: string; className: string }> = {
  active: { label: "Activa", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  used: { label: "Usada", className: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  revoked: { label: "Revocada", className: "bg-red-500/15 text-red-300 border-red-500/30" },
  expired: { label: "Caducada", className: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30" },
};

export function AdminPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [note, setNote] = useState("");
  const [quotaMb, setQuotaMb] = useState(1024);
  const [expiresDays, setExpiresDays] = useState(7);
  const [creating, setCreating] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resetUrlModal, setResetUrlModal] = useState<{ email: string; url: string } | null>(null);
  const [editingQuota, setEditingQuota] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [invList, userList] = await Promise.all([
        adminApi.listInvitations(),
        adminApi.listUsers(),
      ]);
      setInvitations(invList);
      setUsers(userList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Error al cargar el panel.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setError("No se pudo copiar al portapapeles; copia el enlace manualmente.");
    }
  };

  const handleCreateInvitation = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const created = await adminApi.createInvitation({
        default_quota_mb: quotaMb,
        expires_in_days: expiresDays,
        note: note.trim() || undefined,
      });
      setInvitations((prev) => [created, ...prev]);
      setNote("");
      const fullUrl = `${window.location.origin}${created.invite_path}`;
      await copyToClipboard(fullUrl, created.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear la invitación.");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      const updated = await adminApi.revokeInvitation(id);
      setInvitations((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo revocar la invitación.");
    }
  };

  const handleSaveQuota = async (target: User) => {
    const rawMb = Number(editingQuota[target.id]);
    if (!Number.isFinite(rawMb) || rawMb < 50) {
      setError("La cuota mínima es de 50 MB.");
      return;
    }
    setError(null);
    try {
      const updated = await adminApi.updateUser(target.id, {
        storage_quota_bytes: Math.round(rawMb * 1024 * 1024),
      });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setEditingQuota((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      if (target.id === currentUser?.id) {
        await refreshUser();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo actualizar la cuota.");
    }
  };

  const handleToggleActive = async (target: User) => {
    setError(null);
    try {
      const updated = await adminApi.updateUser(target.id, { is_active: !target.is_active });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cambiar el estado.");
    }
  };

  const handleGenerateResetLink = async (target: User) => {
    setError(null);
    try {
      const res = await adminApi.createResetPasswordLink(target.id);
      const url = `${window.location.origin}${res.reset_path}`;
      setResetUrlModal({ email: target.email, url });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo generar el enlace.");
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 border-b border-border-subtle pb-5">
        <div className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-accent-soft">
          <Shield className="h-3.5 w-3.5" />
          <span>Administración</span>
        </div>
        <h1 className="font-serif text-3xl font-medium">Invitaciones y cuotas</h1>
        <p className="text-sm text-ink-muted">
          Controla quién puede registrarse en Storybook, ajusta el almacenamiento en R2 y genera
          enlaces temporales de restablecimiento de contraseña.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {resetUrlModal && (
        <div className="rounded-xl border border-accent/40 bg-surface-elevated p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-accent-soft">
                Enlace temporal de reseteo para {resetUrlModal.email}
              </h2>
              <p className="text-xs text-ink-muted">
                Válido durante 24 horas y de un solo uso. Envíalo por WhatsApp o mensaje privado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResetUrlModal(null)}
              className="text-xs text-ink-muted hover:text-ink px-2 py-1 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={resetUrlModal.url}
              className="flex-1 min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs font-mono text-ink"
            />
            <button
              type="button"
              onClick={() => copyToClipboard(resetUrlModal.url, "reset-link")}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-canvas hover:bg-accent-soft cursor-pointer"
            >
              {copiedId === "reset-link" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copiedId === "reset-link" ? "Copiado" : "Copiar enlace"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Crear invitación */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold">Nueva invitación</h2>
        <form onSubmit={handleCreateInvitation} className="grid gap-4 sm:grid-cols-4 items-end">
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="inv-note" className="block text-xs text-ink-muted">
              Nota (opcional, ej. nombre del invitado)
            </label>
            <input
              id="inv-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Padres / Carlos"
              className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inv-quota" className="block text-xs text-ink-muted">
              Cuota (MB)
            </label>
            <input
              id="inv-quota"
              type="number"
              min={50}
              max={102400}
              value={quotaMb}
              onChange={(e) => setQuotaMb(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inv-days" className="block text-xs text-ink-muted">
              Caduca (días)
            </label>
            <input
              id="inv-days"
              type="number"
              min={1}
              max={90}
              value={expiresDays}
              onChange={(e) => setExpiresDays(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-canvas hover:bg-accent-soft disabled:opacity-60 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{creating ? "Generando…" : "Generar y copiar invitación"}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Listado de invitaciones */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Invitaciones ({invitations.length})</h2>
        {loading ? (
          <p className="text-sm text-ink-muted">Cargando…</p>
        ) : invitations.length === 0 ? (
          <p className="rounded-xl border border-border-subtle bg-surface p-5 text-sm text-ink-muted">
            Aún no has creado ninguna invitación.
          </p>
        ) : (
          <div className="grid gap-3">
            {invitations.map((inv) => {
              const badge = STATUS_BADGES[inv.status];
              const fullUrl = `${window.location.origin}${inv.invite_path}`;
              return (
                <div
                  key={inv.id}
                  className="rounded-xl border border-border-subtle bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-sm font-medium text-ink">
                        {inv.note || "Sin nota"}
                      </span>
                      <span className="text-xs text-ink-muted">
                        · {formatBytes(inv.default_quota_bytes)}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-ink-muted truncate">{inv.code}</p>
                    {inv.used_by_email && (
                      <p className="text-xs text-sky-300">Usada por {inv.used_by_email}</p>
                    )}
                  </div>

                  {inv.status === "active" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(fullUrl, inv.id)}
                        className="flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink hover:border-accent/60 cursor-pointer"
                      >
                        {copiedId === inv.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === inv.id ? "Copiado" : "Copiar enlace"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevoke(inv.id)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 hover:bg-red-500/20 cursor-pointer"
                        title="Revocar invitación"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Usuarios */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Usuarios ({users.length})</h2>
        <div className="grid gap-3">
          {users.map((u) => {
            const pct =
              u.storage_quota_bytes > 0
                ? Math.min(100, Math.round((u.storage_used_bytes / u.storage_quota_bytes) * 100))
                : 0;
            const isEditing = editingQuota[u.id] !== undefined;
            return (
              <div
                key={u.id}
                className="rounded-xl border border-border-subtle bg-surface p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{u.display_name}</span>
                    {u.role === "admin" && (
                      <span className="rounded-full border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] text-accent-soft">
                        Admin
                      </span>
                    )}
                    {!u.is_active && (
                      <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300">
                        Desactivado
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted truncate">{u.email}</p>
                  <div className="flex items-center gap-3 pt-1">
                    <div className="h-1.5 w-36 overflow-hidden rounded-full bg-surface-elevated">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs text-ink-muted">
                      {formatBytes(u.storage_used_bytes)} / {formatBytes(u.storage_quota_bytes)} (
                      {pct}%)
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={50}
                        value={editingQuota[u.id]}
                        onChange={(e) =>
                          setEditingQuota((prev) => ({ ...prev, [u.id]: e.target.value }))
                        }
                        className="w-24 min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-2.5 py-1.5 text-xs text-ink"
                      />
                      <span className="text-xs text-ink-muted">MB</span>
                      <button
                        type="button"
                        onClick={() => handleSaveQuota(u)}
                        className="min-h-[44px] rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-canvas cursor-pointer"
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingQuota((prev) => {
                            const next = { ...prev };
                            delete next[u.id];
                            return next;
                          })
                        }
                        className="min-h-[44px] rounded-lg border border-border-subtle px-2.5 py-1.5 text-xs text-ink-muted cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingQuota((prev) => ({
                          ...prev,
                          [u.id]: String(Math.round(u.storage_quota_bytes / (1024 * 1024))),
                        }))
                      }
                      className="min-h-[44px] rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-xs text-ink hover:border-accent/60 cursor-pointer"
                    >
                      Ajustar cuota
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleGenerateResetLink(u)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-xs text-ink hover:border-accent/60 cursor-pointer"
                    title="Generar enlace temporal para restablecer contraseña"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Reset contraseña</span>
                  </button>

                  {u.id !== currentUser?.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {u.is_active ? (
                        <>
                          <UserX className="h-3.5 w-3.5 text-red-300" />
                          <span>Desactivar</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5 text-emerald-300" />
                          <span>Activar</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
