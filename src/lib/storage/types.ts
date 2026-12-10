// =============================================================================
// Libmork — Storage Abstraction: Tipos e Contratos
// =============================================================================

export type StorageDriverName = "local" | "s3";

export interface StorageObjectMeta {
  key: string;
  size: number;
  contentType: string;
  etag?: string;
  lastModified?: Date;
}

export interface StorageGetResult {
  body: ReadableStream<Uint8Array>;
  contentType: string;
  contentLength: number;
  contentRange?: string;
  etag?: string;
  statusCode: 200 | 206;
}

export interface StorageProvider {
  readonly driver: StorageDriverName;

  putObject(params: {
    key: string;
    body: Buffer | Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<void>;

  getObject(key: string, options?: { range?: string | null }): Promise<StorageGetResult | null>;

  headObject(key: string): Promise<StorageObjectMeta | null>;

  deleteObject(key: string): Promise<void>;

  listObjects(prefix: string): Promise<StorageObjectMeta[]>;

  createMultipartUpload(params: {
    key: string;
    contentType: string;
    cacheControl?: string;
  }): Promise<{ uploadId: string }>;

  uploadPart(params: {
    key: string;
    uploadId: string;
    partNumber: number;
    body: Buffer | Uint8Array;
  }): Promise<{ etag: string; partNumber: number }>;

  completeMultipartUpload(params: {
    key: string;
    uploadId: string;
    parts: Array<{ partNumber: number; etag: string }>;
  }): Promise<void>;

  abortMultipartUpload(params: { key: string; uploadId: string }): Promise<void>;
}
