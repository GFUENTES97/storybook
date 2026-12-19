import exifr from "exifr";

export interface ProcessedImage {
  originalFilename: string;
  thumbBlob: Blob;
  displayBlob: Blob;
  width: number;
  height: number;
  takenAt: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  exifMetadata: Record<string, string | number>;
}

const THUMB_MAX_EDGE = 400;
const DISPLAY_MAX_EDGE = 1800;

function isHeicFile(file: File): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return (
    type === "image/heic" ||
    type === "image/heif" ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

async function extractExif(file: File): Promise<{
  takenAt: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  exifMetadata: Record<string, string | number>;
}> {
  try {
    const parsed = await exifr.parse(file, {
      gps: true,
      exif: true,
      tiff: true,
      ifd0: {},
    });
    if (!parsed || typeof parsed !== "object") {
      return { takenAt: null, gpsLat: null, gpsLng: null, exifMetadata: {} };
    }

    let takenAt: string | null = null;
    const rawDate = parsed.DateTimeOriginal ?? parsed.CreateDate ?? parsed.ModifyDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      takenAt = rawDate.toISOString();
    }

    const lat = typeof parsed.latitude === "number" && Number.isFinite(parsed.latitude)
      ? parsed.latitude
      : null;
    const lng = typeof parsed.longitude === "number" && Number.isFinite(parsed.longitude)
      ? parsed.longitude
      : null;

    const exifMetadata: Record<string, string | number> = {};
    if (typeof parsed.Make === "string" && parsed.Make.trim()) {
      exifMetadata.make = parsed.Make.trim();
    }
    if (typeof parsed.Model === "string" && parsed.Model.trim()) {
      exifMetadata.model = parsed.Model.trim();
    }
    if (typeof parsed.ISO === "number") {
      exifMetadata.iso = parsed.ISO;
    }

    return {
      takenAt,
      gpsLat: lat !== null && lng !== null ? lat : null,
      gpsLng: lat !== null && lng !== null ? lng : null,
      exifMetadata,
    };
  } catch {
    return { takenAt: null, gpsLat: null, gpsLng: null, exifMetadata: {} };
  }
}

async function decodeToBitmap(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (nativeErr) {
    if (!isHeicFile(file)) {
      throw nativeErr;
    }
    const { heicTo } = await import("heic-to");
    const converted = await heicTo({
      blob: file,
      type: "image/jpeg",
      quality: 0.92,
    });
    return await createImageBitmap(converted, { imageOrientation: "from-image" });
  }
}

async function renderWebpVariant(
  bitmap: ImageBitmap,
  maxEdge: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("No se pudo inicializar el lienzo de compresión.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("No se pudo codificar la imagen en WebP."));
      },
      "image/webp",
      quality
    );
  });

  return { blob, width, height };
}

export async function processImageFile(file: File): Promise<ProcessedImage> {
  const exif = await extractExif(file);
  const bitmap = await decodeToBitmap(file);
  try {
    const [thumb, display] = await Promise.all([
      renderWebpVariant(bitmap, THUMB_MAX_EDGE, 0.8),
      renderWebpVariant(bitmap, DISPLAY_MAX_EDGE, 0.84),
    ]);
    return {
      originalFilename: file.name,
      thumbBlob: thumb.blob,
      displayBlob: display.blob,
      width: display.width,
      height: display.height,
      takenAt: exif.takenAt,
      gpsLat: exif.gpsLat,
      gpsLng: exif.gpsLng,
      exifMetadata: exif.exifMetadata,
    };
  } finally {
    bitmap.close();
  }
}

export async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}
