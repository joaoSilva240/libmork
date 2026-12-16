// @vitest-environment node
import { afterEach, describe, it, expect, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runCli } from "../cli.js";
import { buildPlugin } from "../commands/build.js";
import { devPlugin } from "../commands/dev.js";
import { packPlugin } from "../commands/pack.js";
import { validatePlugin } from "../commands/validate.js";
import { computeFileSha256, readZipBuffer, verifyZipBuffer } from "../zip.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const TEMPLATE_DIR = path.join(REPO_ROOT, "templates", "libmork-plugin-template");
const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("validatePlugin, packPlugin, devPlugin e CLI", () => {
  it("valida o build do template como válido e rejeita manifestos inválidos ou arquivos ausentes", async () => {
    const distDir = await makeTempDir("libmork-validate-");
    await buildPlugin({
      projectDir: TEMPLATE_DIR,
      outDir: distDir,
      minify: true,
    });

    const validRes = await validatePlugin({ distDir });
    expect(validRes.valid).toBe(true);
    expect(validRes.errors).toEqual([]);
    expect(validRes.manifest?.id).toBe("example-system");

    // Caso 1: falha quando compêndio referenciado está ausente
    await fs.rm(path.join(distDir, "compendiums", "items.json"));
    const missingSeedRes = await validatePlugin({ distDir });
    expect(missingSeedRes.valid).toBe(false);
    expect(missingSeedRes.errors.some((e) => e.code === "MISSING_REFERENCED_FILE")).toBe(true);

    // Caso 2: falha quando manifest.json é inválido
    await fs.writeFile(
      path.join(distDir, "manifest.json"),
      JSON.stringify({
        id: "INVALID ID",
        name: "",
        version: "nao-semver",
        sdkVersion: "invalid",
        description: "",
        entries: { client: "./client.mjs", rules: "./rules.mjs" },
        permissions: [],
      }),
      "utf8",
    );
    const badManifestRes = await validatePlugin({ distDir });
    expect(badManifestRes.valid).toBe(false);
    expect(badManifestRes.errors.some((e) => e.code === "MANIFEST_SCHEMA_ERROR")).toBe(true);
  });

  it("rejeita client.mjs que embutiu React ou ReactDOM e rules.mjs com referência ao host", async () => {
    const distDir = await makeTempDir("libmork-react-leak-");
    await buildPlugin({
      projectDir: TEMPLATE_DIR,
      outDir: distDir,
      minify: true,
    });

    await fs.writeFile(
      path.join(distDir, "client.mjs"),
      "var __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = {}; /* react.production ReactCurrentDispatcher */",
      "utf8",
    );
    await fs.writeFile(
      path.join(distDir, "rules.mjs"),
      "export const r = window.__LIBMORK_HOST__;",
      "utf8",
    );

    const result = await validatePlugin({ distDir });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "BUNDLED_REACT_DETECTED")).toBe(true);
    expect(result.errors.some((e) => e.code === "RULES_NOT_NODE_SAFE")).toBe(true);
  });

  it("empacota o template em .lmpkg + .sha256 + release-manifest.json íntegros", async () => {
    const distDir = await makeTempDir("libmork-pack-dist-");
    const releaseDir = await makeTempDir("libmork-pack-release-");

    await buildPlugin({
      projectDir: TEMPLATE_DIR,
      outDir: distDir,
      minify: true,
    });

    const packResult = await packPlugin({
      projectDir: TEMPLATE_DIR,
      distDir,
      outDir: releaseDir,
      downloadBaseUrl:
        "https://github.com/joaoSilva240/libmork-plugin-template/releases/download/v1.0.0/",
    });

    expect(path.basename(packResult.packagePath)).toBe("example-system-1.0.0.lmpkg");
    expect(path.basename(packResult.checksumPath)).toBe("example-system-1.0.0.lmpkg.sha256");
    expect(path.basename(packResult.releaseManifestPath)).toBe("release-manifest.json");

    const diskSha = await computeFileSha256(packResult.packagePath);
    expect(packResult.sha256).toBe(diskSha);

    const shaFileContent = await fs.readFile(packResult.checksumPath, "utf8");
    expect(shaFileContent).toBe(`${diskSha}  example-system-1.0.0.lmpkg\n`);

    const releaseManifest = JSON.parse(
      await fs.readFile(packResult.releaseManifestPath, "utf8"),
    ) as typeof packResult.releaseManifest;
    expect(releaseManifest.id).toBe("example-system");
    expect(releaseManifest.artifact.sha256).toBe(diskSha);
    expect(releaseManifest.artifact.downloadUrl).toBe(
      "https://github.com/joaoSilva240/libmork-plugin-template/releases/download/v1.0.0/example-system-1.0.0.lmpkg",
    );

    const zipBuffer = await fs.readFile(packResult.packagePath);
    const verified = verifyZipBuffer(zipBuffer);
    expect(verified.valid).toBe(true);
    expect(verified.entries).toEqual([
      "client.mjs",
      "compendiums/items.json",
      "manifest.json",
      "rules.mjs",
      "styles.css",
    ]);

    const entries = readZipBuffer(zipBuffer);
    const manifestEntry = entries.find((entry) => entry.name === "manifest.json");
    expect(manifestEntry).toBeDefined();
    expect(JSON.parse(manifestEntry!.data.toString("utf8")).id).toBe("example-system");
  });

  it("recusa empacotamento quando a validação falha", async () => {
    const distDir = await makeTempDir("libmork-pack-fail-dist-");
    const releaseDir = await makeTempDir("libmork-pack-fail-rel-");

    await expect(
      packPlugin({
        projectDir: TEMPLATE_DIR,
        distDir,
        outDir: releaseDir,
      }),
    ).rejects.toThrow(/Validação falhou/);
  });

  it("executa devPlugin sincronizando para LIBMORK_LOCAL_PLUGINS_DIR/<id>/", async () => {
    const outDir = await makeTempDir("libmork-dev-dist-");
    const localPluginsDir = await makeTempDir("libmork-dev-local-");

    const controller = await devPlugin({
      projectDir: TEMPLATE_DIR,
      outDir,
      localPluginsDir,
      onLog: () => {},
    });

    try {
      expect(controller.pluginId).toBe("example-system");
      expect(controller.syncDir).toBe(path.join(localPluginsDir, "example-system"));

      const syncedManifest = await fs.readFile(
        path.join(controller.syncDir!, "manifest.json"),
        "utf8",
      );
      expect(JSON.parse(syncedManifest).id).toBe("example-system");
      await expect(
        fs.access(path.join(controller.syncDir!, "client.mjs")),
      ).resolves.toBeUndefined();
      await expect(fs.access(path.join(controller.syncDir!, "rules.mjs"))).resolves.toBeUndefined();
      await expect(
        fs.access(path.join(controller.syncDir!, "styles.css")),
      ).resolves.toBeUndefined();
    } finally {
      await controller.stop();
    }
  });

  it("executa comandos build, validate, pack e --help via runCli", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const distDir = await makeTempDir("libmork-cli-dist-");
    const releaseDir = await makeTempDir("libmork-cli-rel-");

    expect(await runCli(["--help"])).toBe(0);
    expect(await runCli(["unknown-cmd"])).toBe(1);

    expect(await runCli(["build", "--dir", TEMPLATE_DIR, "--out", distDir, "--no-minify"])).toBe(0);
    expect(await runCli(["validate", "--dist", distDir])).toBe(0);
    expect(
      await runCli(["pack", "--dir", TEMPLATE_DIR, "--dist", distDir, "--out", releaseDir]),
    ).toBe(0);

    expect(logSpy).toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalled();
  });
});
