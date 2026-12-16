import {
  defineLibmorkPlugin,
  type ActorOverlayProps,
  type CharacterCardProps,
  type CharacterCreatorProps,
  type CharacterSheetProps,
  type CompendiumEditorProps,
  type DiceRollerModalProps,
  type LibmorkPluginDefinition,
  type PublicSheetProps,
  type SessionLogItemProps,
  type ShieldMainViewProps,
  type ShieldPanelDefinition,
} from "@libmork/sdk";
import type * as React from "react";

export type PluginRegistrationSource = "builtin" | "runtime";

export interface RegisteredPluginEntry {
  definition: LibmorkPluginDefinition;
  source: PluginRegistrationSource;
  registeredAt: string;
}

export interface PluginSlotMap {
  "character.creator": React.ComponentType<CharacterCreatorProps>;
  "character.card": React.ComponentType<CharacterCardProps>;
  "character.sheet": React.ComponentType<CharacterSheetProps>;
  "character.publicSheet": React.ComponentType<PublicSheetProps>;
  "character.actorOverlay": React.ComponentType<ActorOverlayProps>;
  "shield.panels": ShieldPanelDefinition[];
  "shield.mainView": React.ComponentType<ShieldMainViewProps>;
  "shield.sessionLogItem": React.ComponentType<SessionLogItemProps>;
  "components.diceRoller": React.ComponentType<DiceRollerModalProps>;
  "components.compendiumEditor": React.ComponentType<CompendiumEditorProps>;
  "components.skillTree": React.ComponentType<Record<string, unknown>>;
  "components.catalogPicker": React.ComponentType<Record<string, unknown>>;
}

export type PluginSlotKey = keyof PluginSlotMap;

export type PluginRegistryEvent =
  | {
      type: "register";
      pluginId: string;
      plugin: LibmorkPluginDefinition;
      source: PluginRegistrationSource;
    }
  | {
      type: "unregister";
      pluginId: string;
    };

export type PluginRegistryListener = (event: PluginRegistryEvent) => void;

export interface RegisterPluginOptions {
  source?: PluginRegistrationSource;
  overwrite?: boolean;
}

export interface ListPluginsFilter {
  source?: PluginRegistrationSource;
}

/**
 * Registro central de plugins built-in e carregados em runtime.
 * Seguro para execução tanto no cliente quanto no servidor.
 */
export class PluginRegistry {
  private readonly entries = new Map<string, RegisteredPluginEntry>();
  private readonly listeners = new Set<PluginRegistryListener>();

  registerPlugin(
    definition: LibmorkPluginDefinition,
    options?: RegisterPluginOptions,
  ): LibmorkPluginDefinition {
    const validated = defineLibmorkPlugin(definition);
    const pluginId = validated.manifest.id;
    const overwrite = options?.overwrite ?? false;
    const source: PluginRegistrationSource = options?.source ?? "builtin";

    if (this.entries.has(pluginId) && !overwrite) {
      throw new Error(`Plugin "${pluginId}" já está registrado.`);
    }

    this.entries.set(pluginId, {
      definition: validated,
      source,
      registeredAt: new Date().toISOString(),
    });

    this.notify({
      type: "register",
      pluginId,
      plugin: validated,
      source,
    });

    return validated;
  }

  unregisterPlugin(pluginId: string): boolean {
    const existed = this.entries.delete(pluginId);
    if (!existed) {
      return false;
    }

    this.notify({
      type: "unregister",
      pluginId,
    });

    return true;
  }

  getPlugin(pluginId: string): LibmorkPluginDefinition | undefined {
    return this.entries.get(pluginId)?.definition;
  }

  getPluginEntry(pluginId: string): RegisteredPluginEntry | undefined {
    return this.entries.get(pluginId);
  }

  hasPlugin(pluginId: string): boolean {
    return this.entries.has(pluginId);
  }

  listPlugins(filter?: ListPluginsFilter): LibmorkPluginDefinition[] {
    return this.listPluginEntries(filter).map((entry) => entry.definition);
  }

  listPluginEntries(filter?: ListPluginsFilter): RegisteredPluginEntry[] {
    const all = Array.from(this.entries.values());
    if (!filter?.source) {
      return all;
    }
    return all.filter((entry) => entry.source === filter.source);
  }

  getPluginSlot<K extends PluginSlotKey>(pluginId: string, slot: K): PluginSlotMap[K] | undefined {
    const plugin = this.entries.get(pluginId)?.definition;
    if (!plugin) {
      return undefined;
    }

    switch (slot) {
      case "character.creator":
        return plugin.character.creator as PluginSlotMap[K] | undefined;
      case "character.card":
        return plugin.character.card as PluginSlotMap[K] | undefined;
      case "character.sheet":
        return plugin.character.sheet as PluginSlotMap[K] | undefined;
      case "character.publicSheet":
        return plugin.character.publicSheet as PluginSlotMap[K] | undefined;
      case "character.actorOverlay":
        return plugin.character.actorOverlay as PluginSlotMap[K] | undefined;
      case "shield.panels":
        return plugin.shield?.panels as PluginSlotMap[K] | undefined;
      case "shield.mainView":
        return plugin.shield?.mainView as PluginSlotMap[K] | undefined;
      case "shield.sessionLogItem":
        return plugin.shield?.sessionLogItem as PluginSlotMap[K] | undefined;
      case "components.diceRoller":
        return plugin.components?.diceRoller as PluginSlotMap[K] | undefined;
      case "components.compendiumEditor":
        return plugin.components?.compendiumEditor as PluginSlotMap[K] | undefined;
      case "components.skillTree":
        return plugin.components?.skillTree as PluginSlotMap[K] | undefined;
      case "components.catalogPicker":
        return plugin.components?.catalogPicker as PluginSlotMap[K] | undefined;
      default:
        return undefined;
    }
  }

  subscribeRegistry(listener: PluginRegistryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  clear(): void {
    const ids = Array.from(this.entries.keys());
    this.entries.clear();
    for (const pluginId of ids) {
      this.notify({ type: "unregister", pluginId });
    }
  }

  private notify(event: PluginRegistryEvent): void {
    for (const listener of Array.from(this.listeners)) {
      listener(event);
    }
  }
}

const globalForPlugins = globalThis as unknown as {
  __libmorkPluginRegistry?: PluginRegistry;
};

export const defaultPluginRegistry: PluginRegistry =
  globalForPlugins.__libmorkPluginRegistry ?? new PluginRegistry();

if (typeof globalThis !== "undefined") {
  globalForPlugins.__libmorkPluginRegistry = defaultPluginRegistry;
}

export function registerPlugin(
  definition: LibmorkPluginDefinition,
  options?: RegisterPluginOptions,
): LibmorkPluginDefinition {
  return defaultPluginRegistry.registerPlugin(definition, options);
}

export function unregisterPlugin(pluginId: string): boolean {
  return defaultPluginRegistry.unregisterPlugin(pluginId);
}

export function getPlugin(pluginId: string): LibmorkPluginDefinition | undefined {
  return defaultPluginRegistry.getPlugin(pluginId);
}

export function listPlugins(filter?: ListPluginsFilter): LibmorkPluginDefinition[] {
  return defaultPluginRegistry.listPlugins(filter);
}

export function getPluginSlot<K extends PluginSlotKey>(
  pluginId: string,
  slot: K,
): PluginSlotMap[K] | undefined {
  return defaultPluginRegistry.getPluginSlot(pluginId, slot);
}

export function subscribeRegistry(listener: PluginRegistryListener): () => void {
  return defaultPluginRegistry.subscribeRegistry(listener);
}
