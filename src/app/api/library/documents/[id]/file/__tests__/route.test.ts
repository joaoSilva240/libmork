import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { GET } from "../route";
import { getStorageProvider, resetStorageProviderForTests } from "@/lib/storage";

const { mockDb, mockRequireAuth } = vi.hoisted(() => ({
  mockDb: {
    select: vi.fn(),
  },
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: mockDb,
}));

vi.mock("@/lib/auth/session", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe("GET /api/library/documents/[id]/file", () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await mkdtemp(path.join(os.tmpdir(), "libmork-pdf-file-route-"));
    process.env.UPLOAD_DIR = tempDir;
    delete process.env.STORAGE_DRIVER;
    resetStorageProviderForTests();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    resetStorageProviderForTests();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("retorna 401 quando não autenticado", async () => {
    mockRequireAuth.mockResolvedValue(null);

    const res = await GET(new NextRequest("http://localhost/api/library/documents/doc-1/file"), {
      params: Promise.resolve({ id: "doc-1" }),
    });
    expect(res.status).toBe(401);
  });

  it("retorna 404 quando documento não existe ou provedor não é s3", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: "user-1" } });

    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: "doc-1",
              title: "Externo",
              provider: "external",
              externalUrl: "https://example.com/a.pdf",
              isPublic: true,
              campaignId: null,
            },
          ]),
        }),
      }),
    });

    const res = await GET(new NextRequest("http://localhost/api/library/documents/doc-1/file"), {
      params: Promise.resolve({ id: "doc-1" }),
    });
    expect(res.status).toBe(404);
  });

  it("retorna 403 quando documento privado de campanha é acessado por não-membro", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: "intruder-1" } });

    // Query 1: libraryDocuments
    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: "doc-priv",
              title: "Segredo da Campanha",
              provider: "s3",
              externalUrl: "library/pdfs/segredo.pdf",
              isPublic: false,
              campaignId: "camp-1",
            },
          ]),
        }),
      }),
    });

    // Query 2: campaigns (masterId !== intruder-1)
    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ masterId: "master-1" }]),
        }),
      }),
    });

    // Query 3: characterCampaigns innerJoin characters -> vazio
    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    });

    // Query 4: campaignInvites -> vazio
    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    const res = await GET(new NextRequest("http://localhost/api/library/documents/doc-priv/file"), {
      params: Promise.resolve({ id: "doc-priv" }),
    });
    expect(res.status).toBe(403);
  });

  it("faz streaming 200, Range 206 e download (?download=1) de PDF armazenado", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: "user-1" } });

    const pdfBytes = Buffer.from("%PDF-1.7-CONTEUDO-TESTE");
    await getStorageProvider().putObject({
      key: "library/pdfs/livro-base.pdf",
      body: pdfBytes,
      contentType: "application/pdf",
    });

    const mockDoc = {
      id: "doc-s3",
      title: "Pathfinder 2e Livro Básico",
      provider: "s3",
      externalUrl: "library/pdfs/livro-base.pdf",
      isPublic: true,
      campaignId: null,
    };

    const mockDocSelect = () =>
      mockDb.select.mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([mockDoc]),
          }),
        }),
      });

    // 1. Full 200 inline
    mockDocSelect();
    const resFull = await GET(
      new NextRequest("http://localhost/api/library/documents/doc-s3/file"),
      { params: Promise.resolve({ id: "doc-s3" }) },
    );
    expect(resFull.status).toBe(200);
    expect(resFull.headers.get("content-type")).toBe("application/pdf");
    expect(resFull.headers.get("accept-ranges")).toBe("bytes");
    expect(resFull.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(resFull.headers.get("content-disposition")).toContain("inline;");
    expect(await resFull.text()).toBe("%PDF-1.7-CONTEUDO-TESTE");

    // 2. Range 206
    mockDocSelect();
    const resRange = await GET(
      new NextRequest("http://localhost/api/library/documents/doc-s3/file", {
        headers: { range: "bytes=0-7" },
      }),
      { params: Promise.resolve({ id: "doc-s3" }) },
    );
    expect(resRange.status).toBe(206);
    expect(resRange.headers.get("content-range")).toBe(`bytes 0-7/${pdfBytes.length}`);
    expect(await resRange.text()).toBe("%PDF-1.7");

    // 3. Download attachment
    mockDocSelect();
    const resDownload = await GET(
      new NextRequest("http://localhost/api/library/documents/doc-s3/file?download=1"),
      { params: Promise.resolve({ id: "doc-s3" }) },
    );
    expect(resDownload.status).toBe(200);
    expect(resDownload.headers.get("content-disposition")).toContain("attachment;");
    expect(resDownload.headers.get("content-disposition")).toContain("Pathfinder-2e-Livro-Basico.pdf");
  });
});
