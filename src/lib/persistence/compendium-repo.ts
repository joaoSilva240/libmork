// =============================================================================
// Libmork — Repositório de Compêndios de Plugins (`compendium_entries`)
// =============================================================================

import type { Db, Filter, UpdateFilter } from "mongodb";
import { z } from "zod";
import { generateUUID } from "@/lib/utils/uuid";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  compendiumOriginSchema,
  createCompendiumEntryInputSchema,
  updateCompendiumEntryInputSchema,
  type CompendiumEntryDocument,
  type CompendiumOrigin,
  type CreateCompendiumEntryInput,
  type UpdateCompendiumEntryInput,
} from "./types";

export interface CompendiumListFilter {
  systemId: string;
  collectionType?: string;
  origin?: CompendiumOrigin;
  campaignId?: string | null;
  tags?: string[];
  search?: string;
  limit?: number;
  skip?: number;
}

export interface ICompendiumRepo {
  create(input: CreateCompendiumEntryInput): Promise<CompendiumEntryDocument>;
  upsertSeed(input: CreateCompendiumEntryInput): Promise<CompendiumEntryDocument>;
  findById(id: string): Promise<CompendiumEntryDocument | null>;
  findBySlug(
    systemId: string,
    origin: CompendiumOrigin,
    slug: string,
    campaignId?: string | null,
  ): Promise<CompendiumEntryDocument | null>;
  list(filter: CompendiumListFilter): Promise<CompendiumEntryDocument[]>;
  update(id: string, patch: UpdateCompendiumEntryInput): Promise<CompendiumEntryDocument | null>;
  deleteById(id: string): Promise<boolean>;
  deleteByCampaignId(campaignId: string): Promise<number>;
  deleteByOwnerId(ownerId: string): Promise<number>;
  deletePluginSeeds(systemId: string): Promise<number>;
}

export class CompendiumRepo implements ICompendiumRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<CompendiumEntryDocument>(
      this.db,
      MONGO_COLLECTIONS.COMPENDIUM_ENTRIES,
    );
  }

  async create(input: CreateCompendiumEntryInput): Promise<CompendiumEntryDocument> {
    const parsed = createCompendiumEntryInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const doc: CompendiumEntryDocument = {
      _id: parsed._id ?? generateUUID(),
      systemId: parsed.systemId,
      collectionType: parsed.collectionType,
      origin: parsed.origin,
      campaignId: parsed.campaignId,
      ownerId: parsed.ownerId,
      slug: parsed.slug,
      name: parsed.name,
      tags: parsed.tags,
      imageUrl: parsed.imageUrl,
      data: parsed.data,
      translation: parsed.translation,
      createdAt: now,
      updatedAt: now,
    };

    await col.insertOne(doc);
    return doc;
  }

  async upsertSeed(input: CreateCompendiumEntryInput): Promise<CompendiumEntryDocument> {
    const parsed = createCompendiumEntryInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const filter: Filter<CompendiumEntryDocument> = {
      systemId: parsed.systemId,
      origin: parsed.origin,
      slug: parsed.slug,
    };
    if (parsed.origin === "campaign_local") {
      filter.campaignId = parsed.campaignId;
    }

    const update: UpdateFilter<CompendiumEntryDocument> = {
      $set: {
        systemId: parsed.systemId,
        collectionType: parsed.collectionType,
        origin: parsed.origin,
        campaignId: parsed.campaignId,
        ownerId: parsed.ownerId,
        slug: parsed.slug,
        name: parsed.name,
        tags: parsed.tags,
        imageUrl: parsed.imageUrl,
        data: parsed.data,
        translation: parsed.translation,
        updatedAt: now,
      },
      $setOnInsert: {
        _id: parsed._id ?? generateUUID(),
        createdAt: now,
      },
    };

    const result = await col.findOneAndUpdate(filter, update, {
      upsert: true,
      returnDocument: "after",
    });

    if (!result) {
      throw new Error(`Failed to upsert compendium entry "${parsed.systemId}:${parsed.slug}"`);
    }

    return result;
  }

  async findById(id: string): Promise<CompendiumEntryDocument | null> {
    const validId = z.string().uuid().parse(id);
    const col = await this.getCollection();
    return col.findOne({ _id: validId });
  }

  async findBySlug(
    systemId: string,
    origin: CompendiumOrigin,
    slug: string,
    campaignId?: string | null,
  ): Promise<CompendiumEntryDocument | null> {
    const validSystemId = z.string().min(1).parse(systemId);
    const validOrigin = compendiumOriginSchema.parse(origin);
    const validSlug = z.string().min(1).parse(slug);
    const col = await this.getCollection();

    const filter: Filter<CompendiumEntryDocument> = {
      systemId: validSystemId,
      origin: validOrigin,
      slug: validSlug,
    };

    if (campaignId !== undefined) {
      filter.campaignId = campaignId === null ? null : z.string().uuid().parse(campaignId);
    }

    return col.findOne(filter);
  }

  async list(filter: CompendiumListFilter): Promise<CompendiumEntryDocument[]> {
    const validSystemId = z.string().min(1).parse(filter.systemId);
    const col = await this.getCollection();
    const query: Filter<CompendiumEntryDocument> = { systemId: validSystemId };

    if (filter.collectionType !== undefined) {
      query.collectionType = z.string().min(1).parse(filter.collectionType);
    }
    if (filter.origin !== undefined) {
      query.origin = compendiumOriginSchema.parse(filter.origin);
    }
    if (filter.campaignId !== undefined) {
      query.campaignId =
        filter.campaignId === null ? null : z.string().uuid().parse(filter.campaignId);
    }
    if (filter.tags && filter.tags.length > 0) {
      query.tags = { $all: filter.tags };
    }
    if (filter.search && filter.search.trim().length > 0) {
      query.$text = { $search: filter.search.trim() };
    }

    const skip = Math.max(0, filter.skip ?? 0);
    const limit = Math.max(1, Math.min(filter.limit ?? 100, 500));

    return col.find(query).sort({ name: 1 }).skip(skip).limit(limit).toArray();
  }

  async update(
    id: string,
    patch: UpdateCompendiumEntryInput,
  ): Promise<CompendiumEntryDocument | null> {
    const validId = z.string().uuid().parse(id);
    const parsed = updateCompendiumEntryInputSchema.parse(patch);
    const col = await this.getCollection();

    const setFields: Partial<CompendiumEntryDocument> = {
      updatedAt: new Date(),
    };
    if (parsed.name !== undefined) setFields.name = parsed.name;
    if (parsed.slug !== undefined) setFields.slug = parsed.slug;
    if (parsed.tags !== undefined) setFields.tags = parsed.tags;
    if (parsed.imageUrl !== undefined) setFields.imageUrl = parsed.imageUrl;
    if (parsed.data !== undefined) setFields.data = parsed.data;
    if (parsed.translation !== undefined) setFields.translation = parsed.translation;

    return col.findOneAndUpdate({ _id: validId }, { $set: setFields }, { returnDocument: "after" });
  }

  async deleteById(id: string): Promise<boolean> {
    const validId = z.string().uuid().parse(id);
    const col = await this.getCollection();
    const res = await col.deleteOne({ _id: validId });
    return res.deletedCount > 0;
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

  async deletePluginSeeds(systemId: string): Promise<number> {
    const validSystemId = z.string().min(1).parse(systemId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ systemId: validSystemId, origin: "plugin_seed" });
    return res.deletedCount;
  }
}
