import { describe, it, expect } from "vitest";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  campaigns,
  campaignsRelations,
  characterRegistry,
  characterRegistryRelations,
  installedPlugins,
  installedPluginsRelations,
  libraryDocuments,
  libraryDocumentsRelations,
  pluginDocumentBindings,
  pluginDocumentBindingsRelations,
  usersRelations,
} from "@/lib/db/schema";

describe("PG schema — Fundação de Plugins & Persistência Poliglota (#118)", () => {
  it("amplia campaigns.rules_engine para varchar(64) e campaigns.theme para varchar(120)", () => {
    const cols = getTableConfig(campaigns).columns;
    const rulesEngineCol = cols.find((c) => c.name === "rules_engine") as
      { length?: number; notNull: boolean } | undefined;
    const themeCol = cols.find((c) => c.name === "theme") as
      { length?: number; notNull: boolean } | undefined;

    expect(rulesEngineCol).toBeDefined();
    expect(rulesEngineCol?.length).toBe(64);
    expect(rulesEngineCol?.notNull).toBe(true);

    expect(themeCol).toBeDefined();
    expect(themeCol?.length).toBe(120);
    expect(themeCol?.notNull).toBe(true);
  });

  it("adiciona system_id, plugin_doc_key e idx_library_doc_system em library_documents", () => {
    const config = getTableConfig(libraryDocuments);
    const systemIdCol = config.columns.find((c) => c.name === "system_id") as
      { length?: number; notNull: boolean } | undefined;
    const docKeyCol = config.columns.find((c) => c.name === "plugin_doc_key") as
      { length?: number; notNull: boolean } | undefined;

    expect(systemIdCol).toBeDefined();
    expect(systemIdCol?.length).toBe(64);
    expect(systemIdCol?.notNull).toBe(false);

    expect(docKeyCol).toBeDefined();
    expect(docKeyCol?.length).toBe(100);
    expect(docKeyCol?.notNull).toBe(false);

    const hasSystemIndex = config.indexes.some(
      (idx) => idx.config.name === "idx_library_doc_system",
    );
    expect(hasSystemIndex).toBe(true);
  });

  it("define tabela installed_plugins com colunas e índices esperados", () => {
    expect(getTableName(installedPlugins)).toBe("installed_plugins");
    const config = getTableConfig(installedPlugins);
    const colNames = config.columns.map((c) => c.name);

    expect(colNames).toEqual(
      expect.arrayContaining([
        "id",
        "version",
        "sdk_version",
        "enabled",
        "is_builtin",
        "source_type",
        "source_url",
        "checksum_sha256",
        "installed_by_id",
        "installed_at",
        "updated_at",
      ]),
    );
    expect(installedPlugins.id.primary).toBe(true);
    expect(config.indexes.map((i) => i.config.name)).toEqual(
      expect.arrayContaining([
        "idx_installed_plugins_enabled",
        "idx_installed_plugins_source_type",
      ]),
    );
  });

  it("define tabela plugin_document_bindings com colunas e índices esperados", () => {
    expect(getTableName(pluginDocumentBindings)).toBe("plugin_document_bindings");
    const config = getTableConfig(pluginDocumentBindings);
    const colNames = config.columns.map((c) => c.name);

    expect(colNames).toEqual(
      expect.arrayContaining([
        "id",
        "plugin_id",
        "doc_key",
        "library_document_id",
        "campaign_id",
        "bound_by_id",
        "created_at",
        "updated_at",
      ]),
    );
    expect(config.indexes.map((i) => i.config.name)).toEqual(
      expect.arrayContaining([
        "idx_plugin_doc_bindings_plugin",
        "idx_plugin_doc_bindings_library_doc",
        "idx_plugin_doc_bindings_campaign",
        "idx_plugin_doc_bindings_plugin_doc_campaign",
      ]),
    );
  });

  it("define tabela character_registry com colunas e índices esperados", () => {
    expect(getTableName(characterRegistry)).toBe("character_registry");
    const config = getTableConfig(characterRegistry);
    const colNames = config.columns.map((c) => c.name);

    expect(colNames).toEqual(["id", "owner_id", "system_id", "created_at"]);
    expect(characterRegistry.id.primary).toBe(true);
    expect(characterRegistry.ownerId.notNull).toBe(true);
    expect(characterRegistry.systemId.notNull).toBe(true);
    expect(config.indexes.map((i) => i.config.name)).toEqual(
      expect.arrayContaining([
        "idx_character_registry_owner",
        "idx_character_registry_system",
        "idx_character_registry_owner_system",
      ]),
    );
  });

  it("exporta relations Drizzle para as novas tabelas e tabelas core atualizadas", () => {
    expect(installedPluginsRelations).toBeDefined();
    expect(pluginDocumentBindingsRelations).toBeDefined();
    expect(characterRegistryRelations).toBeDefined();
    expect(usersRelations).toBeDefined();
    expect(campaignsRelations).toBeDefined();
    expect(libraryDocumentsRelations).toBeDefined();
  });
});
