import { db } from "@/lib/db";
import { installedPlugins } from "@/lib/db/schema";
import { isMongoConfigured } from "@/lib/db/mongo";
import { CompendiumRepo, PluginManifestRepo, type CompendiumOrigin, type CreateCompendiumEntryInput, type UpdateCompendiumEntryInput } from "@/lib/persistence";
import { validateAgainstJsonSchema } from "@/lib/plugins/json-schema-validator";
import { BUILTIN_COMPENDIUM_MANIFESTS } from "./builtin-manifests";

export class CompendiumUnavailableError extends Error { status = 503; }
export class CompendiumNotFoundError extends Error { status = 404; }
export class CompendiumForbiddenError extends Error { status = 403; }
export class CompendiumValidationError extends Error { status = 400; }
export interface EntryFilters { q?: string; origin?: CompendiumOrigin; campaignId?: string; tags?: string[] }

export class CompendiumService {
  constructor(private readonly entries = new CompendiumRepo(), private readonly manifests = new PluginManifestRepo(), private readonly listInstalled: () => Promise<Array<{ id: string; version: string; enabled: boolean }>> = async () => db.select({ id: installedPlugins.id, version: installedPlugins.version, enabled: installedPlugins.enabled }).from(installedPlugins)) {}

  private async available() { if (!isMongoConfigured()) throw new CompendiumUnavailableError("MongoDB indisponível"); }
  async listCompendiumSystems() {
    await this.available();
    const result = [{ systemId: "libmork", name: "Libmork", compendiums: BUILTIN_COMPENDIUM_MANIFESTS }];
    const active = (await this.listInstalled()).filter((p) => p.enabled && p.id !== "libmork");
    const cached = await this.manifests.list();
    for (const plugin of active) {
      const manifest = cached.find((m) => m.pluginId === plugin.id && m.version === plugin.version);
      if (manifest?.compendiums.length) result.push({ systemId: plugin.id, name: manifest.name, compendiums: manifest.compendiums.map((c) => ({ collectionType: c.collectionType, label: c.label, itemSchema: c.jsonSchema })) });
    }
    return result;
  }
  async getCollection(systemId: string, collectionType: string) {
    const system = (await this.listCompendiumSystems()).find((s) => s.systemId === systemId);
    const collection = system?.compendiums.find((c) => c.collectionType === collectionType);
    if (!collection) throw new CompendiumNotFoundError("Sistema ou coleção não encontrado");
    return collection;
  }
  async listEntries(systemId: string, collectionType: string, filters: EntryFilters = {}) {
    await this.available(); await this.getCollection(systemId, collectionType);
    return this.entries.list({ systemId, collectionType, search: filters.q, origin: filters.origin, campaignId: filters.campaignId, tags: filters.tags });
  }
  private validate(data: Record<string, unknown>, schema?: Record<string, unknown>) { if (!schema) return; const result = validateAgainstJsonSchema(data, schema); if (!result.valid) throw new CompendiumValidationError(result.errors.map((e) => `${e.path}: ${e.message}`).join("; ")); }
  async createEntry(systemId: string, collectionType: string, input: Omit<CreateCompendiumEntryInput,"systemId"|"collectionType"|"origin"> & { origin?: "master_global"|"campaign_local" }) {
    await this.available(); const c = await this.getCollection(systemId, collectionType); this.validate(input.data, c.itemSchema);
    return this.entries.create({ ...input, systemId, collectionType, origin: input.origin ?? (input.campaignId ? "campaign_local" : "master_global") } as CreateCompendiumEntryInput);
  }
  async updateEntry(id: string, patch: UpdateCompendiumEntryInput) { await this.available(); const entry = await this.entries.findById(id); if (!entry) throw new CompendiumNotFoundError("Entrada não encontrada"); if (entry.origin === "plugin_seed") throw new CompendiumForbiddenError("Clone o item oficial antes de editar"); if (patch.data) this.validate(patch.data, (await this.getCollection(entry.systemId, entry.collectionType)).itemSchema); const updated = await this.entries.update(id, patch); if (!updated) throw new CompendiumNotFoundError("Entrada não encontrada"); return updated; }
  async deleteEntry(id: string) { await this.available(); const entry = await this.entries.findById(id); if (!entry) throw new CompendiumNotFoundError("Entrada não encontrada"); if (entry.origin === "plugin_seed") throw new CompendiumForbiddenError("Itens oficiais não podem ser excluídos"); return this.entries.deleteById(id); }
  async cloneEntry(entryId: string, targetOrigin: "master_global"|"campaign_local", campaignId?: string, ownerId?: string) {
    await this.available(); const original = await this.entries.findById(entryId); if (!original) throw new CompendiumNotFoundError("Entrada não encontrada");
    if (targetOrigin === "campaign_local" && !campaignId) throw new CompendiumValidationError("campaignId obrigatório");
    return this.entries.create({ systemId: original.systemId, collectionType: original.collectionType, origin: targetOrigin, campaignId: targetOrigin === "campaign_local" ? campaignId : null, ownerId: ownerId ?? null, slug: `${original.slug}-homebrew-${Date.now()}`, name: original.name, tags: original.tags, imageUrl: original.imageUrl, data: { ...original.data, clonedFromId: original._id }, translation: original.translation });
  }
  async syncPluginCompendiumSeeds(systemId: string, collectionType: string, seeds: Array<Omit<CreateCompendiumEntryInput,"systemId"|"collectionType"|"origin">>) {
    await this.available(); await this.getCollection(systemId, collectionType);
    return Promise.all(seeds.map((seed) => this.entries.upsertSeed({ ...seed, systemId, collectionType, origin: "plugin_seed", campaignId: null, ownerId: null } as CreateCompendiumEntryInput)));
  }
}
export const compendiumService = new CompendiumService();
