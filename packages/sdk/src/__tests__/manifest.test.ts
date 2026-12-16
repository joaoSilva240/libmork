import { describe, it, expect } from "vitest";
import {
  LIBMORK_SDK_VERSION,
  isSdkVersionCompatible,
  validatePluginManifest,
  type PluginManifest,
  type PluginThemeTokens,
} from "@libmork/sdk";

function createValidThemeTokens(): PluginThemeTokens {
  return {
    mode: "dark",
    colors: {
      dominant: {
        pure: "#000000",
        deep: "#09090b",
        dark: "#121217",
        container: "#1a1a24",
        border: "#272730",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#f4f4f7",
        muted: "#d1d1db",
        border: "#3f3f4e",
        card: "#16161f",
      },
      accent: {
        primary: "#22c55e",
        vibrant: "#4ade80",
        hover: "#86efac",
        dark: "#15803d",
        glow: "rgba(34, 197, 94, 0.25)",
      },
    },
    wcag: {
      level: "AAA",
      isAaaCompliant: true,
      textOnDeepRatio: 19.8,
    },
  };
}

function createValidManifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
  return {
    id: "fallout_2d20",
    name: "Fallout 2d20",
    version: "1.2.0",
    sdkVersion: "^1.0.0",
    description: "Sistema Fallout 2d20 para o Libmork.",
    author: {
      name: "Libmork Team",
      email: "plugins@libmork.dev",
      url: "https://libmork.dev",
    },
    license: "MIT",
    homepage: "https://github.com/joaoSilva240/libmork-system-fallout-2d20",
    categories: ["post-apocalyptic", "2d20"],
    tags: ["fallout", "2d20"],
    icon: "assets/icon.png",
    screenshots: ["assets/sheet.png", "https://example.com/preview.png"],
    schemaVersion: 1,
    characterJsonSchema: {
      type: "object",
      required: ["name", "level"],
      properties: {
        name: { type: "string" },
        level: { type: "number" },
      },
    },
    entries: {
      client: "./client.mjs",
      rules: "./rules.mjs",
      styles: "./styles.css",
    },
    permissions: [
      "characters:read",
      "characters:write",
      "campaign:state:read",
      "campaign:state:write",
      "compendium:read",
      "realtime:emit",
      "realtime:subscribe",
      "dice3d:roll",
      "pdf:open",
      "theme:apply",
    ],
    capabilities: {
      characterSheet: true,
      characterCreator: true,
      publicSheet: true,
      actorOverlay: true,
      shieldPanels: true,
      sessionLogItem: true,
      diceRoller: true,
      compendiumEditor: true,
      d20Combat: false,
      securityLevel: "level1_declarative",
    },
    themes: [
      {
        id: "pipboy-green",
        label: "Pip-Boy Verde",
        target: "sheet",
        tokens: createValidThemeTokens(),
        cssFile: "styles/pipboy.css",
        isDefault: true,
      },
      {
        id: "vault-tec",
        label: "Vault-Tec",
        target: "shield",
        tokensFile: "themes/vault-tec.json",
      },
    ],
    fonts: [
      {
        family: "Overseer",
        file: "assets/fonts/overseer.woff2",
        format: "woff2",
        headingOnly: true,
      },
    ],
    compendiums: [
      {
        collectionType: "weapons",
        label: "Armas",
        singularLabel: "Arma",
        seedFile: "compendiums/weapons.json",
        itemSchema: {
          type: "object",
          properties: {
            damageDice: { type: "number" },
            ammoType: { type: "string" },
          },
        },
        searchableFields: ["name", "ammoType"],
        facetFields: ["rarity"],
        tradable: true,
      },
    ],
    documents: [
      {
        docKey: "quick-start",
        title: "Guia Rápido SRD",
        language: "pt-BR",
        source: {
          type: "bundled",
          path: "docs/quick-start.pdf",
          license: "CC-BY-4.0",
          checksumSha256: "a".repeat(64),
        },
        bookmarks: [
          {
            key: "combat-dice",
            label: "Dados de Combate",
            page: 14,
            section: "Combate",
          },
        ],
      },
      {
        docKey: "core-rulebook",
        title: "Livro Básico Oficial",
        source: {
          type: "user-slot",
          expectedEdition: "1st Printing",
          publisher: "Modiphius",
          purchaseUrl: "https://example.com/core-book",
          required: false,
        },
        bookmarks: [
          {
            key: "perks",
            label: "Perks",
            page: 56,
          },
          {
            key: "radiation",
            label: "Radiação",
            page: 38,
          },
        ],
      },
      {
        docKey: "errata",
        title: "Errata Online",
        source: {
          type: "external",
          url: "https://example.com/errata.pdf",
          license: "Open",
        },
      },
    ],
    metadata: {
      publisherSupport: "community",
    },
    ...overrides,
  };
}

describe("validatePluginManifest", () => {
  it("valida um manifesto completo com temas, fontes, compêndios e PDFs", () => {
    const manifest = createValidManifest();
    const result = validatePluginManifest(manifest);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.id).toBe("fallout_2d20");
      expect(result.data.documents).toHaveLength(3);
      expect(result.data.themes).toHaveLength(2);
      expect(result.data.compendiums).toHaveLength(1);
    }
  });

  it("rejeita id, version ou sdkVersion inválidos", () => {
    const badId = validatePluginManifest(createValidManifest({ id: "Invalid_ID" }));
    expect(badId.ok).toBe(false);

    const shortId = validatePluginManifest(createValidManifest({ id: "a" }));
    expect(shortId.ok).toBe(false);

    const badVersion = validatePluginManifest(createValidManifest({ version: "1.0" }));
    expect(badVersion.ok).toBe(false);

    const badSdk = validatePluginManifest(createValidManifest({ sdkVersion: "^1.0" }));
    expect(badSdk.ok).toBe(false);
  });

  it("bloqueia path traversal, caminhos absolutos e backslashes em entries e assets", () => {
    const traversal = validatePluginManifest(
      createValidManifest({
        entries: { client: "../escape.mjs", rules: "./rules.mjs" },
      }),
    );
    expect(traversal.ok).toBe(false);

    const absolute = validatePluginManifest(
      createValidManifest({
        entries: { client: "/app/client.mjs", rules: "./rules.mjs" },
      }),
    );
    expect(absolute.ok).toBe(false);

    const backslash = validatePluginManifest(
      createValidManifest({
        entries: { client: "dist\\client.mjs", rules: "./rules.mjs" },
      }),
    );
    expect(backslash.ok).toBe(false);

    const windowsDrive = validatePluginManifest(
      createValidManifest({
        entries: { client: "C:/client.mjs", rules: "./rules.mjs" },
      }),
    );
    expect(windowsDrive.ok).toBe(false);
  });

  it("valida regras de documentos bundled, external e user-slot", () => {
    const nonPdfBundled = validatePluginManifest(
      createValidManifest({
        documents: [
          {
            docKey: "srd",
            title: "SRD",
            source: { type: "bundled", path: "docs/srd.txt" },
          },
        ],
      }),
    );
    expect(nonPdfBundled.ok).toBe(false);

    const traversalBundled = validatePluginManifest(
      createValidManifest({
        documents: [
          {
            docKey: "srd",
            title: "SRD",
            source: { type: "bundled", path: "docs/../../secret.pdf" },
          },
        ],
      }),
    );
    expect(traversalBundled.ok).toBe(false);

    const badChecksum = validatePluginManifest(
      createValidManifest({
        documents: [
          {
            docKey: "srd",
            title: "SRD",
            source: {
              type: "bundled",
              path: "docs/srd.pdf",
              checksumSha256: "not-a-sha256",
            },
          },
        ],
      }),
    );
    expect(badChecksum.ok).toBe(false);

    const badExternalUrl = validatePluginManifest(
      createValidManifest({
        documents: [
          {
            docKey: "ext",
            title: "External",
            source: { type: "external", url: "javascript:alert(1)" },
          },
        ],
      }),
    );
    expect(badExternalUrl.ok).toBe(false);

    const badBookmarkPage = validatePluginManifest(
      createValidManifest({
        documents: [
          {
            docKey: "core",
            title: "Core",
            source: { type: "user-slot" },
            bookmarks: [{ key: "intro", label: "Intro", page: 0 }],
          },
        ],
      }),
    );
    expect(badBookmarkPage.ok).toBe(false);

    const duplicateBookmark = validatePluginManifest(
      createValidManifest({
        documents: [
          {
            docKey: "core",
            title: "Core",
            source: { type: "user-slot" },
            bookmarks: [
              { key: "intro", label: "Intro 1", page: 1 },
              { key: "intro", label: "Intro 2", page: 2 },
            ],
          },
        ],
      }),
    );
    expect(duplicateBookmark.ok).toBe(false);

    const duplicateDocKey = validatePluginManifest(
      createValidManifest({
        documents: [
          { docKey: "core", title: "Core A", source: { type: "user-slot" } },
          { docKey: "core", title: "Core B", source: { type: "user-slot" } },
        ],
      }),
    );
    expect(duplicateDocKey.ok).toBe(false);
  });

  it("valida temas, compêndios e permissões incluindo level2_worker", () => {
    const themeWithoutTokens = validatePluginManifest(
      createValidManifest({
        themes: [
          {
            id: "empty-theme",
            label: "Sem Tokens",
            target: "both",
          },
        ],
      }),
    );
    expect(themeWithoutTokens.ok).toBe(false);

    const duplicateThemes = validatePluginManifest(
      createValidManifest({
        themes: [
          { id: "dup", label: "A", target: "sheet", tokensFile: "themes/a.json" },
          { id: "dup", label: "B", target: "shield", tokensFile: "themes/b.json" },
        ],
      }),
    );
    expect(duplicateThemes.ok).toBe(false);

    const duplicateCompendiums = validatePluginManifest(
      createValidManifest({
        compendiums: [
          { collectionType: "spells", label: "Magias" },
          { collectionType: "spells", label: "Feitiços" },
        ],
      }),
    );
    expect(duplicateCompendiums.ok).toBe(false);

    const unknownPermission = validatePluginManifest({
      ...createValidManifest(),
      permissions: ["admin:root"],
    });
    expect(unknownPermission.ok).toBe(false);

    const workerWithoutPerm = validatePluginManifest(
      createValidManifest({
        permissions: ["characters:read"],
        capabilities: { securityLevel: "level2_worker" },
      }),
    );
    expect(workerWithoutPerm.ok).toBe(false);
    if (!workerWithoutPerm.ok) {
      expect(workerWithoutPerm.issues.some((i) => i.path === "permissions")).toBe(true);
    }

    const workerWithPerm = validatePluginManifest(
      createValidManifest({
        permissions: ["characters:read", "rules:worker"],
        capabilities: { securityLevel: "level2_worker" },
      }),
    );
    expect(workerWithPerm.ok).toBe(true);
  });
});

describe("isSdkVersionCompatible", () => {
  it("usa LIBMORK_SDK_VERSION por padrão e avalia versões exatas", () => {
    expect(isSdkVersionCompatible(`^${LIBMORK_SDK_VERSION}`)).toBe(true);
    expect(isSdkVersionCompatible("1.0.0", "1.0.0")).toBe(true);
    expect(isSdkVersionCompatible("=1.0.0", "1.0.1")).toBe(false);
  });

  it("avalia corretamente faixas caret (^), tilde (~) e comparadores", () => {
    expect(isSdkVersionCompatible("^1.2.3", "1.2.3")).toBe(true);
    expect(isSdkVersionCompatible("^1.2.3", "1.9.0")).toBe(true);
    expect(isSdkVersionCompatible("^1.2.3", "1.2.2")).toBe(false);
    expect(isSdkVersionCompatible("^1.2.3", "2.0.0")).toBe(false);

    expect(isSdkVersionCompatible("^0.2.3", "0.2.9")).toBe(true);
    expect(isSdkVersionCompatible("^0.2.3", "0.3.0")).toBe(false);
    expect(isSdkVersionCompatible("^0.0.3", "0.0.3")).toBe(true);
    expect(isSdkVersionCompatible("^0.0.3", "0.0.4")).toBe(false);

    expect(isSdkVersionCompatible("~1.2.3", "1.2.9")).toBe(true);
    expect(isSdkVersionCompatible("~1.2.3", "1.3.0")).toBe(false);

    expect(isSdkVersionCompatible(">=1.0.0 <2.0.0", "1.5.0")).toBe(true);
    expect(isSdkVersionCompatible(">=1.0.0 <2.0.0", "2.0.0")).toBe(false);
    expect(isSdkVersionCompatible(">1.0.0 <=1.2.0", "1.2.0")).toBe(true);
    expect(isSdkVersionCompatible("^1.0.0 || ^2.0.0", "2.3.1")).toBe(true);
    expect(isSdkVersionCompatible("^1.0.0 || ^2.0.0", "3.0.0")).toBe(false);
  });

  it("respeita prereleases e rejeita entradas malformadas", () => {
    expect(isSdkVersionCompatible("^1.0.0", "2.0.0-alpha.1")).toBe(false);
    expect(isSdkVersionCompatible("^1.0.0", "1.0.0-alpha.1")).toBe(false);
    expect(isSdkVersionCompatible("^1.2.0-alpha.1", "1.2.0-alpha.2")).toBe(true);
    expect(isSdkVersionCompatible("^1.2.0-alpha.1", "1.2.0")).toBe(true);

    expect(isSdkVersionCompatible("", "1.0.0")).toBe(false);
    expect(isSdkVersionCompatible("not-semver", "1.0.0")).toBe(false);
    expect(isSdkVersionCompatible("^1.0.0", "bad")).toBe(false);
  });
});
