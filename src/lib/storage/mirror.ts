// =============================================================================
// Libmork — Espelhamento (Mirror) de Artes Externas de Catálogos (PF2e/SF2e/D&D)
// =============================================================================

import crypto from "crypto";
import path from "path";
import { getStorageProvider, isS3StorageEnabled } from "./index";
import { logger } from "@/lib/logger";

export const ALLOWED_MIRROR_HOSTS = new Set([
  "raw.githubusercontent.com",
  "www.dnd5eapi.co",
  "dnd5eapi.co",
]);

export type MirrorFolder = "npcs" | "items" | "spells";

const MAX_MIRROR_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/gif": ".gif",
};

const VALID_URL_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".svg", ".gif"]);

/**
 * Indica se o espelhamento automático de imagens de catálogos está ativo.
 * - `S3_MIRROR_CATALOG_IMAGES=true` → sempre ativo (mesmo em modo local)
 * - `S3_MIRROR_CATALOG_IMAGES=false` → sempre desativado
 * - padrão → ativo automaticamente quando `STORAGE_DRIVER=s3`
 */
export function isCatalogMirrorEnabled(): boolean {
  const raw = (process.env.S3_MIRROR_CATALOG_IMAGES || "").trim().toLowerCase();
  if (raw === "true") return true;
  if (raw === "false") return false;
  return isS3StorageEnabled();
}

function normalizeUrlExtension(pathname: string): string | null {
  const ext = path.extname(pathname).toLowerCase();
  if (!VALID_URL_EXTS.has(ext)) return null;
  return ext === ".jpeg" ? ".jpg" : ext;
}

function normalizeMimeType(rawContentType: string | null): string | null {
  if (!rawContentType) return null;
  const mime = rawContentType.split(";")[0]?.trim().toLowerCase() || "";
  if (mime === "image/jpg") return "image/jpeg";
  return EXT_BY_MIME[mime] ? mime : null;
}

/**
 * Espelha uma arte externa de catálogo (GitHub Raw / dnd5eapi.co) para o StorageProvider.
 * Em caso de qualquer erro de rede/HTTP/validação, registra aviso e retorna a URL original.
 */
export async function mirrorExternalImage(
  url: string | null | undefined,
  folder: MirrorFolder,
  options?: { force?: boolean; timeoutMs?: number },
): Promise<string | null> {
  if (!url || typeof url !== "string") return url ?? null;

  const trimmed = url.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (parsed.protocol !== "https:" || !ALLOWED_MIRROR_HOSTS.has(parsed.hostname.toLowerCase())) {
    return trimmed;
  }

  if (!options?.force && !isCatalogMirrorEnabled()) {
    return trimmed;
  }

  const hash = crypto.createHash("sha256").update(trimmed).digest("hex").slice(0, 32);
  const urlExt = normalizeUrlExtension(parsed.pathname);
  const storage = getStorageProvider();

  try {
    // Fast-path: se já estiver espelhado com a extensão da URL, não baixa novamente
    if (urlExt) {
      const candidateKey = `mirrors/${folder}/${hash}${urlExt}`;
      const existing = await storage.headObject(candidateKey);
      if (existing) {
        return `/api/uploads/${candidateKey}`;
      }
    }

    const timeoutMs = options?.timeoutMs ?? 8000;
    const response = await fetch(trimmed, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "image/*" },
    });

    if (!response.ok) {
      logger.warn?.(
        { url: trimmed, status: response.status },
        "Mirror de catálogo: resposta HTTP não-OK ao baixar imagem",
      );
      return trimmed;
    }

    const mime = normalizeMimeType(response.headers.get("content-type"));
    if (!mime) {
      logger.warn?.(
        { url: trimmed, contentType: response.headers.get("content-type") },
        "Mirror de catálogo: Content-Type não é imagem suportada",
      );
      return trimmed;
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_MIRROR_IMAGE_BYTES) {
        logger.warn?.(
          { url: trimmed, declaredSize },
          "Mirror de catálogo: imagem excede limite de 10MB",
        );
        return trimmed;
      }
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.byteLength <= 0 || buffer.byteLength > MAX_MIRROR_IMAGE_BYTES) {
      logger.warn?.(
        { url: trimmed, size: buffer.byteLength },
        "Mirror de catálogo: tamanho inválido de imagem baixada",
      );
      return trimmed;
    }

    const ext = EXT_BY_MIME[mime] || urlExt || ".png";
    const key = `mirrors/${folder}/${hash}${ext}`;

    await storage.putObject({
      key,
      body: buffer,
      contentType: mime,
      cacheControl: "public, max-age=31536000, immutable",
    });

    return `/api/uploads/${key}`;
  } catch (err) {
    logger.warn?.({ err, url: trimmed }, "Mirror de catálogo: falha ao espelhar imagem, mantendo URL original");
    return trimmed;
  }
}
