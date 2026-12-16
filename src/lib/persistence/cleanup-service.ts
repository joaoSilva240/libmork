// =============================================================================
// Libmork — Serviço de Limpeza Coordenada Cross-Database (PG -> MongoDB)
// =============================================================================

import type { Db, UpdateFilter } from "mongodb";
import { z } from "zod";
import { isMongoConfigured } from "@/lib/db/mongo";
import { resolveMongoDb } from "./base";
import {
  MONGO_COLLECTIONS,
  type CampaignSystemStateDocument,
  type CharacterSheetDocument,
  type CompendiumEntryDocument,
  type SessionLogDocument,
  type ThemeDocument,
  type UserPreferencesDocument,
} from "./types";

export interface CampaignCleanupOptions {
  deleteCharacterSheets?: boolean;
}

export interface CampaignCleanupResult {
  campaignId: string;
  skipped: boolean;
  campaignSystemStatesDeleted: number;
  sessionLogsDeleted: number;
  compendiumEntriesDeleted: number;
  characterSheetsDetached: number;
  characterSheetsDeleted: number;
  userPreferencesUpdated: number;
}

export interface UserCleanupResult {
  userId: string;
  skipped: boolean;
  userPreferencesDeleted: number;
  userThemesDeleted: number;
  characterSheetsDeleted: number;
  compendiumEntriesDeleted: number;
  sessionLogsAnonymized: number;
}

export interface ICrossDbCleanupService {
  deleteCampaignMongoData(
    campaignId: string,
    options?: CampaignCleanupOptions,
  ): Promise<CampaignCleanupResult>;
  deleteUserMongoData(userId: string): Promise<UserCleanupResult>;
}

/**
 * Executa a limpeza coordenada e idempotente de documentos no MongoDB após
 * exclusões de campanha ou usuário no PostgreSQL, sem exigir transações distribuídas (2PC).
 */
export class CrossDbCleanupService implements ICrossDbCleanupService {
  constructor(private readonly db?: Db) {}

  async deleteCampaignMongoData(
    campaignId: string,
    options?: CampaignCleanupOptions,
  ): Promise<CampaignCleanupResult> {
    const validCampaignId = z.string().uuid().parse(campaignId);

    if (!this.db && !isMongoConfigured()) {
      return {
        campaignId: validCampaignId,
        skipped: true,
        campaignSystemStatesDeleted: 0,
        sessionLogsDeleted: 0,
        compendiumEntriesDeleted: 0,
        characterSheetsDetached: 0,
        characterSheetsDeleted: 0,
        userPreferencesUpdated: 0,
      };
    }

    const db = await resolveMongoDb(this.db);
    const now = new Date();
    const deleteSheets = Boolean(options?.deleteCharacterSheets);

    const statesCol = db.collection<CampaignSystemStateDocument>(
      MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES,
    );
    const logsCol = db.collection<SessionLogDocument>(MONGO_COLLECTIONS.SESSION_LOGS);
    const compendiumCol = db.collection<CompendiumEntryDocument>(
      MONGO_COLLECTIONS.COMPENDIUM_ENTRIES,
    );
    const sheetsCol = db.collection<CharacterSheetDocument>(MONGO_COLLECTIONS.CHARACTER_SHEETS);
    const prefsCol = db.collection<UserPreferencesDocument>(MONGO_COLLECTIONS.USER_PREFERENCES);

    const shieldPath = `shieldConfigByCampaign.${validCampaignId}`;
    const prefsUpdate: UpdateFilter<UserPreferencesDocument> = {
      $unset: { [shieldPath]: "" },
      $set: { updatedAt: now },
    };

    const [statesRes, logsRes, compendiumRes, sheetsRes, prefsRes] = await Promise.all([
      statesCol.deleteMany({ campaignId: validCampaignId }),
      logsCol.deleteMany({ campaignId: validCampaignId }),
      compendiumCol.deleteMany({ campaignId: validCampaignId }),
      deleteSheets
        ? sheetsCol.deleteMany({ campaignId: validCampaignId })
        : sheetsCol.updateMany(
            { campaignId: validCampaignId },
            { $set: { campaignId: null, updatedAt: now } },
          ),
      prefsCol.updateMany({ [shieldPath]: { $exists: true } }, prefsUpdate),
    ]);

    return {
      campaignId: validCampaignId,
      skipped: false,
      campaignSystemStatesDeleted: statesRes.deletedCount,
      sessionLogsDeleted: logsRes.deletedCount,
      compendiumEntriesDeleted: compendiumRes.deletedCount,
      characterSheetsDetached:
        !deleteSheets && "modifiedCount" in sheetsRes ? sheetsRes.modifiedCount : 0,
      characterSheetsDeleted:
        deleteSheets && "deletedCount" in sheetsRes ? sheetsRes.deletedCount : 0,
      userPreferencesUpdated: prefsRes.modifiedCount,
    };
  }

  async deleteUserMongoData(userId: string): Promise<UserCleanupResult> {
    const validUserId = z.string().uuid().parse(userId);

    if (!this.db && !isMongoConfigured()) {
      return {
        userId: validUserId,
        skipped: true,
        userPreferencesDeleted: 0,
        userThemesDeleted: 0,
        characterSheetsDeleted: 0,
        compendiumEntriesDeleted: 0,
        sessionLogsAnonymized: 0,
      };
    }

    const db = await resolveMongoDb(this.db);

    const prefsCol = db.collection<UserPreferencesDocument>(MONGO_COLLECTIONS.USER_PREFERENCES);
    const themesCol = db.collection<ThemeDocument>(MONGO_COLLECTIONS.THEMES);
    const sheetsCol = db.collection<CharacterSheetDocument>(MONGO_COLLECTIONS.CHARACTER_SHEETS);
    const compendiumCol = db.collection<CompendiumEntryDocument>(
      MONGO_COLLECTIONS.COMPENDIUM_ENTRIES,
    );
    const logsCol = db.collection<SessionLogDocument>(MONGO_COLLECTIONS.SESSION_LOGS);

    const [prefsRes, themesRes, sheetsRes, compendiumRes, logsRes] = await Promise.all([
      prefsCol.deleteMany({ userId: validUserId }),
      themesCol.deleteMany({ ownerId: validUserId, origin: "user" }),
      sheetsCol.deleteMany({ ownerId: validUserId }),
      compendiumCol.deleteMany({ ownerId: validUserId }),
      logsCol.updateMany({ createdById: validUserId }, { $set: { createdById: null } }),
    ]);

    return {
      userId: validUserId,
      skipped: false,
      userPreferencesDeleted: prefsRes.deletedCount,
      userThemesDeleted: themesRes.deletedCount,
      characterSheetsDeleted: sheetsRes.deletedCount,
      compendiumEntriesDeleted: compendiumRes.deletedCount,
      sessionLogsAnonymized: logsRes.modifiedCount,
    };
  }
}
