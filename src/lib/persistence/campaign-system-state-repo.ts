// =============================================================================
// Libmork — Repositório de Estado Compartilhado por Campanha e Sistema (`campaign_system_states`)
// =============================================================================

import type { Db, UpdateFilter } from "mongodb";
import { z } from "zod";
import { generateUUID } from "@/lib/utils/uuid";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  buildPrefixedSetPatch,
  upsertCampaignSystemStateInputSchema,
  type CampaignSystemStateDocument,
  type UpsertCampaignSystemStateInput,
} from "./types";

export interface ICampaignSystemStateRepo {
  findByCampaignAndSystem(
    campaignId: string,
    systemId: string,
  ): Promise<CampaignSystemStateDocument | null>;
  listByCampaign(campaignId: string): Promise<CampaignSystemStateDocument[]>;
  upsert(input: UpsertCampaignSystemStateInput): Promise<CampaignSystemStateDocument>;
  patchStateFields(
    campaignId: string,
    systemId: string,
    fieldUpdates: Record<string, unknown>,
  ): Promise<CampaignSystemStateDocument | null>;
  deleteByCampaignId(campaignId: string): Promise<number>;
}

export class CampaignSystemStateRepo implements ICampaignSystemStateRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<CampaignSystemStateDocument>(
      this.db,
      MONGO_COLLECTIONS.CAMPAIGN_SYSTEM_STATES,
    );
  }

  async findByCampaignAndSystem(
    campaignId: string,
    systemId: string,
  ): Promise<CampaignSystemStateDocument | null> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const validSystemId = z.string().min(1).parse(systemId);
    const col = await this.getCollection();
    return col.findOne({ campaignId: validCampaignId, systemId: validSystemId });
  }

  async listByCampaign(campaignId: string): Promise<CampaignSystemStateDocument[]> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();
    return col.find({ campaignId: validCampaignId }).sort({ systemId: 1 }).toArray();
  }

  async upsert(input: UpsertCampaignSystemStateInput): Promise<CampaignSystemStateDocument> {
    const parsed = upsertCampaignSystemStateInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const update: UpdateFilter<CampaignSystemStateDocument> = {
      $set: {
        schemaVersion: parsed.schemaVersion,
        state: parsed.state,
        updatedAt: now,
      },
      $setOnInsert: {
        _id: generateUUID(),
        campaignId: parsed.campaignId,
        systemId: parsed.systemId,
        createdAt: now,
      },
    };

    const result = await col.findOneAndUpdate(
      { campaignId: parsed.campaignId, systemId: parsed.systemId },
      update,
      { upsert: true, returnDocument: "after" },
    );

    if (!result) {
      throw new Error(
        `Failed to upsert campaign system state "${parsed.campaignId}:${parsed.systemId}"`,
      );
    }

    return result;
  }

  async patchStateFields(
    campaignId: string,
    systemId: string,
    fieldUpdates: Record<string, unknown>,
  ): Promise<CampaignSystemStateDocument | null> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const validSystemId = z.string().min(1).parse(systemId);
    const setPatch = buildPrefixedSetPatch("state", fieldUpdates);
    setPatch.updatedAt = new Date();

    const col = await this.getCollection();
    const update: UpdateFilter<CampaignSystemStateDocument> = {
      $set: setPatch,
    };

    return col.findOneAndUpdate({ campaignId: validCampaignId, systemId: validSystemId }, update, {
      returnDocument: "after",
    });
  }

  async deleteByCampaignId(campaignId: string): Promise<number> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ campaignId: validCampaignId });
    return res.deletedCount;
  }
}
