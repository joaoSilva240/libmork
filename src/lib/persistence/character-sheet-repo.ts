// =============================================================================
// Libmork — Repositório de Fichas Polimórficas (`character_sheets`)
// =============================================================================

import type { Db, Filter, UpdateFilter } from "mongodb";
import { z } from "zod";
import { generateUUID } from "@/lib/utils/uuid";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  buildPrefixedSetPatch,
  characterSummarySchema,
  createCharacterSheetInputSchema,
  updateCharacterSheetInputSchema,
  type CharacterSheetDocument,
  type CharacterSummary,
  type CreateCharacterSheetInput,
  type UpdateCharacterSheetInput,
} from "./types";

export interface ICharacterSheetRepo {
  create(input: CreateCharacterSheetInput): Promise<CharacterSheetDocument>;
  findById(id: string): Promise<CharacterSheetDocument | null>;
  listByOwner(ownerId: string, systemId?: string): Promise<CharacterSheetDocument[]>;
  listByCampaign(campaignId: string, systemId?: string): Promise<CharacterSheetDocument[]>;
  searchByName(systemId: string, query: string, limit?: number): Promise<CharacterSheetDocument[]>;
  update(id: string, patch: UpdateCharacterSheetInput): Promise<CharacterSheetDocument | null>;
  patchDataFields(
    id: string,
    fieldUpdates: Record<string, unknown>,
    summary?: CharacterSummary,
  ): Promise<CharacterSheetDocument | null>;
  deleteById(id: string): Promise<boolean>;
  clearCampaignId(campaignId: string): Promise<number>;
  deleteByCampaignId(campaignId: string): Promise<number>;
  deleteByOwnerId(ownerId: string): Promise<number>;
}

export class CharacterSheetRepo implements ICharacterSheetRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<CharacterSheetDocument>(this.db, MONGO_COLLECTIONS.CHARACTER_SHEETS);
  }

  async create(input: CreateCharacterSheetInput): Promise<CharacterSheetDocument> {
    const parsed = createCharacterSheetInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const doc: CharacterSheetDocument = {
      _id: parsed._id ?? generateUUID(),
      systemId: parsed.systemId,
      schemaVersion: parsed.schemaVersion,
      ownerId: parsed.ownerId,
      campaignId: parsed.campaignId,
      summary: parsed.summary,
      data: parsed.data,
      createdAt: now,
      updatedAt: now,
    };

    await col.insertOne(doc);
    return doc;
  }

  async findById(id: string): Promise<CharacterSheetDocument | null> {
    const validId = z.string().uuid().parse(id);
    const col = await this.getCollection();
    return col.findOne({ _id: validId });
  }

  async listByOwner(ownerId: string, systemId?: string): Promise<CharacterSheetDocument[]> {
    const validOwnerId = z.string().uuid().parse(ownerId);
    const col = await this.getCollection();
    const filter: Filter<CharacterSheetDocument> = { ownerId: validOwnerId };

    if (systemId !== undefined) {
      filter.systemId = z.string().min(1).parse(systemId);
    }

    return col.find(filter).sort({ updatedAt: -1 }).toArray();
  }

  async listByCampaign(campaignId: string, systemId?: string): Promise<CharacterSheetDocument[]> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();
    const filter: Filter<CharacterSheetDocument> = { campaignId: validCampaignId };

    if (systemId !== undefined) {
      filter.systemId = z.string().min(1).parse(systemId);
    }

    return col.find(filter).sort({ "summary.name": 1 }).toArray();
  }

  async searchByName(
    systemId: string,
    query: string,
    limit = 25,
  ): Promise<CharacterSheetDocument[]> {
    const validSystemId = z.string().min(1).parse(systemId);
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    const col = await this.getCollection();
    const clampedLimit = Math.max(1, Math.min(limit, 100));

    return col
      .find({
        systemId: validSystemId,
        $text: { $search: trimmed },
      })
      .limit(clampedLimit)
      .toArray();
  }

  async update(
    id: string,
    patch: UpdateCharacterSheetInput,
  ): Promise<CharacterSheetDocument | null> {
    const validId = z.string().uuid().parse(id);
    const parsed = updateCharacterSheetInputSchema.parse(patch);
    const col = await this.getCollection();

    const setFields: Partial<CharacterSheetDocument> = {
      updatedAt: new Date(),
    };
    if (parsed.campaignId !== undefined) setFields.campaignId = parsed.campaignId;
    if (parsed.schemaVersion !== undefined) setFields.schemaVersion = parsed.schemaVersion;
    if (parsed.summary !== undefined) setFields.summary = parsed.summary;
    if (parsed.data !== undefined) setFields.data = parsed.data;

    return col.findOneAndUpdate({ _id: validId }, { $set: setFields }, { returnDocument: "after" });
  }

  async patchDataFields(
    id: string,
    fieldUpdates: Record<string, unknown>,
    summary?: CharacterSummary,
  ): Promise<CharacterSheetDocument | null> {
    const validId = z.string().uuid().parse(id);
    const setPatch = buildPrefixedSetPatch("data", fieldUpdates);

    if (summary !== undefined) {
      setPatch.summary = characterSummarySchema.parse(summary);
    }
    setPatch.updatedAt = new Date();

    const col = await this.getCollection();
    const update: UpdateFilter<CharacterSheetDocument> = {
      $set: setPatch,
    };

    return col.findOneAndUpdate({ _id: validId }, update, { returnDocument: "after" });
  }

  async deleteById(id: string): Promise<boolean> {
    const validId = z.string().uuid().parse(id);
    const col = await this.getCollection();
    const res = await col.deleteOne({ _id: validId });
    return res.deletedCount > 0;
  }

  async clearCampaignId(campaignId: string): Promise<number> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();
    const res = await col.updateMany(
      { campaignId: validCampaignId },
      { $set: { campaignId: null, updatedAt: new Date() } },
    );
    return res.modifiedCount;
  }

  async deleteByCampaignId(campaignId: string): Promise<number> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ campaignId: validCampaignId });
    return res.deletedCount;
  }

  async deleteByOwnerId(ownerId: string): Promise<number> {
    const validOwnerId = z.string().uuid().parse(ownerId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ ownerId: validOwnerId });
    return res.deletedCount;
  }
}
