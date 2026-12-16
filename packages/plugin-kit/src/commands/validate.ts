import type { PluginManifest, PluginManifestValidationResult } from "@libmork/sdk";
import * as esbuild from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { computeFileSha256 } from "../zip.js";

interface SdkManifestRuntime {
  LIBMORK_SDK_VERSION: string;
  isSdkVersionCompatible: (requiredRange: string, currentSdkVersion?: string) => boolean;
  validatePluginManifest: (input: unknown) => PluginManifestValidationResult;
}

let cachedSdkRuntime: Promise<SdkManifestRuntime> | null = null;

async function loadSdkRuntime(): Promise<SdkManifestRuntime> {
  if (cachedSdkRuntime) {
    return cachedSdkRuntime;
  }

  cachedSdkRuntime = (async () => {
    try {
      const mod = (await import("@libmork/sdk")) as unknown as SdkManifestRuntime;
      if (typeof mod.validatePluginManifest === "function") {
        return mod;
      }
    } catch {
      // Fallback para execução direta no monorepo antes de publicar/linkar @libmork/sdk em node_modules.
    }

    const pluginKitRoot = path.resolve(import.meta.dirname, "../..");
    const siblingDist = path.resolve(pluginKitRoot, "../sdk/dist/index.js");
    if (await pathExists(siblingDist)) {
      return (await import(pathToFileURL(siblingDist).href)) as unknown as SdkManifestRuntime;
    }

    const siblingSrc = path.resolve(pluginKitRoot, "../sdk/src/manifest.ts");
    if (await pathExists(siblingSrc)) {
      const built = await esbuild.build({
        entryPoints: [siblingSrc],
        bundle: true,
        write: false,
        format: "esm",
        platform: "node",
        mainFields: ["module", "main"],
        logLevel: "silent",
      });
      const code = built.outputFiles[0]?.text ?? "";
      const dataUrl = `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
      return (await import(dataUrl)) as unknown as SdkManifestRuntime;
    }

    throw new Error(
      'Não foi possível carregar "@libmork/sdk". Instale @libmork/sdk ou compile packages/sdk.',
    );
  })().catch((error) => {
    cachedSdkRuntime = null;
    throw error;
  });

  return cachedSdkRuntime;
}

/** Assinaturas conhecidas que indicam que `react` ou `react-dom` foi embutido no bundle client. */
export const EMBEDDED_REACT_SIGNATURES: readonly string[] = [
  "react.production",
  "react.development",
  "react-dom.production",
  "react-dom.development",
  "react-dom-client.production",
  "react-dom-client.development",
  "react-jsx-runtime.production",
  "react-jsx-dev-runtime.development",
  "ReactCurrentDispatcher",
  "__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED",
  "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE",
  'Symbol.for("react.transitional.element")',
  'Symbol.for("react.element")',
];

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
}

export interface ValidatePluginOptions {
  /** Diretório raiz do projeto (procura `<projectDir>/dist` ou o próprio `<projectDir>`). */
  projectDir?: string;
  /** Diretório compilado explícito contendo `manifest.json` e `client.mjs`/`rules.mjs`. */
  distDir?: string;
  /** Versão do `@libmork/sdk` usada para validar compatibilidade SemVer. */
  currentSdkVersion?: string;
}

export interface ValidatePluginResult {
  valid: boolean;
  distDir: string;
  manifest?: PluginManifest;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

/**
 * Inspeciona estaticamente o código compilado de `client.mjs` em busca de assinaturas
 * internas de React/ReactDOM que não deveriam ter sido embutidas no bundle.
 */
export function checkClientBundleForEmbeddedReact(bundleCode: string): string[] {
  const matches: string[] = [];
  for (const signature of EMBEDDED_REACT_SIGNATURES) {
    if (bundleCode.includes(signature)) {
      matches.push(signature);
    }
  }
  return matches;
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function resolveTargetDistDir(options: ValidatePluginOptions): Promise<string> {
  if (options.distDir) {
    return path.resolve(options.distDir);
  }
  const projectDir = path.resolve(options.projectDir ?? process.cwd());
  const defaultDist = path.join(projectDir, "dist");
  if (await pathExists(path.join(defaultDist, "manifest.json"))) {
    return defaultDist;
  }
  return projectDir;
}

function resolveSafeDistFile(distDir: string, relativePath: string): string | null {
  const trimmed = relativePath.trim().replace(/^\.\//, "");
  if (
    !trimmed ||
    trimmed.includes("\0") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/") ||
    /^[a-zA-Z]:/.test(trimmed) ||
    trimmed.split("/").some((segment) => segment === "..")
  ) {
    return null;
  }
  const resolvedRoot = path.resolve(distDir);
  const resolvedTarget = path.resolve(resolvedRoot, trimmed);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

async function checkRequiredFile(
  distDir: string,
  relPath: string,
  manifestFieldPath: string,
  errors: ValidationIssue[],
  options: { nonEmpty?: boolean; parseJson?: boolean } = {},
): Promise<string | undefined> {
  const absPath = resolveSafeDistFile(distDir, relPath);
  if (!absPath) {
    errors.push({
      code: "UNSAFE_FILE_PATH",
      path: manifestFieldPath,
      message: `Caminho de arquivo inválido ou inseguro: "${relPath}".`,
      severity: "error",
    });
    return undefined;
  }

  let stat;
  try {
    stat = await fs.stat(absPath);
  } catch {
    errors.push({
      code: "MISSING_REFERENCED_FILE",
      path: manifestFieldPath,
      message: `Arquivo referenciado não encontrado no bundle: "${relPath}".`,
      severity: "error",
    });
    return undefined;
  }

  if (!stat.isFile()) {
    errors.push({
      code: "INVALID_FILE_TYPE",
      path: manifestFieldPath,
      message: `Referência "${relPath}" não aponta para um arquivo regular.`,
      severity: "error",
    });
    return undefined;
  }

  if (options.nonEmpty && stat.size === 0) {
    errors.push({
      code: "EMPTY_BUNDLE_FILE",
      path: manifestFieldPath,
      message: `Arquivo "${relPath}" está vazio.`,
      severity: "error",
    });
    return undefined;
  }

  if (options.parseJson) {
    try {
      const content = await fs.readFile(absPath, "utf8");
      JSON.parse(content);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      errors.push({
        code: "INVALID_REFERENCED_JSON",
        path: manifestFieldPath,
        message: `Arquivo JSON inválido em "${relPath}": ${reason}`,
        severity: "error",
      });
    }
  }

  return absPath;
}

/**
 * Valida o pacote compilado de um plugin: schema oficial do `manifest.json` (`@libmork/sdk`),
 * existência dos arquivos em `entries`, `assets`, `compendiums`, `documents` (`bundled`)
 * e verificação estática para garantir que `client.mjs` não embutiu React/ReactDOM.
 */
export async function validatePlugin(
  options: ValidatePluginOptions = {},
): Promise<ValidatePluginResult> {
  const distDir = await resolveTargetDistDir(options);
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const manifestPath = path.join(distDir, "manifest.json");
  let rawManifestText: string;
  try {
    rawManifestText = await fs.readFile(manifestPath, "utf8");
  } catch {
    errors.push({
      code: "MISSING_MANIFEST",
      path: "manifest.json",
      message: `Arquivo manifest.json não encontrado em "${distDir}".`,
      severity: "error",
    });
    return { valid: false, distDir, errors, warnings };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawManifestText);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    errors.push({
      code: "INVALID_MANIFEST_JSON",
      path: "manifest.json",
      message: `manifest.json não é um JSON válido: ${reason}`,
      severity: "error",
    });
    return { valid: false, distDir, errors, warnings };
  }

  const sdk = await loadSdkRuntime();
  const manifestValidation = sdk.validatePluginManifest(parsedJson);
  if (!manifestValidation.ok) {
    for (const issue of manifestValidation.issues) {
      errors.push({
        code: "MANIFEST_SCHEMA_ERROR",
        path: issue.path,
        message: issue.message,
        severity: "error",
      });
    }
    return { valid: false, distDir, errors, warnings };
  }

  const manifest = manifestValidation.data;
  const targetSdkVersion = options.currentSdkVersion ?? sdk.LIBMORK_SDK_VERSION;
  if (!sdk.isSdkVersionCompatible(manifest.sdkVersion, targetSdkVersion)) {
    warnings.push({
      code: "SDK_VERSION_MISMATCH",
      path: "sdkVersion",
      message: `sdkVersion "${manifest.sdkVersion}" pode não ser compatível com @libmork/sdk ${targetSdkVersion}.`,
      severity: "warning",
    });
  }

  const clientAbsPath = await checkRequiredFile(
    distDir,
    manifest.entries.client,
    "entries.client",
    errors,
    { nonEmpty: true },
  );
  const rulesAbsPath = await checkRequiredFile(
    distDir,
    manifest.entries.rules,
    "entries.rules",
    errors,
    { nonEmpty: true },
  );

  if (manifest.entries.styles) {
    await checkRequiredFile(distDir, manifest.entries.styles, "entries.styles", errors);
  }

  if (manifest.icon && !/^https?:\/\//i.test(manifest.icon)) {
    await checkRequiredFile(distDir, manifest.icon, "icon", errors);
  }

  if (manifest.screenshots) {
    for (let i = 0; i < manifest.screenshots.length; i++) {
      const screenshot = manifest.screenshots[i];
      if (!/^https?:\/\//i.test(screenshot)) {
        await checkRequiredFile(distDir, screenshot, `screenshots.${i}`, errors);
      }
    }
  }

  if (manifest.fonts) {
    for (let i = 0; i < manifest.fonts.length; i++) {
      await checkRequiredFile(distDir, manifest.fonts[i].file, `fonts.${i}.file`, errors);
    }
  }

  if (manifest.themes) {
    for (let i = 0; i < manifest.themes.length; i++) {
      const theme = manifest.themes[i];
      if (theme.tokensFile) {
        await checkRequiredFile(distDir, theme.tokensFile, `themes.${i}.tokensFile`, errors, {
          parseJson: true,
        });
      }
      if (theme.cssFile) {
        await checkRequiredFile(distDir, theme.cssFile, `themes.${i}.cssFile`, errors);
      }
    }
  }

  if (manifest.compendiums) {
    for (let i = 0; i < manifest.compendiums.length; i++) {
      const compendium = manifest.compendiums[i];
      if (compendium.seedFile) {
        await checkRequiredFile(distDir, compendium.seedFile, `compendiums.${i}.seedFile`, errors, {
          parseJson: true,
        });
      }
    }
  }

  if (manifest.documents) {
    for (let i = 0; i < manifest.documents.length; i++) {
      const doc = manifest.documents[i];
      if (doc.source.type === "bundled") {
        const docAbs = await checkRequiredFile(
          distDir,
          doc.source.path,
          `documents.${i}.source.path`,
          errors,
          { nonEmpty: true },
        );
        if (docAbs && doc.source.checksumSha256) {
          const actualSha = await computeFileSha256(docAbs);
          if (actualSha.toLowerCase() !== doc.source.checksumSha256.toLowerCase()) {
            errors.push({
              code: "DOCUMENT_CHECKSUM_MISMATCH",
              path: `documents.${i}.source.checksumSha256`,
              message: `Checksum SHA-256 divergente para documento "${doc.source.path}".`,
              severity: "error",
            });
          }
        }
      }
    }
  }

  if (clientAbsPath) {
    const clientCode = await fs.readFile(clientAbsPath, "utf8");
    const embeddedSignatures = checkClientBundleForEmbeddedReact(clientCode);
    if (embeddedSignatures.length > 0) {
      errors.push({
        code: "BUNDLED_REACT_DETECTED",
        path: "entries.client",
        message: `O bundle client (${manifest.entries.client}) embutiu código de React/ReactDOM (${embeddedSignatures.join(", ")}). Use hostExternalsPlugin() para consumir window.__LIBMORK_HOST__.deps.`,
        severity: "error",
      });
    }
  }

  if (rulesAbsPath) {
    const rulesCode = await fs.readFile(rulesAbsPath, "utf8");
    const embeddedReactInRules = checkClientBundleForEmbeddedReact(rulesCode);
    if (embeddedReactInRules.length > 0 || rulesCode.includes("__LIBMORK_HOST__")) {
      errors.push({
        code: "RULES_NOT_NODE_SAFE",
        path: "entries.rules",
        message: `O bundle de regras (${manifest.entries.rules}) deve ser isomórfico/node-safe sem React ou referências ao Host Bridge de browser.`,
        severity: "error",
      });
    }
  }

  return {
    valid: errors.length === 0,
    distDir,
    manifest,
    errors,
    warnings,
  };
}
