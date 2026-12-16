import { describe, it, expect } from "vitest";
import { MONGO_INDEX_DEFINITIONS, ensureMongoIndexes } from "../indexes";
import { MONGO_COLLECTIONS } from "../types";
import { createMockDb } from "./mock-db";

describe("persistence/indexes — ensureMongoIndexes", () => {
  it("cria todos os índices especificados na Seção 2.2 para as 7 coleções", async () => {
    const { db, getMockCollection } = createMockDb();

    for (const [colName, defs] of Object.entries(MONGO_INDEX_DEFINITIONS)) {
      getMockCollection(colName).createIndexes.mockResolvedValueOnce(
        defs.map((d) => d.name ?? "idx"),
      );
    }

    const result = await ensureMongoIndexes(db);

    expect(Object.keys(result)).toEqual(Object.values(MONGO_COLLECTIONS));

    // themes: {themeId:1} unique, {systemId:1, target:1}, {ownerId:1}
    expect(getMockCollection(MONGO_COLLECTIONS.THEMES).createIndexes).toHaveBeenCalledWith([
      { key: { themeId: 1 }, name: "idx_themes_theme_id_unique", unique: true },
      { key: { systemId: 1, target: 1 }, name: "idx_themes_system_target" },
      { key: { ownerId: 1 }, name: "idx_themes_owner" },
    ]);

    // user_preferences: {userId:1} unique
    expect(
      getMockCollection(MONGO_COLLECTIONS.USER_PREFERENCES).createIndexes,
    ).toHaveBeenCalledWith([
      { key: { userId: 1 }, name: "idx_user_preferences_user_unique", unique: true },
    ]);

    // character_sheets: {ownerId:1, systemId:1}, {campaignId:1, systemId:1}, {systemId:1, "summary.name":"text"}
    expect(
      getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS).createIndexes,
    ).toHaveBeenCalledWith([
      { key: { ownerId: 1, systemId: 1 }, name: "idx_character_sheets_owner_system" },
      { key: { campaignId: 1, systemId: 1 }, name: "idx_character_sheets_campaign_system" },
      {
        key: { systemId: 1, "summary.name": "text" },
        name: "idx_character_sheets_system_name_text",
      },
    ]);

    // compendium_entries: unique parcial para plugin_seed / master_global e text em name/tags
    expect(
      getMockCollection(MONGO_COLLECTIONS.COMPENDIUM_ENTRIES).createIndexes,
    ).toHaveBeenCalledWith([
      {
        key: { systemId: 1, collectionType: 1, campaignId: 1 },
        name: "idx_compendium_system_collection_campaign",
      },
      {
        key: { systemId: 1, origin: 1, slug: 1 },
        name: "idx_compendium_system_origin_slug_unique",
        unique: true,
        partialFilterExpression: { origin: { $in: ["plugin_seed", "master_global"] } },
      },
      { key: { name: "text", tags: "text" }, name: "idx_compendium_name_tags_text" },
    ]);

    // campaign_system_states: {campaignId:1, systemId:1} unique
    expect(
      getMockCollection(MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES).createIndexes,
    ).toHaveBeenCalledWith([
      {
        key: { campaignId: 1, systemId: 1 },
        name: "idx_campaign_system_states_unique",
        unique: true,
      },
    ]);

    // session_logs: {campaignId:1, createdAt:-1}, {campaignId:1, systemId:1, action:1}
    expect(getMockCollection(MONGO_COLLECTIONS.SESSION_LOGS).createIndexes).toHaveBeenCalledWith([
      { key: { campaignId: 1, createdAt: -1 }, name: "idx_session_logs_campaign_created" },
      {
        key: { campaignId: 1, systemId: 1, action: 1 },
        name: "idx_session_logs_campaign_system_action",
      },
    ]);

    // plugin_manifests: {pluginId:1, version:1} unique
    expect(
      getMockCollection(MONGO_COLLECTIONS.PLUGIN_MANIFESTS).createIndexes,
    ).toHaveBeenCalledWith([
      {
        key: { pluginId: 1, version: 1 },
        name: "idx_plugin_manifests_plugin_version_unique",
        unique: true,
      },
    ]);

    expect(result[MONGO_COLLECTIONS.THEMES]).toHaveLength(3);
  });

  it("é idempotente quando invocado múltiplas vezes sobre o mesmo Db", async () => {
    const { db, getMockCollection } = createMockDb();

    await ensureMongoIndexes(db);
    await ensureMongoIndexes(db);

    for (const collectionName of Object.values(MONGO_COLLECTIONS)) {
      expect(getMockCollection(collectionName).createIndexes).toHaveBeenCalledTimes(2);
    }
  });
});
