"use client";

import React from "react";
import { AlertTriangle, BookOpen, ExternalLink, Tag } from "lucide-react";
import { PdfViewerModal } from "@/components/library/PdfViewerModal";
import { Button, Modal } from "@/components/ui";
import type { PluginDocumentSlotMetadata } from "@/lib/library/plugin-document-types";

export interface PluginActivePdfState {
  title: string;
  documentId?: string | null;
  provider: string;
  url?: string;
  externalUrl?: string;
  pdfProxyUrl?: string | null;
  acquisitionUrl?: string | null;
  webReaderUrl?: string | null;
  systemId?: string | null;
  pluginDocKey?: string | null;
  initialPage?: number | null;
}

export interface PluginUnlinkedSlotState {
  systemId: string;
  docKey: string;
  title: string;
  description?: string | null;
  slotMetadata?: PluginDocumentSlotMetadata | null;
  suggestedTags: string[];
  requestedPage?: number | null;
  requestedBookmark?: string | null;
}

export interface PluginPdfModalHostProps {
  activePdf: PluginActivePdfState | null;
  unlinkedSlot: PluginUnlinkedSlotState | null;
  onClosePdf: () => void;
  onCloseUnlinkedSlot: () => void;
}

function isSafeExternalPurchaseUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Host global montado dentro de `<HostBridgeProvider>` para renderizar o `PdfViewerModal`
 * contextual de plugins e o modal orientativo quando um slot `user-slot` ainda está `unlinked`.
 */
export function PluginPdfModalHost({
  activePdf,
  unlinkedSlot,
  onClosePdf,
  onCloseUnlinkedSlot,
}: PluginPdfModalHostProps) {
  const purchaseUrl = isSafeExternalPurchaseUrl(unlinkedSlot?.slotMetadata?.purchaseUrl)
    ? unlinkedSlot?.slotMetadata?.purchaseUrl
    : undefined;

  return (
    <>
      {activePdf ? (
        <PdfViewerModal
          isOpen
          onClose={onClosePdf}
          title={activePdf.title}
          documentId={activePdf.documentId}
          url={activePdf.url}
          provider={activePdf.provider}
          externalUrl={activePdf.externalUrl}
          pdfProxyUrl={activePdf.pdfProxyUrl}
          acquisitionUrl={activePdf.acquisitionUrl}
          webReaderUrl={activePdf.webReaderUrl}
          systemId={activePdf.systemId}
          pluginDocKey={activePdf.pluginDocKey}
          initialPage={activePdf.initialPage}
        />
      ) : null}

      {unlinkedSlot ? (
        <Modal
          isOpen
          onClose={onCloseUnlinkedSlot}
          labelledBy="plugin-unlinked-slot-title"
          className="max-w-lg rounded-2xl border border-secondary-border bg-secondary-card text-secondary-pure shadow-2xl overflow-hidden"
        >
          <Modal.Header className="flex items-center justify-between gap-3 border-b border-secondary-border bg-dominant-deep px-5 py-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              <div className="min-w-0">
                <h2
                  id="plugin-unlinked-slot-title"
                  className="truncate text-base font-bold text-secondary-pure"
                >
                  Documento não vinculado: {unlinkedSlot.title}
                </h2>
                <p className="truncate text-xs text-secondary-muted">
                  Sistema {unlinkedSlot.systemId} • Slot {unlinkedSlot.docKey}
                </p>
              </div>
            </div>
            <Modal.CloseButton className="rounded-lg p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure" />
          </Modal.Header>

          <Modal.Body className="space-y-4 p-5 text-sm text-secondary-pure">
            <p className="text-xs leading-relaxed text-secondary-muted">
              Por respeito aos direitos autorais, este plugin não inclui o PDF comercial{" "}
              <strong className="text-secondary-pure">{unlinkedSlot.title}</strong>. O Mestre deve
              vincular sua própria cópia na Biblioteca (Upload S3, compartilhamento SMB, Kavita
              OPDS, Google Drive ou link externo).
            </p>

            {unlinkedSlot.description ? (
              <p className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-3 text-xs text-secondary-muted">
                {unlinkedSlot.description}
              </p>
            ) : null}

            {(unlinkedSlot.requestedBookmark || unlinkedSlot.requestedPage) && (
              <div className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-secondary-pure">
                <span className="font-semibold">Referência contextual solicitada:</span>{" "}
                {unlinkedSlot.requestedBookmark ? (
                  <span>bookmark &ldquo;{unlinkedSlot.requestedBookmark}&rdquo;</span>
                ) : null}
                {unlinkedSlot.requestedBookmark && unlinkedSlot.requestedPage ? " • " : null}
                {unlinkedSlot.requestedPage ? (
                  <span>Página {unlinkedSlot.requestedPage}</span>
                ) : null}
              </div>
            )}

            {unlinkedSlot.slotMetadata ? (
              <div className="space-y-1.5 rounded-xl border border-secondary-border bg-dominant-deep/60 p-3 text-xs">
                {unlinkedSlot.slotMetadata.expectedEdition ? (
                  <p>
                    <span className="font-semibold text-secondary-muted">Edição esperada:</span>{" "}
                    {unlinkedSlot.slotMetadata.expectedEdition}
                  </p>
                ) : null}
                {unlinkedSlot.slotMetadata.publisher ? (
                  <p>
                    <span className="font-semibold text-secondary-muted">Editora:</span>{" "}
                    {unlinkedSlot.slotMetadata.publisher}
                  </p>
                ) : null}
                {unlinkedSlot.slotMetadata.isbn ? (
                  <p>
                    <span className="font-semibold text-secondary-muted">ISBN:</span>{" "}
                    {unlinkedSlot.slotMetadata.isbn}
                  </p>
                ) : null}
                {purchaseUrl ? (
                  <a
                    href={purchaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 pt-1 font-semibold text-accent hover:text-accent-hover"
                  >
                    <span>Onde adquirir cópia oficial</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            ) : null}

            {unlinkedSlot.suggestedTags.length > 0 ? (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-secondary-muted">
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tags sugeridas para catalogação</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {unlinkedSlot.suggestedTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-secondary-pure"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </Modal.Body>

          <Modal.Footer className="flex items-center justify-end gap-2 border-t border-secondary-border bg-dominant-deep px-5 py-3">
            <a
              href="/master/library"
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-accent-vibrant"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Vincular na Biblioteca</span>
            </a>
            <Button type="button" variant="secondary" onClick={onCloseUnlinkedSlot}>
              Fechar
            </Button>
          </Modal.Footer>
        </Modal>
      ) : null}
    </>
  );
}
