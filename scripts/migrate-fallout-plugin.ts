import { db } from "@/lib/db";
import { getMongoDb } from "@/lib/db/mongo";
import { falloutCharacters, falloutCampaignStates } from "@/lib/db/schema";
import { migrateFalloutRows, type LegacyFalloutCampaignRow, type LegacyFalloutCharacterRow } from "@/lib/migrations/fallout-plugin";
import { MONGO_COLLECTIONS } from "@/lib/persistence/types";
import type { Document } from "mongodb";

async function main() {
  const [characters, campaigns, mongo] = await Promise.all([
    db.select().from(falloutCharacters), db.select().from(falloutCampaignStates), getMongoDb(),
  ]);
  const result = await migrateFalloutRows(characters as unknown as LegacyFalloutCharacterRow[], campaigns as LegacyFalloutCampaignRow[], mongo.collection<Document & { _id: string }>(MONGO_COLLECTIONS.CHARACTER_SHEETS), mongo.collection<Document & { _id: string }>(MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES));
  console.log(JSON.stringify({ ...result, sourceRowsRetained: true }, null, 2));
}

main().catch((error: unknown) => { console.error("Falha ao migrar dados Fallout para as coleções de plugin:", error); process.exitCode = 1; });
