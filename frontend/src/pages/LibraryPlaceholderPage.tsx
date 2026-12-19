import { Images } from "lucide-react";

export function LibraryPlaceholderPage() {
  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-8 text-center space-y-3">
      <Images className="mx-auto h-8 w-8 text-accent" />
      <h1 className="font-serif text-2xl font-medium">Biblioteca global de fotos</h1>
      <p className="mx-auto max-w-md text-sm text-ink-muted">
        En la Fase 2 activaremos aquí la subida optimizada en lote (Android + HEIC), extracción
        EXIF GPS y filtros por etiquetas.
      </p>
    </div>
  );
}
