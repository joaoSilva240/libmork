import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PLUGIN_ASSET_CONTENT_TYPES,
  PluginStorageError,
  getPluginAssetContentType,
  getPluginsRootDir,
  isAllowedPluginAssetExtension,
  resolveSafePluginAssetPath,
  verifyRealPluginAssetPath,
} from "../storage";

describe("Plugin Storage Security", () => {
  const originalPluginsDir = process.env.PLUGINS_DIR;
  let tempRoot: string | null = null;

  beforeEach(() => {
    delete process.env.PLUGINS_DIR;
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

  it("resolve getPluginsRootDir usando PLUGINS_DIR ou ./plugins", () => {
    expect(getPluginsRootDir()).toBe(path.resolve("./plugins"));
    process.env.PLUGINS_DIR = "/var/lib/libmork-plugins";
    expect(getPluginsRootDir()).toBe(path.resolve("/var/lib/libmork-plugins"));
  });

  it("aceita todas as 12 extensões permitidas e mapeia Content-Type seguro", () => {
    const expectedEntries: Array<[string, string]> = [
      ["client.mjs", "application/javascript; charset=utf-8"],
      ["legacy.js", "application/javascript; charset=utf-8"],
      ["styles.css", "text/css; charset=utf-8"],
      ["fonts/title.woff2", "font/woff2"],
      ["fonts/title.woff", "font/woff"],
      ["fonts/title.otf", "font/otf"],
      ["fonts/title.ttf", "font/ttf"],
      ["icons/logo.svg", "image/svg+xml"],
      ["img/cover.png", "image/png"],
      ["img/hero.jpg", "image/jpeg"],
      ["img/thumb.webp", "image/webp"],
      ["manifest.json", "application/json; charset=utf-8"],
    ];

    expect(Object.keys(PLUGIN_ASSET_CONTENT_TYPES)).toHaveLength(12);

    for (const [assetPath, expectedType] of expectedEntries) {
      const segments = assetPath.split("/");
      const resolved = resolveSafePluginAssetPath("fallout_2d20", "1.0.0", segments, "/tmp/plugins");
      expect(resolved.contentType).toBe(expectedType);
      expect(resolved.relativePath).toBe(assetPath);
      expect(getPluginAssetContentType(assetPath)).toBe(expectedType);
      expect(isAllowedPluginAssetExtension(assetPath)).toBe(true);
    }
  });

  it("bloqueia IDs de plugin e versões inválidas com status 400", () => {
    expect(() => resolveSafePluginAssetPath("../evil", "1.0.0", ["client.mjs"])).toThrowError(
      PluginStorageError,
    );
    try {
      resolveSafePluginAssetPath("INVALID_UPPER", "1.0.0", ["client.mjs"]);
    } catch (error) {
      expect(error).toBeInstanceOf(PluginStorageError);
      expect((error as PluginStorageError).statusCode).toBe(400);
      expect((error as PluginStorageError).code).toBe("INVALID_PLUGIN_ID");
    }

    try {
      resolveSafePluginAssetPath("valid-plugin", "1.0", ["client.mjs"]);
    } catch (error) {
      expect(error).toBeInstanceOf(PluginStorageError);
      expect((error as PluginStorageError).statusCode).toBe(400);
      expect((error as PluginStorageError).code).toBe("INVALID_VERSION");
    }
  });

  it("bloqueia path traversal, null bytes, codificação dupla, dotfiles e separadores Windows", () => {
    const traversalVectors: Array<string | string[]> = [
      ["..", "secret.json"],
      ["assets", "..", "..", "etc", "passwd.json"],
      ["%2e%2e", "secret.json"],
      ["%252e%252e", "secret.json"],
      ["sub\\client.mjs"],
      ["client.mjs\0.png"],
      ["C:secret.json"],
      [".env.json"],
      ["assets", ".hidden", "file.json"],
      "../escape.mjs",
      "/absolute/path.mjs",
    ];

    for (const vector of traversalVectors) {
      let caught: unknown;
      try {
        resolveSafePluginAssetPath("valid-plugin", "1.0.0", vector, "/tmp/plugins");
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(PluginStorageError);
      expect((caught as PluginStorageError).statusCode).toBe(403);
      expect((caught as PluginStorageError).code).toBe("PATH_TRAVERSAL");
    }
  });

  it("bloqueia extensões não permitidas com status 403", () => {
    const blockedFiles = ["index.html", "script.ts", "binary.exe", "README", "shell.sh"];
    for (const file of blockedFiles) {
      let caught: unknown;
      try {
        resolveSafePluginAssetPath("valid-plugin", "1.0.0", [file], "/tmp/plugins");
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(PluginStorageError);
      expect((caught as PluginStorageError).statusCode).toBe(403);
      expect((caught as PluginStorageError).code).toBe("UNSUPPORTED_EXTENSION");
    }
  });

  it("verifica arquivos reais em disco e bloqueia symlinks escapando de pluginDir", async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-storage-"));
    const pluginDir = path.join(tempRoot, "my-plugin", "1.0.0");
    const outsideDir = path.join(tempRoot, "outside");

    await fs.mkdir(path.join(pluginDir, "assets"), { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });

    const validFile = path.join(pluginDir, "assets", "icon.svg");
    await fs.writeFile(validFile, "<svg></svg>", "utf8");
    const secretFile = path.join(outsideDir, "secret.json");
    await fs.writeFile(secretFile, '{"secret":true}', "utf8");

    const resolvedValid = resolveSafePluginAssetPath(
      "my-plugin",
      "1.0.0",
      ["assets", "icon.svg"],
      tempRoot,
    );
    const verified = await verifyRealPluginAssetPath(resolvedValid);
    expect(verified.size).toBe(11);
    expect(verified.realFilePath).toBe(await fs.realpath(validFile));

    const resolvedMissing = resolveSafePluginAssetPath(
      "my-plugin",
      "1.0.0",
      ["assets", "missing.png"],
      tempRoot,
    );
    await expect(verifyRealPluginAssetPath(resolvedMissing)).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });

    // Directory junction funciona no Windows sem privilégios de administrador e em POSIX via symlink
    const escapeLinkPath = path.join(pluginDir, "linked-outside");
    await fs.symlink(outsideDir, escapeLinkPath, process.platform === "win32" ? "junction" : "dir");

    const resolvedEscape = resolveSafePluginAssetPath(
      "my-plugin",
      "1.0.0",
      ["linked-outside", "secret.json"],
      tempRoot,
    );
    await expect(verifyRealPluginAssetPath(resolvedEscape)).rejects.toMatchObject({
      statusCode: 403,
      code: "PATH_TRAVERSAL",
    });
  });
});
