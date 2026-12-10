// =============================================================================
// Libmork — Storage Driver: Disco Local (UPLOAD_DIR)
// =============================================================================

import { createReadStream, createWriteStream } from "fs";
import { mkdir, readdir, readFile, rm, stat, unlink, writeFile } from "fs/promises";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import path from "path";
import crypto from "crypto";
import type { StorageGetResult, StorageObjectMeta, StorageProvider } from "./types";
import {
  getContentTypeByKey,
  getUploadsDir,
  normalizeStorageKey,
  normalizeStoragePrefix,
} from "./utils";

interface LocalMultipartMeta {
  key: string;
  contentType: string;
  cacheControl?: string;
}

function parseByteRange(
  rangeHeader: string,
  totalSize: number,
): { start: number; end: number } | null {
  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith("bytes=")) return null;

  const firstSpec = trimmed.slice(6).split(",")[0]?.trim();
  if (!firstSpec) return null;

  const dashIndex = firstSpec.indexOf("-");
  if (dashIndex === -1) return null;

  const startStr = firstSpec.slice(0, dashIndex).trim();
  const endStr = firstSpec.slice(dashIndex + 1).trim();

  if (totalSize <= 0) return null;

  let start: number;
  let end: number;

  if (!startStr && endStr) {
    // Suffix range: bytes=-500
    const suffix = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    start = Number.parseInt(startStr, 10);
    end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    end = Math.min(end, totalSize - 1);
  }

  if (start < 0 || start > end || start >= totalSize) return null;
  return { start, end };
}

function isEnoent(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ENOENT",
  );
}

function buildLocalEtag(size: number, mtimeMs: number): string {
  return `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`;
}

export class LocalStorageDriver implements StorageProvider {
  readonly driver = "local" as const;

  private getRootDir(): string {
    return getUploadsDir();
  }

  private resolveKeyPath(key: string): { normalizedKey: string; fullPath: string } {
    const normalizedKey = normalizeStorageKey(key);
    const rootDir = this.getRootDir();
    const fullPath = path.resolve(/*turbopackIgnore: true*/ rootDir, ...normalizedKey.split("/"));

    const expectedPrefix = rootDir.endsWith(path.sep) ? rootDir : `${rootDir}${path.sep}`;
    if (!fullPath.startsWith(expectedPrefix)) {
      throw new Error("Acesso fora do diretório de uploads bloqueado");
    }

    return { normalizedKey, fullPath };
  }

  private resolveMultipartDir(uploadId: string): string {
    const safeId = uploadId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeId || safeId !== uploadId) {
      throw new Error("ID de upload multipart inválido");
    }
    const rootDir = this.getRootDir();
    const mpRoot = path.resolve(/*turbopackIgnore: true*/ rootDir, ".multipart");
    const target = path.resolve(/*turbopackIgnore: true*/ mpRoot, safeId);
    if (!target.startsWith(`${mpRoot}${path.sep}`)) {
      throw new Error("Caminho multipart inválido");
    }
    return target;
  }

  async putObject(params: {
    key: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void> {
    const { fullPath } = this.resolveKeyPath(params.key);
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(/*turbopackIgnore: true*/ fullPath, params.body);
  }

  async getObject(
    key: string,
    options?: { range?: string | null },
  ): Promise<StorageGetResult | null> {
    let resolved: { normalizedKey: string; fullPath: string };
    try {
      resolved = this.resolveKeyPath(key);
    } catch {
      return null;
    }

    try {
      const stats = await stat(/*turbopackIgnore: true*/ resolved.fullPath);
      if (!stats.isFile()) return null;

      const contentType = getContentTypeByKey(resolved.normalizedKey);
      const etag = buildLocalEtag(stats.size, stats.mtimeMs);

      if (options?.range && stats.size > 0) {
        const parsed = parseByteRange(options.range, stats.size);
        if (parsed) {
          const { start, end } = parsed;
          const nodeStream = createReadStream(/*turbopackIgnore: true*/ resolved.fullPath, {
            start,
            end,
          });
          const body = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
          return {
            body,
            contentType,
            contentLength: end - start + 1,
            contentRange: `bytes ${start}-${end}/${stats.size}`,
            etag,
            statusCode: 206,
          };
        }
      }

      const nodeStream = createReadStream(/*turbopackIgnore: true*/ resolved.fullPath);
      const body = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
      return {
        body,
        contentType,
        contentLength: stats.size,
        etag,
        statusCode: 200,
      };
    } catch (error) {
      if (isEnoent(error)) return null;
      throw error;
    }
  }

  async headObject(key: string): Promise<StorageObjectMeta | null> {
    let resolved: { normalizedKey: string; fullPath: string };
    try {
      resolved = this.resolveKeyPath(key);
    } catch {
      return null;
    }

    try {
      const stats = await stat(/*turbopackIgnore: true*/ resolved.fullPath);
      if (!stats.isFile()) return null;

      return {
        key: resolved.normalizedKey,
        size: stats.size,
        contentType: getContentTypeByKey(resolved.normalizedKey),
        etag: buildLocalEtag(stats.size, stats.mtimeMs),
        lastModified: stats.mtime,
      };
    } catch (error) {
      if (isEnoent(error)) return null;
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    let resolved: { normalizedKey: string; fullPath: string };
    try {
      resolved = this.resolveKeyPath(key);
    } catch {
      return;
    }

    try {
      await unlink(/*turbopackIgnore: true*/ resolved.fullPath);
    } catch (error) {
      if (isEnoent(error)) return;
      throw error;
    }
  }

  async listObjects(prefix: string): Promise<StorageObjectMeta[]> {
    const normalizedPrefix = normalizeStoragePrefix(prefix);
    const rootDir = this.getRootDir();
    const results: StorageObjectMeta[] = [];

    const walk = async (currentDir: string, relativeBase: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(/*turbopackIgnore: true*/ currentDir, { withFileTypes: true });
      } catch (error) {
        if (isEnoent(error)) return;
        throw error;
      }

      for (const entry of entries) {
        if (entry.name === ".multipart" && !normalizedPrefix.startsWith(".multipart")) {
          continue;
        }
        const entryRelative = relativeBase ? `${relativeBase}/${entry.name}` : entry.name;
        const entryFullPath = path.join(/*turbopackIgnore: true*/ currentDir, entry.name);

        if (entry.isDirectory()) {
          // Otimiza pulando subárvores que não podem casar com o prefixo
          if (
            normalizedPrefix &&
            !entryRelative.startsWith(normalizedPrefix) &&
            !normalizedPrefix.startsWith(`${entryRelative}/`)
          ) {
            continue;
          }
          await walk(entryFullPath, entryRelative);
        } else if (entry.isFile()) {
          if (normalizedPrefix && !entryRelative.startsWith(normalizedPrefix)) {
            continue;
          }
          const stats = await stat(/*turbopackIgnore: true*/ entryFullPath);
          results.push({
            key: entryRelative,
            size: stats.size,
            contentType: getContentTypeByKey(entryRelative),
            etag: buildLocalEtag(stats.size, stats.mtimeMs),
            lastModified: stats.mtime,
          });
        }
      }
    };

    await walk(rootDir, "");

    results.sort((a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0));
    return results;
  }

  async createMultipartUpload(params: {
    key: string;
    contentType: string;
    cacheControl?: string;
  }): Promise<{ uploadId: string }> {
    const { normalizedKey } = this.resolveKeyPath(params.key);
    const uploadId = crypto.randomUUID();
    const mpDir = this.resolveMultipartDir(uploadId);

    await mkdir(/*turbopackIgnore: true*/ mpDir, { recursive: true });
    const meta: LocalMultipartMeta = {
      key: normalizedKey,
      contentType: params.contentType,
      cacheControl: params.cacheControl,
    };
    await writeFile(
      /*turbopackIgnore: true*/ path.join(mpDir, "meta.json"),
      JSON.stringify(meta),
      "utf-8",
    );

    return { uploadId };
  }

  async uploadPart(params: {
    key: string;
    uploadId: string;
    partNumber: number;
    body: Buffer | Uint8Array;
  }): Promise<{ etag: string; partNumber: number }> {
    if (!Number.isInteger(params.partNumber) || params.partNumber < 1 || params.partNumber > 10000) {
      throw new Error("Número de parte inválido");
    }

    const mpDir = this.resolveMultipartDir(params.uploadId);
    const partFilename = `part-${String(params.partNumber).padStart(6, "0")}`;
    await writeFile(/*turbopackIgnore: true*/ path.join(mpDir, partFilename), params.body);

    const md5 = crypto.createHash("md5").update(params.body).digest("hex");
    return {
      etag: `"${md5}"`,
      partNumber: params.partNumber,
    };
  }

  async completeMultipartUpload(params: {
    key: string;
    uploadId: string;
    parts: Array<{ partNumber: number; etag: string }>;
  }): Promise<void> {
    const { normalizedKey, fullPath } = this.resolveKeyPath(params.key);
    const mpDir = this.resolveMultipartDir(params.uploadId);

    const metaRaw = await readFile(/*turbopackIgnore: true*/ path.join(mpDir, "meta.json"), "utf-8");
    const meta = JSON.parse(metaRaw) as LocalMultipartMeta;
    if (meta.key !== normalizedKey) {
      throw new Error("Chave do upload multipart não corresponde ao destino");
    }

    const sortedParts = [...params.parts].sort((a, b) => a.partNumber - b.partNumber);
    if (sortedParts.length === 0) {
      throw new Error("Nenhuma parte enviada para concluir o upload");
    }

    await mkdir(path.dirname(fullPath), { recursive: true });
    const output = createWriteStream(/*turbopackIgnore: true*/ fullPath);

    try {
      for (const part of sortedParts) {
        const partFilename = `part-${String(part.partNumber).padStart(6, "0")}`;
        const partPath = path.join(/*turbopackIgnore: true*/ mpDir, partFilename);
        const input = createReadStream(/*turbopackIgnore: true*/ partPath);
        await pipeline(input, output, { end: false });
      }
      await new Promise<void>((resolve, reject) => {
        output.end(() => resolve());
        output.on("error", reject);
      });
    } catch (error) {
      output.destroy();
      await unlink(/*turbopackIgnore: true*/ fullPath).catch(() => {});
      throw error;
    } finally {
      await rm(/*turbopackIgnore: true*/ mpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async abortMultipartUpload(params: { key: string; uploadId: string }): Promise<void> {
    let mpDir: string;
    try {
      mpDir = this.resolveMultipartDir(params.uploadId);
    } catch {
      return;
    }
    await rm(/*turbopackIgnore: true*/ mpDir, { recursive: true, force: true }).catch(() => {});
  }
}
