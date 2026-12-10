// =============================================================================
// Libmork — Storage Driver: Hugging Face Storage Buckets / S3 Compatível
// =============================================================================

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { Readable } from "stream";
import type { StorageGetResult, StorageObjectMeta, StorageProvider } from "./types";
import { getContentTypeByKey, normalizeStorageKey, normalizeStoragePrefix } from "./utils";

export interface S3DriverConfig {
  endpoint?: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  keyPrefix?: string;
}

function isS3NotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as {
    name?: string;
    Code?: string;
    code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const code = err.name || err.Code || err.code;
  return (
    code === "NoSuchKey" ||
    code === "NotFound" ||
    err.$metadata?.httpStatusCode === 404
  );
}

async function toWebReadableStream(body: unknown): Promise<ReadableStream<Uint8Array>> {
  if (
    body &&
    typeof body === "object" &&
    "transformToWebStream" in body &&
    typeof (body as { transformToWebStream: unknown }).transformToWebStream === "function"
  ) {
    return (body as { transformToWebStream: () => ReadableStream<Uint8Array> }).transformToWebStream();
  }

  if (body instanceof Readable) {
    return Readable.toWeb(body) as ReadableStream<Uint8Array>;
  }

  if (
    body &&
    typeof body === "object" &&
    "transformToByteArray" in body &&
    typeof (body as { transformToByteArray: unknown }).transformToByteArray === "function"
  ) {
    const bytes = await (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
  }

  throw new Error("Formato de stream S3 não suportado");
}

export class S3StorageDriver implements StorageProvider {
  readonly driver = "s3" as const;

  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly keyPrefix: string;

  constructor(config: S3DriverConfig, clientOverride?: S3Client) {
    this.bucket = config.bucket;
    this.keyPrefix = config.keyPrefix
      ? normalizeStorageKey(config.keyPrefix)
      : "";

    this.client =
      clientOverride ??
      new S3Client({
        region: config.region || "us-east-1",
        endpoint: config.endpoint || undefined,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  private toS3Key(key: string): string {
    const normalized = normalizeStorageKey(key);
    return this.keyPrefix ? `${this.keyPrefix}/${normalized}` : normalized;
  }

  private toS3Prefix(prefix: string): string {
    const normalized = normalizeStoragePrefix(prefix);
    if (!this.keyPrefix) return normalized;
    return normalized ? `${this.keyPrefix}/${normalized}` : `${this.keyPrefix}/`;
  }

  private fromS3Key(s3Key: string): string {
    if (!this.keyPrefix) return s3Key;
    const prefixWithSlash = `${this.keyPrefix}/`;
    return s3Key.startsWith(prefixWithSlash) ? s3Key.slice(prefixWithSlash.length) : s3Key;
  }

  async putObject(params: {
    key: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.toS3Key(params.key),
        Body: params.body,
        ContentType: params.contentType,
        ...(params.cacheControl ? { CacheControl: params.cacheControl } : {}),
      }),
    );
  }

  async getObject(
    key: string,
    options?: { range?: string | null },
  ): Promise<StorageGetResult | null> {
    let s3Key: string;
    try {
      s3Key = this.toS3Key(key);
    } catch {
      return null;
    }

    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: s3Key,
          ...(options?.range ? { Range: options.range } : {}),
        }),
      );

      if (!response.Body) return null;

      const body = await toWebReadableStream(response.Body);
      const statusCode: 200 | 206 =
        response.ContentRange || response.$metadata?.httpStatusCode === 206 ? 206 : 200;

      return {
        body,
        contentType: response.ContentType || getContentTypeByKey(key),
        contentLength: response.ContentLength ?? 0,
        ...(response.ContentRange ? { contentRange: response.ContentRange } : {}),
        ...(response.ETag ? { etag: response.ETag } : {}),
        statusCode,
      };
    } catch (error) {
      if (isS3NotFound(error)) return null;
      throw error;
    }
  }

  async headObject(key: string): Promise<StorageObjectMeta | null> {
    let normalizedKey: string;
    let s3Key: string;
    try {
      normalizedKey = normalizeStorageKey(key);
      s3Key = this.toS3Key(normalizedKey);
    } catch {
      return null;
    }

    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: s3Key,
        }),
      );

      return {
        key: normalizedKey,
        size: response.ContentLength ?? 0,
        contentType: response.ContentType || getContentTypeByKey(normalizedKey),
        ...(response.ETag ? { etag: response.ETag } : {}),
        ...(response.LastModified ? { lastModified: response.LastModified } : {}),
      };
    } catch (error) {
      if (isS3NotFound(error)) return null;
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    let s3Key: string;
    try {
      s3Key = this.toS3Key(key);
    } catch {
      return;
    }

    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: s3Key,
        }),
      );
    } catch (error) {
      if (isS3NotFound(error)) return;
      throw error;
    }
  }

  async listObjects(prefix: string): Promise<StorageObjectMeta[]> {
    const s3Prefix = this.toS3Prefix(prefix);
    const items: StorageObjectMeta[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: s3Prefix || undefined,
          ContinuationToken: continuationToken,
        }),
      );

      for (const obj of response.Contents ?? []) {
        if (!obj.Key) continue;
        const cleanKey = this.fromS3Key(obj.Key);
        if (!cleanKey || cleanKey.endsWith("/")) continue;
        items.push({
          key: cleanKey,
          size: obj.Size ?? 0,
          contentType: getContentTypeByKey(cleanKey),
          ...(obj.ETag ? { etag: obj.ETag } : {}),
          ...(obj.LastModified ? { lastModified: obj.LastModified } : {}),
        });
      }

      continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
    } while (continuationToken);

    items.sort((a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0));
    return items;
  }

  async createMultipartUpload(params: {
    key: string;
    contentType: string;
    cacheControl?: string;
  }): Promise<{ uploadId: string }> {
    const response = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: this.toS3Key(params.key),
        ContentType: params.contentType,
        ...(params.cacheControl ? { CacheControl: params.cacheControl } : {}),
      }),
    );

    if (!response.UploadId) {
      throw new Error("S3 não retornou UploadId ao iniciar upload multipart");
    }

    return { uploadId: response.UploadId };
  }

  async uploadPart(params: {
    key: string;
    uploadId: string;
    partNumber: number;
    body: Buffer | Uint8Array;
  }): Promise<{ etag: string; partNumber: number }> {
    const response = await this.client.send(
      new UploadPartCommand({
        Bucket: this.bucket,
        Key: this.toS3Key(params.key),
        UploadId: params.uploadId,
        PartNumber: params.partNumber,
        Body: params.body,
      }),
    );

    if (!response.ETag) {
      throw new Error(`S3 não retornou ETag para a parte ${params.partNumber}`);
    }

    return {
      etag: response.ETag,
      partNumber: params.partNumber,
    };
  }

  async completeMultipartUpload(params: {
    key: string;
    uploadId: string;
    parts: Array<{ partNumber: number; etag: string }>;
  }): Promise<void> {
    const sortedParts = [...params.parts]
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((part) => ({
        PartNumber: part.partNumber,
        ETag: part.etag,
      }));

    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: this.toS3Key(params.key),
        UploadId: params.uploadId,
        MultipartUpload: {
          Parts: sortedParts,
        },
      }),
    );
  }

  async abortMultipartUpload(params: { key: string; uploadId: string }): Promise<void> {
    try {
      await this.client.send(
        new AbortMultipartUploadCommand({
          Bucket: this.bucket,
          Key: this.toS3Key(params.key),
          UploadId: params.uploadId,
        }),
      );
    } catch (error) {
      if (isS3NotFound(error)) return;
      throw error;
    }
  }
}
