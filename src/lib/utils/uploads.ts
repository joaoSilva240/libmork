// =============================================================================
// Libmork — Utilitários de Upload e Storage (D-33, RF-007, RF-063)
// =============================================================================
// Utiliza o StorageProvider configurado (local ou Hugging Face S3).
// =============================================================================

import crypto from "crypto";
import {
  getContentTypeByKey,
  getStorageProvider,
  getUploadsDir,
  isPrivateStorageKey,
  normalizeStorageKey,
} from "@/lib/storage";
import { logger } from "@/lib/logger";

export { getContentTypeByKey, getUploadsDir, isPrivateStorageKey };

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export const MAX_IMAGE_SIZE_MB = Number(process.env.MAX_IMAGE_SIZE_MB || 5);
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;
const UPLOAD_URL_PREFIX = "/api/uploads/";

/**
 * Valida e salva um arquivo de imagem via StorageProvider, retornando o nome do arquivo gerado.
 * @param file Arquivo web (File) do form-data
 * @param subdir Subdiretório/prefixo dentro do storage
 */
export async function saveImage(file: File, subdir: string): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error("Tipo de imagem inválido. Use JPG, PNG ou WEBP.");
  }

  if (file.size <= 0) {
    throw new Error("Arquivo de imagem vazio.");
  }

  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error(`Imagem excede o limite de ${MAX_IMAGE_SIZE_MB}MB.`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = MIME_EXTENSIONS[file.type];
  const filename = `${crypto.randomBytes(16).toString("hex")}${ext}`;
  const cleanSubdir = normalizeStorageKey(subdir);
  const key = `${cleanSubdir}/${filename}`;

  await getStorageProvider().putObject({
    key,
    body: buffer,
    contentType: file.type,
    cacheControl: "public, max-age=31536000, immutable",
  });

  return filename;
}

/**
 * Extrai e valida a chave de storage a partir de uma URL `/api/uploads/...`.
 * Retorna `null` se a URL não for do storage interno ou contiver segmentos inválidos (`..`).
 */
export function extractStorageKeyFromUploadUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;

  const trimmed = url.trim();
  if (!trimmed.startsWith(UPLOAD_URL_PREFIX)) return null;

  const withoutQuery = trimmed.split(/[?#]/)[0];
  const rawRelative = withoutQuery.slice(UPLOAD_URL_PREFIX.length);
  if (!rawRelative) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawRelative);
  } catch {
    return null;
  }

  try {
    return normalizeStorageKey(decoded);
  } catch {
    return null;
  }
}

/**
 * Remove um arquivo antigo do storage a partir de sua URL `/api/uploads/...`.
 * Operação best-effort: registra aviso no log em caso de falha e nunca derruba a request principal.
 */
export async function deleteStoredFileByUrl(url: string | null | undefined): Promise<void> {
  const key = extractStorageKeyFromUploadUrl(url);
  if (!key) return;

  try {
    await getStorageProvider().deleteObject(key);
  } catch (err) {
    logger.warn({ err, key }, "Falha ao remover arquivo antigo do storage");
  }
}
