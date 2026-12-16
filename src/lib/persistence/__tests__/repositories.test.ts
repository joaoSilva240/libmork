import { describe, it, expect, vi } from "vitest";
import {
  CampaignSystemStateRepo,
  CharacterSheetRepo,
  CompendiumRepo,
  MONGO_COLLECTIONS,
  PluginManifestRepo,
  SessionLogRepo,
  ThemeRepo,
  UserPreferencesRepo,
  createPersistenceContainer,
} from "../index";
import { createMockDb } from "./mock-db";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN_ID = "22222222-2222-4222-8222-222222222222";
const ENTITY_ID = "33333333-3333-4333-8333-333333333333";

const sampleColors = {
  dominant: {
    pure: "#000000",
    deep: "#09090b",
    dark: "#121217",
    container: "#1a1a24",
    border: "#272730",
  },
  secondary: {
    pure: "#ffffff",
    offwhite: "#f4f4f7",
    muted: "#d1d1db",
    border: "#3f3f4e",
    card: "#16161f",
  },
  accent: {
    primary: "#16a34a",
    vibrant: "#22c55e",
    hover: "#4ade80",
    dark: "#15803d",
    glow: "rgba(34, 197, 94, 0.25)",
  },
};

describe("persistence/repositories — CRUD com Db injetável", () => {
  it("ThemeRepo: upsert, findByThemeId, list com alvo 'both', e delete", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.THEMES);
    const repo = new ThemeRepo(db);

    const now = new Date();
    const upsertedDoc = {
      _id: ENTITY_ID,
      themeId: "plugin:fallout_2d20:pipboy",
      name: "Pip-Boy Green",
      systemId: "fallout_2d20",
      target: "sheet" as const,
      mode: "dark" as const,
      colors: sampleColors,
      fonts: { heading: "Overseer", body: "Sans" },
      scopeClass: "theme-pipboy",
      origin: "plugin" as const,
      ownerId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    col.findOneAndUpdate.mockResolvedValueOnce(upsertedDoc);

    const saved = await repo.upsert({
      themeId: "plugin:fallout_2d20:pipboy",
      name: "Pip-Boy Green",
      systemId: "fallout_2d20",
      target: "sheet",
      mode: "dark",
      colors: sampleColors,
      fonts: { heading: "Overseer", body: "Sans" },
      scopeClass: "theme-pipboy",
      origin: "plugin",
    });

    expect(saved.themeId).toBe("plugin:fallout_2d20:pipboy");
    expect(col.findOneAndUpdate).toHaveBeenCalledWith(
      { themeId: "plugin:fallout_2d20:pipboy" },
      expect.objectContaining({
        $set: expect.objectContaining({ themeId: "plugin:fallout_2d20:pipboy", target: "sheet" }),
        $setOnInsert: expect.objectContaining({
          _id: expect.any(String),
          createdAt: expect.any(Date),
        }),
      }),
      { upsert: true, returnDocument: "after" },
    );

    col.findOne.mockResolvedValueOnce(upsertedDoc);
    expect(await repo.findByThemeId("plugin:fallout_2d20:pipboy")).toEqual(upsertedDoc);

    col._cursor.toArray.mockResolvedValueOnce([upsertedDoc]);
    const list = await repo.list({ systemId: "fallout_2d20", target: "sheet" });
    expect(list).toEqual([upsertedDoc]);
    expect(col.find).toHaveBeenCalledWith({
      systemId: "fallout_2d20",
      target: { $in: ["sheet", "both"] },
    });

    col.deleteOne.mockResolvedValueOnce({ acknowledged: true, deletedCount: 1 });
    expect(await repo.deleteByThemeId("plugin:fallout_2d20:pipboy")).toBe(true);

    col.deleteMany.mockResolvedValueOnce({ acknowledged: true, deletedCount: 2 });
    expect(await repo.deleteBySystemId("fallout_2d20")).toBe(2);
  });

  it("UserPreferencesRepo: upsert parcial sem conflitar $set/$setOnInsert e setCampaignShieldConfig", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.USER_PREFERENCES);
    const repo = new UserPreferencesRepo(db);

    const now = new Date();
    const expectedDoc = {
      _id: ENTITY_ID,
      userId: USER_ID,
      themeId: "crimson-dark",
      sheetThemeId: null,
      shieldThemeId: null,
      shieldConfigByCampaign: {},
      customOverrides: {},
      createdAt: now,
      updatedAt: now,
    };
    col.findOneAndUpdate.mockResolvedValueOnce(expectedDoc);

    const res = await repo.upsert(USER_ID, { themeId: "crimson-dark" });
    expect(res.themeId).toBe("crimson-dark");

    const [, updateArg] = col.findOneAndUpdate.mock.calls[0] as [
      unknown,
      { $set: Record<string, unknown>; $setOnInsert: Record<string, unknown> },
    ];
    expect(updateArg.$set.themeId).toBe("crimson-dark");
    expect("themeId" in updateArg.$setOnInsert).toBe(false);
    expect(updateArg.$setOnInsert.shieldConfigByCampaign).toEqual({});

    col.findOneAndUpdate.mockResolvedValueOnce({
      ...expectedDoc,
      shieldConfigByCampaign: { [CAMPAIGN_ID]: { tab: "combat" } },
    });

    const updatedShield = await repo.setCampaignShieldConfig(USER_ID, CAMPAIGN_ID, {
      tab: "combat",
    });
    expect(updatedShield.shieldConfigByCampaign[CAMPAIGN_ID]).toEqual({ tab: "combat" });
    expect(col.findOneAndUpdate).toHaveBeenLastCalledWith(
      { userId: USER_ID },
      expect.objectContaining({
        $set: expect.objectContaining({
          [`shieldConfigByCampaign.${CAMPAIGN_ID}`]: { tab: "combat" },
        }),
      }),
      { upsert: true, returnDocument: "after" },
    );

    col.deleteOne.mockResolvedValueOnce({ acknowledged: true, deletedCount: 1 });
    expect(await repo.deleteByUserId(USER_ID)).toBe(true);
  });

  it("CharacterSheetRepo: create, list, searchByName, patchDataFields seguro e clearCampaignId", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS);
    const repo = new CharacterSheetRepo(db);

    const created = await repo.create({
      _id: ENTITY_ID,
      systemId: "pf2e",
      ownerId: USER_ID,
      campaignId: CAMPAIGN_ID,
      summary: { name: "Valeros", level: 2 },
      data: { ancestry: "Human", hp: { current: 28, max: 28 } },
    });

    expect(created._id).toBe(ENTITY_ID);
    expect(created.schemaVersion).toBe(1);
    expect(col.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: ENTITY_ID, systemId: "pf2e", ownerId: USER_ID }),
    );

    col._cursor.toArray.mockResolvedValueOnce([created]);
    expect(await repo.listByOwner(USER_ID, "pf2e")).toEqual([created]);
    expect(col.find).toHaveBeenCalledWith({ ownerId: USER_ID, systemId: "pf2e" });

    // Query vazia não bate no banco
    expect(await repo.searchByName("pf2e", "   ")).toEqual([]);

    col._cursor.toArray.mockResolvedValueOnce([created]);
    expect(await repo.searchByName("pf2e", "Valeros", 10)).toEqual([created]);
    expect(col.find).toHaveBeenLastCalledWith({
      systemId: "pf2e",
      $text: { $search: "Valeros" },
    });

    col.findOneAndUpdate.mockResolvedValueOnce({
      ...created,
      data: { ancestry: "Human", hp: { current: 15, max: 28 } },
    });
    const patched = await repo.patchDataFields(ENTITY_ID, { "hp.current": 15 });
    expect(patched?.data).toEqual({ ancestry: "Human", hp: { current: 15, max: 28 } });
    expect(col.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: ENTITY_ID },
      {
        $set: expect.objectContaining({
          "data.hp.current": 15,
          updatedAt: expect.any(Date),
        }),
      },
      { returnDocument: "after" },
    );

    await expect(repo.patchDataFields(ENTITY_ID, { "$set.hack": 1 })).rejects.toThrow();

    col.updateMany.mockResolvedValueOnce({ acknowledged: true, matchedCount: 1, modifiedCount: 1 });
    expect(await repo.clearCampaignId(CAMPAIGN_ID)).toBe(1);
  });

  it("CompendiumRepo: create, upsertSeed, list com filtros/tags/busca e deletePluginSeeds", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.COMPENDIUM_ENTRIES);
    const repo = new CompendiumRepo(db);

    const entry = await repo.create({
      _id: ENTITY_ID,
      systemId: "fallout_2d20",
      collectionType: "weapons",
      origin: "master_global",
      slug: "10mm-pistol",
      name: "10mm Pistol",
      tags: ["small-guns", "ballistic"],
      data: { damage: 4, fireRate: 2 },
    });
    expect(entry.slug).toBe("10mm-pistol");

    col.findOneAndUpdate.mockResolvedValueOnce(entry);
    const seeded = await repo.upsertSeed({
      systemId: "fallout_2d20",
      collectionType: "weapons",
      origin: "plugin_seed",
      slug: "10mm-pistol",
      name: "10mm Pistol",
      tags: ["small-guns"],
      data: { damage: 4 },
    });
    expect(seeded.name).toBe("10mm Pistol");

    col._cursor.toArray.mockResolvedValueOnce([entry]);
    const results = await repo.list({
      systemId: "fallout_2d20",
      collectionType: "weapons",
      tags: ["small-guns"],
      search: "Pistol",
      limit: 20,
      skip: 5,
    });
    expect(results).toEqual([entry]);
    expect(col.find).toHaveBeenLastCalledWith({
      systemId: "fallout_2d20",
      collectionType: "weapons",
      tags: { $all: ["small-guns"] },
      $text: { $search: "Pistol" },
    });
    expect(col._cursor.skip).toHaveBeenCalledWith(5);
    expect(col._cursor.limit).toHaveBeenCalledWith(20);

    col.deleteMany.mockResolvedValueOnce({ acknowledged: true, deletedCount: 12 });
    expect(await repo.deletePluginSeeds("fallout_2d20")).toBe(12);
    expect(col.deleteMany).toHaveBeenLastCalledWith({
      systemId: "fallout_2d20",
      origin: "plugin_seed",
    });
  });

  it("CampaignSystemStateRepo: upsert e patchStateFields", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES);
    const repo = new CampaignSystemStateRepo(db);

    const now = new Date();
    const stateDoc = {
      _id: ENTITY_ID,
      campaignId: CAMPAIGN_ID,
      systemId: "fallout_2d20",
      schemaVersion: 1,
      state: { partyAP: 4, overseerAP: 2 },
      createdAt: now,
      updatedAt: now,
    };

    col.findOneAndUpdate.mockResolvedValueOnce(stateDoc);
    const saved = await repo.upsert({
      campaignId: CAMPAIGN_ID,
      systemId: "fallout_2d20",
      state: { partyAP: 4, overseerAP: 2 },
    });
    expect(saved.state).toEqual({ partyAP: 4, overseerAP: 2 });

    col.findOneAndUpdate.mockResolvedValueOnce({
      ...stateDoc,
      state: { partyAP: 5, overseerAP: 2 },
    });
    const patched = await repo.patchStateFields(CAMPAIGN_ID, "fallout_2d20", { partyAP: 5 });
    expect(patched?.state).toEqual({ partyAP: 5, overseerAP: 2 });
    expect(col.findOneAndUpdate).toHaveBeenLastCalledWith(
      { campaignId: CAMPAIGN_ID, systemId: "fallout_2d20" },
      {
        $set: expect.objectContaining({
          "state.partyAP": 5,
          updatedAt: expect.any(Date),
        }),
      },
      { returnDocument: "after" },
    );
  });

  it("SessionLogRepo: append, listByCampaign com ordenação/limite e clearCreatorByUserId", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.SESSION_LOGS);
    const repo = new SessionLogRepo(db);

    const log = await repo.append({
      _id: ENTITY_ID,
      campaignId: CAMPAIGN_ID,
      systemId: "pf2e",
      actorType: "character",
      actorId: ENTITY_ID,
      actorName: "Valeros",
      action: "STRIKE",
      payload: { degreeOfSuccess: "critical_success", damage: 22 },
      createdById: USER_ID,
    });

    expect(log._id).toBe(ENTITY_ID);
    expect(col.insertOne).toHaveBeenCalledWith(expect.objectContaining({ action: "STRIKE" }));

    const beforeDate = new Date("2026-12-01T00:00:00Z");
    col._cursor.toArray.mockResolvedValueOnce([log]);
    const list = await repo.listByCampaign(CAMPAIGN_ID, {
      systemId: "pf2e",
      action: "STRIKE",
      before: beforeDate,
      limit: 500, // clamp para 200
    });
    expect(list).toEqual([log]);
    expect(col.find).toHaveBeenCalledWith({
      campaignId: CAMPAIGN_ID,
      systemId: "pf2e",
      action: "STRIKE",
      createdAt: { $lt: beforeDate },
    });
    expect(col._cursor.sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(col._cursor.limit).toHaveBeenCalledWith(200);

    col.updateMany.mockResolvedValueOnce({ acknowledged: true, matchedCount: 3, modifiedCount: 3 });
    expect(await repo.clearCreatorByUserId(USER_ID)).toBe(3);
  });

  it("PluginManifestRepo: upsert, findLatestByPluginId e delete", async () => {
    const { db, getMockCollection } = createMockDb();
    const col = getMockCollection(MONGO_COLLECTIONS.PLUGIN_MANIFESTS);
    const repo = new PluginManifestRepo(db);

    const now = new Date();
    const manifestDoc = {
      _id: "missing_zero@1.0.0",
      pluginId: "missing_zero",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      name: "MISSING — Edição ZERO",
      categories: ["horror"],
      permissions: [],
      compendiums: [],
      documents: [],
      themes: ["plugin:missing_zero:ruled-paper"],
      rawManifest: { id: "missing_zero" },
      installedAt: now,
      updatedAt: now,
    };

    col.findOneAndUpdate.mockResolvedValueOnce(manifestDoc);
    const saved = await repo.upsert({
      pluginId: "missing_zero",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      name: "MISSING — Edição ZERO",
      categories: ["horror"],
      themes: ["plugin:missing_zero:ruled-paper"],
      rawManifest: { id: "missing_zero" },
    });
    expect(saved._id).toBe("missing_zero@1.0.0");

    col._cursor.toArray.mockResolvedValueOnce([manifestDoc]);
    expect(await repo.findLatestByPluginId("missing_zero")).toEqual(manifestDoc);

    col.deleteOne.mockResolvedValueOnce({ acknowledged: true, deletedCount: 1 });
    expect(await repo.deleteByPluginAndVersion("missing_zero", "1.0.0")).toBe(true);
  });

  it("createPersistenceContainer instancia todos os repositórios e cleanup compartilhando o Db", () => {
    const { db } = createMockDb();
    const container = createPersistenceContainer(db);

    expect(container.themes).toBeInstanceOf(ThemeRepo);
    expect(container.userPreferences).toBeInstanceOf(UserPreferencesRepo);
    expect(container.characterSheets).toBeInstanceOf(CharacterSheetRepo);
    expect(container.compendium).toBeInstanceOf(CompendiumRepo);
    expect(container.campaignSystemStates).toBeInstanceOf(CampaignSystemStateRepo);
    expect(container.sessionLogs).toBeInstanceOf(SessionLogRepo);
    expect(container.pluginManifests).toBeInstanceOf(PluginManifestRepo);
    expect(vi.isMockFunction(db.collection)).toBe(true);
  });
});
