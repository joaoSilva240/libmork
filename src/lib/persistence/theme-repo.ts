// =============================================================================
// Libmork — Repositório de Temas JSON Dinâmicos (`themes`)
// =============================================================================

import type { Db, Filter, UpdateFilter } from "mongodb";
import { z } from "zod";
import { generateUUID } from "@/lib/utils/uuid";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  upsertThemeInputSchema,
  type ThemeDocument,
  type ThemeOrigin,
  type ThemeTarget,
  type UpsertThemeInput,
} from "./types";

export interface ThemeListFilter {
  systemId?: string | null;
  target?: ThemeTarget;
  includeBoth?: boolean;
  origin?: ThemeOrigin;
  ownerId?: string;
}

export interface IThemeRepo {
  findByThemeId(themeId: string): Promise<ThemeDocument | null>;
  findById(id: string): Promise<ThemeDocument | null>;
  list(filter?: ThemeListFilter): Promise<ThemeDocument[]>;
  upsert(input: UpsertThemeInput): Promise<ThemeDocument>;
  deleteByThemeId(themeId: string): Promise<boolean>;
  deleteByOwnerId(ownerId: string): Promise<number>;
  deleteBySystemId(systemId: string): Promise<number>;
}

export class ThemeRepo implements IThemeRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<ThemeDocument>(this.db, MONGO_COLLECTIONS.THEMES);
  }

  async findByThemeId(themeId: string): Promise<ThemeDocument | null> {
    const validThemeId = z.string().min(1).parse(themeId);
    const col = await this.getCollection();
    return col.findOne({ themeId: validThemeId });
  }

  async findById(id: string): Promise<ThemeDocument | null> {
    const validId = z.string().min(1).parse(id);
    const col = await this.getCollection();
    return col.findOne({ _id: validId });
  }

  async list(filter?: ThemeListFilter): Promise<ThemeDocument[]> {
    const col = await this.getCollection();
    const query: Filter<ThemeDocument> = {};

    if (filter?.systemId !== undefined) {
      query.systemId = filter.systemId;
    }

    if (filter?.target !== undefined) {
      if (filter.target !== "both" && filter.includeBoth !== false) {
        query.target = { $in: [filter.target, "both"] };
      } else {
        query.target = filter.target;
      }
    }

    if (filter?.origin !== undefined) {
      query.origin = filter.origin;
    }

    if (filter?.ownerId !== undefined) {
      query.ownerId = z.string().uuid().parse(filter.ownerId);
    }

    return col.find(query).sort({ name: 1 }).toArray();
  }

  async upsert(input: UpsertThemeInput): Promise<ThemeDocument> {
    const parsed = upsertThemeInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const setFields: Partial<ThemeDocument> = {
      themeId: parsed.themeId,
      name: parsed.name,
      systemId: parsed.systemId,
      target: parsed.target,
      mode: parsed.mode,
      colors: parsed.colors,
      fonts: parsed.fonts,
      scopeClass: parsed.scopeClass,
      origin: parsed.origin,
      ownerId: parsed.ownerId,
      version: parsed.version,
      updatedAt: now,
    };

    if (parsed.description !== undefined) setFields.description = parsed.description;
    if (parsed.badge !== undefined) setFields.badge = parsed.badge;
    if (parsed.ui !== undefined) setFields.ui = parsed.ui;
    if (parsed.customCss !== undefined) setFields.customCss = parsed.customCss;

    const update: UpdateFilter<ThemeDocument> = {
      $set: setFields,
      $setOnInsert: {
        _id: parsed._id ?? generateUUID(),
        createdAt: now,
      },
    };

    const result = await col.findOneAndUpdate({ themeId: parsed.themeId }, update, {
      upsert: true,
      returnDocument: "after",
    });

    if (!result) {
      throw new Error(`Failed to upsert theme "${parsed.themeId}"`);
    }

    return result;
  }

  async deleteByThemeId(themeId: string): Promise<boolean> {
    const validThemeId = z.string().min(1).parse(themeId);
    const col = await this.getCollection();
    const res = await col.deleteOne({ themeId: validThemeId });
    return res.deletedCount > 0;
  }

  async deleteByOwnerId(ownerId: string): Promise<number> {
    const validOwnerId = z.string().uuid().parse(ownerId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ ownerId: validOwnerId });
    return res.deletedCount;
  }

  async deleteBySystemId(systemId: string): Promise<number> {
    const validSystemId = z.string().min(1).parse(systemId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ systemId: validSystemId });
    return res.deletedCount;
  }
}
