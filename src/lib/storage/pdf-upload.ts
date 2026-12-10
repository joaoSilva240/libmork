// =============================================================================
// Libmork — Utilitários de Upload e Validação de PDFs da Biblioteca
// =============================================================================

import crypto from "crypto";
import { normalizeStorageKey } from "./utils";

export const MAX_PDF_SIZE_MB = Number(process.env.MAX_PDF_SIZE_MB || 250);
export const MAX_PDF_SIZE_BYTES = MAX_PDF_SIZE_MB * 1024 * 1024;

/** Tamanho mínimo de parte exigido pela especificação S3 Multipart (5 MB). */
export const PDF_MULTIPART_CHUNK_SIZE = 5 * 1024 * 1024;

export const LIBRARY_PDF_PREFIX = "library/pdfs/";

/**
 * Gera uma chave segura dentro do prefixo privado `library/pdfs/`.
 */
export function generateLibraryPdfKey(): string {
  return `${LIBRARY_PDF_PREFIX}${crypto.randomBytes(16).toString("hex")}.pdf`;
}

/**
 * Verifica se a chave aponta estritamente para um PDF dentro de `library/pdfs/` sem path traversal.
 */
export function isValidLibraryPdfKey(rawKey: string | null | undefined): boolean {
  if (!rawKey || typeof rawKey !== "string") return false;
  try {
    const normalized = normalizeStorageKey(rawKey);
    return (
      normalized.startsWith(LIBRARY_PDF_PREFIX) &&
      normalized.toLowerCase().endsWith(".pdf") &&
      normalized.length > LIBRARY_PDF_PREFIX.length + 4
    );
  } catch {
    return false;
  }
}

/**
 * Valida metadados de upload de PDF (tipo/extensão e tamanho).
 */
export function validatePdfUploadMetadata(params: {
  filename?: string;
  contentType?: string;
  size: number;
}): { valid: true } | { valid: false; error: string } {
  const filename = (params.filename || "").trim().toLowerCase();
  const contentType = (params.contentType || "").trim().toLowerCase();
  const isPdfMime = contentType === "application/pdf";
  const isPdfExt = filename.endsWith(".pdf");

  if (!isPdfMime && !(isPdfExt && (!contentType || contentType === "application/octet-stream"))) {
    return { valid: false, error: "Tipo de arquivo inválido. Envie um arquivo PDF (.pdf)." };
  }

  if (!Number.isFinite(params.size) || params.size <= 0) {
    return { valid: false, error: "Arquivo PDF vazio." };
  }

  if (params.size > MAX_PDF_SIZE_BYTES) {
    return { valid: false, error: `Arquivo PDF excede o limite de ${MAX_PDF_SIZE_MB}MB.` };
  }

  return { valid: true };
}

/**
 * Gera nome seguro ASCII para Content-Disposition de download/visualização de PDF.
 */
export function slugifyPdfFilename(title: string): string {
  const normalized = (title || "documento")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return normalized || "documento";
}
