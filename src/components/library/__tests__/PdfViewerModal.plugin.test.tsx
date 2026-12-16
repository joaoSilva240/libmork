import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLibmorkHost } from "@libmork/sdk";
import { ThemeProvider } from "@/context/ThemeContext";
import { LibraryDocuments } from "@/components/library/LibraryDocuments";
import {
  PdfViewerModal,
  appendPdfPageHash,
  resolvePdfEmbedUrl,
} from "@/components/library/PdfViewerModal";
import { HostBridgeProvider, createScopedHostBridge } from "@/components/plugins/HostBridgeProvider";

describe("PdfViewerModal, LibraryDocuments & HostBridgeProvider — PDFs de Plugins (#122)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete window.__LIBMORK_HOST__;
    vi.unstubAllGlobals();
  });

  describe("appendPdfPageHash & resolvePdfEmbedUrl", () => {
    it("anexa #page=N preservando query params e evitando duplicação de #page=", () => {
      expect(
        appendPdfPageHash("/api/plugins/fallout_2d20/documents/quickstart/file", 42),
      ).toBe("/api/plugins/fallout_2d20/documents/quickstart/file#page=42");

      expect(
        appendPdfPageHash("/api/library/kavita/proxy?url=test.pdf&type=pdf", 15.9),
      ).toBe("/api/library/kavita/proxy?url=test.pdf&type=pdf#page=15");

      expect(appendPdfPageHash("https://example.com/doc.pdf#page=3", 99)).toBe(
        "https://example.com/doc.pdf#page=99",
      );

      expect(appendPdfPageHash("https://example.com/doc.pdf#zoom=125", 12)).toBe(
        "https://example.com/doc.pdf#zoom=125&page=12",
      );

      expect(appendPdfPageHash("https://example.com/doc.pdf", 0)).toBe(
        "https://example.com/doc.pdf",
      );
      expect(appendPdfPageHash("https://example.com/doc.pdf", null)).toBe(
        "https://example.com/doc.pdf",
      );
    });

    it("resolve URL para provider='plugin' via systemId/pluginDocKey ou externalUrl com initialPage", () => {
      const fromKey = resolvePdfEmbedUrl({
        provider: "plugin",
        systemId: "fallout_2d20",
        pluginDocKey: "quickstart",
        initialPage: 27,
      });
      expect(fromKey).toEqual({
        embedUrl: "/api/plugins/fallout_2d20/documents/quickstart/file#page=27",
        isDirectEmbedPossible: true,
      });

      const fromExternal = resolvePdfEmbedUrl({
        provider: "plugin",
        externalUrl: "/api/plugins/missing_zero/documents/srd/file",
        initialPage: 8,
      });
      expect(fromExternal).toEqual({
        embedUrl: "/api/plugins/missing_zero/documents/srd/file#page=8",
        isDirectEmbedPossible: true,
      });
    });

    it("renderiza PdfViewerModal com provider='plugin', #page=N no iframe e ?download=1 sem fragmento", () => {
      render(
        <PdfViewerModal
          isOpen
          onClose={vi.fn()}
          title="Fallout Quickstart"
          provider="plugin"
          systemId="fallout_2d20"
          pluginDocKey="quickstart"
          initialPage={42}
        />,
      );

      const iframe = screen.getByTitle("Fallout Quickstart");
      expect(iframe).toHaveAttribute(
        "src",
        "/api/plugins/fallout_2d20/documents/quickstart/file#page=42",
      );
      expect(screen.getByText(/Página 42/)).toBeInTheDocument();

      const downloadLink = screen.getByRole("link", { name: /Baixar PDF/i });
      expect(downloadLink).toHaveAttribute(
        "href",
        "/api/plugins/fallout_2d20/documents/quickstart/file?download=1",
      );
    });
  });

  describe("LibraryDocuments filtro de Sistema e badge plugin", () => {
    it("envia systemId na busca, exibe opção plugin e renderiza badge PLUGIN", async () => {
      const mockFetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes("/api/auth/me")) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { id: "user-1" } }),
          });
        }
        if (url.includes("/api/library/documents")) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: [
                {
                  id: "plugin:fallout_2d20:quickstart",
                  title: "Guia Rápido Fallout 2d20",
                  description: "PDF bundled do plugin",
                  coverUrl: null,
                  externalUrl: "/api/plugins/fallout_2d20/documents/quickstart/file",
                  provider: "plugin",
                  category: "livro-base",
                  tags: ["fallout", "quickstart"],
                  isOfficial: true,
                  isPublic: true,
                  campaignId: null,
                  systemId: "fallout_2d20",
                  pluginDocKey: "quickstart",
                  createdAt: new Date(),
                  updatedAt: new Date(),
                },
              ],
            }),
          });
        }
        return Promise.resolve({ ok: true, json: async () => ({ success: true }) });
      });
      vi.stubGlobal("fetch", mockFetch);

      render(<LibraryDocuments />);

      await waitFor(() => {
        expect(screen.getByText("Guia Rápido Fallout 2d20")).toBeInTheDocument();
      });

      expect(screen.getByText("PLUGIN")).toBeInTheDocument();
      expect(screen.getAllByText("fallout_2d20").length).toBeGreaterThan(0);
      expect(screen.getByRole("option", { name: "Plugin do Sistema" })).toBeInTheDocument();

      const systemSelect = screen.getByLabelText("Filtrar por sistema");
      fireEvent.change(systemSelect, { target: { value: "fallout_2d20" } });

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/library/documents?systemId=fallout_2d20",
          expect.objectContaining({ credentials: "include" }),
        );
      });

      fireEvent.click(screen.getByText("Visualizar"));
      await waitFor(() => {
        expect(screen.getByTitle("Guia Rápido Fallout 2d20")).toHaveAttribute(
          "src",
          "/api/plugins/fallout_2d20/documents/quickstart/file",
        );
      });
    });
  });

  describe("HostBridgeProvider & PluginPdfModalHost integração contextual", () => {
    it("abre PdfViewerModal via bookmark/page para bundled e user-slot vinculado, e exibe aviso amigável para unlinked", async () => {
      const docsPayload = [
        {
          systemId: "fallout_2d20",
          pluginVersion: "1.0.0",
          docKey: "quickstart",
          title: "Fallout Quickstart",
          description: "Manual introdutório",
          language: "pt-BR",
          sourceType: "bundled",
          status: "bundled",
          available: true,
          url: "/api/plugins/fallout_2d20/documents/quickstart/file",
          provider: "plugin",
          slotMetadata: null,
          suggestedTags: ["fallout_2d20", "quickstart"],
          bookmarks: [{ key: "combat", label: "Combate", page: 27 }],
          linkedDocument: null,
          bindingScope: null,
          bindingId: null,
        },
        {
          systemId: "fallout_2d20",
          pluginVersion: "1.0.0",
          docKey: "core-rulebook",
          title: "Core Rulebook",
          description: "Livro básico",
          language: "en",
          sourceType: "user-slot",
          status: "linked",
          available: true,
          url: "/api/library/documents/doc-s3-1/file",
          provider: "s3",
          slotMetadata: { expectedEdition: "1st" },
          suggestedTags: ["fallout_2d20", "core-rulebook"],
          bookmarks: [{ key: "perks", label: "Perks", page: 98 }],
          linkedDocument: {
            id: "doc-s3-1",
            title: "Meu Core Rulebook S3",
            description: null,
            coverUrl: null,
            externalUrl: "library/pdfs/fallout-core.pdf",
            provider: "s3",
            category: "livro-base",
            tags: ["fallout"],
            isOfficial: false,
            isPublic: false,
            campaignId: "camp-1",
          },
          bindingScope: "campaign",
          bindingId: "bind-1",
        },
        {
          systemId: "fallout_2d20",
          pluginVersion: "1.0.0",
          docKey: "gm-guide",
          title: "Gamemaster's Toolkit",
          description: "Suplemento do Mestre",
          language: "en",
          sourceType: "user-slot",
          status: "unlinked",
          available: false,
          url: null,
          provider: null,
          slotMetadata: {
            expectedEdition: "Revised",
            publisher: "Modiphius",
            isbn: "978-1-912743-00-0",
          },
          suggestedTags: ["fallout_2d20", "gm-guide", "mestre"],
          bookmarks: [{ key: "loot", label: "Tabelas de Loot", page: 52 }],
          linkedDocument: null,
          bindingScope: null,
          bindingId: null,
        },
      ];

      const mockFetch = vi.fn().mockImplementation(
        () => Promise.resolve(new Response(JSON.stringify({ success: true, data: docsPayload }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })),
      );
      vi.stubGlobal("fetch", mockFetch);

      let hostRef: ReturnType<typeof useLibmorkHost> | null = null;
      function Consumer() {
        hostRef = useLibmorkHost();
        return null;
      }

      render(
        <ThemeProvider>
          <HostBridgeProvider activeSystemId="fallout_2d20" activeCampaignId="camp-1">
            <Consumer />
          </HostBridgeProvider>
        </ThemeProvider>,
      );

      // Verifica disponibilidade
      await expect(hostRef!.pdf.isDocumentAvailable?.("quickstart")).resolves.toBe(true);
      await expect(hostRef!.pdf.isDocumentAvailable?.("gm-guide")).resolves.toBe(false);

      // 1. Abre bundled via bookmark "combat" -> página 27
      await act(async () => {
        await hostRef!.pdf.openDocument("quickstart", { bookmark: "combat" });
      });

      const quickstartIframe = screen.getByTitle("Fallout Quickstart");
      expect(quickstartIframe).toHaveAttribute(
        "src",
        "/api/plugins/fallout_2d20/documents/quickstart/file#page=27",
      );
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/plugins/fallout_2d20/documents?campaignId=camp-1",
        expect.objectContaining({ method: "GET" }),
      );

      // 2. Abre user-slot vinculado (S3) via escopo explícito e page 88
      const scopedHost = createScopedHostBridge(hostRef!, {
        systemId: "fallout_2d20",
        campaignId: "camp-1",
      });
      await act(async () => {
        await scopedHost.pdf.openDocument("core-rulebook", { page: 88 });
      });

      const linkedIframe = screen.getByTitle("Meu Core Rulebook S3");
      expect(linkedIframe).toHaveAttribute(
        "src",
        "/api/library/documents/doc-s3-1/file#page=88",
      );

      // 3. Tenta abrir slot unlinked -> fecha modal PDF, exibe toast + modal orientativo
      await act(async () => {
        await scopedHost.pdf.openDocument("gm-guide", { bookmark: "loot" });
      });

      expect(screen.queryByTitle("Meu Core Rulebook S3")).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent(/ainda não está vinculado/i);
      const dialog = screen.getByRole("dialog");
      expect(dialog).toHaveTextContent("Documento não vinculado: Gamemaster's Toolkit");
      expect(dialog).toHaveTextContent("#gm-guide");
      expect(dialog).toHaveTextContent("Página 52");
      expect(screen.getByRole("link", { name: /Vincular na Biblioteca/i })).toHaveAttribute(
        "href",
        "/master/library",
      );
    });
  });
});
