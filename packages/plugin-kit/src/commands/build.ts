import * as esbuild from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { scopePluginCss } from "../css-scoper.js";
import { hostExternalsPlugin } from "../host-externals-plugin.js";

export interface RawPluginManifestJson {
  id: string;
  entries?: {
    client?: string;
    rules?: string;
    styles?: string;
  };
  icon?: string;
  screenshots?: string[];
  fonts?: Array<{ file?: string }>;
  themes?: Array<{ tokensFile?: string; cssFile?: string }>;
  compendiums?: Array<{ seedFile?: string }>;
  documents?: Array<{ source?: { type?: string; path?: string } }>;
  [key: string]: unknown;
}

export interface BuildPluginOptions {
  /** Diretório raiz do projeto do plugin. Padrão: `process.cwd()`. */
  projectDir?: string;
  /** Diretório de saída do bundle compilado. Padrão: `<projectDir>/dist`. */
  outDir?: string;
  /** Caminho explícito para a entrada client (React/UI). */
  clientEntry?: string;
  /** Caminho explícito para a entrada de regras isomórficas. */
  rulesEntry?: string;
  /** Caminho explícito para o CSS do plugin. */
  stylesEntry?: string;
  /** Habilita minificação do bundle. Padrão: `true`. */
  minify?: boolean;
  /** Gera source maps inline/externos. Padrão: `false`. */
  sourcemap?: boolean | "inline" | "external";
  /** Limpa `outDir` antes do build. Padrão: `true`. */
  clean?: boolean;
}

export interface BuildPluginResult {
  pluginId: string;
  projectDir: string;
  outDir: string;
  clientEntry: string;
  rulesEntry: string;
  stylesEntry?: string;
  clientOutFile: string;
  rulesOutFile: string;
  stylesOutFile?: string;
  copiedFiles: string[];
  durationMs: number;
}

export interface PluginBuildConfigs {
  pluginId: string;
  projectDir: string;
  outDir: string;
  manifest: RawPluginManifestJson;
  clientEntry: string;
  rulesEntry: string;
  stylesEntry?: string;
  clientOutFile: string;
  rulesOutFile: string;
  stylesOutFile?: string;
  clientConfig: esbuild.BuildOptions;
  rulesConfig: esbuild.BuildOptions;
}

const CLIENT_ENTRY_CANDIDATES = [
  "src/index.tsx",
  "src/index.ts",
  "src/client.tsx",
  "src/client.ts",
];
const RULES_ENTRY_CANDIDATES = ["src/rules/index.ts", "src/rules.ts"];
const STYLES_ENTRY_CANDIDATES = ["src/theme/styles.css", "src/styles.css", "styles.css"];
const STATIC_DIRECTORIES = ["assets", "compendiums", "docs"] as const;

const DISALLOWED_RULES_IMPORTS = new Set([
  "react",
  "react-dom",
  "react-dom/client",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "lucide-react",
  "@libmork/sdk/host",
]);

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function resolveFirstExisting(
  baseDir: string,
  candidates: readonly string[],
): Promise<string | undefined> {
  for (const candidate of candidates) {
    const abs = path.resolve(baseDir, candidate);
    if (await pathExists(abs)) {
      return abs;
    }
  }
  return undefined;
}

function normalizeManifestRelativePath(rawPath: string, fallback: string): string {
  const candidate = (rawPath || fallback).trim().replace(/^\.\//, "");
  if (
    !candidate ||
    candidate.includes("\0") ||
    candidate.includes("\\") ||
    candidate.startsWith("/") ||
    /^[a-zA-Z]:/.test(candidate) ||
    candidate.split("/").some((segment) => segment === "..")
  ) {
    throw new Error(`Caminho relativo inválido no manifesto: "${rawPath}".`);
  }
  return candidate;
}

function resolveInsideDir(rootDir: string, relPosixPath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relPosixPath);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`Caminho fora do diretório permitido: "${relPosixPath}".`);
  }
  return resolvedTarget;
}

/** Lê e valida minimamente o `manifest.json` do projeto de plugin. */
export async function readPluginManifestJson(projectDir: string): Promise<RawPluginManifestJson> {
  const manifestPath = path.join(path.resolve(projectDir), "manifest.json");
  let rawText: string;
  try {
    rawText = await fs.readFile(manifestPath, "utf8");
  } catch {
    throw new Error(`Arquivo manifest.json não encontrado em "${projectDir}".`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`manifest.json contém JSON inválido: ${reason}`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("manifest.json deve conter um objeto JSON na raiz.");
  }

  const record = parsed as RawPluginManifestJson;
  if (typeof record.id !== "string" || !record.id.trim()) {
    throw new Error('manifest.json deve declarar uma string válida no campo "id".');
  }

  return record;
}

function rulesNodeSafePlugin(): esbuild.Plugin {
  return {
    name: "libmork-rules-node-safe",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (DISALLOWED_RULES_IMPORTS.has(args.path)) {
          return {
            errors: [
              {
                text: `O bundle de regras (rules.mjs) deve ser isomórfico/node-safe e não pode importar "${args.path}".`,
              },
            ],
          };
        }
        return null;
      });
    },
  };
}

/** Monta as configurações do `esbuild` para `client.mjs` e `rules.mjs` e resolve os caminhos do plugin. */
export async function createBuildConfigs(
  options: BuildPluginOptions = {},
): Promise<PluginBuildConfigs> {
  const projectDir = path.resolve(options.projectDir ?? process.cwd());
  const outDir = path.resolve(options.outDir ?? path.join(projectDir, "dist"));
  const manifest = await readPluginManifestJson(projectDir);
  const pluginId = manifest.id.trim();

  const clientEntry = options.clientEntry
    ? path.resolve(projectDir, options.clientEntry)
    : await resolveFirstExisting(projectDir, CLIENT_ENTRY_CANDIDATES);
  if (!clientEntry || !(await pathExists(clientEntry))) {
    throw new Error(
      `Ponto de entrada client não encontrado em "${projectDir}" (esperado um de: ${CLIENT_ENTRY_CANDIDATES.join(", ")}).`,
    );
  }

  const rulesEntry = options.rulesEntry
    ? path.resolve(projectDir, options.rulesEntry)
    : await resolveFirstExisting(projectDir, RULES_ENTRY_CANDIDATES);
  if (!rulesEntry || !(await pathExists(rulesEntry))) {
    throw new Error(
      `Ponto de entrada de regras não encontrado em "${projectDir}" (esperado um de: ${RULES_ENTRY_CANDIDATES.join(", ")}).`,
    );
  }

  const stylesEntry = options.stylesEntry
    ? path.resolve(projectDir, options.stylesEntry)
    : await resolveFirstExisting(projectDir, STYLES_ENTRY_CANDIDATES);

  if (options.stylesEntry && (!stylesEntry || !(await pathExists(stylesEntry)))) {
    throw new Error(`Arquivo de estilos especificado não encontrado: "${options.stylesEntry}".`);
  }

  const clientRel = normalizeManifestRelativePath(
    manifest.entries?.client ?? "client.mjs",
    "client.mjs",
  );
  const rulesRel = normalizeManifestRelativePath(
    manifest.entries?.rules ?? "rules.mjs",
    "rules.mjs",
  );
  const stylesRel = manifest.entries?.styles
    ? normalizeManifestRelativePath(manifest.entries.styles, "styles.css")
    : stylesEntry
      ? "styles.css"
      : undefined;

  if (manifest.entries?.styles && !stylesEntry) {
    throw new Error(
      `manifest.entries.styles ("${manifest.entries.styles}") declarado, mas nenhum arquivo CSS foi encontrado (${STYLES_ENTRY_CANDIDATES.join(", ")}).`,
    );
  }

  const clientOutFile = resolveInsideDir(outDir, clientRel);
  const rulesOutFile = resolveInsideDir(outDir, rulesRel);
  const stylesOutFile = stylesRel ? resolveInsideDir(outDir, stylesRel) : undefined;

  const minify = options.minify ?? true;
  const sourcemap = options.sourcemap ?? false;

  const clientConfig: esbuild.BuildOptions = {
    entryPoints: [clientEntry],
    outfile: clientOutFile,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    minify,
    sourcemap,
    plugins: [hostExternalsPlugin()],
    define: {
      "process.env.NODE_ENV": JSON.stringify(minify ? "production" : "development"),
    },
    logLevel: "silent",
  };

  const rulesConfig: esbuild.BuildOptions = {
    entryPoints: [rulesEntry],
    outfile: rulesOutFile,
    bundle: true,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
    conditions: ["module", "import", "default"],
    target: ["es2022"],
    minify,
    sourcemap,
    plugins: [rulesNodeSafePlugin()],
    logLevel: "silent",
  };

  return {
    pluginId,
    projectDir,
    outDir,
    manifest,
    clientEntry,
    rulesEntry,
    stylesEntry,
    clientOutFile,
    rulesOutFile,
    stylesOutFile,
    clientConfig,
    rulesConfig,
  };
}

async function copyDirectoryRecursive(
  srcDir: string,
  destDir: string,
  rootOutDir: string,
  copiedFiles: string[],
): Promise<void> {
  if (!(await pathExists(srcDir))) {
    return;
  }

  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirectoryRecursive(srcPath, destPath, rootOutDir, copiedFiles);
    } else if (entry.isFile()) {
      await fs.mkdir(path.dirname(destPath), { recursive: true });
      await fs.copyFile(srcPath, destPath);
      copiedFiles.push(path.relative(rootOutDir, destPath).split(path.sep).join("/"));
    }
  }
}

function collectExtraManifestRelativeFiles(manifest: RawPluginManifestJson): string[] {
  const candidates: string[] = [];
  const pushIfRelative = (value?: string) => {
    if (!value || /^https?:\/\//i.test(value)) return;
    candidates.push(value);
  };

  pushIfRelative(manifest.icon);
  for (const screenshot of manifest.screenshots ?? []) {
    pushIfRelative(screenshot);
  }
  for (const font of manifest.fonts ?? []) {
    pushIfRelative(font.file);
  }
  for (const theme of manifest.themes ?? []) {
    pushIfRelative(theme.tokensFile);
    pushIfRelative(theme.cssFile);
  }
  for (const compendium of manifest.compendiums ?? []) {
    pushIfRelative(compendium.seedFile);
  }
  for (const doc of manifest.documents ?? []) {
    if (doc.source?.type === "bundled") {
      pushIfRelative(doc.source.path);
    }
  }
  return candidates;
}

/**
 * Escopa o CSS do plugin e copia `manifest.json`, `assets/`, `compendiums/`, `docs/`
 * e arquivos referenciados pelo manifesto para `outDir`.
 */
export async function syncPluginStaticAssets(configs: PluginBuildConfigs): Promise<string[]> {
  const { projectDir, outDir, pluginId, manifest, stylesEntry, stylesOutFile } = configs;
  await fs.mkdir(outDir, { recursive: true });

  const copiedFiles: string[] = [];

  if (stylesEntry && stylesOutFile) {
    const rawCss = await fs.readFile(stylesEntry, "utf8");
    const scopedCss = scopePluginCss(rawCss, pluginId);
    await fs.mkdir(path.dirname(stylesOutFile), { recursive: true });
    await fs.writeFile(stylesOutFile, scopedCss, "utf8");
    copiedFiles.push(path.relative(outDir, stylesOutFile).split(path.sep).join("/"));
  }

  const destManifestPath = path.join(outDir, "manifest.json");
  await fs.copyFile(path.join(projectDir, "manifest.json"), destManifestPath);
  copiedFiles.push("manifest.json");

  for (const dirName of STATIC_DIRECTORIES) {
    const srcDir = path.join(projectDir, dirName);
    const destDir = path.join(outDir, dirName);
    await copyDirectoryRecursive(srcDir, destDir, outDir, copiedFiles);
  }

  const extraRefs = collectExtraManifestRelativeFiles(manifest);
  const copiedSet = new Set(copiedFiles);

  for (const rawRef of extraRefs) {
    const rel = normalizeManifestRelativePath(rawRef, rawRef);
    if (copiedSet.has(rel)) {
      continue;
    }
    const srcFile = resolveInsideDir(projectDir, rel);
    if (!(await pathExists(srcFile))) {
      continue;
    }
    const destFile = resolveInsideDir(outDir, rel);
    await fs.mkdir(path.dirname(destFile), { recursive: true });
    if (/\.css$/i.test(rel)) {
      const css = await fs.readFile(srcFile, "utf8");
      await fs.writeFile(destFile, scopePluginCss(css, pluginId), "utf8");
    } else {
      await fs.copyFile(srcFile, destFile);
    }
    copiedSet.add(rel);
    copiedFiles.push(rel);
  }

  return copiedFiles.sort();
}

/**
 * Compila `client.mjs` (browser ESM com `hostExternalsPlugin`), `rules.mjs` (node-safe),
 * `styles.css` (escopado sob `[data-plugin-id="<id>"]`) e copia os arquivos estáticos para `dist/`.
 */
export async function buildPlugin(options: BuildPluginOptions = {}): Promise<BuildPluginResult> {
  const startedAt = Date.now();
  const configs = await createBuildConfigs(options);

  if (options.clean !== false) {
    await fs.rm(configs.outDir, { recursive: true, force: true });
  }
  await fs.mkdir(configs.outDir, { recursive: true });

  await Promise.all([esbuild.build(configs.clientConfig), esbuild.build(configs.rulesConfig)]);
  const copiedFiles = await syncPluginStaticAssets(configs);

  return {
    pluginId: configs.pluginId,
    projectDir: configs.projectDir,
    outDir: configs.outDir,
    clientEntry: configs.clientEntry,
    rulesEntry: configs.rulesEntry,
    stylesEntry: configs.stylesEntry,
    clientOutFile: configs.clientOutFile,
    rulesOutFile: configs.rulesOutFile,
    stylesOutFile: configs.stylesOutFile,
    copiedFiles,
    durationMs: Date.now() - startedAt,
  };
}
