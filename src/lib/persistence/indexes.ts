// =============================================================================
// Libmork — Definição e Provisionamento Idempotente de Índices MongoDB
// =============================================================================

import type { Db, IndexDescription } from "mongodb";
import { MONGO_COLLECTIONS, type MongoCollectionName } from "./types";

export const MONGO_INDEX_DEFINITIONS: Readonly<Record<MongoCollectionName, IndexDescription[]>> = {
  [MONGO_COLLECTIONS.THEMES]: [
    { key: { themeId: 1 }, name: "idx_themes_theme_id_unique", unique: true },
    { key: { systemId: 1, target: 1 }, name: "idx_themes_system_target" },
    { key: { ownerId: 1 }, name: "idx_themes_owner" },
  ],
  [MONGO_COLLECTIONS.USER_PREFERENCES]: [
    { key: { userId: 1 }, name: "idx_user_preferences_user_unique", unique: true },
  ],
  [MONGO_COLLECTIONS.CHARACTER_SHEETS]: [
    { key: { ownerId: 1, systemId: 1 }, name: "idx_character_sheets_owner_system" },
    { key: { campaignId: 1, systemId: 1 }, name: "idx_character_sheets_campaign_system" },
    {
      key: { systemId: 1, "summary.name": "text" },
      name: "idx_character_sheets_system_name_text",
    },
  ],
  [MONGO_COLLECTIONS.COMPENDIUM_ENTRIES]: [
    {
      key: { systemId: 1, collectionType: 1, campaignId: 1 },
      name: "idx_compendium_system_collection_campaign",
    },
    {
      key: { systemId: 1, origin: 1, slug: 1 },
      name: "idx_compendium_system_origin_slug_unique",
      unique: true,
      partialFilterExpression: {
        origin: { $in: ["plugin_seed", "master_global"] },
      },
    },
    { key: { name: "text", tags: "text" }, name: "idx_compendium_name_tags_text" },
  ],
  [MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES]: [
    {
      key: { campaignId: 1, systemId: 1 },
      name: "idx_campaign_system_states_unique",
      unique: true,
    },
  ],
  [MONGO_COLLECTIONS.SESSION_LOGS]: [
    { key: { campaignId: 1, createdAt: -1 }, name: "idx_session_logs_campaign_created" },
    {
      key: { campaignId: 1, systemId: 1, action: 1 },
      name: "idx_session_logs_campaign_system_action",
    },
  ],
  [MONGO_COLLECTIONS.PLUGIN_MANIFESTS]: [
    {
      key: { pluginId: 1, version: 1 },
      name: "idx_plugin_manifests_plugin_version_unique",
      unique: true,
    },
  ],
};

/**
 * Garante de forma idempotente a criação de todos os índices das coleções
 * MongoDB utilizadas pela camada de plugins e persistência poliglota.
 */
export async function ensureMongoIndexes(db: Db): Promise<Record<MongoCollectionName, string[]>> {
  const created = {} as Record<MongoCollectionName, string[]>;

  for (const [collectionName, indexes] of Object.entries(MONGO_INDEX_DEFINITIONS) as Array<
    [MongoCollectionName, IndexDescription[]]
  >) {
    created[collectionName] = await db.collection(collectionName).createIndexes(indexes);
  }

  return created;
}
