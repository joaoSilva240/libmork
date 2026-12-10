import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { GET } from "../route";
import { getStorageProvider, resetStorageProviderForTests } from "@/lib/storage";

describe("GET /api/uploads/[...path]", () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "libmork-uploads-route-"));
    process.env.UPLOAD_DIR = tempDir;
    delete process.env.STORAGE_DRIVER;
    resetStorageProviderForTests();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    resetStorageProviderForTests();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("retorna 403 para prefixos privados (library/pdfs/, backups/, .multipart/)", async () => {
    const provider = getStorageProvider();
    await provider.putObject({
      key: "library/pdfs/test.pdf",
      body: Buffer.from("%PDF-1.7"),
      contentType: "application/pdf",
    });
    await provider.putObject({
      key: "backups/test.json",
      body: Buffer.from('{"ok":true}'),
      contentType: "application/json",
    });

    const pdfRes = await GET(new NextRequest("http://localhost/api/uploads/library/pdfs/test.pdf"), {
      params: Promise.resolve({ path: ["library", "pdfs", "test.pdf"] }),
    });
    expect(pdfRes.status).toBe(403);

    const backupRes = await GET(new NextRequest("http://localhost/api/uploads/backups/test.json"), {
      params: Promise.resolve({ path: ["backups", "test.json"] }),
    });
    expect(backupRes.status).toBe(403);

    const mpRes = await GET(new NextRequest("http://localhost/api/uploads/.multipart/id/part-1"), {
      params: Promise.resolve({ path: [".multipart", "id", "part-1"] }),
    });
    expect(mpRes.status).toBe(403);
  });

  it("bloqueia path traversal com 400", async () => {
    const res = await GET(new NextRequest("http://localhost/api/uploads/../secret.txt"), {
      params: Promise.resolve({ path: ["..", "secret.txt"] }),
    });
    expect(res.status).toBe(400);
  });

  it("retorna 404 quando objeto público não existe", async () => {
    const res = await GET(new NextRequest("http://localhost/api/uploads/characters/none.webp"), {
      params: Promise.resolve({ path: ["characters", "none.webp"] }),
    });
    expect(res.status).toBe(404);
  });

  it("serve imagem pública com status 200 e suporta Range 206", async () => {
    const provider = getStorageProvider();
    await provider.putObject({
      key: "characters/hero.webp",
      body: Buffer.from("ABCDEFGHIJ"),
      contentType: "image/webp",
    });

    const fullRes = await GET(new NextRequest("http://localhost/api/uploads/characters/hero.webp"), {
      params: Promise.resolve({ path: ["characters", "hero.webp"] }),
    });
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get("content-type")).toBe("image/webp");
    expect(fullRes.headers.get("accept-ranges")).toBe("bytes");
    expect(fullRes.headers.get("content-length")).toBe("10");
    expect(await fullRes.text()).toBe("ABCDEFGHIJ");

    const rangeRes = await GET(
      new NextRequest("http://localhost/api/uploads/characters/hero.webp", {
        headers: { range: "bytes=2-5" },
      }),
      {
        params: Promise.resolve({ path: ["characters", "hero.webp"] }),
      },
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(rangeRes.headers.get("content-length")).toBe("4");
    expect(await rangeRes.text()).toBe("CDEF");
  });
});
