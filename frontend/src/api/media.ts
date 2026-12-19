import { apiFetch } from "./client";
import { processImageFile } from "../lib/imageProcessor";

export interface MediaAsset {
  id: string;
  original_filename: string;
  thumb_url: string;
  display_url: string;
  thumb_bytes: number;
  display_bytes: number;
  total_bytes: number;
  width: number;
  height: number;
  taken_at: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  tags: string[];
  exif_metadata: Record<string, string | number>;
  created_at: string;
}

export interface MediaListResponse {
  items: MediaAsset[];
  total: number;
  all_tags: string[];
  storage_used_bytes: number;
  storage_quota_bytes: number;
}

export interface MediaUsage {
  asset_id: string;
  in_use: boolean;
  references: Array<{
    storybook_id: string;
    storybook_title: string;
    in_draft: boolean;
    in_published: boolean;
  }>;
}

interface PresignResponse {
  asset_id: string;
  thumb_put_url: string;
  display_put_url: string;
  thumb_url: string;
  display_url: string;
  cache_control: string;
}

async function putBlobToR2(url: string, blob: Blob, cacheControl: string): Promise<void> {
  const resp = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": cacheControl,
    },
    body: blob,
  });
  if (!resp.ok) {
    throw new Error(`Error subiendo imagen a R2 (HTTP ${resp.status}).`);
  }
}

export const mediaApi = {
  list: (params: {
    tag?: string;
    has_gps?: boolean | null;
    q?: string;
    sort?: "taken_at" | "created_at";
    limit?: number;
    offset?: number;
  } = {}) => {
    const sp = new URLSearchParams();
    if (params.tag) sp.set("tag", params.tag);
    if (params.has_gps !== undefined && params.has_gps !== null) {
      sp.set("has_gps", String(params.has_gps));
    }
    if (params.q) sp.set("q", params.q);
    if (params.sort) sp.set("sort", params.sort);
    if (params.limit) sp.set("limit", String(params.limit));
    if (params.offset) sp.set("offset", String(params.offset));
    const qs = sp.toString();
    return apiFetch<MediaListResponse>(`/api/media${qs ? `?${qs}` : ""}`);
  },

  uploadPhoto: async (
    file: File,
    tags: string[],
    onStage?: (stage: "processing" | "uploading" | "confirming") => void
  ): Promise<MediaAsset> => {
    onStage?.("processing");
    const processed = await processImageFile(file);

    onStage?.("uploading");
    const presign = await apiFetch<PresignResponse>("/api/media/presign", {
      method: "POST",
      body: JSON.stringify({
        original_filename: processed.originalFilename,
        thumb_bytes: processed.thumbBlob.size,
        display_bytes: processed.displayBlob.size,
        width: processed.width,
        height: processed.height,
        taken_at: processed.takenAt,
        gps_lat: processed.gpsLat,
        gps_lng: processed.gpsLng,
        tags,
        exif_metadata: processed.exifMetadata,
      }),
    });

    await Promise.all([
      putBlobToR2(presign.thumb_put_url, processed.thumbBlob, presign.cache_control),
      putBlobToR2(presign.display_put_url, processed.displayBlob, presign.cache_control),
    ]);

    onStage?.("confirming");
    return apiFetch<MediaAsset>(`/api/media/${presign.asset_id}/confirm`, {
      method: "POST",
    });
  },

  update: (
    assetId: string,
    payload: {
      tags?: string[];
      gps_lat?: number;
      gps_lng?: number;
      clear_gps?: boolean;
      taken_at?: string;
    }
  ) =>
    apiFetch<MediaAsset>(`/api/media/${assetId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  usage: (assetId: string) => apiFetch<MediaUsage>(`/api/media/${assetId}/usage`),

  remove: (assetId: string) =>
    apiFetch<void>(`/api/media/${assetId}`, { method: "DELETE" }),
};
