// =============================================================================
// Libmork — CLI: Sincronizar Assets Estáticos Pesados de `public/` para S3
// =============================================================================
// Uso:
//   npm run storage:sync-static -- --dry-run
//   npm run storage:sync-static -- --prefix=static
// =============================================================================

import "dotenv/config";
import { config as loadDotenv } from "dotenv";
import { readdir, readFile, stat } from "fs/promises";
import path from "path";
import { S3StorageDriver } from "../src/lib/storage/s3-driver";
import { getContentTypeByKey, normalizeStorageKey } from "../src/lib/storage/utils";

loadDotenv({ path: path.resolve(process.cwd(), ".env.local"), override: false });

const STATIC_TARGETS = [
  "wallpaperflare-cropped.jpg",
  "Buttons",
  "Wallpapers",
  "assets/ancestry-banners",
];

function parseArgs() {
  const args = process.argv.slice(2);
  let dryRun = false;
  let prefix = "static";

  for (const arg of args) {
    if (arg === "--dry-run") dryRun = true;
    if (arg.startsWith("--prefix=")) {
      prefix = arg.slice("--prefix=".length).trim().replace(/^\/+|\/+$/g, "");
    }
  }
  return { dryRun, prefix };
}

async function collectFiles(publicRoot: string, relativeTarget: string): Promise<string[]> {
  const fullPath = path.resolve(publicRoot, relativeTarget);
  let stats;
  try {
    stats = await stat(fullPath);
  } catch {
    return [];
  }

  if (stats.isFile()) {
    return [relativeTarget.replace(/\\/g, "/")];
  }

  if (!stats.isDirectory()) return [];

  const collected: string[] = [];
  const entries = await readdir(fullPath, { withFileTypes: true });
  for (const entry of entries) {
    const childRel = path.posix.join(relativeTarget.replace(/\\/g, "/"), entry.name);
    if (entry.isDirectory()) {
      collected.push(...(await collectFiles(publicRoot, childRel)));
    } else if (entry.isFile()) {
      collected.push(childRel);
    }
  }
  return collected;
}

async function main() {
  const { dryRun, prefix } = parseArgs();
  const publicDir = path.resolve(process.cwd(), "public");

  const bucket = (process.env.S3_BUCKET || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  const endpoint = (process.env.S3_ENDPOINT || "").trim() || undefined;
  const region = (process.env.S3_REGION || "us-east-1").trim() || "us-east-1";
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE || "false").trim().toLowerCase() === "true";
  const keyPrefix = (process.env.S3_KEY_PREFIX || "").trim() || undefined;

  if (!dryRun && (!bucket || !accessKeyId || !secretAccessKey)) {
    console.error(
      "Erro: defina S3_BUCKET, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY antes de sincronizar assets estáticos.",
    );
    process.exit(1);
  }

  const relativeFiles: string[] = [];
  for (const target of STATIC_TARGETS) {
    relativeFiles.push(...(await collectFiles(publicDir, target)));
  }

  console.log(
    `[storage:sync-static] Assets pesados encontrados: ${relativeFiles.length} | Prefixo destino: "${prefix || "(raiz)"}"${dryRun ? " (DRY-RUN)" : ""}`,
  );

  const s3Driver =
    bucket && accessKeyId && secretAccessKey
      ? new S3StorageDriver({
          endpoint,
          bucket,
          region,
          accessKeyId,
          secretAccessKey,
          forcePathStyle,
          keyPrefix,
        })
      : null;

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;

  for (const rel of relativeFiles) {
    const destKey = normalizeStorageKey(prefix ? `${prefix}/${rel}` : rel);
    const contentType = getContentTypeByKey(rel);

    try {
      if (s3Driver) {
        const existing = await s3Driver.headObject(destKey);
        if (existing) {
          skipped += 1;
          console.log(`  [skip] ${destKey} (já existe no S3, ${existing.size} bytes)`);
          continue;
        }
      }

      if (dryRun) {
        uploaded += 1;
        console.log(`  [dry-run] enviaria public/${rel} -> ${destKey} (${contentType})`);
        continue;
      }

      if (!s3Driver) {
        throw new Error("Driver S3 não inicializado");
      }

      const body = await readFile(path.resolve(publicDir, rel));
      await s3Driver.putObject({
        key: destKey,
        body,
        contentType,
        cacheControl: "public, max-age=31536000, immutable",
      });

      uploaded += 1;
      console.log(`  [ok] public/${rel} -> ${destKey} (${body.byteLength} bytes)`);
    } catch (error) {
      failed += 1;
      console.error(
        `  [erro] ${rel}:`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  console.log(
    `[storage:sync-static] Concluído — ${dryRun ? "simulados" : "enviados"}: ${uploaded}, ignorados: ${skipped}, falhas: ${failed}.`,
  );

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[storage:sync-static] Erro fatal:", err);
  process.exit(1);
});
