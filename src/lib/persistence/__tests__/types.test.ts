import { describe, it, expect } from "vitest";
import {
  MONGO_COLLECTIONS,
  assertSafeFieldPath,
  buildPrefixedSetPatch,
  campaignSystemStateDocumentSchema,
  characterSheetDocumentSchema,
  compendiumEntryDocumentSchema,
  createCharacterSheetInputSchema,
  createCompendiumEntryInputSchema,
  createSessionLogInputSchema,
  pluginManifestDocumentSchema,
  sessionLogDocumentSchema,
  themeDocumentSchema,
  upsertThemeInputSchema,
  upsertUserPreferencesInputSchema,
  userPreferencesDocumentSchema,
} from "../types";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN_ID = "22222222-2222-4222-8222-222222222222";
const DOC_ID = "33333333-3333-4333-8333-333333333333";

const validColors = {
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
    primary: "#a855f7",
    vibrant: "#c084fc",
    hover: "#d8b4fe",
    dark: "#7e22ce",
    glow: "rgba(168, 85, 247, 0.2)",
  },
};

describe("persistence/types — coleções e validação de field paths", () => {
  it("expõe os 7 nomes de coleções MongoDB esperados", () => {
    expect(Object.values(MONGO_COLLECTIONS)).toEqual([
      "themes",
      "user_preferences",
      "character_sheets",
      "compendium_entries",
      "campaign_system_states",
      "session_logs",
      "plugin_manifests",
    ]);
  });

  it("aceita field paths seguros (incluindo dot-notation e hífen) e rejeita operadores/prototype pollution", () => {
    expect(() => assertSafeFieldPath("resources.hp.current")).not.toThrow();
    expect(() => assertSafeFieldPath("special_stats.vault-dweller")).not.toThrow();

    expect(buildPrefixedSetPatch("data", { "hp.current": 12, caps: 50 })).toEqual({
      "data.hp.current": 12,
      "data.caps": 50,
    });

    expect(() => assertSafeFieldPath("")).toThrow();
    expect(() => assertSafeFieldPath("$set")).toThrow();
    expect(() => assertSafeFieldPath("data.$where")).toThrow();
    expect(() => assertSafeFieldPath("__proto__.polluted")).toThrow();
    expect(() => assertSafeFieldPath("nested.constructor.name")).toThrow();
    expect(() => assertSafeFieldPath("nested.prototype")).toThrow();
    expect(() => assertSafeFieldPath(".leadingDot")).toThrow();
    expect(() => assertSafeFieldPath("trailingDot.")).toThrow();
  });
});

describe("persistence/types — schemas Zod v4 dos 7 documentos", () => {
  it("valida ThemeDocument e UpsertThemeInput com defaults", () => {
    const parsedInput = upsertThemeInputSchema.parse({
      themeId: "plugin:fallout_2d20:vault-tec",
      name: "Vault-Tec",
      systemId: "fallout_2d20",
      mode: "dark",
      colors: validColors,
      fonts: {
        heading: "Overseer, sans-serif",
        body: "sans-serif",
        headingId: "overseer",
        bodyId: "sans",
      },
      origin: "plugin",
    });

    expect(parsedInput.target).toBe("both");
    expect(parsedInput.version).toBe(1);
    expect(parsedInput.ownerId).toBeNull();
    expect(parsedInput.scopeClass).toBeNull();

    const now = new Date();
    const doc = themeDocumentSchema.parse({
      ...parsedInput,
      _id: DOC_ID,
      createdAt: now,
      updatedAt: now,
    });
    expect(doc.themeId).toBe("plugin:fallout_2d20:vault-tec");

    expect(() =>
      upsertThemeInputSchema.parse({
        ...parsedInput,
        target: "invalid_target",
      }),
    ).toThrow();
  });

  it("valida UserPreferencesDocument e UpsertUserPreferencesInput com z.record(z.string(), ...)", () => {
    const prefsInput = upsertUserPreferencesInputSchema.parse({
      themeId: "default-dark",
      shieldConfigByCampaign: {
        [CAMPAIGN_ID]: { activeTab: "combat", sidebarCollapsed: false },
      },
      customOverrides: { showDiceTray: true },
    });

    expect(prefsInput.shieldConfigByCampaign?.[CAMPAIGN_ID]).toEqual({
      activeTab: "combat",
      sidebarCollapsed: false,
    });

    const now = new Date();
    const doc = userPreferencesDocumentSchema.parse({
      _id: DOC_ID,
      userId: USER_ID,
      createdAt: now,
      updatedAt: now,
    });

    expect(doc.themeId).toBeNull();
    expect(doc.shieldConfigByCampaign).toEqual({});
    expect(doc.customOverrides).toEqual({});

    expect(() =>
      userPreferencesDocumentSchema.parse({
        _id: DOC_ID,
        userId: "not-a-uuid",
        createdAt: now,
        updatedAt: now,
      }),
    ).toThrow();
  });

  it("valida CharacterSheetDocument e CreateCharacterSheetInput", () => {
    const input = createCharacterSheetInputSchema.parse({
      systemId: "fallout_2d20",
      ownerId: USER_ID,
      summary: {
        name: "Courier Six",
        level: 4,
        resources: [{ key: "hp", label: "HP", current: 18, max: 20 }],
      },
      data: {
        origin: "vault_dweller",
        attributes: { strength: 6, perception: 8 },
      },
    });

    expect(input.schemaVersion).toBe(1);
    expect(input.campaignId).toBeNull();
    expect(input.summary.conditions).toEqual([]);
    expect(input.summary.status).toBe("active");

    const now = new Date();
    const full = characterSheetDocumentSchema.parse({
      ...input,
      _id: DOC_ID,
      createdAt: now,
      updatedAt: now,
    });
    expect(full.summary.name).toBe("Courier Six");

    expect(() =>
      createCharacterSheetInputSchema.parse({
        systemId: "",
        ownerId: USER_ID,
        summary: { name: "Sem sistema" },
        data: {},
      }),
    ).toThrow();
  });

  it("valida CompendiumEntryDocument e CreateCompendiumEntryInput", () => {
    const input = createCompendiumEntryInputSchema.parse({
      systemId: "pf2e",
      collectionType: "spells",
      origin: "plugin_seed",
      slug: "fireball",
      name: "Fireball",
      tags: ["evocation", "fire"],
      data: { rank: 3, tradition: ["arcane", "primal"] },
    });

    expect(input.campaignId).toBeNull();
    expect(input.ownerId).toBeNull();
    expect(input.imageUrl).toBeNull();
    expect(input.translation).toBeNull();

    const now = new Date();
    const doc = compendiumEntryDocumentSchema.parse({
      ...input,
      _id: DOC_ID,
      createdAt: now,
      updatedAt: now,
    });
    expect(doc.slug).toBe("fireball");

    expect(() =>
      createCompendiumEntryInputSchema.parse({
        ...input,
        origin: "unknown_origin",
      }),
    ).toThrow();
  });

  it("valida CampaignSystemStateDocument", () => {
    const now = new Date();
    const doc = campaignSystemStateDocumentSchema.parse({
      _id: DOC_ID,
      campaignId: CAMPAIGN_ID,
      systemId: "fallout_2d20",
      state: { partyAP: 3, maxPartyAP: 6, overseerAP: 2 },
      createdAt: now,
      updatedAt: now,
    });

    expect(doc.schemaVersion).toBe(1);
    expect(doc.state).toEqual({ partyAP: 3, maxPartyAP: 6, overseerAP: 2 });

    expect(() =>
      campaignSystemStateDocumentSchema.parse({
        _id: DOC_ID,
        campaignId: "invalid",
        systemId: "fallout_2d20",
        state: {},
        createdAt: now,
        updatedAt: now,
      }),
    ).toThrow();
  });

  it("valida SessionLogDocument e CreateSessionLogInput", () => {
    const input = createSessionLogInputSchema.parse({
      campaignId: CAMPAIGN_ID,
      systemId: "missing_zero",
      actorType: "player",
      actorName: "Helena",
      action: "EPIPHANY_TRIGGERED",
      payload: { dice: [6, 6], clueCount: 2 },
    });

    expect(input.actorId).toBeNull();
    expect(input.description).toBeNull();

    const doc = sessionLogDocumentSchema.parse({
      ...input,
      _id: DOC_ID,
      createdAt: new Date(),
    });
    expect(doc.action).toBe("EPIPHANY_TRIGGERED");

    expect(() =>
      createSessionLogInputSchema.parse({
        ...input,
        actorType: "alien",
      }),
    ).toThrow();
  });

  it("valida PluginManifestDocument", () => {
    const now = new Date();
    const doc = pluginManifestDocumentSchema.parse({
      _id: "fallout_2d20@1.2.0",
      pluginId: "fallout_2d20",
      version: "1.2.0",
      sdkVersion: "1.0.0",
      name: "Fallout 2d20",
      compendiums: [{ collectionType: "weapons", label: "Weapons" }],
      documents: [
        {
          docKey: "core-rulebook",
          title: "Fallout 2d20 Core Rulebook",
          sourceType: "user-slot",
          bookmarks: [{ key: "combat", label: "Combat", page: 24 }],
        },
      ],
      themes: ["plugin:fallout_2d20:vault-tec"],
      installedAt: now,
      updatedAt: now,
    });

    expect(doc.documents[0]?.bookmarks[0]?.page).toBe(24);
    expect(doc.categories).toEqual([]);
    expect(doc.rawManifest).toEqual({});

    expect(() =>
      pluginManifestDocumentSchema.parse({
        _id: "bad@1.0.0",
        pluginId: "bad",
        version: "1.0.0",
        sdkVersion: "1.0.0",
        name: "Bad",
        documents: [
          {
            docKey: "core",
            title: "Core",
            sourceType: "user-slot",
            bookmarks: [{ key: "p0", label: "Zero", page: 0 }],
          },
        ],
        installedAt: now,
        updatedAt: now,
      }),
    ).toThrow();
  });
});
