// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { getStorageProvider, resetStorageProviderForTests } from "@/lib/storage";
import { isCatalogMirrorEnabled, mirrorExternalImage } from "@/lib/storage/mirror";
import { getStaticAssetUrl, HEAVY_STATIC_ASSET_PATHS } from "@/lib/storage/static-assets";
import { buildBackupFilename, isValidBackupFilename } from "@/lib/storage/backups";

describe("Fase 3 — Mirror de Catálogos, Static Assets Offload e Helpers de Backup", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  let tempDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await mkdtemp(path.join(os.tmpdir(), "libmork-fase3-test-"));
    process.env.UPLOAD_DIR = tempDir;
    delete process.env.STORAGE_DRIVER;
    delete process.env.S3_MIRROR_CATALOG_IMAGES;
    delete process.env.NEXT_PUBLIC_STATIC_ASSETS_BASE_URL;
    resetStorageProviderForTests();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    resetStorageProviderForTests();
    await rm(tempDir, { recursive: true, force: true });
  });

  describe("mirrorExternalImage & isCatalogMirrorEnabled", () => {
    it("fica desativado por padrão no modo local e ativo automaticamente no modo s3", () => {
      expect(isCatalogMirrorEnabled()).toBe(false);

      process.env.STORAGE_DRIVER = "s3";
      expect(isCatalogMirrorEnabled()).toBe(true);

      process.env.S3_MIRROR_CATALOG_IMAGES = "false";
      expect(isCatalogMirrorEnabled()).toBe(false);

      delete process.env.STORAGE_DRIVER;
      process.env.S3_MIRROR_CATALOG_IMAGES = "true";
      expect(isCatalogMirrorEnabled()).toBe(true);
    });

    it("mantém URLs de hosts não autorizados sem chamar fetch", async () => {
      process.env.S3_MIRROR_CATALOG_IMAGES = "true";
      const fetchSpy = vi.fn();
      global.fetch = fetchSpy as unknown as typeof fetch;

      const url = "https://evil.example.com/monster.png";
      expect(await mirrorExternalImage(url, "npcs")).toBe(url);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("espelha imagem de host permitido, reaproveita via headObject (sem re-download) e faz fallback em erro", async () => {
      process.env.S3_MIRROR_CATALOG_IMAGES = "true";
      const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

      const fetchSpy = vi.fn().mockResolvedValueOnce(
        new Response(pngBytes, {
          status: 200,
          headers: {
            "content-type": "image/png",
            "content-length": String(pngBytes.byteLength),
          },
        }),
      );
      global.fetch = fetchSpy as unknown as typeof fetch;

      const sourceUrl = "https://www.dnd5eapi.co/api/images/monsters/goblin.png";
      const firstResult = await mirrorExternalImage(sourceUrl, "npcs");
      expect(firstResult).toMatch(/^\/api\/uploads\/mirrors\/npcs\/[a-f0-9]{32}\.png$/);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Segunda chamada deve acertar headObject e NÃO chamar fetch de novo
      const secondResult = await mirrorExternalImage(sourceUrl, "npcs");
      expect(secondResult).toBe(firstResult);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Objeto salvo realmente existe no StorageProvider
      const key = firstResult!.replace("/api/uploads/", "");
      const meta = await getStorageProvider().headObject(key);
      expect(meta?.size).toBe(pngBytes.byteLength);

      // Erro remoto 404 → retorna URL original sem lançar exceção
      fetchSpy.mockResolvedValueOnce(new Response("Not found", { status: 404 }));
      const brokenUrl = "https://raw.githubusercontent.com/Pf2eToolsOrg/missing.webp";
      expect(await mirrorExternalImage(brokenUrl, "items")).toBe(brokenUrl);
    });
  });

  describe("getStaticAssetUrl", () => {
    it("retorna caminho local quando NEXT_PUBLIC_STATIC_ASSETS_BASE_URL não está definida", () => {
      expect(HEAVY_STATIC_ASSET_PATHS).toContain("/wallpaperflare-cropped.jpg");
      expect(getStaticAssetUrl("/Buttons/Button 1.png")).toBe("/Buttons/Button 1.png");
      expect(getStaticAssetUrl("Wallpapers/Master.jpg")).toBe("/Wallpapers/Master.jpg");
    });

    it("resolve URL externa codificando espaços quando NEXT_PUBLIC_STATIC_ASSETS_BASE_URL está configurada", () => {
      process.env.NEXT_PUBLIC_STATIC_ASSETS_BASE_URL = "https://cdn.hf.co/static/";
      expect(getStaticAssetUrl("/Buttons/Button 1.png")).toBe(
        "https://cdn.hf.co/static/Buttons/Button%201.png",
      );
      expect(getStaticAssetUrl("/assets/ancestry-banners/elfo.webp")).toBe(
        "https://cdn.hf.co/static/assets/ancestry-banners/elfo.webp",
      );
    });

    it("faz fallback local seguro se NEXT_PUBLIC_STATIC_ASSETS_BASE_URL for inválida", () => {
      process.env.NEXT_PUBLIC_STATIC_ASSETS_BASE_URL = "not-a-url";
      expect(getStaticAssetUrl("/Wallpapers/Jogadores.jpg")).toBe("/Wallpapers/Jogadores.jpg");
    });
  });

  describe("isValidBackupFilename & buildBackupFilename", () => {
    it("valida nomes de arquivo de backup bloqueando traversal e extensões inválidas", () => {
      const generated = buildBackupFilename(new Date("2026-12-10T01:02:03.456Z"));
      expect(generated).toBe("backup-2026-12-10T01-02-03-456Z.json");
      expect(isValidBackupFilename(generated)).toBe(true);
      expect(isValidBackupFilename("../secret.json")).toBe(false);
      expect(isValidBackupFilename("sub/backup.json")).toBe(false);
      expect(isValidBackupFilename("backup.txt")).toBe(false);
      expect(isValidBackupFilename("")).toBe(false);
    });
  });
});
