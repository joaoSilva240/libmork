// =============================================================================
// Libmork — Validator Helper: URLs de Mídia (HTTP/HTTPS ou /api/uploads/...)
// =============================================================================

import { z } from "zod";

const UPLOAD_PREFIX = "/api/uploads/";

/**
 * Valida se uma string é uma URL HTTP(S) válida ou um caminho interno seguro `/api/uploads/...`.
 */
export function isValidMediaUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  if (trimmed.startsWith(UPLOAD_PREFIX)) {
    const withoutQuery = trimmed.split(/[?#]/)[0];
    const relative = withoutQuery.slice(UPLOAD_PREFIX.length);
    if (!relative) return false;
    if (relative.includes("\\") || relative.includes("\0")) return false;
    const segments = relative.split("/");
    if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
      return false;
    }
    return true;
  }

  return false;
}

export function mediaUrlSchema(options?: { maxLength?: number; message?: string }) {
  const maxLength = options?.maxLength ?? 500;
  const message =
    options?.message ?? "Use um link HTTP/HTTPS válido ou caminho /api/uploads/...";

  return z
    .string()
    .trim()
    .max(maxLength, `URL deve ter no máximo ${maxLength} caracteres`)
    .refine(isValidMediaUrl, message);
}
