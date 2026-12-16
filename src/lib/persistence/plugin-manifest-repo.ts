// =============================================================================
// Libmork — Repositório de Cache Estruturado de Manifestos (`plugin_manifests`)
// =============================================================================

import type { Db, Filter, UpdateFilter } from "mongodb";
import { z } from "zod";
import { resolveCollection } from "./base";
import {
  MONGO_COLLECTIONS,
  upsertPluginManifestInputSchema,
  type PluginManifestDocument,
  type UpsertPluginManifestInput,
} from "./types";

export interface IPluginManifestRepo {
  upsert(input: UpsertPluginManifestInput): Promise<PluginManifestDocument>;
  findByPluginAndVersion(pluginId: string, version: string): Promise<PluginManifestDocument | null>;
  findLatestByPluginId(pluginId: string): Promise<PluginManifestDocument | null>;
  list(pluginId?: string): Promise<PluginManifestDocument[]>;
  deleteByPluginAndVersion(pluginId: string, version: string): Promise<boolean>;
  deleteByPluginId(pluginId: string): Promise<number>;
}

export class PluginManifestRepo implements IPluginManifestRepo {
  constructor(private readonly db?: Db) {}

  private getCollection() {
    return resolveCollection<PluginManifestDocument>(this.db, MONGO_COLLECTIONS.PLUGIN_MANIFESTS);
  }

  async upsert(input: UpsertPluginManifestInput): Promise<PluginManifestDocument> {
    const parsed = upsertPluginManifestInputSchema.parse(input);
    const col = await this.getCollection();
    const now = new Date();

    const setFields: Partial<PluginManifestDocument> = {
      pluginId: parsed.pluginId,
      version: parsed.version,
      sdkVersion: parsed.sdkVersion,
      name: parsed.name,
      categories: parsed.categories,
      permissions: parsed.permissions,
      compendiums: parsed.compendiums,
      documents: parsed.documents,
      themes: parsed.themes,
      rawManifest: parsed.rawManifest,
      updatedAt: now,
    };

    if (parsed.description !== undefined) setFields.description = parsed.description;
    if (parsed.author !== undefined) setFields.author = parsed.author;
    if (parsed.license !== undefined) setFields.license = parsed.license;
    if (parsed.characterSchema !== undefined) setFields.characterSchema = parsed.characterSchema;

    const update: UpdateFilter<PluginManifestDocument> = {
      $set: setFields,
      $setOnInsert: {
        _id: `${parsed.pluginId}@${parsed.version}`,
        installedAt: now,
      },
    };

    const result = await col.findOneAndUpdate(
      { pluginId: parsed.pluginId, version: parsed.version },
      update,
      { upsert: true, returnDocument: "after" },
    );

    if (!result) {
      throw new Error(`Failed to upsert plugin manifest "${parsed.pluginId}@${parsed.version}"`);
    }

    return result;
  }

  async findByPluginAndVersion(
    pluginId: string,
    version: string,
  ): Promise<PluginManifestDocument | null> {
    const validPluginId = z.string().min(1).parse(pluginId);
    const validVersion = z.string().min(1).parse(version);
    const col = await this.getCollection();
    return col.findOne({ pluginId: validPluginId, version: validVersion });
  }

  async findLatestByPluginId(pluginId: string): Promise<PluginManifestDocument | null> {
    const validPluginId = z.string().min(1).parse(pluginId);
    const col = await this.getCollection();
    const items = await col
      .find({ pluginId: validPluginId })
      .sort({ updatedAt: -1 })
      .limit(1)
      .toArray();
    return items[0] ?? null;
  }

  async list(pluginId?: string): Promise<PluginManifestDocument[]> {
    const col = await this.getCollection();
    const filter: Filter<PluginManifestDocument> = {};
    if (pluginId !== undefined) {
      filter.pluginId = z.string().min(1).parse(pluginId);
    }
    return col.find(filter).sort({ pluginId: 1, updatedAt: -1 }).toArray();
  }

  async deleteByPluginAndVersion(pluginId: string, version: string): Promise<boolean> {
    const validPluginId = z.string().min(1).parse(pluginId);
    const validVersion = z.string().min(1).parse(version);
    const col = await this.getCollection();
    const res = await col.deleteOne({ pluginId: validPluginId, version: validVersion });
    return res.deletedCount > 0;
  }

  async deleteByPluginId(pluginId: string): Promise<number> {
    const validPluginId = z.string().min(1).parse(pluginId);
    const col = await this.getCollection();
    const res = await col.deleteMany({ pluginId: validPluginId });
    return res.deletedCount;
  }
}
