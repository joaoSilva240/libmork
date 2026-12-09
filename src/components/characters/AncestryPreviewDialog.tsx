"use client";

import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/ui/Modal";

type Detail = { label: string; value: string };
type DetailSection = {
  title: string;
  entries: ReadonlyArray<{ name: string; description?: string }>;
};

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
      <Modal.Header className="border-b border-secondary-border px-4 py-3 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-secondary-muted">
          {kind}
        </p>
        <h2 id={titleId} className="text-xl font-bold">
          {name}
        </h2>
      </Modal.Header>
      <Modal.Body className="space-y-5 p-4 sm:p-6">
        {image && (
          // Some Libmork races use a user-provided image, including external URLs.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={`Ilustração de ${name}`}
            className="mx-auto max-h-[42dvh] w-full rounded-lg bg-dominant-deep object-contain"
          />
        )}
        {description && <p className="text-sm leading-relaxed">{description}</p>}
        {details.length > 0 && (
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {details.map(({ label, value }) => (
              <div key={label} className="rounded-lg border border-secondary-border px-3 py-2">
                <dt className="text-xs font-semibold text-secondary-muted">{label}</dt>
                <dd className="text-sm break-words">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {sections
          .filter(({ entries }) => entries.length > 0)
          .map(({ title, entries }) => (
            <DetailsList key={title} title={title}>
              {entries.map(({ name: entry, description: detail }, index) => (
                <li key={`${entry}-${index}`}>
                  <p className="text-sm font-semibold">{entry}</p>
                  {detail && (
                    <p className="text-sm leading-relaxed text-secondary-muted">{detail}</p>
                  )}
                </li>
              ))}
            </DetailsList>
          ))}
      </Modal.Body>
      <Modal.Footer className="flex flex-wrap justify-end gap-2 border-t border-secondary-border px-4 py-3 sm:px-6">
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

function DetailsList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <ul className="space-y-2 rounded-lg border border-secondary-border px-3 py-2">{children}</ul>
    </section>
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
