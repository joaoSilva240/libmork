import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CrossDbCleanupService } from "../cleanup-service";
import { MONGO_COLLECTIONS } from "../types";
import { createMockDb } from "./mock-db";

const CAMPAIGN_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "11111111-1111-4111-8111-111111111111";

describe("persistence/cleanup-service — CrossDbCleanupService", () => {
  const originalMongoUri = process.env.MONGODB_URI;

  beforeEach(() => {
    delete process.env.MONGODB_URI;
  });

  afterEach(() => {
    if (originalMongoUri !== undefined) {
      process.env.MONGODB_URI = originalMongoUri;
    } else {
      delete process.env.MONGODB_URI;
    }
  });

  it("ignora limpeza sem falhar (skipped: true) quando MONGODB_URI não está definido", async () => {
    const service = new CrossDbCleanupService();

    const campaignRes = await service.deleteCampaignMongoData(CAMPAIGN_ID);
    expect(campaignRes).toEqual({
      campaignId: CAMPAIGN_ID,
      skipped: true,
      campaignSystemStatesDeleted: 0,
      sessionLogsDeleted: 0,
      compendiumEntriesDeleted: 0,
      characterSheetsDetached: 0,
      characterSheetsDeleted: 0,
      userPreferencesUpdated: 0,
    });

    const userRes = await service.deleteUserMongoData(USER_ID);
    expect(userRes).toEqual({
      userId: USER_ID,
      skipped: true,
      userPreferencesDeleted: 0,
      userThemesDeleted: 0,
      characterSheetsDeleted: 0,
      compendiumEntriesDeleted: 0,
      sessionLogsAnonymized: 0,
    });
  });

  it("rejeita UUIDs inválidos antes de acessar o banco", async () => {
    const { db } = createMockDb();
    const service = new CrossDbCleanupService(db);

    await expect(service.deleteCampaignMongoData("invalid-id")).rejects.toThrow();
    await expect(service.deleteUserMongoData("invalid-id")).rejects.toThrow();
  });

  it("deleteCampaignMongoData remove estados/logs/compêndios da campanha e desvincula fichas por padrão", async () => {
    const { db, getMockCollection } = createMockDb();
    getMockCollection(MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 1,
    });
    getMockCollection(MONGO_COLLECTIONS.SESSION_LOGS).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 14,
    });
    getMockCollection(MONGO_COLLECTIONS.COMPENDIUM_ENTRIES).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 4,
    });
    getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS).updateMany.mockResolvedValueOnce({
      acknowledged: true,
      matchedCount: 3,
      modifiedCount: 3,
    });
    getMockCollection(MONGO_COLLECTIONS.USER_PREFERENCES).updateMany.mockResolvedValueOnce({
      acknowledged: true,
      matchedCount: 2,
      modifiedCount: 2,
    });

    const service = new CrossDbCleanupService(db);
    const result = await service.deleteCampaignMongoData(CAMPAIGN_ID);

    expect(result).toEqual({
      campaignId: CAMPAIGN_ID,
      skipped: false,
      campaignSystemStatesDeleted: 1,
      sessionLogsDeleted: 14,
      compendiumEntriesDeleted: 4,
      characterSheetsDetached: 3,
      characterSheetsDeleted: 0,
      userPreferencesUpdated: 2,
    });

    expect(getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS).updateMany).toHaveBeenCalledWith(
      { campaignId: CAMPAIGN_ID },
      { $set: { campaignId: null, updatedAt: expect.any(Date) } },
    );
    expect(getMockCollection(MONGO_COLLECTIONS.USER_PREFERENCES).updateMany).toHaveBeenCalledWith(
      { [`shieldConfigByCampaign.${CAMPAIGN_ID}`]: { $exists: true } },
      {
        $unset: { [`shieldConfigByCampaign.${CAMPAIGN_ID}`]: "" },
        $set: { updatedAt: expect.any(Date) },
      },
    );
  });

  it("deleteCampaignMongoData apaga fichas da campanha quando deleteCharacterSheets=true", async () => {
    const { db, getMockCollection } = createMockDb();
    getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 5,
    });

    const service = new CrossDbCleanupService(db);
    const result = await service.deleteCampaignMongoData(CAMPAIGN_ID, {
      deleteCharacterSheets: true,
    });

    expect(result.characterSheetsDeleted).toBe(5);
    expect(result.characterSheetsDetached).toBe(0);
    expect(getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS).deleteMany).toHaveBeenCalledWith({
      campaignId: CAMPAIGN_ID,
    });
  });

  it("deleteUserMongoData limpa preferências, temas de usuário, fichas, compêndios e anonimiza logs", async () => {
    const { db, getMockCollection } = createMockDb();
    getMockCollection(MONGO_COLLECTIONS.USER_PREFERENCES).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 1,
    });
    getMockCollection(MONGO_COLLECTIONS.THEMES).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 2,
    });
    getMockCollection(MONGO_COLLECTIONS.CHARACTER_SHEETS).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 4,
    });
    getMockCollection(MONGO_COLLECTIONS.COMPENDIUM_ENTRIES).deleteMany.mockResolvedValueOnce({
      acknowledged: true,
      deletedCount: 6,
    });
    getMockCollection(MONGO_COLLECTIONS.SESSION_LOGS).updateMany.mockResolvedValueOnce({
      acknowledged: true,
      matchedCount: 9,
      modifiedCount: 9,
    });

    const service = new CrossDbCleanupService(db);
    const result = await service.deleteUserMongoData(USER_ID);

    expect(result).toEqual({
      userId: USER_ID,
      skipped: false,
      userPreferencesDeleted: 1,
      userThemesDeleted: 2,
      characterSheetsDeleted: 4,
      compendiumEntriesDeleted: 6,
      sessionLogsAnonymized: 9,
    });

    expect(getMockCollection(MONGO_COLLECTIONS.THEMES).deleteMany).toHaveBeenCalledWith({
      ownerId: USER_ID,
      origin: "user",
    });
    expect(getMockCollection(MONGO_COLLECTIONS.SESSION_LOGS).updateMany).toHaveBeenCalledWith(
      { createdById: USER_ID },
      { $set: { createdById: null } },
    );
  });
});
