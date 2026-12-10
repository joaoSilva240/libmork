// =============================================================================
// Libmork — Storage Factory (Local ou Hugging Face S3)
// =============================================================================

import { LocalStorageDriver } from "./local-driver";
import { S3StorageDriver } from "./s3-driver";
import type { StorageDriverName, StorageProvider } from "./types";

export type { StorageDriverName, StorageGetResult, StorageObjectMeta, StorageProvider } from "./types";
export { LocalStorageDriver } from "./local-driver";
export { S3StorageDriver, type S3DriverConfig } from "./s3-driver";
export {
  getContentTypeByKey,
  getUploadsDir,
  isPrivateStorageKey,
  normalizeStorageKey,
  normalizeStoragePrefix,
} from "./utils";

let cachedProvider: StorageProvider | null = null;
let cachedDriverKey: string | null = null;

/**
 * Retorna o driver configurado em `STORAGE_DRIVER` (`"local"` por padrão).
 */
export function getStorageDriverName(): StorageDriverName {
  const raw = (process.env.STORAGE_DRIVER || "local").trim().toLowerCase();
  return raw === "s3" ? "s3" : "local";
}

/**
 * Indica se o armazenamento S3 está habilitado no ambiente atual.
 */
export function isS3StorageEnabled(): boolean {
  return getStorageDriverName() === "s3";
}

function buildS3ProviderFromEnv(): S3StorageDriver {
  const bucket = (process.env.S3_BUCKET || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  const endpoint = (process.env.S3_ENDPOINT || "").trim() || undefined;
  const region = (process.env.S3_REGION || "us-east-1").trim() || "us-east-1";
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE || "false").trim().toLowerCase() === "true";
  const keyPrefix = (process.env.S3_KEY_PREFIX || "").trim() || undefined;

  const missing: string[] = [];
  if (!bucket) missing.push("S3_BUCKET");
  if (!accessKeyId) missing.push("S3_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("S3_SECRET_ACCESS_KEY");

  if (missing.length > 0) {
    throw new Error(
      `Configuração S3 incompleta: defina ${missing.join(", ")} no ambiente quando STORAGE_DRIVER=s3.`,
    );
  }

  return new S3StorageDriver({
    endpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
    keyPrefix,
  });
}

function getEnvCacheKey(): string {
  const driver = getStorageDriverName();
  if (driver === "local") return "local";
  return [
    "s3",
    process.env.S3_ENDPOINT || "",
    process.env.S3_BUCKET || "",
    process.env.S3_REGION || "us-east-1",
    process.env.S3_ACCESS_KEY_ID || "",
    process.env.S3_FORCE_PATH_STYLE || "false",
    process.env.S3_KEY_PREFIX || "",
  ].join("|");
}

/**
 * Retorna a instância singleton do StorageProvider configurado.
 * Recria automaticamente se o driver/configuração de env mudar (útil em testes).
 */
export function getStorageProvider(): StorageProvider {
  const key = getEnvCacheKey();
  if (cachedProvider && cachedDriverKey === key) {
    return cachedProvider;
  }

  const provider: StorageProvider =
    getStorageDriverName() === "s3" ? buildS3ProviderFromEnv() : new LocalStorageDriver();

  cachedProvider = provider;
  cachedDriverKey = key;
  return provider;
}

/**
 * Limpa o cache do StorageProvider (uso exclusivo em testes automatizados).
 */
export function resetStorageProviderForTests(): void {
  cachedProvider = null;
  cachedDriverKey = null;
}
