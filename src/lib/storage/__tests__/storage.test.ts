import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import {
  LocalStorageDriver,
  S3StorageDriver,
  getContentTypeByKey,
  getStorageDriverName,
  getStorageProvider,
  isPrivateStorageKey,
  isS3StorageEnabled,
  normalizeStorageKey,
  resetStorageProviderForTests,
} from "@/lib/storage";
import {
  deleteStoredFileByUrl,
  extractStorageKeyFromUploadUrl,
} from "@/lib/utils/uploads";
import { isValidMediaUrl } from "@/lib/validators/media-url";

async function readStreamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

describe("StorageProvider — LocalStorageDriver, S3StorageDriver e Utilitários", () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "libmork-storage-test-"));
    process.env.UPLOAD_DIR = tempDir;
    delete process.env.STORAGE_DRIVER;
    delete process.env.S3_BUCKET;
    delete process.env.S3_ACCESS_KEY_ID;
    delete process.env.S3_SECRET_ACCESS_KEY;
    delete process.env.S3_ENDPOINT;
    delete process.env.S3_KEY_PREFIX;
    resetStorageProviderForTests();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    resetStorageProviderForTests();
    await rm(tempDir, { recursive: true, force: true });
  });

  describe("Utilitários de chave, MIME e URLs de mídia", () => {
    it("identifica prefixos privados corretamente", () => {
      expect(isPrivateStorageKey("library/pdfs/livro.pdf")).toBe(true);
      expect(isPrivateStorageKey("backups/2026-12-10.json")).toBe(true);
      expect(isPrivateStorageKey(".multipart/abc/part-000001")).toBe(true);
      expect(isPrivateStorageKey("characters/avatar.webp")).toBe(false);
      expect(isPrivateStorageKey("campaigns/assets/map.png")).toBe(false);
    });

    it("normaliza chaves e bloqueia path traversal", () => {
      expect(normalizeStorageKey("/characters/avatar.png")).toBe("characters/avatar.png");
      expect(() => normalizeStorageKey("../etc/passwd")).toThrow();
      expect(() => normalizeStorageKey("characters/../../secret.txt")).toThrow();
      expect(() => normalizeStorageKey("")).toThrow();
    });

    it("resolve Content-Type por extensão", () => {
      expect(getContentTypeByKey("a.jpg")).toBe("image/jpeg");
      expect(getContentTypeByKey("a.webp")).toBe("image/webp");
      expect(getContentTypeByKey("a.pdf")).toBe("application/pdf");
      expect(getContentTypeByKey("a.json")).toBe("application/json");
      expect(getContentTypeByKey("a.bin")).toBe("application/octet-stream");
    });

    it("extrai chave de URLs /api/uploads/... rejeitando externas ou path traversal", () => {
      expect(extractStorageKeyFromUploadUrl("/api/uploads/characters/abc.webp")).toBe(
        "characters/abc.webp",
      );
      expect(extractStorageKeyFromUploadUrl("/api/uploads/worlds/map.png?v=1")).toBe(
        "worlds/map.png",
      );
      expect(extractStorageKeyFromUploadUrl("https://example.com/a.png")).toBeNull();
      expect(extractStorageKeyFromUploadUrl("/api/uploads/../secret.txt")).toBeNull();
      expect(extractStorageKeyFromUploadUrl(null)).toBeNull();
    });

    it("valida URLs de mídia aceitando http(s) e /api/uploads/... seguros", () => {
      expect(isValidMediaUrl("https://cdn.example.com/img.png")).toBe(true);
      expect(isValidMediaUrl("http://localhost:3000/img.webp")).toBe(true);
      expect(isValidMediaUrl("/api/uploads/characters/123.webp")).toBe(true);
      expect(isValidMediaUrl("/api/uploads/campaigns/assets/a.jpg")).toBe(true);
      expect(isValidMediaUrl("/api/uploads/../secret.jpg")).toBe(false);
      expect(isValidMediaUrl("/api/uploads/")).toBe(false);
      expect(isValidMediaUrl("nao-eh-url")).toBe(false);
      expect(isValidMediaUrl("javascript:alert(1)")).toBe(false);
    });
  });

  describe("Factory getStorageProvider()", () => {
    it("usa LocalStorageDriver por padrão sem exigir variáveis S3", () => {
      expect(getStorageDriverName()).toBe("local");
      expect(isS3StorageEnabled()).toBe(false);
      const provider = getStorageProvider();
      expect(provider.driver).toBe("local");
    });

    it("lança erro claro em PT-BR quando STORAGE_DRIVER=s3 sem credenciais obrigatórias", () => {
      process.env.STORAGE_DRIVER = "s3";
      expect(() => getStorageProvider()).toThrow(/Configuração S3 incompleta/);
    });

    it("instancia S3StorageDriver quando STORAGE_DRIVER=s3 com credenciais válidas", () => {
      process.env.STORAGE_DRIVER = "s3";
      process.env.S3_BUCKET = "libmork-bucket";
      process.env.S3_ENDPOINT = "https://myns.s3.hf.co";
      process.env.S3_ACCESS_KEY_ID = "hf_key";
      process.env.S3_SECRET_ACCESS_KEY = "hf_secret";
      const provider = getStorageProvider();
      expect(provider.driver).toBe("s3");
      expect(isS3StorageEnabled()).toBe(true);
    });
  });

  describe("LocalStorageDriver", () => {
    it("executa putObject, headObject, getObject (200 e 206 Range), listObjects e deleteObject", async () => {
      const driver = new LocalStorageDriver();
      const payload = Buffer.from("0123456789ABCDEF");

      await driver.putObject({
        key: "characters/test-hero.webp",
        body: payload,
        contentType: "image/webp",
      });

      const meta = await driver.headObject("characters/test-hero.webp");
      expect(meta).not.toBeNull();
      expect(meta?.size).toBe(16);
      expect(meta?.contentType).toBe("image/webp");

      const full = await driver.getObject("characters/test-hero.webp");
      expect(full?.statusCode).toBe(200);
      expect(full?.contentLength).toBe(16);
      expect((await readStreamToBuffer(full!.body)).toString()).toBe("0123456789ABCDEF");

      const partial = await driver.getObject("characters/test-hero.webp", { range: "bytes=4-9" });
      expect(partial?.statusCode).toBe(206);
      expect(partial?.contentLength).toBe(6);
      expect(partial?.contentRange).toBe("bytes 4-9/16");
      expect((await readStreamToBuffer(partial!.body)).toString()).toBe("456789");

      const listed = await driver.listObjects("characters/");
      expect(listed.map((o) => o.key)).toEqual(["characters/test-hero.webp"]);

      await deleteStoredFileByUrl("/api/uploads/characters/test-hero.webp");
      expect(await driver.headObject("characters/test-hero.webp")).toBeNull();
    });

    it("executa upload multipart completo e abortado limpando arquivos temporários", async () => {
      const driver = new LocalStorageDriver();
      const { uploadId } = await driver.createMultipartUpload({
        key: "library/pdfs/manual.pdf",
        contentType: "application/pdf",
      });

      const p2 = await driver.uploadPart({
        key: "library/pdfs/manual.pdf",
        uploadId,
        partNumber: 2,
        body: Buffer.from("-PARTE-2"),
      });
      const p1 = await driver.uploadPart({
        key: "library/pdfs/manual.pdf",
        uploadId,
        partNumber: 1,
        body: Buffer.from("PARTE-1"),
      });

      await driver.completeMultipartUpload({
        key: "library/pdfs/manual.pdf",
        uploadId,
        parts: [p2, p1],
      });

      const fetched = await driver.getObject("library/pdfs/manual.pdf");
      expect((await readStreamToBuffer(fetched!.body)).toString()).toBe("PARTE-1-PARTE-2");

      // Abort limpia a pasta sem criar destino
      const { uploadId: abortId } = await driver.createMultipartUpload({
        key: "library/pdfs/cancelado.pdf",
        contentType: "application/pdf",
      });
      await driver.uploadPart({
        key: "library/pdfs/cancelado.pdf",
        uploadId: abortId,
        partNumber: 1,
        body: Buffer.from("temp"),
      });
      await driver.abortMultipartUpload({
        key: "library/pdfs/cancelado.pdf",
        uploadId: abortId,
      });
      expect(await driver.headObject("library/pdfs/cancelado.pdf")).toBeNull();
    });
  });

  describe("S3StorageDriver", () => {
    it("envia comandos S3 respeitando S3_KEY_PREFIX, Range 206, 404 como null e listObjects paginado", async () => {
      const sendMock = vi.fn();
      const fakeClient = { send: sendMock } as unknown as ConstructorParameters<
        typeof S3StorageDriver
      >[1];

      const driver = new S3StorageDriver(
        {
          endpoint: "https://ns.s3.hf.co",
          bucket: "rpg-bucket",
          region: "us-east-1",
          accessKeyId: "ak",
          secretAccessKey: "sk",
          forcePathStyle: false,
          keyPrefix: "prod",
        },
        fakeClient,
      );

      // putObject
      sendMock.mockResolvedValueOnce({});
      await driver.putObject({
        key: "characters/a.webp",
        body: Buffer.from("img"),
        contentType: "image/webp",
        cacheControl: "public, max-age=31536000",
      });
      expect(sendMock.mock.calls[0][0].input).toMatchObject({
        Bucket: "rpg-bucket",
        Key: "prod/characters/a.webp",
        ContentType: "image/webp",
      });

      // getObject com Range -> 206
      sendMock.mockResolvedValueOnce({
        Body: {
          transformToWebStream: () =>
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new Uint8Array([65, 66]));
                controller.close();
              },
            }),
        },
        ContentType: "application/pdf",
        ContentLength: 2,
        ContentRange: "bytes 0-1/10",
        ETag: '"abc"',
        $metadata: { httpStatusCode: 206 },
      });
      const res = await driver.getObject("library/pdfs/doc.pdf", { range: "bytes=0-1" });
      expect(res?.statusCode).toBe(206);
      expect(res?.contentRange).toBe("bytes 0-1/10");
      expect((await readStreamToBuffer(res!.body)).toString()).toBe("AB");

      // getObject 404 -> null
      sendMock.mockRejectedValueOnce({ name: "NoSuchKey", $metadata: { httpStatusCode: 404 } });
      expect(await driver.getObject("missing.png")).toBeNull();

      // listObjects remove keyPrefix
      sendMock.mockResolvedValueOnce({
        Contents: [
          { Key: "prod/backups/b1.json", Size: 100, LastModified: new Date("2026-12-01T00:00:00Z") },
          { Key: "prod/backups/b2.json", Size: 200, LastModified: new Date("2026-12-05T00:00:00Z") },
        ],
        IsTruncated: false,
      });
      const listed = await driver.listObjects("backups/");
      expect(listed.map((o) => o.key)).toEqual(["backups/b2.json", "backups/b1.json"]);
    });
  });
});
