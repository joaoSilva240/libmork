// =============================================================================
// Libmork — Repositório de Preferências Sincronizadas do Usuário (`user_preferences`)
// =============================================================================

import type { Db, UpdateFilter } from "mongodb";
import { z } from "zod";
import { generateUUID } from "@/lib/utils/uuid";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  upsertUserPreferencesInputSchema,
  type UpsertUserPreferencesInput,
  type UserPreferencesDocument,
} from "./types";

export interface IUserPreferencesRepo {
  findByUserId(userId: string): Promise<UserPreferencesDocument | null>;
  upsert(userId: string, input: UpsertUserPreferencesInput): Promise<UserPreferencesDocument>;
  setCampaignShieldConfig(
    userId: string,
    campaignId: string,
    config: Record<string, unknown>,
  ): Promise<UserPreferencesDocument>;
  deleteByUserId(userId: string): Promise<boolean>;
}

export class UserPreferencesRepo implements IUserPreferencesRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<UserPreferencesDocument>(this.db, MONGO_COLLECTIONS.USER_PREFERENCES);
  }

  async findByUserId(userId: string): Promise<UserPreferencesDocument | null> {
    const validUserId = z.string().uuid().parse(userId);
    const col = await this.getCollection();
    return col.findOne({ userId: validUserId });
  }

  async upsert(
    userId: string,
    input: UpsertUserPreferencesInput,
  ): Promise<UserPreferencesDocument> {
    const validUserId = z.string().uuid().parse(userId);
    const parsed = upsertUserPreferencesInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const setFields: Record<string, unknown> = {
      userId: validUserId,
      updatedAt: now,
    };

    if (parsed.themeId !== undefined) setFields.themeId = parsed.themeId;
    if (parsed.sheetThemeId !== undefined) setFields.sheetThemeId = parsed.sheetThemeId;
    if (parsed.shieldThemeId !== undefined) setFields.shieldThemeId = parsed.shieldThemeId;
    if (parsed.fonts !== undefined) setFields.fonts = parsed.fonts;
    if (parsed.ui !== undefined) setFields.ui = parsed.ui;
    if (parsed.shieldConfigByCampaign !== undefined) {
      setFields.shieldConfigByCampaign = parsed.shieldConfigByCampaign;
    }
    if (parsed.customOverrides !== undefined) {
      setFields.customOverrides = parsed.customOverrides;
    }

    const setOnInsertFields: Record<string, unknown> = {
      _id: generateUUID(),
      createdAt: now,
    };

    if (parsed.themeId === undefined) setOnInsertFields.themeId = null;
    if (parsed.sheetThemeId === undefined) setOnInsertFields.sheetThemeId = null;
    if (parsed.shieldThemeId === undefined) setOnInsertFields.shieldThemeId = null;
    if (parsed.shieldConfigByCampaign === undefined) setOnInsertFields.shieldConfigByCampaign = {};
    if (parsed.customOverrides === undefined) setOnInsertFields.customOverrides = {};

    const update: UpdateFilter<UserPreferencesDocument> = {
      $set: setFields,
      $setOnInsert: setOnInsertFields,
    };

    const result = await col.findOneAndUpdate({ userId: validUserId }, update, {
      upsert: true,
      returnDocument: "after",
    });

    if (!result) {
      throw new Error(`Failed to upsert user preferences for user "${validUserId}"`);
    }

    return result;
  }

  async setCampaignShieldConfig(
    userId: string,
    campaignId: string,
    config: Record<string, unknown>,
  ): Promise<UserPreferencesDocument> {
    const validUserId = z.string().uuid().parse(userId);
    const validCampaignId = z.string().uuid().parse(campaignId);
    const validConfig = z.record(z.string(), z.unknown()).parse(config);
    const col = await this.getCollection();
    const now = new Date();

    const update: UpdateFilter<UserPreferencesDocument> = {
      $set: {
        userId: validUserId,
        [`shieldConfigByCampaign.${validCampaignId}`]: validConfig,
        updatedAt: now,
      },
      $setOnInsert: {
        _id: generateUUID(),
        themeId: null,
        sheetThemeId: null,
        shieldThemeId: null,
        customOverrides: {},
        createdAt: now,
      },
    };

    const result = await col.findOneAndUpdate({ userId: validUserId }, update, {
      upsert: true,
      returnDocument: "after",
    });

    if (!result) {
      throw new Error(
        `Failed to update shield config for user "${validUserId}" and campaign "${validCampaignId}"`,
      );
    }

    return result;
  }

  async deleteByUserId(userId: string): Promise<boolean> {
    const validUserId = z.string().uuid().parse(userId);
    const col = await this.getCollection();
    const res = await col.deleteOne({ userId: validUserId });
    return res.deletedCount > 0;
  }
}
