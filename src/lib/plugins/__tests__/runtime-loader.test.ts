import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type {
  CharacterCreatorProps,
  LibmorkHostBridge,
  LibmorkPluginDefinition,
} from "@libmork/sdk";
import { PluginRegistry } from "../registry";
import { PluginLoader, buildPluginAssetUrl } from "../runtime-loader";

function createTestPlugin(
  overrides?: Partial<LibmorkPluginDefinition> & {
    id?: string;
    version?: string;
    sdkVersion?: string;
    styles?: string;
  },
): LibmorkPluginDefinition {
  const id = overrides?.id ?? "test-system";
  const version = overrides?.version ?? "1.0.0";
  const sdkVersion = overrides?.sdkVersion ?? "^1.0.0";
  const styles = overrides?.styles;

  const DummySheet = () => React.createElement("div", null, "Sheet");
  const DummyCreator = () => React.createElement("div", null, "Creator");

  return {
    manifest: {
      id,
      name: "Test System",
      version,
      sdkVersion,
      description: "Sistema de testes",
      entries: {
        client: "client.mjs",
        rules: "rules.mjs",
        ...(styles !== undefined ? { styles } : {}),
      },
      permissions: ["characters:read"],
      ...(overrides?.manifest ?? {}),
    },
    rules: overrides?.rules ?? {
      systemId: id,
      characterSchema: z.object({ name: z.string() }),
      computeDerived: (data) => data,
      roll: () => ({ total: 10, dice: [{ sides: 20, value: 10 }], details: "1d20 = 10" }),
      resolveAction: () => ({ success: true }),
      projectSummary: (data) => ({
        name: String(data.name ?? "Sem nome"),
        resources: [],
        conditions: [],
      }),
    },
    character: overrides?.character ?? {
      sheet: DummySheet,
      creator: DummyCreator,
    },
    shield: overrides?.shield,
    components: overrides?.components,
    themes: overrides?.themes,
    onMount: overrides?.onMount,
    onUnmount: overrides?.onUnmount,
  };
}

describe("PluginRegistry", () => {
  it("registra, lista, busca slots, notifica assinantes e remove plugins", () => {
    const registry = new PluginRegistry();
    const events: string[] = [];
    const unsubscribe = registry.subscribeRegistry((event) => {
      events.push(`${event.type}:${event.pluginId}`);
    });

    const plugin = createTestPlugin({ id: "alpha-rpg", version: "1.2.0" });
    registry.registerPlugin(plugin, { source: "builtin" });

    expect(registry.hasPlugin("alpha-rpg")).toBe(true);
    expect(registry.getPlugin("alpha-rpg")?.manifest.version).toBe("1.2.0");
    expect(registry.listPlugins({ source: "builtin" })).toHaveLength(1);
    expect(registry.listPlugins({ source: "runtime" })).toHaveLength(0);
    expect(registry.getPluginSlot("alpha-rpg", "character.sheet")).toBe(plugin.character.sheet);
    expect(registry.getPluginSlot("alpha-rpg", "character.creator")).toBe(
      plugin.character.creator,
    );

    expect(() => registry.registerPlugin(plugin)).toThrow(/já está registrado/i);

    expect(registry.unregisterPlugin("alpha-rpg")).toBe(true);
    expect(registry.unregisterPlugin("alpha-rpg")).toBe(false);
    expect(registry.getPlugin("alpha-rpg")).toBeUndefined();

    unsubscribe();
    registry.registerPlugin(plugin);
    expect(events).toEqual(["register:alpha-rpg", "unregister:alpha-rpg"]);
  });
});

describe("buildPluginAssetUrl", () => {
  it("constrói URLs versionadas seguras e normaliza prefixo ./", () => {
    expect(buildPluginAssetUrl("fallout_2d20", "1.0.0", "./dist/client.mjs")).toBe(
      "/api/plugins/fallout_2d20/v/1.0.0/assets/dist/client.mjs",
    );
    expect(
      buildPluginAssetUrl("fallout_2d20", "1.0.0-beta.1", "styles.css", "https://cdn.test/plugins/"),
    ).toBe("https://cdn.test/plugins/fallout_2d20/v/1.0.0-beta.1/assets/styles.css");
  });

  it("rejeita IDs, versões ou caminhos inseguros", () => {
    expect(() => buildPluginAssetUrl("../evil", "1.0.0", "client.mjs")).toThrow();
    expect(() => buildPluginAssetUrl("valid-id", "1.0", "client.mjs")).toThrow();
    expect(() => buildPluginAssetUrl("valid-id", "1.0.0", "../secret.mjs")).toThrow();
    expect(() => buildPluginAssetUrl("valid-id", "1.0.0", "/etc/passwd")).toThrow();
    expect(() => buildPluginAssetUrl("valid-id", "1.0.0", "sub\\client.mjs")).toThrow();
    expect(() => buildPluginAssetUrl("valid-id", "1.0.0", "client.mjs\0.png")).toThrow();
  });
});

describe("PluginLoader", () => {
  afterEach(() => {
    document.head.querySelectorAll("link[data-plugin-style]").forEach((node) => node.remove());
  });

  it("carrega módulo ESM via importer, injeta CSS e remove ao descarregar", async () => {
    const registry = new PluginRegistry();
    const onMount = vi.fn();
    const onUnmount = vi.fn();
    const plugin = createTestPlugin({
      id: "cyber-rpg",
      version: "1.0.0",
      styles: "styles.css",
      onMount,
      onUnmount,
    });

    const importer = vi.fn(async () => ({ default: plugin }));
    const mockHost = { sdkVersion: "1.0.0" } as unknown as LibmorkHostBridge;
    const loader = new PluginLoader({
      registry,
      importer,
      document,
      getHost: () => mockHost,
    });

    const loaded = await loader.loadPlugin({ id: "cyber-rpg", version: "1.0.0" });
    expect(loaded.manifest.id).toBe("cyber-rpg");
    expect(importer).toHaveBeenCalledTimes(1);
    expect(importer).toHaveBeenCalledWith("/api/plugins/cyber-rpg/v/1.0.0/assets/client.mjs");
    expect(onMount).toHaveBeenCalledWith(mockHost);
    expect(registry.getPluginEntry("cyber-rpg")?.source).toBe("runtime");

    const styleLinks = document.head.querySelectorAll('link[data-plugin-style="cyber-rpg"]');
    expect(styleLinks).toHaveLength(1);
    expect(styleLinks[0]?.getAttribute("href")).toBe(
      "/api/plugins/cyber-rpg/v/1.0.0/assets/styles.css",
    );
    expect(loader.isLoaded("cyber-rpg", "1.0.0")).toBe(true);
    expect(loader.listLoaded()).toEqual([
      {
        id: "cyber-rpg",
        version: "1.0.0",
        clientUrl: "/api/plugins/cyber-rpg/v/1.0.0/assets/client.mjs",
        stylesUrl: "/api/plugins/cyber-rpg/v/1.0.0/assets/styles.css",
      },
    ]);

    const removed = await loader.unloadPlugin("cyber-rpg");
    expect(removed).toBe(true);
    expect(onUnmount).toHaveBeenCalledTimes(1);
    expect(document.head.querySelectorAll('link[data-plugin-style="cyber-rpg"]')).toHaveLength(0);
    expect(registry.hasPlugin("cyber-rpg")).toBe(false);
    expect(loader.isLoaded("cyber-rpg")).toBe(false);
  });

  it("não remove uma entrada built-in quando não existe registro runtime próprio", async () => {
    const registry = new PluginRegistry();
    const builtin = createTestPlugin({ id: "core-system" });
    registry.registerPlugin(builtin, { source: "builtin" });
    const loader = new PluginLoader({ registry, importer: async () => ({}) });

    expect(await loader.unloadPlugin("core-system")).toBe(false);
    expect(registry.getPluginEntry("core-system")?.source).toBe("builtin");
  });

  it("deduplica carregamentos concorrentes por id@version", async () => {
    const registry = new PluginRegistry();
    const plugin = createTestPlugin({ id: "dup-rpg", version: "2.1.0" });

    let resolveImport!: (value: unknown) => void;
    const deferred = new Promise((resolve) => {
      resolveImport = resolve;
    });
    const importer = vi.fn(() => deferred);
    const loader = new PluginLoader({ registry, importer, document });

    const p1 = loader.loadPlugin({ id: "dup-rpg", version: "2.1.0" });
    const p2 = loader.loadPlugin({ id: "dup-rpg", version: "2.1.0" });

    expect(importer).toHaveBeenCalledTimes(1);
    resolveImport({ default: plugin });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(r2);

    // Chamada posterior com a mesma versão reaproveita o plugin já carregado
    const r3 = await loader.loadPlugin({ id: "dup-rpg", version: "2.1.0" });
    expect(r3).toBe(r1);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("atualiza versão substituindo o link de estilo e executando onUnmount da versão antiga", async () => {
    const registry = new PluginRegistry();
    const oldUnmount = vi.fn();
    const pluginV1 = createTestPlugin({
      id: "evo-rpg",
      version: "1.0.0",
      styles: "v1.css",
      onUnmount: oldUnmount,
    });
    const pluginV2 = createTestPlugin({
      id: "evo-rpg",
      version: "2.0.0",
      styles: "v2.css",
    });

    const importer = vi.fn(async (url: string) => {
      if (url.includes("/v/1.0.0/")) return { default: pluginV1 };
      return { default: pluginV2 };
    });

    const loader = new PluginLoader({ registry, importer, document });
    await loader.loadPlugin({ id: "evo-rpg", version: "1.0.0" });
    await loader.loadPlugin({ id: "evo-rpg", version: "2.0.0" });

    expect(oldUnmount).toHaveBeenCalledTimes(1);
    expect(loader.getLoadedVersion("evo-rpg")).toBe("2.0.0");
    const links = document.head.querySelectorAll('link[data-plugin-style="evo-rpg"]');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/api/plugins/evo-rpg/v/2.0.0/assets/v2.css");
  });

  it("faz rollback do CSS se onMount falhar e não registra o plugin", async () => {
    const registry = new PluginRegistry();
    const plugin = createTestPlugin({
      id: "broken-mount",
      version: "1.0.0",
      styles: "styles.css",
      onMount: async () => {
        throw new Error("Erro no onMount");
      },
    });
    const mockHost = { sdkVersion: "1.0.0" } as unknown as LibmorkHostBridge;
    const loader = new PluginLoader({
      registry,
      importer: async () => ({ default: plugin }),
      document,
      getHost: () => mockHost,
    });

    await expect(loader.loadPlugin({ id: "broken-mount", version: "1.0.0" })).rejects.toThrow(
      "Erro no onMount",
    );

    expect(document.head.querySelectorAll('link[data-plugin-style="broken-mount"]')).toHaveLength(
      0,
    );
    expect(registry.hasPlugin("broken-mount")).toBe(false);
    expect(loader.isLoaded("broken-mount")).toBe(false);
  });

  it("rejeita módulos com manifesto incompatível, versão divergente ou slot inválido", async () => {
    const registry = new PluginRegistry();

    const mismatchLoader = new PluginLoader({
      registry,
      importer: async () => ({
        default: createTestPlugin({ id: "other-id", version: "1.0.0" }),
      }),
    });
    await expect(
      mismatchLoader.loadPlugin({ id: "expected-id", version: "1.0.0" }),
    ).rejects.toThrow(/manifest\.id/i);

    const versionMismatchLoader = new PluginLoader({
      registry,
      importer: async () => ({
        default: createTestPlugin({ id: "expected-id", version: "9.9.9" }),
      }),
    });
    await expect(
      versionMismatchLoader.loadPlugin({ id: "expected-id", version: "1.0.0" }),
    ).rejects.toThrow(/manifest\.version/i);

    const incompatibleSdkLoader = new PluginLoader({
      registry,
      importer: async () => ({
        default: createTestPlugin({ id: "expected-id", version: "1.0.0", sdkVersion: "^99.0.0" }),
      }),
    });
    await expect(
      incompatibleSdkLoader.loadPlugin({ id: "expected-id", version: "1.0.0" }),
    ).rejects.toThrow(/sdkVersion/i);

    const badSlotPlugin = createTestPlugin({ id: "bad-slot", version: "1.0.0" });
    badSlotPlugin.character.creator =
      "nao-e-componente" as unknown as React.ComponentType<CharacterCreatorProps>;
    const badSlotLoader = new PluginLoader({
      registry,
      importer: async () => ({ default: badSlotPlugin }),
    });
    await expect(
      badSlotLoader.loadPlugin({ id: "bad-slot", version: "1.0.0" }),
    ).rejects.toThrow(/character\.creator/i);
  });
});
