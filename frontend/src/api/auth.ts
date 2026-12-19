import { apiFetch } from "./client";

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "user";
  storage_quota_bytes: number;
  storage_used_bytes: number;
  is_active: boolean;
  created_at: string;
}

export interface InvitationPublicInfo {
  valid: boolean;
  reason: string | null;
  default_quota_bytes: number | null;
  expires_at: string | null;
}

export interface Invitation {
  id: string;
  code: string;
  note: string | null;
  default_quota_bytes: number;
  status: "active" | "used" | "revoked" | "expired";
  invite_path: string;
  used_by_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface PasswordResetLink {
  user_id: string;
  user_email: string;
  reset_path: string;
  expires_at: string;
}

export const authApi = {
  me: () => apiFetch<User>("/api/auth/me"),
  login: (email: string, password: string) =>
    apiFetch<User>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiFetch<void>("/api/auth/logout", { method: "POST" }),
  checkInvitation: (code: string) =>
    apiFetch<InvitationPublicInfo>(`/api/auth/invitations/${encodeURIComponent(code)}`),
  register: (payload: {
    code: string;
    email: string;
    display_name: string;
    password: string;
  }) =>
    apiFetch<User>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resetPassword: (token: string, new_password: string) =>
    apiFetch<{ detail: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),
};

export const adminApi = {
  listInvitations: () => apiFetch<Invitation[]>("/api/admin/invitations"),
  createInvitation: (payload: {
    default_quota_mb: number;
    expires_in_days: number;
    note?: string;
  }) =>
    apiFetch<Invitation>("/api/admin/invitations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  revokeInvitation: (id: string) =>
    apiFetch<Invitation>(`/api/admin/invitations/${id}`, { method: "DELETE" }),
  listUsers: () => apiFetch<User[]>("/api/admin/users"),
  updateUser: (
    id: string,
    payload: { storage_quota_bytes?: number; is_active?: boolean }
  ) =>
    apiFetch<User>(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  createResetPasswordLink: (userId: string) =>
    apiFetch<PasswordResetLink>(`/api/admin/users/${userId}/reset-password-link`, {
      method: "POST",
    }),
};
