#!/usr/bin/env node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildPlugin } from "./commands/build.js";
import { devPlugin } from "./commands/dev.js";
import { packPlugin } from "./commands/pack.js";
import { validatePlugin } from "./commands/validate.js";

const CLI_VERSION = "1.0.0";

const HELP_TEXT = `libmork-plugin v${CLI_VERSION} — CLI oficial para plugins do Libmork

Uso:
  libmork-plugin <comando> [opções]

Comandos:
  build      Compila client.mjs, rules.mjs, styles.css (escopado) e copia assets/manifest.json para dist/
  dev        Watch mode com esbuild sincronizando alterações para LIBMORK_LOCAL_PLUGINS_DIR/<id>/
  validate   Valida manifest.json (@libmork/sdk), arquivos referenciados e ausência de React embutido
  pack       Executa validate e gera <id>-<version>.lmpkg, .sha256 e release-manifest.json

Opções comuns:
  --dir <caminho>             Diretório do projeto do plugin (padrão: cwd)
  --out <caminho>             Diretório de saída (dist/ para build/dev, release/ para pack)
  --dist <caminho>            Diretório dist/ usado por validate/pack
  --local-dir <caminho>       Sobrescreve LIBMORK_LOCAL_PLUGINS_DIR no comando dev
  --no-minify                 Desativa minificação no comando build
  --sourcemap                 Gera sourcemaps no comando build
  --download-base-url <url>   URL base dos artefatos para artifact.downloadUrl em pack
  -h, --help                  Exibe esta ajuda
  -v, --version               Exibe a versão da CLI
`;

interface ParsedArgs {
  command?: string;
  flags: Map<string, string | boolean>;
}

function parseCliArgs(argv: readonly string[]): ParsedArgs {
  const flags = new Map<string, string | boolean>();
  let command: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      flags.set("help", true);
      continue;
    }
    if (token === "-v" || token === "--version") {
      flags.set("version", true);
      continue;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        flags.set(token.slice(2, eqIdx), token.slice(eqIdx + 1));
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("-")) {
          flags.set(key, next);
          i++;
        } else {
          flags.set(key, true);
        }
      }
      continue;
    }
    if (!command) {
      command = token;
    }
  }

  return { command, flags };
}

function readStringFlag(flags: Map<string, string | boolean>, key: string): string | undefined {
  const value = flags.get(key);
  return typeof value === "string" ? value : undefined;
}

/** Executa a CLI do `@libmork/plugin-kit` a partir dos argumentos fornecidos. */
export async function runCli(argv: readonly string[]): Promise<number> {
  const { command, flags } = parseCliArgs(argv);

  if (flags.get("version")) {
    console.log(CLI_VERSION);
    return 0;
  }

  if (flags.get("help") || !command) {
    console.log(HELP_TEXT);
    return command ? 0 : flags.get("help") ? 0 : 1;
  }

  const projectDir = readStringFlag(flags, "dir");
  const outDir = readStringFlag(flags, "out");
  const distDir = readStringFlag(flags, "dist");

  try {
    switch (command) {
      case "build": {
        const result = await buildPlugin({
          projectDir,
          outDir,
          minify: flags.get("no-minify") ? false : true,
          sourcemap: Boolean(flags.get("sourcemap")),
        });
        console.log(
          `[build] Plugin "${result.pluginId}" compilado em ${result.outDir} (${result.durationMs} ms).`,
        );
        return 0;
      }

      case "validate": {
        const result = await validatePlugin({ projectDir, distDir });
        for (const warning of result.warnings) {
          console.warn(`[validate][aviso] (${warning.path}) ${warning.message}`);
        }
        if (!result.valid) {
          for (const error of result.errors) {
            console.error(`[validate][erro] (${error.path}) ${error.message}`);
          }
          return 1;
        }
        console.log(
          `[validate] Plugin "${result.manifest?.id}@${result.manifest?.version}" válido em ${result.distDir}.`,
        );
        return 0;
      }

      case "pack": {
        const result = await packPlugin({
          projectDir,
          distDir,
          outDir,
          downloadBaseUrl: readStringFlag(flags, "download-base-url"),
        });
        console.log(`[pack] Pacote gerado: ${result.packagePath}`);
        console.log(`[pack] SHA-256: ${result.sha256}`);
        console.log(`[pack] Manifesto de release: ${result.releaseManifestPath}`);
        return 0;
      }

      case "dev": {
        const controller = await devPlugin({
          projectDir,
          outDir,
          localPluginsDir: readStringFlag(flags, "local-dir"),
          onRebuild: (event) => {
            if (event.errors.length > 0) {
              console.error(
                `[dev] Falha no rebuild (${event.target}): ${event.errors.map((e) => e.text).join("; ")}`,
              );
              return;
            }
            const dest = event.syncDir ?? event.outDir;
            console.log(
              `[dev] "${event.pluginId}" (${event.target}) sincronizado em ${dest} às ${event.timestamp}`,
            );
          },
        });
        console.log(
          `[dev] Observando alterações para "${controller.pluginId}"${controller.syncDir ? ` -> ${controller.syncDir}` : ""} (Ctrl+C para sair)`,
        );

        await new Promise<void>((resolve) => {
          const shutdown = () => {
            void controller.stop().finally(resolve);
          };
          process.once("SIGINT", shutdown);
          process.once("SIGTERM", shutdown);
        });
        return 0;
      }

      default:
        console.error(`Comando desconhecido: "${command}".\n`);
        console.log(HELP_TEXT);
        return 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[libmork-plugin] Erro: ${message}`);
    return 1;
  }
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli(process.argv.slice(2)).then((exitCode) => {
    if (exitCode !== 0) {
      process.exitCode = exitCode;
    }
  });
}
