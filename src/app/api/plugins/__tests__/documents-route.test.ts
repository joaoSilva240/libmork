import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const CAMPAIGN_ID = "33333333-3333-4333-8333-333333333333";
const LIB_DOC_ID = "44444444-4444-4444-8444-444444444444";

const {
  mockRequireAuth,
  mockResolveCampaignAccess,
  mockIsMongoConfigured,
  mockDb,
  mockManifestRepo,
  mockGetKavitaCatalog,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockResolveCampaignAccess: vi.fn(),
  mockIsMongoConfigured: vi.fn(),
  mockDb: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
  },
  mockManifestRepo: {
    findByPluginAndVersion: vi.fn(),
    findLatestByPluginId: vi.fn(),
  },
  mockGetKavitaCatalog: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/lib/db", () => ({
  db: mockDb,
}));

vi.mock("@/lib/db/mongo", () => ({
  isMongoConfigured: () => mockIsMongoConfigured(),
}));

vi.mock("@/lib/persistence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/persistence")>();
  return {
    ...actual,
    PluginManifestRepo: vi.fn(() => mockManifestRepo),
  };
});

vi.mock("@/lib/plugins/api-helpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/plugins/api-helpers")>();
  return {
    ...actual,
    resolveCampaignAccess: (...args: unknown[]) => mockResolveCampaignAccess(...args),
  };
});

vi.mock("@/lib/kavita/service", () => ({
  getKavitaCatalog: (...args: unknown[]) => mockGetKavitaCatalog(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

const { GET: listPluginDocs, PUT: bindPluginSlot } = await import(
  "../[id]/documents/route"
);
const { GET: streamBundledPdf } = await import(
  "../[id]/documents/[docKey]/file/route"
);
const { GET: listLibraryDocs, POST: createLibraryDoc } = await import(
  "@/app/api/library/documents/route"
);

function mockSelectChain(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const orderBy = vi.fn().mockResolvedValue(rows);
  const whereResult = Object.assign(Promise.resolve(rows), { limit, orderBy });
  const where = vi.fn().mockReturnValue(whereResult);
  const leftJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ where, leftJoin });
  return { from };
}

const installedPluginRow = {
  id: "fallout_2d20",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  enabled: true,
  isBuiltin: false,
  sourceType: "registry",
  sourceUrl: null,
  checksumSha256: null,
  installedById: USER_ID,
  installedAt: new Date("2026-12-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
};

const manifestRecord = {
  _id: "fallout_2d20@1.0.0",
  pluginId: "fallout_2d20",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  name: "Fallout 2d20",
  categories: ["sci-fi"],
  permissions: ["pdf:open"],
  compendiums: [],
  documents: [],
  themes: [],
  rawManifest: {
    id: "fallout_2d20",
    name: "Fallout 2d20",
    version: "1.0.0",
    sdkVersion: "^1.0.0",
    description: "Sistema Fallout 2d20",
    tags: ["fallout"],
    entries: { client: "client.mjs", rules: "rules.mjs" },
    permissions: ["pdf:open"],
    documents: [
      {
        docKey: "quickstart",
        title: "Fallout Quickstart Guide",
        description: "Manual introdutório",
        source: { type: "bundled", path: "docs/quickstart.pdf" },
        bookmarks: [{ key: "combat", label: "Combate", page: 14 }],
      },
      {
        docKey: "core-rulebook",
        title: "Core Rulebook",
        source: {
          type: "user-slot",
          expectedEdition: "1st Edition",
          required: true,
        },
        bookmarks: [{ key: "perks", label: "Perks", page: 99 }],
      },
    ],
  },
  installedAt: new Date(),
  updatedAt: new Date(),
};

describe("Rotas de API de Documentos de Plugins", () => {
  const originalPluginsDir = process.env.PLUGINS_DIR;
  let tempPluginsDir: string | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PLUGINS_DIR;
    mockRequireAuth.mockResolvedValue({
      user: { id: USER_ID, displayName: "Mestre Teste" },
      session: { id: "sess-1" },
    });
    mockIsMongoConfigured.mockReturnValue(true);
    mockManifestRepo.findByPluginAndVersion.mockResolvedValue(manifestRecord);
    mockManifestRepo.findLatestByPluginId.mockResolvedValue(null);
    mockResolveCampaignAccess.mockResolvedValue({
      exists: true,
      hasAccess: true,
      isMaster: true,
      role: "master",
    });
    mockGetKavitaCatalog.mockResolvedValue({ configured: false, items: [] });
  });

  afterEach(async () => {
    if (originalPluginsDir === undefined) {
      delete process.env.PLUGINS_DIR;
    } else {
      process.env.PLUGINS_DIR = originalPluginsDir;
    }

    if (tempPluginsDir) {
      await fs.rm(tempPluginsDir, { recursive: true, force: true });
      tempPluginsDir = null;
    }
  });

  describe("GET /api/plugins/[id]/documents", () => {
    it("retorna 401 sem autenticação, 400 para parâmetros inválidos, 403 sem acesso e 404 plugin ausente", async () => {
      mockRequireAuth.mockResolvedValueOnce(null);
      const unauth = await listPluginDocs(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents"),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(unauth.status).toBe(401);

      const badId = await listPluginDocs(
        new NextRequest("http://localhost/api/plugins/BAD_ID/documents"),
        { params: Promise.resolve({ id: "BAD_ID" }) },
      );
      expect(badId.status).toBe(400);

      const badCamp = await listPluginDocs(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents?campaignId=invalid"),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(badCamp.status).toBe(400);

      mockResolveCampaignAccess.mockResolvedValueOnce({
        exists: true,
        hasAccess: false,
        isMaster: false,
        role: null,
      });
      const forbidden = await listPluginDocs(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/documents?campaignId=${CAMPAIGN_ID}`,
        ),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(forbidden.status).toBe(403);

      mockDb.select.mockReturnValueOnce(mockSelectChain([]));
      const notFound = await listPluginDocs(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents"),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(notFound.status).toBe(404);
    });

    it("lista documentos do plugin com status bundled/linked/unlinked e bookmarks", async () => {
      mockDb.select
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]))
        .mockReturnValueOnce(
          mockSelectChain([
            {
              binding: {
                id: "bind-1",
                pluginId: "fallout_2d20",
                docKey: "core-rulebook",
                libraryDocumentId: LIB_DOC_ID,
                campaignId: CAMPAIGN_ID,
              },
              libraryDocument: {
                id: LIB_DOC_ID,
                title: "Fallout Core S3",
                description: null,
                coverUrl: null,
                externalUrl: "library/pdfs/core.pdf",
                provider: "s3",
                category: "livro-base",
                tags: ["fallout"],
                isOfficial: false,
                isPublic: true,
                campaignId: CAMPAIGN_ID,
              },
            },
          ]),
        );

      const res = await listPluginDocs(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/documents?campaignId=${CAMPAIGN_ID}`,
        ),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveLength(2);
      expect(body.data[0]).toMatchObject({
        docKey: "quickstart",
        status: "bundled",
        url: "/api/plugins/fallout_2d20/documents/quickstart/file",
      });
      expect(body.data[1]).toMatchObject({
        docKey: "core-rulebook",
        status: "linked",
        bindingScope: "campaign",
        url: `/api/library/documents/${LIB_DOC_ID}/file`,
      });
    });
  });

  describe("PUT /api/plugins/[id]/documents", () => {
    it("valida payload, exige permissão de mestre para campanha e rejeita binding em documento bundled", async () => {
      mockRequireAuth.mockResolvedValueOnce(null);
      const unauth = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({ docKey: "core-rulebook", libraryDocumentId: LIB_DOC_ID }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(unauth.status).toBe(401);

      const invalidBody = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({ docKey: "../bad", libraryDocumentId: "not-uuid" }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(invalidBody.status).toBe(400);

      // Não mestre tentando vincular para campanha -> 403
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      mockResolveCampaignAccess.mockResolvedValueOnce({
        exists: true,
        hasAccess: true,
        isMaster: false,
        role: "player",
      });
      const nonMaster = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({
            docKey: "core-rulebook",
            libraryDocumentId: LIB_DOC_ID,
            campaignId: CAMPAIGN_ID,
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(nonMaster.status).toBe(403);

      // Tentativa de vincular slot bundled -> 400
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const bundledBind = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({
            docKey: "quickstart",
            libraryDocumentId: LIB_DOC_ID,
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(bundledBind.status).toBe(400);

      // libraryDocumentId inexistente -> 404
      mockDb.select
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]))
        .mockReturnValueOnce(mockSelectChain([]));
      const missingDoc = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({
            docKey: "core-rulebook",
            libraryDocumentId: LIB_DOC_ID,
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(missingDoc.status).toBe(404);
    });

    it("faz insert/update de vínculo global e desvínculo (libraryDocumentId: null)", async () => {
      const createdBinding = {
        id: "bind-global-1",
        pluginId: "fallout_2d20",
        docKey: "core-rulebook",
        libraryDocumentId: LIB_DOC_ID,
        campaignId: null,
        boundById: USER_ID,
      };
      const libDocRow = {
        id: LIB_DOC_ID,
        title: "Core S3",
        description: null,
        coverUrl: null,
        externalUrl: "library/pdfs/core.pdf",
        provider: "s3",
        category: "livro-base",
        tags: null,
        isOfficial: false,
        isPublic: true,
        campaignId: null,
      };

      // Insert inicial
      mockDb.select
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]))
        .mockReturnValueOnce(mockSelectChain([{ id: LIB_DOC_ID }]))
        .mockReturnValueOnce(mockSelectChain([]))
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]))
        .mockReturnValueOnce(
          mockSelectChain([{ binding: createdBinding, libraryDocument: libDocRow }]),
        );

      const mockInsertReturning = vi.fn().mockResolvedValue([createdBinding]);
      mockDb.insert.mockReturnValueOnce({
        values: vi.fn().mockReturnValue({ returning: mockInsertReturning }),
      });

      const bindRes = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({
            docKey: "core-rulebook",
            libraryDocumentId: LIB_DOC_ID,
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(bindRes.status).toBe(200);
      const bindJson = await bindRes.json();
      expect(bindJson.data.binding.id).toBe("bind-global-1");
      expect(bindJson.data.document.status).toBe("linked");

      // Desvincular (libraryDocumentId: null) -> atualiza registro existente
      const unboundRow = { ...createdBinding, libraryDocumentId: null, boundById: OTHER_USER_ID };
      mockDb.select
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]))
        .mockReturnValueOnce(mockSelectChain([createdBinding]))
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]))
        .mockReturnValueOnce(mockSelectChain([{ binding: unboundRow, libraryDocument: null }]));

      const mockUpdateReturning = vi.fn().mockResolvedValue([unboundRow]);
      mockDb.update.mockReturnValueOnce({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({ returning: mockUpdateReturning }),
        }),
      });

      const unbindRes = await bindPluginSlot(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents", {
          method: "PUT",
          body: JSON.stringify({
            docKey: "core-rulebook",
            libraryDocumentId: null,
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(unbindRes.status).toBe(200);
      const unbindJson = await unbindRes.json();
      expect(unbindJson.data.binding.libraryDocumentId).toBeNull();
      expect(unbindJson.data.document.status).toBe("unlinked");
    });
  });

  describe("GET /api/plugins/[id]/documents/[docKey]/file", () => {
    it("retorna 401 sem auth, 400/403 em traversal e 404 para inexistente ou não-bundled", async () => {
      mockRequireAuth.mockResolvedValueOnce(null);
      const unauth = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/quickstart/file"),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "quickstart" }) },
      );
      expect(unauth.status).toBe(401);

      const traversalParam = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/..%2Fsecret/file"),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "../secret" }) },
      );
      expect(traversalParam.status).toBe(403);

      const badDocKey = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/BAD_KEY/file"),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "BAD_KEY" }) },
      );
      expect(badDocKey.status).toBe(400);

      // user-slot não pode ser streamado por essa rota -> 404
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const nonBundled = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/core-rulebook/file"),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "core-rulebook" }) },
      );
      expect(nonBundled.status).toBe(404);
    });

    it("faz streaming 200 inline, Range 206, 416 fora dos limites e ?download=1", async () => {
      tempPluginsDir = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-pdf-stream-"));
      process.env.PLUGINS_DIR = tempPluginsDir;

      const pdfBytes = Buffer.from("%PDF-1.7-FALLOUT-QUICKSTART-BYTES");
      const pdfFilePath = path.join(
        tempPluginsDir,
        "fallout_2d20",
        "1.0.0",
        "docs",
        "quickstart.pdf",
      );
      await fs.mkdir(path.dirname(pdfFilePath), { recursive: true });
      await fs.writeFile(pdfFilePath, pdfBytes);

      // 1. Stream completo 200 inline
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const fullRes = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/quickstart/file"),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "quickstart" }) },
      );
      expect(fullRes.status).toBe(200);
      expect(fullRes.headers.get("content-type")).toBe("application/pdf");
      expect(fullRes.headers.get("accept-ranges")).toBe("bytes");
      expect(fullRes.headers.get("content-length")).toBe(String(pdfBytes.length));
      expect(fullRes.headers.get("content-disposition")).toContain("inline;");
      expect(await fullRes.text()).toBe(pdfBytes.toString("utf8"));

      // 2. Range 206 bytes=0-7
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const rangeRes = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/quickstart/file", {
          headers: { range: "bytes=0-7" },
        }),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "quickstart" }) },
      );
      expect(rangeRes.status).toBe(206);
      expect(rangeRes.headers.get("accept-ranges")).toBe("bytes");
      expect(rangeRes.headers.get("content-range")).toBe(`bytes 0-7/${pdfBytes.length}`);
      expect(rangeRes.headers.get("content-length")).toBe("8");
      expect(await rangeRes.text()).toBe("%PDF-1.7");

      // 3. Suffix Range 206 bytes=-5
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const suffixRes = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/quickstart/file", {
          headers: { range: "bytes=-5" },
        }),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "quickstart" }) },
      );
      expect(suffixRes.status).toBe(206);
      expect(suffixRes.headers.get("content-range")).toBe(
        `bytes ${pdfBytes.length - 5}-${pdfBytes.length - 1}/${pdfBytes.length}`,
      );
      expect(await suffixRes.text()).toBe("BYTES");

      // 4. Range fora dos limites -> 416
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const outOfRangeRes = await streamBundledPdf(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/documents/quickstart/file", {
          headers: { range: "bytes=9999-10020" },
        }),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "quickstart" }) },
      );
      expect(outOfRangeRes.status).toBe(416);
      expect(outOfRangeRes.headers.get("content-range")).toBe(`bytes */${pdfBytes.length}`);

      // 5. ?download=1 -> attachment
      mockDb.select.mockReturnValueOnce(mockSelectChain([installedPluginRow]));
      const downloadRes = await streamBundledPdf(
        new NextRequest(
          "http://localhost/api/plugins/fallout_2d20/documents/quickstart/file?download=1",
        ),
        { params: Promise.resolve({ id: "fallout_2d20", docKey: "quickstart" }) },
      );
      expect(downloadRes.status).toBe(200);
      expect(downloadRes.headers.get("content-disposition")).toContain("attachment;");
      expect(downloadRes.headers.get("content-disposition")).toContain(
        "Fallout-Quickstart-Guide.pdf",
      );
    });
  });

  describe("/api/library/documents integração com systemId e pluginDocKey", () => {
    it("filtra por systemId e inclui PDFs bundled de plugins ativos no GET e persiste campos no POST", async () => {
      mockDb.select
        .mockReturnValueOnce(mockSelectChain([]))
        .mockReturnValueOnce(mockSelectChain([installedPluginRow]));

      const getRes = await listLibraryDocs(
        new NextRequest("http://localhost/api/library/documents?systemId=fallout_2d20"),
      );
      expect(getRes.status).toBe(200);
      const getBody = await getRes.json();
      expect(getBody.data).toHaveLength(1);
      expect(getBody.data[0]).toMatchObject({
        id: "plugin:fallout_2d20:quickstart",
        provider: "plugin",
        systemId: "fallout_2d20",
        pluginDocKey: "quickstart",
      });

      const createdRecord = {
        id: LIB_DOC_ID,
        title: "Livro Fallout Pessoal",
        externalUrl: "library/pdfs/fallout.pdf",
        provider: "s3",
        category: "livro-base",
        systemId: "fallout_2d20",
        pluginDocKey: "core-rulebook",
      };
      const mockInsertValues = vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([createdRecord]),
      });
      mockDb.insert.mockReturnValueOnce({ values: mockInsertValues });

      const postRes = await createLibraryDoc(
        new NextRequest("http://localhost/api/library/documents", {
          method: "POST",
          body: JSON.stringify({
            title: "Livro Fallout Pessoal",
            externalUrl: "library/pdfs/fallout.pdf",
            provider: "s3",
            category: "livro-base",
            systemId: "fallout_2d20",
            pluginDocKey: "core-rulebook",
          }),
        }),
      );
      expect(postRes.status).toBe(201);
      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({
          systemId: "fallout_2d20",
          pluginDocKey: "core-rulebook",
        }),
      );
    });
  });
});
