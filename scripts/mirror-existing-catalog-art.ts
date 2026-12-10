// =============================================================================
// Libmork — CLI: Espelhar Artes Hotlinked Existentes de Catálogos para Storage
// =============================================================================
// Uso:
//   npm run storage:mirror-catalog -- --dry-run --limit=20
//   npm run storage:mirror-catalog
// =============================================================================

import "dotenv/config";
import { config as loadDotenv } from "dotenv";
import path from "path";
import { eq, like, or } from "drizzle-orm";
import { db } from "../src/lib/db";
import { items, npcs, spells } from "../src/lib/db/schema";
import { mirrorExternalImage, type MirrorFolder } from "../src/lib/storage/mirror";

loadDotenv({ path: path.resolve(process.cwd(), ".env.local"), override: false });

const CONCURRENCY = 5;

function parseArgs() {
  const args = process.argv.slice(2);
  let dryRun = false;
  let limit: number | null = null;

  for (const arg of args) {
    if (arg === "--dry-run") dryRun = true;
    if (arg.startsWith("--limit=")) {
      const parsed = Number.parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) limit = parsed;
    }
  }
  return { dryRun, limit };
}

interface MirrorCandidate {
  id: string;
  name: string;
  imageUrl: string;
  folder: MirrorFolder;
}

async function main() {
  const { dryRun, limit } = parseArgs();

  const urlFilter = (col: typeof npcs.imageUrl | typeof items.imageUrl | typeof spells.imageUrl) =>
    or(
      like(col, "https://raw.githubusercontent.com/%"),
      like(col, "https://www.dnd5eapi.co/%"),
      like(col, "https://dnd5eapi.co/%"),
    );

  const [npcRows, itemRows, spellRows] = await Promise.all([
    db
      .select({ id: npcs.id, name: npcs.name, imageUrl: npcs.imageUrl })
      .from(npcs)
      .where(urlFilter(npcs.imageUrl)),
    db
      .select({ id: items.id, name: items.name, imageUrl: items.imageUrl })
      .from(items)
      .where(urlFilter(items.imageUrl)),
    db
      .select({ id: spells.id, name: spells.name, imageUrl: spells.imageUrl })
      .from(spells)
      .where(urlFilter(spells.imageUrl)),
  ]);

  let candidates: MirrorCandidate[] = [
    ...npcRows
      .filter((r): r is { id: string; name: string; imageUrl: string } => Boolean(r.imageUrl))
      .map((r) => ({ ...r, folder: "npcs" as const })),
    ...itemRows
      .filter((r): r is { id: string; name: string; imageUrl: string } => Boolean(r.imageUrl))
      .map((r) => ({ ...r, folder: "items" as const })),
    ...spellRows
      .filter((r): r is { id: string; name: string; imageUrl: string } => Boolean(r.imageUrl))
      .map((r) => ({ ...r, folder: "spells" as const })),
  ];

  if (limit !== null) {
    candidates = candidates.slice(0, limit);
  }

  console.log(
    `[storage:mirror-catalog] Encontrados ${candidates.length} registros hotlinked${dryRun ? " (DRY-RUN)" : ""}.`,
  );

  let mirrored = 0;
  let unchanged = 0;

  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    const batch = candidates.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (entry) => {
        if (dryRun) {
          mirrored += 1;
          console.log(`  [dry-run] (${entry.folder}) ${entry.name}: ${entry.imageUrl}`);
          return;
        }

        const newUrl = await mirrorExternalImage(entry.imageUrl, entry.folder, { force: true });
        if (!newUrl || newUrl === entry.imageUrl) {
          unchanged += 1;
          console.log(`  [mantido] (${entry.folder}) ${entry.name}`);
          return;
        }

        if (entry.folder === "npcs") {
          await db.update(npcs).set({ imageUrl: newUrl }).where(eq(npcs.id, entry.id));
        } else if (entry.folder === "items") {
          await db.update(items).set({ imageUrl: newUrl }).where(eq(items.id, entry.id));
        } else {
          await db.update(spells).set({ imageUrl: newUrl }).where(eq(spells.id, entry.id));
        }

        mirrored += 1;
        console.log(`  [espelhado] (${entry.folder}) ${entry.name} -> ${newUrl}`);
      }),
    );
  }

  console.log(
    `[storage:mirror-catalog] Concluído — ${dryRun ? "simulados" : "espelhados"}: ${mirrored}, mantidos: ${unchanged}.`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("[storage:mirror-catalog] Erro fatal:", err);
  process.exit(1);
});
