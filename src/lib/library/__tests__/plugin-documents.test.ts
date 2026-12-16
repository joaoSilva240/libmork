import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PluginDocumentError,
  PluginStorageError,
  listActiveBundledPluginLibraryDocuments,
  listPluginDocuments,
  resolveBookmarkPage,
  resolvePluginBundledPdfFile,
  resolvePluginDocument,
  resolveSafePluginPdfPath,
  verifyRealPluginAssetPath,
} from "../plugin-documents";
import { resolveSafePluginAssetPath } from "@/lib/plugins/storage";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN_ID = "22222222-2222-4222-8222-222222222222";
const DOC_GLOBAL_ID = "33333333-3333-4333-8333-333333333333";
const DOC_CAMPAIGN_ID = "44444444-4444-4444-8444-444444444444";

const { mockDbSelect, mockIsMongoConfigured, mockManifestRepo } = vi.hoisted(() => ({
  mockDbSelect: vi.fn(),
  mockIsMongoConfigured: vi.fn(),
  mockManifestRepo: {
    findByPluginAndVersion: vi.fn(),
    findLatestByPluginId: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    select: (...args: unknown[]) => mockDbSelect(...args),
  },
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

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

function mockSelectWithLimit(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  return { from };
}

function mockSelectWithLeftJoinWhere(rows: unknown[]) {
  const where = vi.fn().mockResolvedValue(rows);
  const leftJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ leftJoin, where });
  return { from };
}

const samplePluginRow = {
  id: "fallout_2d20",
  version: "1.2.0",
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

const sampleRawManifest = {
  id: "fallout_2d20",
  name: "Fallout 2d20",
  version: "1.2.0",
  sdkVersion: "^1.0.0",
  description: "Sistema Fallout 2d20",
  tags: ["fallout", "2d20", "pos-apocaliptico"],
  entries: {
    client: "client.mjs",
    rules: "rules.mjs",
  },
  permissions: ["pdf:open"],
  documents: [
    {
      docKey: "quickstart",
      title: "Guia Rápido Fallout 2d20",
      description: "Regras introdutórias gratuitas",
      language: "pt-BR",
      source: {
        type: "bundled",
        path: "docs/quickstart.pdf",
        license: "Modiphius Free Quickstart",
      },
      bookmarks: [
        { key: "combat", label: "Combate Tático", page: 18, section: "Cap. 2" },
        { key: "radiation", label: "Radiação", page: 29 },
      ],
    },
    {
      docKey: "srd-errata",
      title: "FAQ & Errata Oficial",
      source: {
        type: "external",
        url: "https://example.com/fallout/errata.pdf",
        license: "CC-BY-4.0",
      },
      bookmarks: [{ key: "faq-perks", label: "Dúvidas de Perks", page: 4 }],
    },
    {
      docKey: "core-rulebook",
      title: "Fallout: The Roleplaying Game — Core Rulebook",
      description: "Livro básico comercial do Mestre",
      source: {
        type: "user-slot",
        expectedEdition: "1st Printing",
        publisher: "Modiphius Entertainment",
        isbn: "978-1-912743-77-3",
        purchaseUrl: "https://www.modiphius.net/collections/fallout-the-roleplaying-game",
        required: true,
      },
      bookmarks: [
        { key: "perks", label: "Perks", page: 98 },
        { key: "crafting", label: "Crafting & Mods", page: 205 },
      ],
    },
  ],
};

describe("Plugin Documents Service & Security", () => {
  const originalPluginsDir = process.env.PLUGINS_DIR;
  let tempRoot: string | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PLUGINS_DIR;
    mockIsMongoConfigured.mockReturnValue(true);
    mockManifestRepo.findByPluginAndVersion.mockResolvedValue(null);
    mockManifestRepo.findLatestByPluginId.mockResolvedValue(null);
  });

  afterEach(async () => {
    if (originalPluginsDir === undefined) {
      delete process.env.PLUGINS_DIR;
    } else {
      process.env.PLUGINS_DIR = originalPluginsDir;
    }

    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
      tempRoot = null;
    }
  });

  describe("resolveSafePluginPdfPath", () => {
    it("resolve caminho seguro de PDF dentro do diretório do plugin e mantém /assets bloqueando .pdf", async () => {
      tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-pdf-"));
      const pdfFile = path.join(tempRoot, "fallout_2d20", "1.2.0", "docs", "quickstart.pdf");
      await fs.mkdir(path.dirname(pdfFile), { recursive: true });
      await fs.writeFile(pdfFile, "%PDF-1.7-QUICKSTART", "utf8");

      const resolved = resolveSafePluginPdfPath(
        "fallout_2d20",
        "1.2.0",
        "docs/quickstart.pdf",
        tempRoot,
      );
      expect(resolved.contentType).toBe("application/pdf");
      expect(resolved.extension).toBe(".pdf");
      expect(resolved.relativePath).toBe("docs/quickstart.pdf");

      const verified = await verifyRealPluginAssetPath(resolved);
      expect(verified.realFilePath).toBe(await fs.realpath(pdfFile));
      expect(verified.size).toBe(19);

      // Garante que a rota pública de assets continua bloqueando .pdf
      expect(() =>
        resolveSafePluginAssetPath("fallout_2d20", "1.2.0", ["docs", "quickstart.pdf"], tempRoot!),
      ).toThrowError(PluginStorageError);
    });

    it("bloqueia path traversal, null bytes, dotfiles, extensões inválidas e symlinks fora do pluginDir", async () => {
      tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-pdf-sec-"));
      const pluginDir = path.join(tempRoot, "fallout_2d20", "1.2.0");
      const outsideDir = path.join(tempRoot, "outside");
      await fs.mkdir(path.join(pluginDir, "docs"), { recursive: true });
      await fs.mkdir(outsideDir, { recursive: true });
      await fs.writeFile(path.join(outsideDir, "secret.pdf"), "%PDF-SECRET", "utf8");

      const traversalVectors = [
        "../secret.pdf",
        "docs/../../secret.pdf",
        "%2e%2e/secret.pdf",
        "%252e%252e/secret.pdf",
        "docs\\quickstart.pdf",
        "docs/quickstart.pdf\0.png",
        "/etc/passwd.pdf",
        "C:secret.pdf",
        ".hidden.pdf",
      ];

      for (const vector of traversalVectors) {
        await expect(() =>
          resolveSafePluginPdfPath("fallout_2d20", "1.2.0", vector, tempRoot!),
        ).toThrowError(
          expect.objectContaining({
            code: "PATH_TRAVERSAL",
            statusCode: 403,
          }),
        );
      }

      for (const nonPdf of ["client.mjs", "manifest.json", "docs/notes.txt", "docs/page.html"]) {
        await expect(() =>
          resolveSafePluginPdfPath("fallout_2d20", "1.2.0", nonPdf, tempRoot!),
        ).toThrowError(
          expect.objectContaining({
            code: "UNSUPPORTED_EXTENSION",
            statusCode: 403,
          }),
        );
      }

      const escapeLinkPath = path.join(pluginDir, "linked-outside");
      await fs.symlink(
        outsideDir,
        escapeLinkPath,
        process.platform === "win32" ? "junction" : "dir",
      );

      const resolvedEscape = resolveSafePluginPdfPath(
        "fallout_2d20",
        "1.2.0",
        "linked-outside/secret.pdf",
        tempRoot,
      );
      await expect(verifyRealPluginAssetPath(resolvedEscape)).rejects.toMatchObject({
        code: "PATH_TRAVERSAL",
        statusCode: 403,
      });
    });
  });

  describe("resolveBookmarkPage", () => {
    const doc = {
      bookmarks: [
        { key: "combat", label: "Combate", page: 18 },
        { key: "perks-tree", label: "Perks", page: 98 },
      ],
    };

    it("resolve bookmark exato, case-insensitive, página explícita e ignora páginas inválidas", () => {
      expect(resolveBookmarkPage(doc, { bookmark: "combat" })).toEqual({
        page: 18,
        matchedBookmark: { key: "combat", label: "Combate", page: 18 },
      });

      expect(resolveBookmarkPage(doc, { bookmark: " PERKS-TREE " })).toEqual({
        page: 98,
        matchedBookmark: { key: "perks-tree", label: "Perks", page: 98 },
      });

      expect(resolveBookmarkPage(doc, { page: 42.9, bookmark: "combat" })).toEqual({
        page: 42,
        matchedBookmark: { key: "combat", label: "Combate", page: 18 },
      });

      expect(resolveBookmarkPage(doc, { page: 0, bookmark: "missing" })).toEqual({
        page: null,
        matchedBookmark: null,
      });

      expect(resolveBookmarkPage(doc, { page: Number.NaN })).toEqual({
        page: null,
        matchedBookmark: null,
      });
    });
  });

  describe("resolvePluginDocument & listPluginDocuments", () => {
    it("resolve bundled, external, user-slot com precedência (campanha > global) e unlinked", async () => {
      mockManifestRepo.findByPluginAndVersion.mockResolvedValue({
        _id: "fallout_2d20@1.2.0",
        pluginId: "fallout_2d20",
        version: "1.2.0",
        sdkVersion: "1.0.0",
        name: "Fallout 2d20",
        categories: ["sci-fi"],
        permissions: ["pdf:open"],
        compendiums: [],
        documents: [],
        themes: [],
        rawManifest: sampleRawManifest,
        installedAt: new Date(),
        updatedAt: new Date(),
      });

      const globalLibraryDoc = {
        id: DOC_GLOBAL_ID,
        title: "Fallout Core S3 Global",
        description: null,
        coverUrl: null,
        externalUrl: "library/pdfs/fallout-core-global.pdf",
        provider: "s3",
        category: "livro-base",
        tags: ["fallout"],
        isOfficial: false,
        isPublic: true,
        campaignId: null,
        systemId: "fallout_2d20",
        pluginDocKey: "core-rulebook",
      };

      const campaignLibraryDoc = {
        id: DOC_CAMPAIGN_ID,
        title: "Fallout Core SMB da Campanha",
        description: null,
        coverUrl: null,
        externalUrl: "campanhas/mesa1/fallout.pdf",
        provider: "smb",
        category: "livro-base",
        tags: ["fallout", "campanha"],
        isOfficial: false,
        isPublic: false,
        campaignId: CAMPAIGN_ID,
        systemId: "fallout_2d20",
        pluginDocKey: "core-rulebook",
      };

      // 1. Sem campanha -> usa vínculo global (S3)
      mockDbSelect
        .mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]))
        .mockReturnValueOnce(
          mockSelectWithLeftJoinWhere([
            {
              binding: {
                id: "bind-global",
                pluginId: "fallout_2d20",
                docKey: "core-rulebook",
                libraryDocumentId: DOC_GLOBAL_ID,
                campaignId: null,
              },
              libraryDocument: globalLibraryDoc,
            },
          ]),
        );

      const listedGlobal = await listPluginDocuments("fallout_2d20");
      expect(listedGlobal).not.toBeNull();
      expect(listedGlobal!.documents).toHaveLength(3);

      const bundled = listedGlobal!.documents.find((d) => d.docKey === "quickstart");
      expect(bundled).toMatchObject({
        status: "bundled",
        available: true,
        provider: "plugin",
        url: "/api/plugins/fallout_2d20/documents/quickstart/file",
      });

      const external = listedGlobal!.documents.find((d) => d.docKey === "srd-errata");
      expect(external).toMatchObject({
        status: "external",
        available: true,
        provider: "external",
        url: "https://example.com/fallout/errata.pdf",
      });

      const slotGlobal = listedGlobal!.documents.find((d) => d.docKey === "core-rulebook");
      expect(slotGlobal).toMatchObject({
        status: "linked",
        available: true,
        provider: "s3",
        bindingScope: "global",
        url: `/api/library/documents/${DOC_GLOBAL_ID}/file`,
      });

      // 2. Com campaignId -> vínculo da campanha sobrescreve o global (SMB)
      mockDbSelect
        .mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]))
        .mockReturnValueOnce(
          mockSelectWithLeftJoinWhere([
            {
              binding: {
                id: "bind-global",
                pluginId: "fallout_2d20",
                docKey: "core-rulebook",
                libraryDocumentId: DOC_GLOBAL_ID,
                campaignId: null,
              },
              libraryDocument: globalLibraryDoc,
            },
            {
              binding: {
                id: "bind-camp",
                pluginId: "fallout_2d20",
                docKey: "core-rulebook",
                libraryDocumentId: DOC_CAMPAIGN_ID,
                campaignId: CAMPAIGN_ID,
              },
              libraryDocument: campaignLibraryDoc,
            },
          ]),
        );

      const resolvedCampaign = await resolvePluginDocument("fallout_2d20", "core-rulebook", {
        campaignId: CAMPAIGN_ID,
        bookmark: "perks",
      });
      expect(resolvedCampaign).toMatchObject({
        status: "linked",
        available: true,
        provider: "smb",
        bindingScope: "campaign",
        bindingId: "bind-camp",
        url: `/api/library/documents/stream?file=${encodeURIComponent("campanhas/mesa1/fallout.pdf")}`,
        resolvedPage: 98,
      });

      // 3. Sem vínculo -> status unlinked com metadados completos
      mockDbSelect
        .mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]))
        .mockReturnValueOnce(mockSelectWithLeftJoinWhere([]));

      const resolvedUnlinked = await resolvePluginDocument("fallout_2d20", "core-rulebook", {
        bookmark: "crafting",
      });
      expect(resolvedUnlinked).toMatchObject({
        status: "unlinked",
        available: false,
        url: null,
        provider: null,
        bindingScope: null,
        resolvedPage: 205,
        slotMetadata: {
          expectedEdition: "1st Printing",
          publisher: "Modiphius Entertainment",
          isbn: "978-1-912743-77-3",
          required: true,
        },
        suggestedTags: [
          "fallout_2d20",
          "core-rulebook",
          "fallout",
          "2d20",
          "pos-apocaliptico",
          "sci-fi",
        ],
      });
    });

    it("suporta resolução de URLs para kavita, gdrive e external vinculados em user-slot", async () => {
      mockManifestRepo.findByPluginAndVersion.mockResolvedValue({
        _id: "fallout_2d20@1.2.0",
        pluginId: "fallout_2d20",
        version: "1.2.0",
        sdkVersion: "1.0.0",
        name: "Fallout 2d20",
        categories: [],
        permissions: [],
        compendiums: [],
        documents: [
          {
            docKey: "core-rulebook",
            title: "Core Rulebook",
            sourceType: "user-slot",
            bookmarks: [],
          },
        ],
        themes: [],
        rawManifest: {},
        installedAt: new Date(),
        updatedAt: new Date(),
      });

      const providers = [
        {
          provider: "kavita",
          externalUrl: "/api/library/kavita/proxy?url=http%3A%2F%2Fkavita%2Fbook.pdf&type=pdf",
          expectedUrl: "/api/library/kavita/proxy?url=http%3A%2F%2Fkavita%2Fbook.pdf&type=pdf",
        },
        {
          provider: "gdrive",
          externalUrl: "https://drive.google.com/file/d/FILE_ID/view",
          expectedUrl: "https://drive.google.com/file/d/FILE_ID/view",
        },
        {
          provider: "external",
          externalUrl: "https://publisher.example.com/fallout.pdf",
          expectedUrl: "https://publisher.example.com/fallout.pdf",
        },
      ];

      for (const testCase of providers) {
        mockDbSelect
          .mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]))
          .mockReturnValueOnce(
            mockSelectWithLeftJoinWhere([
              {
                binding: {
                  id: `bind-${testCase.provider}`,
                  pluginId: "fallout_2d20",
                  docKey: "core-rulebook",
                  libraryDocumentId: DOC_GLOBAL_ID,
                  campaignId: null,
                },
                libraryDocument: {
                  id: DOC_GLOBAL_ID,
                  title: "Core",
                  description: null,
                  coverUrl: null,
                  externalUrl: testCase.externalUrl,
                  provider: testCase.provider,
                  category: "livro-base",
                  tags: null,
                  isOfficial: false,
                  isPublic: true,
                  campaignId: null,
                },
              },
            ]),
          );

        const resolved = await resolvePluginDocument("fallout_2d20", "core-rulebook");
        expect(resolved?.status).toBe("linked");
        expect(resolved?.provider).toBe(testCase.provider);
        expect(resolved?.url).toBe(testCase.expectedUrl);
      }
    });

    it("bloqueia path traversal e URL externa inválida ao resolver documento específico", async () => {
      mockManifestRepo.findByPluginAndVersion.mockResolvedValue({
        _id: "fallout_2d20@1.2.0",
        pluginId: "fallout_2d20",
        version: "1.2.0",
        sdkVersion: "1.0.0",
        name: "Fallout 2d20",
        categories: [],
        permissions: [],
        compendiums: [],
        documents: [],
        themes: [],
        rawManifest: {
          ...sampleRawManifest,
          documents: [
            {
              docKey: "evil-bundled",
              title: "Evil",
              source: { type: "bundled", path: "../../etc/passwd.pdf" },
            },
            {
              docKey: "evil-external",
              title: "Evil External",
              source: { type: "external", url: "javascript:alert(1)" },
            },
          ],
        },
        installedAt: new Date(),
        updatedAt: new Date(),
      });

      mockDbSelect.mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]));
      await expect(resolvePluginDocument("fallout_2d20", "evil-bundled")).rejects.toMatchObject({
        code: "PATH_TRAVERSAL",
        statusCode: 403,
      });

      mockDbSelect.mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]));
      await expect(resolvePluginDocument("fallout_2d20", "evil-external")).rejects.toBeInstanceOf(
        PluginDocumentError,
      );
    });

    it("degrada de forma limpa quando MongoDB não está configurado usando fallback manifest.json em disco", async () => {
      mockIsMongoConfigured.mockReturnValue(false);
      tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-nomongo-"));
      process.env.PLUGINS_DIR = tempRoot;

      const pluginDir = path.join(tempRoot, "fallout_2d20", "1.2.0");
      await fs.mkdir(path.join(pluginDir, "docs"), { recursive: true });
      await fs.writeFile(
        path.join(pluginDir, "manifest.json"),
        JSON.stringify(sampleRawManifest),
        "utf8",
      );
      await fs.writeFile(path.join(pluginDir, "docs", "quickstart.pdf"), "%PDF-1.7-LOCAL", "utf8");

      mockDbSelect
        .mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]))
        .mockReturnValueOnce(mockSelectWithLeftJoinWhere([]));

      const listed = await listPluginDocuments("fallout_2d20");
      expect(listed?.manifestFound).toBe(true);
      expect(listed?.documents).toHaveLength(3);
      expect(mockManifestRepo.findByPluginAndVersion).not.toHaveBeenCalled();

      mockDbSelect.mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]));
      const bundledFile = await resolvePluginBundledPdfFile("fallout_2d20", "quickstart");
      expect(bundledFile?.size).toBe(14);

      // Também retorna lista de LibraryDocument bundled para a Biblioteca
      mockDbSelect.mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([samplePluginRow]),
        }),
      });
      const libraryDocs = await listActiveBundledPluginLibraryDocuments({
        systemId: "fallout_2d20",
      });
      expect(libraryDocs).toHaveLength(1);
      expect(libraryDocs[0]).toMatchObject({
        id: "plugin:fallout_2d20:quickstart",
        provider: "plugin",
        systemId: "fallout_2d20",
        pluginDocKey: "quickstart",
        externalUrl: "/api/plugins/fallout_2d20/documents/quickstart/file",
      });
    });

    it("retorna manifestFound=false e lista vazia quando MongoDB falha e manifest.json não existe", async () => {
      mockIsMongoConfigured.mockReturnValue(true);
      mockManifestRepo.findByPluginAndVersion.mockRejectedValue(new Error("Mongo down"));
      tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-missing-manifest-"));
      process.env.PLUGINS_DIR = tempRoot;

      mockDbSelect.mockReturnValueOnce(mockSelectWithLimit([samplePluginRow]));
      const listed = await listPluginDocuments("fallout_2d20");
      expect(listed).toEqual({
        plugin: samplePluginRow,
        manifestFound: false,
        documents: [],
      });
    });
  });
});
