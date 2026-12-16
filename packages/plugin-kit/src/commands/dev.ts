import * as esbuild from "esbuild";
import { watch as fsWatch, type FSWatcher } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { createBuildConfigs, syncPluginStaticAssets } from "./build.js";

export interface DevPluginOptions {
  /** Diretório raiz do plugin. Padrão: `process.cwd()`. */
  projectDir?: string;
  /** Diretório de compilação local. Padrão: `<projectDir>/dist`. */
  outDir?: string;
  /** Diretório base de plugins locais (`LIBMORK_LOCAL_PLUGINS_DIR`). */
  localPluginsDir?: string;
  /** Callback executado após cada rebuild/sincronização. */
  onRebuild?: (event: DevRebuildEvent) => void;
  /** Callback para avisos e logs do modo watch. */
  onLog?: (message: string) => void;
}

export interface DevRebuildEvent {
  pluginId: string;
  target: "client" | "rules" | "assets" | "all";
  errors: esbuild.Message[];
  warnings: esbuild.Message[];
  outDir: string;
  syncDir?: string;
  copiedFiles: string[];
  timestamp: string;
}

export interface DevPluginController {
  pluginId: string;
  outDir: string;
  syncDir?: string;
  rebuild: () => Promise<void>;
  stop: () => Promise<void>;
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function collectRelativeFiles(rootDir: string, currentDir: string): Promise<Set<string>> {
  const result = new Set<string>();
  if (!(await pathExists(currentDir))) {
    return result;
  }
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectRelativeFiles(rootDir, abs);
      for (const item of nested) {
        result.add(item);
      }
    } else if (entry.isFile()) {
      result.add(path.relative(rootDir, abs).split(path.sep).join("/"));
    }
  }
  return result;
}

/**
 * Sincroniza o conteúdo de `sourceDir` para `targetDir`, removendo arquivos obsoletos no destino.
 */
export async function mirrorDirectory(sourceDir: string, targetDir: string): Promise<void> {
  const resolvedSrc = path.resolve(sourceDir);
  const resolvedDest = path.resolve(targetDir);
  await fs.mkdir(resolvedDest, { recursive: true });

  const sourceFiles = await collectRelativeFiles(resolvedSrc, resolvedSrc);
  const destFiles = await collectRelativeFiles(resolvedDest, resolvedDest);

  for (const staleRel of destFiles) {
    if (!sourceFiles.has(staleRel)) {
      await fs.rm(path.join(resolvedDest, staleRel), { force: true });
    }
  }

  for (const rel of sourceFiles) {
    const srcFile = path.join(resolvedSrc, rel);
    const destFile = path.join(resolvedDest, rel);
    await fs.mkdir(path.dirname(destFile), { recursive: true });
    await fs.copyFile(srcFile, destFile);
  }
}

/**
 * Inicia watch mode com `esbuild.context()`, compilando alterações em tempo real e
 * sincronizando a saída para `LIBMORK_LOCAL_PLUGINS_DIR/<id>/`.
 */
export async function devPlugin(options: DevPluginOptions = {}): Promise<DevPluginController> {
  const log = options.onLog ?? ((msg: string) => console.log(msg));
  const configs = await createBuildConfigs({
    projectDir: options.projectDir,
    outDir: options.outDir,
    minify: false,
    sourcemap: true,
    clean: false,
  });

  const configuredLocalDir = options.localPluginsDir ?? process.env.LIBMORK_LOCAL_PLUGINS_DIR;
  const syncDir = configuredLocalDir?.trim()
    ? path.join(path.resolve(configuredLocalDir.trim()), configs.pluginId)
    : undefined;

  if (!syncDir) {
    log(
      "[libmork-plugin dev] LIBMORK_LOCAL_PLUGINS_DIR não definido; compilando apenas em " +
        configs.outDir,
    );
  }

  await fs.mkdir(configs.outDir, { recursive: true });

  let syncQueue: Promise<void> = Promise.resolve();
  let stopped = false;

  const enqueueSync = (
    target: DevRebuildEvent["target"],
    errors: esbuild.Message[] = [],
    warnings: esbuild.Message[] = [],
  ): Promise<void> => {
    const run = async () => {
      if (stopped) return;
      const latestConfigs = await createBuildConfigs({
        projectDir: configs.projectDir,
        outDir: configs.outDir,
        minify: false,
        sourcemap: true,
        clean: false,
      });
      const copiedFiles = await syncPluginStaticAssets(latestConfigs);
      if (syncDir) {
        await mirrorDirectory(latestConfigs.outDir, syncDir);
      }
      options.onRebuild?.({
        pluginId: latestConfigs.pluginId,
        target,
        errors,
        warnings,
        outDir: latestConfigs.outDir,
        syncDir,
        copiedFiles,
        timestamp: new Date().toISOString(),
      });
    };

    syncQueue = syncQueue.then(run, run);
    return syncQueue;
  };

  const makeNotifyPlugin = (target: "client" | "rules"): esbuild.Plugin => ({
    name: `libmork-dev-sync-${target}`,
    setup(build) {
      let isFirstBuild = true;
      build.onEnd((result) => {
        if (isFirstBuild) {
          isFirstBuild = false;
          return;
        }
        void enqueueSync(target, result.errors, result.warnings);
      });
    },
  });

  const clientCtx = await esbuild.context({
    ...configs.clientConfig,
    plugins: [...(configs.clientConfig.plugins ?? []), makeNotifyPlugin("client")],
  });

  const rulesCtx = await esbuild.context({
    ...configs.rulesConfig,
    plugins: [...(configs.rulesConfig.plugins ?? []), makeNotifyPlugin("rules")],
  });

  const rebuild = async (): Promise<void> => {
    const [clientRes, rulesRes] = await Promise.all([clientCtx.rebuild(), rulesCtx.rebuild()]);
    await enqueueSync(
      "all",
      [...clientRes.errors, ...rulesRes.errors],
      [...clientRes.warnings, ...rulesRes.warnings],
    );
  };

  await rebuild();
  await Promise.all([clientCtx.watch(), rulesCtx.watch()]);

  const watchers: FSWatcher[] = [];
  let assetTimer: ReturnType<typeof setTimeout> | undefined;

  const scheduleAssetSync = () => {
    if (stopped) return;
    if (assetTimer) {
      clearTimeout(assetTimer);
    }
    assetTimer = setTimeout(() => {
      assetTimer = undefined;
      void enqueueSync("assets");
    }, 150);
  };

  const watchTargets = [
    path.join(configs.projectDir, "manifest.json"),
    ...(configs.stylesEntry ? [configs.stylesEntry] : []),
    path.join(configs.projectDir, "assets"),
    path.join(configs.projectDir, "compendiums"),
    path.join(configs.projectDir, "docs"),
  ];

  for (const target of watchTargets) {
    if (!(await pathExists(target))) {
      continue;
    }
    try {
      const stat = await fs.stat(target);
      const watcher = fsWatch(
        target,
        { recursive: stat.isDirectory() && process.platform === "win32" },
        () => {
          scheduleAssetSync();
        },
      );
      watchers.push(watcher);
    } catch {
      // Ignora limitações de watcher em sistemas de arquivos específicos.
    }
  }

  const stop = async (): Promise<void> => {
    stopped = true;
    if (assetTimer) {
      clearTimeout(assetTimer);
      assetTimer = undefined;
    }
    for (const watcher of watchers) {
      watcher.close();
    }
    await Promise.all([clientCtx.dispose(), rulesCtx.dispose()]);
    await syncQueue;
  };

  return {
    pluginId: configs.pluginId,
    outDir: configs.outDir,
    syncDir,
    rebuild,
    stop,
  };
}
