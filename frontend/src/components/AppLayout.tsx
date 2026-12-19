import { BookOpen, Images, LogOut, Shield } from "lucide-react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";

import { formatBytes } from "../api/client";
import { useAuth } from "../context/AuthContext";

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const quotaPct =
    user && user.storage_quota_bytes > 0
      ? Math.min(100, Math.round((user.storage_used_bytes / user.storage_quota_bytes) * 100))
      : 0;

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors min-h-[44px] ${
      isActive
        ? "bg-surface-elevated text-accent-soft"
        : "text-ink-muted hover:bg-surface-elevated/60 hover:text-ink"
    }`;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-surface text-accent">
                <BookOpen className="h-4 w-4" />
              </span>
              <span className="font-serif text-xl font-medium tracking-tight">Storybook</span>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              <NavLink to="/" end className={navLinkClass}>
                <BookOpen className="h-4 w-4" />
                <span>Storybooks</span>
              </NavLink>
              <NavLink to="/biblioteca" className={navLinkClass}>
                <Images className="h-4 w-4" />
                <span>Biblioteca</span>
              </NavLink>
              {user?.role === "admin" && (
                <NavLink to="/admin" className={navLinkClass}>
                  <Shield className="h-4 w-4" />
                  <span>Admin</span>
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="hidden sm:flex flex-col items-end text-right">
                <span className="text-xs font-medium text-ink">{user.display_name}</span>
                <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                  <span>
                    {formatBytes(user.storage_used_bytes)} / {formatBytes(user.storage_quota_bytes)}
                  </span>
                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-elevated">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${quotaPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs font-medium text-ink-muted hover:border-ink-muted/40 hover:text-ink transition-colors cursor-pointer"
              title="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-10">
        <Outlet />
      </main>

      {/* Barra de navegación inferior táctil en móvil */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-border-subtle bg-surface/95 backdrop-blur-md md:hidden">
        <div className="grid grid-cols-3 gap-1 px-2 py-1.5">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium min-h-[48px] ${
                isActive ? "text-accent-soft bg-surface-elevated" : "text-ink-muted"
              }`
            }
          >
            <BookOpen className="h-4 w-4" />
            <span>Storybooks</span>
          </NavLink>
          <NavLink
            to="/biblioteca"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium min-h-[48px] ${
                isActive ? "text-accent-soft bg-surface-elevated" : "text-ink-muted"
              }`
            }
          >
            <Images className="h-4 w-4" />
            <span>Biblioteca</span>
          </NavLink>
          {user?.role === "admin" ? (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium min-h-[48px] ${
                  isActive ? "text-accent-soft bg-surface-elevated" : "text-ink-muted"
                }`
              }
            >
              <Shield className="h-4 w-4" />
              <span>Admin</span>
            </NavLink>
          ) : (
            <div className="flex flex-col items-center justify-center text-[11px] text-ink-muted">
              <span>{user ? formatBytes(user.storage_used_bytes) : ""}</span>
              <span className="text-[10px] opacity-75">
                de {user ? formatBytes(user.storage_quota_bytes) : ""}
              </span>
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}
