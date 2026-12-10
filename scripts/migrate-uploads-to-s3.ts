// =============================================================================
// Libmork — CLI: Migração de Uploads Locais (UPLOAD_DIR) para Hugging Face S3
// =============================================================================
// Uso:
//   npm run storage:migrate-to-s3 -- --dry-run
//   npm run storage:migrate-to-s3
// =============================================================================

import "dotenv/config";
import { config as loadDotenv } from "dotenv";
import { readFile } from "fs/promises";
import path from "path";
import { LocalStorageDriver } from "../src/lib/storage/local-driver";
import { S3StorageDriver } from "../src/lib/storage/s3-driver";
import { getUploadsDir, isPrivateStorageKey } from "../src/lib/storage/utils";

// Carrega também .env.local quando existir (sem sobrescrever envs já definidas)
loadDotenv({ path: path.resolve(process.cwd(), ".env.local"), override: false });

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");

  const bucket = (process.env.S3_BUCKET || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  const endpoint = (process.env.S3_ENDPOINT || "").trim() || undefined;
  const region = (process.env.S3_REGION || "us-east-1").trim() || "us-east-1";
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE || "false").trim().toLowerCase() === "true";
  const keyPrefix = (process.env.S3_KEY_PREFIX || "").trim() || undefined;

  if (!dryRun && (!bucket || !accessKeyId || !secretAccessKey)) {
    console.error(
      "Erro: defina S3_BUCKET, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY antes de executar a migração.",
    );
    process.exit(1);
  }

  const uploadsDir = getUploadsDir();
  const localDriver = new LocalStorageDriver();
  const objects = await localDriver.listObjects("");

  console.log(
    `[storage:migrate-to-s3] Diretório local: ${uploadsDir} | Arquivos encontrados: ${objects.length}${dryRun ? " (DRY-RUN)" : ""}`,
  );

  if (objects.length === 0) {
    console.log("[storage:migrate-to-s3] Nenhum arquivo local para migrar.");
    return;
  }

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

  for (const obj of objects) {
    try {
      if (s3Driver) {
        const existing = await s3Driver.headObject(obj.key);
        if (existing) {
          skipped += 1;
          console.log(`  [skip] ${obj.key} (já existe no S3, ${existing.size} bytes)`);
          continue;
        }
      }

      if (dryRun) {
        uploaded += 1;
        console.log(`  [dry-run] enviaria ${obj.key} (${obj.size} bytes, ${obj.contentType})`);
        continue;
      }

      if (!s3Driver) {
        throw new Error("Driver S3 não inicializado");
      }

      const fullPath = path.resolve(uploadsDir, ...obj.key.split("/"));
      const body = await readFile(fullPath);
      const cacheControl = isPrivateStorageKey(obj.key)
        ? "private, no-store"
        : "public, max-age=31536000, immutable";

      await s3Driver.putObject({
        key: obj.key,
        body,
        contentType: obj.contentType,
        cacheControl,
      });

      uploaded += 1;
      console.log(`  [ok] ${obj.key} (${obj.size} bytes)`);
    } catch (error) {
      failed += 1;
      console.error(
        `  [erro] ${obj.key}:`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  console.log(
    `[storage:migrate-to-s3] Concluído — ${dryRun ? "simulados" : "enviados"}: ${uploaded}, ignorados: ${skipped}, falhas: ${failed}.`,
  );

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[storage:migrate-to-s3] Erro fatal:", err);
  process.exit(1);
});
