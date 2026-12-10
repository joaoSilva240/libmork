"use client";

import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  Dices,
  Footprints,
  Gauge,
  Heart,
  Languages,
  Ruler,
  ScrollText,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

type Detail = { label: string; value: string };
type DetailSection = {
  title: string;
  entries: ReadonlyArray<{ name: string; description?: string }>;
};

const DETAIL_ICONS: Readonly<Record<string, LucideIcon>> = {
  "pontos de vida": Heart,
  deslocamento: Footprints,
  tamanho: Ruler,
  idiomas: Languages,
  atributos: Sparkles,
  "bônus de atributos": Sparkles,
  "limites de atributos": Gauge,
  fonte: ScrollText,
  "tag skills extras": Dices,
};

function detailIcon(label: string): LucideIcon {
  return DETAIL_ICONS[label.trim().toLowerCase()] ?? ScrollText;
}

// O texto vive no terço esquerdo; o personagem à direita permanece visível.
const HERO_TEXT_SCRIM =
  "linear-gradient(to right," +
  " color-mix(in srgb, var(--secondary-card) 80%, transparent)," +
  " color-mix(in srgb, var(--secondary-card) 62%, transparent) 46%," +
  " color-mix(in srgb, var(--secondary-card) 22%, transparent) 76%," +
  " transparent)";

// Fecha em --secondary-card opaco na base para fundir o hero com o corpo do card.
const HERO_BOTTOM_BLEND =
  "linear-gradient(to top," +
  " var(--secondary-card)," +
  " color-mix(in srgb, var(--secondary-card) 72%, transparent) 16%," +
  " color-mix(in srgb, var(--secondary-card) 26%, transparent) 46%," +
  " transparent 64%)";

const EDGE_FADE_LEFT = "linear-gradient(to right, var(--secondary-card), transparent)";
const EDGE_FADE_RIGHT = "linear-gradient(to left, var(--secondary-card), transparent)";

type AncestryPreviewDialogProps = {
  name: string;
  kind: "Raça" | "Origem" | "Ancestralidade";
  image?: string | null;
  description?: string | null;
  details?: ReadonlyArray<Detail>;
  sections?: ReadonlyArray<DetailSection>;
  onCancel: () => void;
  onConfirm: () => void;
};

export function AncestryPreviewDialog({
  name,
  kind,
  image,
  description,
  details = [],
  sections = [],
  onCancel,
  onConfirm,
}: AncestryPreviewDialogProps) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return createPortal(
    <Modal
      open
      labelledBy={titleId}
      onClose={onCancel}
      initialFocusRef={cancelRef}
      className="max-w-4xl overflow-hidden rounded-2xl border border-secondary-border bg-secondary-card text-secondary-pure shadow-2xl"
    >
      <Modal.Header className="relative h-[132px] overflow-hidden sm:h-[180px]">
        {image && (
          // Some Libmork races use a user-provided image, including external URLs.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={`Ilustração de ${name}`}
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
            className="absolute inset-0 h-full w-full object-cover object-right"
          />
        )}
        <div aria-hidden className="absolute inset-0" style={{ background: HERO_TEXT_SCRIM }} />
        <div aria-hidden className="absolute inset-0" style={{ background: HERO_BOTTOM_BLEND }} />
        <div className="relative flex h-full flex-col justify-end gap-0.5 px-4 pb-3 sm:px-6 sm:pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-hover">
            {kind}
          </p>
          <h2
            id={titleId}
            className="text-2xl font-bold tracking-wide [text-shadow:0_1px_10px_rgb(0_0_0/0.85)]"
          >
            {name}
          </h2>
        </div>
      </Modal.Header>
      <Modal.Body className="space-y-3 p-3 sm:space-y-4 sm:p-5">
        {description && (
          <p className="line-clamp-3 text-sm leading-relaxed sm:line-clamp-none">{description}</p>
        )}
        {details.length > 0 && (
          <div className="relative -mx-3 sm:-mx-5">
            <ul className="scrollbar-hide flex snap-x snap-mandatory gap-1.5 overflow-x-auto px-3 sm:px-5">
              {details.map(({ label, value }) => {
                const Icon = detailIcon(label);
                return (
                  <li
                    key={label}
                    className="flex shrink-0 snap-start items-center gap-1.5 rounded border border-secondary-border bg-dominant-container/60 px-2 py-1 text-xs"
                  >
                    <Icon size={13} aria-hidden className="shrink-0 text-accent-vibrant" />
                    <span className="sr-only">{label}</span>
                    <span className="whitespace-nowrap font-semibold">{value}</span>
                  </li>
                );
              })}
            </ul>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-4"
              style={{ background: EDGE_FADE_LEFT }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 w-4"
              style={{ background: EDGE_FADE_RIGHT }}
            />
          </div>
        )}
        {sections
          .filter(({ entries }) => entries.length > 0)
          .map(({ title, entries }) => (
            <details
              key={title}
              className="group overflow-hidden rounded border border-secondary-border"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  size={15}
                  aria-hidden
                  className="shrink-0 text-accent-vibrant transition-transform group-open:rotate-180"
                />
                <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h3>
                <span className="shrink-0 text-xs text-secondary-muted">{entries.length}</span>
              </summary>
              <ul className="space-y-2 border-t border-secondary-border px-3 py-2">
                {entries.map(({ name: entry, description: detail }, index) => (
                  <li key={`${entry}-${index}`}>
                    <p className="text-sm font-semibold">{entry}</p>
                    {detail && (
                      <p className="text-sm leading-relaxed text-secondary-muted">{detail}</p>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ))}
      </Modal.Body>
      <Modal.Footer className="flex flex-wrap justify-end gap-2 border-t border-secondary-border px-4 py-2.5 sm:px-6">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-lg border border-secondary-border px-4 text-sm font-semibold hover:bg-secondary-input focus-visible:outline-2 focus-visible:outline-accent"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Confirmar escolha
        </button>
      </Modal.Footer>
    </Modal>,
    document.body,
  );
}

export function attributeSummary(
  values: Readonly<Record<string, number>>,
  label: (key: string) => string,
) {
  return Object.entries(values)
    .map(([key, value]) => `${label(key)} ${value > 0 ? "+" : ""}${value}`)
    .join(" • ");
}
