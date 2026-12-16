import { describe, it, expect } from "vitest";
import {
  bindPluginDocumentSlotSchema,
  createLibraryDocumentSchema,
  updateLibraryDocumentSchema,
} from "../library-document";

describe("LibraryDocument Validators", () => {
  describe("createLibraryDocumentSchema", () => {
    it("valida criação com dados válidos completos", () => {
      const input = {
        title: "D&D 5e - Livro do Jogador",
        description: "Regras básicas de Dungeons & Dragons 5ª Edição",
        coverUrl: "https://example.com/cover.jpg",
        externalUrl: "https://example.com/player-handbook.pdf",
        provider: "external",
        category: "livro-base",
        tags: ["dnd", "5e", "regras"],
        isPublic: true,
        campaignId: "550e8400-e29b-41d4-a716-446655440000",
        systemId: "dnd5e",
        pluginDocKey: "core-rulebook",
      };

      const result = createLibraryDocumentSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.title).toBe("D&D 5e - Livro do Jogador");
        expect(result.data.provider).toBe("external");
        expect(result.data.systemId).toBe("dnd5e");
        expect(result.data.pluginDocKey).toBe("core-rulebook");
      }
    });

    it("aceita provider 'plugin' com systemId e pluginDocKey opcionais", () => {
      const result = createLibraryDocumentSchema.safeParse({
        title: "Guia Rápido Fallout 2d20",
        externalUrl: "/api/plugins/fallout_2d20/documents/quickstart/file",
        provider: "plugin",
        category: "livro-base",
        systemId: "fallout_2d20",
        pluginDocKey: "quickstart",
      });
      expect(result.success).toBe(true);
    });

    it("valida caminhos relativos e smb:// em externalUrl", () => {
      const validCases = [
        "smb://100.122.171.83/D&D/livro.pdf",
        "dnd5e/livros/suplemento.pdf",
        "manual_monstros.pdf",
        "http://intranet.local/manual.pdf",
        "https://cdn.site.com/docs/regras.pdf",
      ];

      for (const externalUrl of validCases) {
        const result = createLibraryDocumentSchema.safeParse({
          title: "Doc Teste",
          externalUrl,
          provider: "smb",
          category: "suplemento",
        });
        expect(result.success).toBe(true);
      }

      // Provedor kavita
      const kavitaResult = createLibraryDocumentSchema.safeParse({
        title: "Doc Kavita",
        externalUrl: "/api/library/kavita/proxy?url=http://100.122.171.83:5150/livro.pdf",
        provider: "kavita",
        category: "livro-base",
      });
      expect(kavitaResult.success).toBe(true);

      // Provedor s3 (Upload Direto / Bucket)
      const s3Result = createLibraryDocumentSchema.safeParse({
        title: "Livro Base S3",
        externalUrl: "library/pdfs/a1b2c3d4.pdf",
        coverUrl: "/api/uploads/library/covers/capa.webp",
        provider: "s3",
        category: "livro-base",
      });
      expect(s3Result.success).toBe(true);
    });

    it("rejeita path traversal em externalUrl", () => {
      const invalidCases = ["../secrets.txt", "subfolder/../../etc/passwd", "folder/../livro.pdf"];

      for (const externalUrl of invalidCases) {
        const result = createLibraryDocumentSchema.safeParse({
          title: "Doc Teste",
          externalUrl,
          provider: "smb",
          category: "outro",
        });
        expect(result.success).toBe(false);
      }
    });

    it("rejeita título vazio e provedor/categoria inválidos", () => {
      const result = createLibraryDocumentSchema.safeParse({
        title: "",
        externalUrl: "https://example.com/doc.pdf",
        provider: "unsupported-provider",
        category: "invalid-cat",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const fields = result.error.issues.map((i) => i.path[0]);
        expect(fields).toContain("title");
        expect(fields).toContain("provider");
        expect(fields).toContain("category");
      }
    });
  });

  describe("updateLibraryDocumentSchema", () => {
    it("permite atualização parcial", () => {
      const result = updateLibraryDocumentSchema.safeParse({
        title: "Novo Título Atualizado",
        systemId: "pf2e",
      });
      expect(result.success).toBe(true);
    });

    it("rejeita campo inválido em atualização", () => {
      const result = updateLibraryDocumentSchema.safeParse({
        provider: "unknown",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("bindPluginDocumentSlotSchema", () => {
    it("valida vínculo global e por campanha, além de desvínculo com null", () => {
      const globalBind = bindPluginDocumentSlotSchema.safeParse({
        docKey: "core-rulebook",
        libraryDocumentId: "550e8400-e29b-41d4-a716-446655440000",
      });
      expect(globalBind.success).toBe(true);

      const campaignBind = bindPluginDocumentSlotSchema.safeParse({
        docKey: "core_rulebook_2",
        libraryDocumentId: "550e8400-e29b-41d4-a716-446655440000",
        campaignId: "660e8400-e29b-41d4-a716-446655440000",
      });
      expect(campaignBind.success).toBe(true);

      const unbind = bindPluginDocumentSlotSchema.safeParse({
        docKey: "core-rulebook",
        libraryDocumentId: null,
        campaignId: null,
      });
      expect(unbind.success).toBe(true);
    });

    it("rejeita docKey inválido, UUID malformado ou campaignId inválido", () => {
      expect(
        bindPluginDocumentSlotSchema.safeParse({
          docKey: "../escape",
          libraryDocumentId: "550e8400-e29b-41d4-a716-446655440000",
        }).success,
      ).toBe(false);

      expect(
        bindPluginDocumentSlotSchema.safeParse({
          docKey: "UPPERCASE",
          libraryDocumentId: "550e8400-e29b-41d4-a716-446655440000",
        }).success,
      ).toBe(false);

      expect(
        bindPluginDocumentSlotSchema.safeParse({
          docKey: "core-rulebook",
          libraryDocumentId: "not-a-uuid",
        }).success,
      ).toBe(false);

      expect(
        bindPluginDocumentSlotSchema.safeParse({
          docKey: "core-rulebook",
          libraryDocumentId: null,
          campaignId: "not-a-uuid",
        }).success,
      ).toBe(false);
    });
  });
});
