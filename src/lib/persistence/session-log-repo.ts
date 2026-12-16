// =============================================================================
// Libmork — Repositório de Logs Heterogêneos de Sessão (`session_logs`)
// =============================================================================

import type { Db, Filter } from "mongodb";
import { z } from "zod";
import { generateUUID } from "@/lib/utils/uuid";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  createSessionLogInputSchema,
  type CreateSessionLogInput,
  type SessionLogDocument,
} from "./types";

export interface SessionLogListOptions {
  systemId?: string;
  action?: string;
  limit?: number;
  before?: Date;
}

export interface ISessionLogRepo {
  append(input: CreateSessionLogInput): Promise<SessionLogDocument>;
  listByCampaign(
    campaignId: string,
    options?: SessionLogListOptions,
  ): Promise<SessionLogDocument[]>;
  deleteByCampaignId(campaignId: string): Promise<number>;
  clearCreatorByUserId(userId: string): Promise<number>;
}

export class SessionLogRepo implements ISessionLogRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<SessionLogDocument>(this.db, MONGO_COLLECTIONS.SESSION_LOGS);
  }

  async append(input: CreateSessionLogInput): Promise<SessionLogDocument> {
    const parsed = createSessionLogInputSchema.parse(input);
    const col = await this.getCollection();

    const doc: SessionLogDocument = {
      _id: parsed._id ?? generateUUID(),
      campaignId: parsed.campaignId,
      systemId: parsed.systemId,
      actorType: parsed.actorType,
      actorId: parsed.actorId,
      actorName: parsed.actorName,
      action: parsed.action,
      description: parsed.description,
      payload: parsed.payload,
      createdById: parsed.createdById,
      createdAt: parsed.createdAt ?? new Date(),
    };

    await col.insertOne(doc);
    return doc;
  }

  async listByCampaign(
    campaignId: string,
    options?: SessionLogListOptions,
  ): Promise<SessionLogDocument[]> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();

    const filter: Filter<SessionLogDocument> = { campaignId: validCampaignId };
    if (options?.systemId !== undefined) {
      filter.systemId = z.string().min(1).parse(options.systemId);
    }
    if (options?.action !== undefined) {
      filter.action = z.string().min(1).parse(options.action);
    }
    if (options?.before !== undefined) {
      filter.createdAt = { $lt: z.date().parse(options.before) };
    }

    const limit = Math.max(1, Math.min(options?.limit ?? 50, 200));

    return col.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async deleteByCampaignId(campaignId: string): Promise<number> {
    const validCampaignId = z.string().uuid().parse(campaignId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ campaignId: validCampaignId });
    return res.deletedCount;
  }

  async clearCreatorByUserId(userId: string): Promise<number> {
    const validUserId = z.string().uuid().parse(userId);
    const col = await this.getCollection();
    const res = await col.updateMany({ createdById: validUserId }, { $set: { createdById: null } });
    return res.modifiedCount;
  }
}
