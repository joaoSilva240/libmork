import { isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { getMongoDb, isMongoConfigured } from "@/lib/db/mongo";
import { CompendiumRepo } from "@/lib/persistence";

const sources = [
  ["skills", schema.skills], ["spells", schema.spells], ["items", schema.items], ["conditions", schema.conditions], ["attacks", schema.attacks],
  ["classes", schema.rpgClasses], ["races", schema.rpgRaces], ["ability-templates", schema.abilityTemplates], ["class-skill-trees", schema.classSkillTrees], ["npcs", schema.npcs],
] as const;
export async function migrateLibraryToCompendium(options: { dryRun?: boolean } = {}) {
  if (!isMongoConfigured() && !options.dryRun) throw new Error("MONGODB_URI não definida");
  const repo = new CompendiumRepo(options.dryRun ? undefined : await getMongoDb());
  const benefits = await db.select().from(schema.classLevelBenefits);
  const treeNodes = await db.select().from(schema.skillTreeNodes);
  const treeEdges = await db.select().from(schema.skillTreeEdges);
  const report: Record<string, number> = {};
  for (const [collectionType, table] of sources) {
    const rows = collectionType === "npcs"
      ? await db.select().from(schema.npcs).where(isNull(schema.npcs.worldId))
      : await db.select().from(table as never);
    report[collectionType] = rows.length;
    if (options.dryRun) continue;
    for (const row of rows as Array<Record<string, unknown>>) {
      const id = String(row.id);
      const name = String(row.name ?? row.title ?? collectionType);
      const slug = String(row.slug ?? name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).slice(0, 160) || id;
      const campaignId = typeof row.campaignId === "string" ? row.campaignId : null;
      const systemId = String(row.ruleSystem ?? row.sourceSystem ?? "libmork").toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 64);
      const relations = collectionType === "classes"
        ? { levelBenefits: benefits.filter((item) => item.classId === row.id) }
        : collectionType === "class-skill-trees"
          ? { nodes: treeNodes.filter((item) => item.treeId === row.id), edges: treeEdges.filter((item) => item.treeId === row.id) }
          : {};
      await repo.upsertSeed({ _id: id, systemId, collectionType, origin: campaignId ? "campaign_local" : "master_global", campaignId, ownerId: null, slug, name, tags: Array.isArray(row.tags) ? row.tags.filter((x): x is string => typeof x === "string") : [], imageUrl: typeof row.imageUrl === "string" ? row.imageUrl : null, data: { ...row, ...relations }, translation: null });
    }
  }
  return report;
}
if (process.argv[1]?.includes("migrate-library-to-mongodb-compendium")) {
  migrateLibraryToCompendium({ dryRun: process.argv.includes("--dry-run") }).then((result) => console.info(JSON.stringify(result, null, 2))).catch((error) => { console.error(error); process.exitCode = 1; });
}
