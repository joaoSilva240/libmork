// =============================================================================
// Libmork — Storage Abstraction: Utilitários Compartilhados
// =============================================================================

import path from "path";

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".json": "application/json",
};

const PRIVATE_PREFIXES = ["library/pdfs/", "backups/", ".multipart/"];

/**
 * Diretório raiz de uploads em disco local (D-33).
 */
export function getUploadsDir(): string {
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"),
  );
}

/**
 * Normaliza e sanitiza uma chave de objeto de storage contra path traversal.
 * Lança erro se a chave estiver vazia ou contiver segmentos inválidos (`..`, `.`, `\0`).
 */
export function normalizeStorageKey(rawKey: string): string {
  if (!rawKey || rawKey.includes("\0")) {
    throw new Error("Chave de armazenamento inválida");
  }

  const trimmed = rawKey.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!trimmed) {
    throw new Error("Chave de armazenamento vazia");
  }

  const segments = trimmed.split("/").filter(Boolean);
  if (segments.length === 0) {
    throw new Error("Chave de armazenamento vazia");
  }

  for (const segment of segments) {
    if (segment === "." || segment === ".." || segment.includes("\0")) {
      throw new Error("Chave de armazenamento contém segmento proibido");
    }
  }

  return segments.join("/");
}

/**
 * Normaliza um prefixo opcional de listagem (pode ser vazio para listar a raiz).
 */
export function normalizeStoragePrefix(rawPrefix: string): string {
  const trimmed = (rawPrefix || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!trimmed) return "";

  const endsWithSlash = trimmed.endsWith("/");
  const clean = normalizeStorageKey(trimmed);
  return endsWithSlash ? `${clean}/` : clean;
}

/**
 * Indica se a chave pertence a uma área privada que NUNCA deve ser servida
 * pela rota pública `/api/uploads/[...path]`.
 */
export function isPrivateStorageKey(key: string): boolean {
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  return PRIVATE_PREFIXES.some(
    (prefix) => normalized.startsWith(prefix) || normalized === prefix.slice(0, -1),
  );
}

/**
 * Infere o Content-Type a partir da extensão da chave.
 */
export function getContentTypeByKey(key: string): string {
  const ext = path.extname(key).toLowerCase();
  return CONTENT_TYPE_BY_EXT[ext] || "application/octet-stream";
}
