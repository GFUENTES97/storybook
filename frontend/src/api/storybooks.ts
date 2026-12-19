import { apiFetch } from "./client";
import type { MediaAsset } from "./media";

export interface PhotoPin {
  id: string;
  x_pct: number;
  y_pct: number;
  title: string;
  text: string;
}

export interface TextModuleContent {
  style: "chapter" | "editorial" | "quote" | "card" | "divider";
  heading: string;
  body: string;
}

export interface PhotoModuleContent {
  media_id: string | null;
  caption: string;
  side_text: string;
  layout: "full" | "centered" | "split_left" | "split_right";
  pins: PhotoPin[];
}

export interface GalleryItem {
  id: string;
  media_id: string;
  caption: string;
  pins: PhotoPin[];
}

export interface GalleryModuleContent {
  layout: "grid" | "masonry" | "carousel";
  caption: string;
  items: GalleryItem[];
}

export interface MapPin {
  id: string;
  lng: number;
  lat: number;
  title: string;
  description: string;
  media_id: string | null;
  target_module_id: string | null;
  order: number;
}

export interface MapModuleContent {
  title: string;
  style: "dark" | "liberty" | "positron";
  mode: "custom" | "auto_journey";
  order_by: "taken_at" | "module_order";
  show_route: boolean;
  pins: MapPin[];
}

export type ModuleContentMap = {
  text: TextModuleContent;
  photo: PhotoModuleContent;
  gallery: GalleryModuleContent;
  map: MapModuleContent;
};

export type ModuleType = keyof ModuleContentMap;

export interface StorybookModule<T extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  type: string;
  position: number;
  content: T;
  updated_at?: string;
}

export interface ShareLink {
  id: string;
  token: string;
  share_path: string;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

export type PublishStatus = "draft" | "unpublished_changes" | "published";

export interface StorybookSummary {
  id: string;
  title: string;
  subtitle: string | null;
  location_label: string | null;
  date_label: string | null;
  cover_thumb_url: string | null;
  module_count: number;
  publish_status: PublishStatus;
  draft_version: number;
  published_version: number | null;
  published_at: string | null;
  active_share_count: number;
  updated_at: string;
}

export interface StorybookDetail {
  id: string;
  title: string;
  subtitle: string | null;
  location_label: string | null;
  date_label: string | null;
  cover_media_id: string | null;
  theme_config: Record<string, unknown>;
  publish_status: PublishStatus;
  draft_version: number;
  published_version: number | null;
  published_at: string | null;
  modules: StorybookModule[];
  media_map: Record<string, MediaAsset>;
  share_links: ShareLink[];
  updated_at: string;
}

export interface PublicMediaItem {
  id: string;
  thumb_url: string;
  display_url: string;
  width: number;
  height: number;
}

export interface PublicStorybook {
  id: string;
  title: string;
  subtitle: string | null;
  location_label: string | null;
  date_label: string | null;
  cover_media_id: string | null;
  theme_config: Record<string, unknown>;
  published_at: string | null;
  is_draft_preview: boolean;
  modules: StorybookModule[];
  media_map: Record<string, PublicMediaItem>;
}

export const storybooksApi = {
  list: () => apiFetch<StorybookSummary[]>("/api/storybooks"),

  create: (payload: {
    title: string;
    subtitle?: string;
    location_label?: string;
    date_label?: string;
  }) =>
    apiFetch<StorybookDetail>("/api/storybooks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  get: (id: string) => apiFetch<StorybookDetail>(`/api/storybooks/${id}`),

  update: (
    id: string,
    payload: {
      title?: string;
      subtitle?: string;
      location_label?: string;
      date_label?: string;
      cover_media_id?: string;
      clear_cover?: boolean;
      theme_config?: Record<string, unknown>;
    }
  ) =>
    apiFetch<StorybookDetail>(`/api/storybooks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  remove: (id: string) => apiFetch<void>(`/api/storybooks/${id}`, { method: "DELETE" }),

  addModule: (
    storybookId: string,
    payload: { type: string; position?: number; content: Record<string, unknown> }
  ) =>
    apiFetch<StorybookModule>(`/api/storybooks/${storybookId}/modules`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateModule: (
    storybookId: string,
    moduleId: string,
    content: Record<string, unknown>
  ) =>
    apiFetch<StorybookModule>(`/api/storybooks/${storybookId}/modules/${moduleId}`, {
      method: "PATCH",
      body: JSON.stringify({ content }),
    }),

  deleteModule: (storybookId: string, moduleId: string) =>
    apiFetch<void>(`/api/storybooks/${storybookId}/modules/${moduleId}`, {
      method: "DELETE",
    }),

  reorderModules: (storybookId: string, module_ids: string[]) =>
    apiFetch<StorybookModule[]>(`/api/storybooks/${storybookId}/modules/reorder`, {
      method: "PUT",
      body: JSON.stringify({ module_ids }),
    }),

  autoJourney: (storybookId: string, order_by: "taken_at" | "module_order") =>
    apiFetch<{ pins: MapPin[]; skipped_without_gps: number }>(
      `/api/storybooks/${storybookId}/auto-journey`,
      {
        method: "POST",
        body: JSON.stringify({ order_by }),
      }
    ),

  publish: (storybookId: string) =>
    apiFetch<StorybookDetail>(`/api/storybooks/${storybookId}/publish`, { method: "POST" }),

  previewDraft: (storybookId: string) =>
    apiFetch<PublicStorybook>(`/api/storybooks/${storybookId}/preview`),

  createShare: (storybookId: string) =>
    apiFetch<ShareLink>(`/api/storybooks/${storybookId}/shares`, { method: "POST" }),

  revokeShare: (storybookId: string, shareId: string) =>
    apiFetch<ShareLink>(`/api/storybooks/${storybookId}/shares/${shareId}`, {
      method: "DELETE",
    }),
};

export const shareApi = {
  getPublic: (token: string) =>
    apiFetch<PublicStorybook>(`/api/share/${encodeURIComponent(token)}`),
};
