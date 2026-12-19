import type { ReactNode } from "react";

import type { TextModuleContent } from "../api/storybooks";
import type { ModuleEditorProps, ModuleViewerProps } from "./types";

const TEXT_STYLES: Array<{ value: TextModuleContent["style"]; label: string }> = [
  { value: "chapter", label: "Capítulo" },
  { value: "editorial", label: "Párrafo" },
  { value: "quote", label: "Cita" },
  { value: "card", label: "Tarjeta nota" },
  { value: "divider", label: "Separador" },
];

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-ink/95">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function RichBody({ body }: { body: string }) {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4">
      {paragraphs.map((para, idx) => {
        const lines = para.split("\n");
        const isBulletList = lines.every((l) => l.trim().startsWith("- "));
        if (isBulletList) {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1.5 text-base leading-relaxed text-ink/90">
              {lines.map((line, i) => (
                <li key={i}>{renderInlineMarkdown(line.trim().slice(2))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="text-base sm:text-lg leading-relaxed text-ink/90 whitespace-pre-line">
            {renderInlineMarkdown(para)}
          </p>
        );
      })}
    </div>
  );
}

export function TextModuleEditor({ content, onChange }: ModuleEditorProps<TextModuleContent>) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {TEXT_STYLES.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange({ ...content, style: opt.value })}
            className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
              content.style === opt.value
                ? "border-accent bg-accent/15 text-accent-soft"
                : "border-border-subtle bg-canvas text-ink-muted hover:text-ink"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {content.style !== "divider" && (
        <input
          type="text"
          value={content.heading}
          onChange={(e) => onChange({ ...content, heading: e.target.value })}
          placeholder={
            content.style === "chapter"
              ? "Título del capítulo (ej. Día 1 · Llegada a Kioto)"
              : content.style === "quote"
                ? "Autor o contexto de la cita (opcional)"
                : "Encabezado opcional"
          }
          className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-canvas px-3.5 py-2 font-serif text-lg text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
        />
      )}

      {content.style !== "divider" && (
        <textarea
          rows={content.style === "chapter" ? 2 : 4}
          value={content.body}
          onChange={(e) => onChange({ ...content, body: e.target.value })}
          placeholder="Escribe tu historia… Puedes usar **negrita**, *cursiva* y líneas con '- ' para listas."
          className="w-full rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
        />
      )}

      {content.style === "divider" && (
        <div className="py-3">
          <div className="mx-auto h-px w-32 bg-gradient-to-r from-transparent via-accent/60 to-transparent" />
        </div>
      )}
    </div>
  );
}

export function TextModuleViewer({ content }: ModuleViewerProps<TextModuleContent>) {
  if (content.style === "divider") {
    return (
      <div className="py-6 flex items-center justify-center">
        <div className="h-px w-36 bg-gradient-to-r from-transparent via-accent/60 to-transparent" />
      </div>
    );
  }

  if (content.style === "chapter") {
    return (
      <div className="mx-auto max-w-3xl pt-8 pb-2 space-y-3 text-center">
        <div className="mx-auto h-px w-12 bg-accent/70" />
        {content.heading && (
          <h2 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink">
            {content.heading}
          </h2>
        )}
        {content.body && (
          <p className="mx-auto max-w-2xl text-base text-ink-muted leading-relaxed">
            {renderInlineMarkdown(content.body)}
          </p>
        )}
      </div>
    );
  }

  if (content.style === "quote") {
    return (
      <blockquote className="mx-auto max-w-2xl border-l-2 border-accent pl-5 py-2 space-y-2">
        {content.body && (
          <p className="font-serif text-xl sm:text-2xl italic leading-relaxed text-ink">
            “{content.body}”
          </p>
        )}
        {content.heading && (
          <footer className="text-xs uppercase tracking-widest text-accent-soft">
            — {content.heading}
          </footer>
        )}
      </blockquote>
    );
  }

  if (content.style === "card") {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8 space-y-3">
        {content.heading && (
          <h3 className="font-serif text-xl font-medium text-accent-soft">{content.heading}</h3>
        )}
        {content.body && <RichBody body={content.body} />}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {content.heading && (
        <h3 className="font-serif text-2xl font-medium text-ink">{content.heading}</h3>
      )}
      {content.body && <RichBody body={content.body} />}
    </div>
  );
}
