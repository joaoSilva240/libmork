import type { PluginManifest } from "@libmork/sdk";
import fs from "node:fs/promises";
import path from "node:path";
import { createZipFromDirectory, formatSha256File, verifyZipBuffer } from "../zip.js";
import { validatePlugin } from "./validate.js";

export interface PackPluginOptions {
  /** Diretório raiz do projeto do plugin. Padrão: `process.cwd()`. */
  projectDir?: string;
  /** Diretório compilado a ser empacotado. Padrão: `<projectDir>/dist`. */
  distDir?: string;
  /** Diretório de saída para `.lmpkg`, `.sha256` e `release-manifest.json`. Padrão: `<projectDir>/release`. */
  outDir?: string;
  /** URL base opcional para compor `artifact.downloadUrl` no `release-manifest.json`. */
  downloadBaseUrl?: string;
  /** Pula validação prévia apenas quando explicitamente solicitado. Padrão: `false`. */
  skipValidate?: boolean;
}

export interface PluginReleaseManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  sdkVersion: string;
  description: string;
  author?: PluginManifest["author"];
  license?: string;
  homepage?: string;
  repository?: string;
  categories?: string[];
  tags?: string[];
  permissions: PluginManifest["permissions"];
  capabilities?: PluginManifest["capabilities"];
  compendiums?: PluginManifest["compendiums"];
  documents?: PluginManifest["documents"];
  themes?: PluginManifest["themes"];
  artifact: {
    filename: string;
    checksumFile: string;
    sha256: string;
    sizeBytes: number;
    downloadUrl?: string;
    files: string[];
  };
  builtAt: string;
}

export interface PackPluginResult {
  manifest: PluginManifest;
  distDir: string;
  outDir: string;
  packagePath: string;
  checksumPath: string;
  releaseManifestPath: string;
  sha256: string;
  sizeBytes: number;
  entries: string[];
  releaseManifest: PluginReleaseManifest;
}

/**
 * Executa `validatePlugin`, gera `<id>-<version>.lmpkg`, `<id>-<version>.lmpkg.sha256`
 * e `release-manifest.json` prontos para publicação em GitHub Releases / `registry.json`.
 */
export async function packPlugin(options: PackPluginOptions = {}): Promise<PackPluginResult> {
  const projectDir = path.resolve(options.projectDir ?? process.cwd());
  const distDir = path.resolve(options.distDir ?? path.join(projectDir, "dist"));
  const outDir = path.resolve(options.outDir ?? path.join(projectDir, "release"));

  const validation = await validatePlugin({ distDir });
  if (!options.skipValidate && !validation.valid) {
    const details = validation.errors.map((err) => `[${err.path}] ${err.message}`).join("\n");
    throw new Error(`Validação falhou antes do empacotamento:\n${details}`);
  }

  if (!validation.manifest) {
    const details = validation.errors.map((err) => `[${err.path}] ${err.message}`).join("\n");
    throw new Error(`Não foi possível carregar manifest.json válido em "${distDir}":\n${details}`);
  }

  const manifest = validation.manifest;
  const packageFilename = `${manifest.id}-${manifest.version}.lmpkg`;
  const checksumFilename = `${packageFilename}.sha256`;
  const releaseManifestFilename = "release-manifest.json";

  const packagePath = path.join(outDir, packageFilename);
  const checksumPath = path.join(outDir, checksumFilename);
  const releaseManifestPath = path.join(outDir, releaseManifestFilename);

  const zipResult = await createZipFromDirectory(distDir, packagePath, {
    exclude: (relPosix) =>
      relPosix.endsWith(".lmpkg") ||
      relPosix.endsWith(".lmpkg.sha256") ||
      relPosix === releaseManifestFilename,
  });

  verifyZipBuffer(zipResult.zipBuffer);

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(checksumPath, formatSha256File(zipResult.sha256, packageFilename), "utf8");

  const normalizedBaseUrl = options.downloadBaseUrl?.trim().replace(/\/+$/, "");
  const releaseManifest: PluginReleaseManifest = {
    schemaVersion: 1,
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    sdkVersion: manifest.sdkVersion,
    description: manifest.description,
    ...(manifest.author !== undefined ? { author: manifest.author } : {}),
    ...(manifest.license !== undefined ? { license: manifest.license } : {}),
    ...(manifest.homepage !== undefined ? { homepage: manifest.homepage } : {}),
    ...(manifest.repository !== undefined ? { repository: manifest.repository } : {}),
    ...(manifest.categories !== undefined ? { categories: manifest.categories } : {}),
    ...(manifest.tags !== undefined ? { tags: manifest.tags } : {}),
    permissions: manifest.permissions,
    ...(manifest.capabilities !== undefined ? { capabilities: manifest.capabilities } : {}),
    ...(manifest.compendiums !== undefined ? { compendiums: manifest.compendiums } : {}),
    ...(manifest.documents !== undefined ? { documents: manifest.documents } : {}),
    ...(manifest.themes !== undefined ? { themes: manifest.themes } : {}),
    artifact: {
      filename: packageFilename,
      checksumFile: checksumFilename,
      sha256: zipResult.sha256,
      sizeBytes: zipResult.sizeBytes,
      ...(normalizedBaseUrl ? { downloadUrl: `${normalizedBaseUrl}/${packageFilename}` } : {}),
      files: zipResult.entries,
    },
    builtAt: new Date().toISOString(),
  };

  await fs.writeFile(releaseManifestPath, `${JSON.stringify(releaseManifest, null, 2)}\n`, "utf8");

  return {
    manifest,
    distDir,
    outDir,
    packagePath,
    checksumPath,
    releaseManifestPath,
    sha256: zipResult.sha256,
    sizeBytes: zipResult.sizeBytes,
    entries: zipResult.entries,
    releaseManifest,
  };
}
