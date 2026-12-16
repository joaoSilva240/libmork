// =============================================================================
// Libmork — Schemas Zod v4 e Tipos da Persistência Poliglota (MongoDB)
// =============================================================================

import { z } from "zod";

export const MONGO_COLLECTIONS = {
  THEMES: "themes",
  USER_PREFERENCES: "user_preferences",
  CHARACTER_SHEETS: "character_sheets",
  COMPENDIUM_ENTRIES: "compendium_entries",
  CAMPAIGN_SYSTEM_STATES: "campaign_system_states",
  SESSION_LOGS: "session_logs",
  PLUGIN_MANIFESTS: "plugin_manifests",
} as const;

export type MongoCollectionName = (typeof MONGO_COLLECTIONS)[keyof typeof MONGO_COLLECTIONS];

const SAFE_FIELD_PATH_REGEX = /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$/;
const FORBIDDEN_PATH_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Valida caminhos de campo dot-notation para evitar injeção de operadores ($)
 * ou poluição de protótipo em atualizações parciais no MongoDB.
 */
export function assertSafeFieldPath(path: string): void {
  if (!path || path.includes("$") || !SAFE_FIELD_PATH_REGEX.test(path)) {
    throw new Error(`Invalid MongoDB field path: "${path}"`);
  }
  const segments = path.split(".");
  for (const segment of segments) {
    if (FORBIDDEN_PATH_SEGMENTS.has(segment)) {
      throw new Error(`Forbidden MongoDB field path segment "${segment}" in "${path}"`);
    }
  }
}

export function buildPrefixedSetPatch(
  prefix: string,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  assertSafeFieldPath(prefix);
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    assertSafeFieldPath(key);
    patch[`${prefix}.${key}`] = value;
  }
  return patch;
}

// =============================================================================
// 1. Themes (`themes`)
// =============================================================================

export const themeTargetSchema = z.enum(["shield", "sheet", "both"]);
export const themeModeSchema = z.enum(["dark", "light"]);
export const themeOriginSchema = z.enum(["core", "plugin", "user"]);

export const borderRadiusSizeSchema = z.enum(["none", "sm", "md", "lg", "xl", "full"]);
export const textScaleSizeSchema = z.enum(["sm", "md", "lg", "xl"]);
export const iconScaleSizeSchema = z.enum(["sm", "md", "lg"]);

export const themeColorsSchema = z.object({
  dominant: z.object({
    pure: z.string().min(1),
    deep: z.string().min(1),
    dark: z.string().min(1),
    container: z.string().min(1),
    border: z.string().min(1),
  }),
  secondary: z.object({
    pure: z.string().min(1),
    offwhite: z.string().min(1),
    muted: z.string().min(1),
    border: z.string().min(1),
    card: z.string().min(1),
  }),
  accent: z.object({
    primary: z.string().min(1),
    vibrant: z.string().min(1),
    hover: z.string().min(1),
    dark: z.string().min(1),
    glow: z.string().min(1),
  }),
});

export const themeFontFaceSchema = z.object({
  family: z.string().min(1),
  src: z.string().min(1),
  weight: z.string().optional(),
  style: z.string().optional(),
  format: z.string().optional(),
});

export const themeFontsSchema = z.object({
  heading: z.string().min(1),
  body: z.string().min(1),
  headingId: z.string().optional(),
  bodyId: z.string().optional(),
  presetId: z.string().optional(),
  customFaces: z.array(themeFontFaceSchema).optional(),
});

export const themeUiSchema = z.object({
  borderRadius: borderRadiusSizeSchema.default("lg"),
  textScale: textScaleSizeSchema.default("md"),
  iconScale: iconScaleSizeSchema.default("md"),
});

export const themeUiPartialSchema = z.object({
  borderRadius: borderRadiusSizeSchema.optional(),
  textScale: textScaleSizeSchema.optional(),
  iconScale: iconScaleSizeSchema.optional(),
});

export const themeDocumentSchema = z.object({
  _id: z.string().min(1),
  themeId: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  description: z.string().optional(),
  systemId: z.string().min(1).max(64).nullable().default(null),
  target: themeTargetSchema.default("both"),
  mode: themeModeSchema,
  badge: z.string().optional(),
  colors: themeColorsSchema,
  fonts: themeFontsSchema,
  ui: themeUiSchema.optional(),
  scopeClass: z.string().max(120).nullable().default(null),
  customCss: z.string().optional(),
  origin: themeOriginSchema,
  ownerId: z.string().uuid().nullable().default(null),
  version: z.number().int().min(1).default(1),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const upsertThemeInputSchema = themeDocumentSchema
  .omit({ createdAt: true, updatedAt: true })
  .extend({
    _id: z.string().min(1).optional(),
  });

export type ThemeTarget = z.infer<typeof themeTargetSchema>;
export type ThemeMode = z.infer<typeof themeModeSchema>;
export type ThemeOrigin = z.infer<typeof themeOriginSchema>;
export type ThemeDocument = z.infer<typeof themeDocumentSchema>;
export type UpsertThemeInput = z.input<typeof upsertThemeInputSchema>;

// =============================================================================
// 2. User Preferences (`user_preferences`)
// =============================================================================

export const userPreferencesFontsSchema = z.object({
  headingId: z.string().optional(),
  bodyId: z.string().optional(),
  presetId: z.string().optional(),
});

export const userPreferencesDocumentSchema = z.object({
  _id: z.string().min(1),
  userId: z.string().uuid(),
  themeId: z.string().min(1).max(120).nullable().default(null),
  sheetThemeId: z.string().min(1).max(120).nullable().default(null),
  shieldThemeId: z.string().min(1).max(120).nullable().default(null),
  fonts: userPreferencesFontsSchema.optional(),
  ui: themeUiPartialSchema.optional(),
  shieldConfigByCampaign: z.record(z.string(), z.record(z.string(), z.unknown())).default({}),
  customOverrides: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const upsertUserPreferencesInputSchema = z.object({
  themeId: z.string().min(1).max(120).nullable().optional(),
  sheetThemeId: z.string().min(1).max(120).nullable().optional(),
  shieldThemeId: z.string().min(1).max(120).nullable().optional(),
  fonts: userPreferencesFontsSchema.optional(),
  ui: themeUiPartialSchema.optional(),
  shieldConfigByCampaign: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  customOverrides: z.record(z.string(), z.unknown()).optional(),
});

export type UserPreferencesDocument = z.infer<typeof userPreferencesDocumentSchema>;
export type UpsertUserPreferencesInput = z.input<typeof upsertUserPreferencesInputSchema>;

// =============================================================================
// 3. Character Sheets (`character_sheets`)
// =============================================================================

export const characterResourceSummarySchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  current: z.number(),
  max: z.number().optional(),
  color: z.string().optional(),
});

export const characterSummarySchema = z.object({
  name: z.string().min(1).max(150),
  subtitle: z.string().optional(),
  avatarUrl: z.string().nullable().optional(),
  bannerUrl: z.string().nullable().optional(),
  level: z.number().int().min(0).optional(),
  resources: z.array(characterResourceSummarySchema).default([]),
  conditions: z.array(z.string()).default([]),
  status: z.string().default("active"),
});

export const characterSheetDocumentSchema = z.object({
  _id: z.string().uuid(),
  systemId: z.string().min(1).max(64),
  schemaVersion: z.number().int().min(1).default(1),
  ownerId: z.string().uuid(),
  campaignId: z.string().uuid().nullable().default(null),
  summary: characterSummarySchema,
  data: z.record(z.string(), z.unknown()),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const createCharacterSheetInputSchema = characterSheetDocumentSchema
  .omit({ createdAt: true, updatedAt: true })
  .extend({
    _id: z.string().uuid().optional(),
  });

export const updateCharacterSheetInputSchema = z.object({
  campaignId: z.string().uuid().nullable().optional(),
  schemaVersion: z.number().int().min(1).optional(),
  summary: characterSummarySchema.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export type CharacterResourceSummary = z.infer<typeof characterResourceSummarySchema>;
export type CharacterSummary = z.infer<typeof characterSummarySchema>;
export type CharacterSheetDocument = z.infer<typeof characterSheetDocumentSchema>;
export type CreateCharacterSheetInput = z.input<typeof createCharacterSheetInputSchema>;
export type UpdateCharacterSheetInput = z.input<typeof updateCharacterSheetInputSchema>;

// =============================================================================
// 4. Compendium Entries (`compendium_entries`)
// =============================================================================

export const compendiumOriginSchema = z.enum(["plugin_seed", "master_global", "campaign_local"]);

export const compendiumEntryDocumentSchema = z.object({
  _id: z.string().uuid(),
  systemId: z.string().min(1).max(64),
  collectionType: z.string().min(1).max(64),
  origin: compendiumOriginSchema,
  campaignId: z.string().uuid().nullable().default(null),
  ownerId: z.string().uuid().nullable().default(null),
  slug: z.string().min(1).max(160),
  name: z.string().min(1).max(200),
  tags: z.array(z.string().min(1).max(64)).default([]),
  imageUrl: z.string().max(1000).nullable().default(null),
  data: z.record(z.string(), z.unknown()),
  translation: z.record(z.string(), z.unknown()).nullable().default(null),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const createCompendiumEntryInputSchema = compendiumEntryDocumentSchema
  .omit({ createdAt: true, updatedAt: true })
  .extend({
    _id: z.string().uuid().optional(),
  });

export const updateCompendiumEntryInputSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  slug: z.string().min(1).max(160).optional(),
  tags: z.array(z.string().min(1).max(64)).optional(),
  imageUrl: z.string().max(1000).nullable().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  translation: z.record(z.string(), z.unknown()).nullable().optional(),
});

export type CompendiumOrigin = z.infer<typeof compendiumOriginSchema>;
export type CompendiumEntryDocument = z.infer<typeof compendiumEntryDocumentSchema>;
export type CreateCompendiumEntryInput = z.input<typeof createCompendiumEntryInputSchema>;
export type UpdateCompendiumEntryInput = z.input<typeof updateCompendiumEntryInputSchema>;

// =============================================================================
// 5. Campaign System States (`campaign_system_states`)
// =============================================================================

export const campaignSystemStateDocumentSchema = z.object({
  _id: z.string().min(1),
  campaignId: z.string().uuid(),
  systemId: z.string().min(1).max(64),
  schemaVersion: z.number().int().min(1).default(1),
  state: z.record(z.string(), z.unknown()),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const upsertCampaignSystemStateInputSchema = z.object({
  campaignId: z.string().uuid(),
  systemId: z.string().min(1).max(64),
  schemaVersion: z.number().int().min(1).default(1),
  state: z.record(z.string(), z.unknown()),
});

export type CampaignSystemStateDocument = z.infer<typeof campaignSystemStateDocumentSchema>;
export type UpsertCampaignSystemStateInput = z.input<typeof upsertCampaignSystemStateInputSchema>;

// =============================================================================
// 6. Session Logs (`session_logs`)
// =============================================================================

export const sessionLogActorTypeSchema = z.enum(["character", "npc", "master", "player", "system"]);

export const sessionLogDocumentSchema = z.object({
  _id: z.string().uuid(),
  campaignId: z.string().uuid(),
  systemId: z.string().min(1).max(64),
  actorType: sessionLogActorTypeSchema.default("system"),
  actorId: z.string().uuid().nullable().default(null),
  actorName: z.string().max(150).nullable().default(null),
  action: z.string().min(1).max(80),
  description: z.string().max(4000).nullable().default(null),
  payload: z.record(z.string(), z.unknown()).default({}),
  createdById: z.string().uuid().nullable().default(null),
  createdAt: z.date(),
});

export const createSessionLogInputSchema = sessionLogDocumentSchema
  .omit({ createdAt: true })
  .extend({
    _id: z.string().uuid().optional(),
    createdAt: z.date().optional(),
  });

export type SessionLogActorType = z.infer<typeof sessionLogActorTypeSchema>;
export type SessionLogDocument = z.infer<typeof sessionLogDocumentSchema>;
export type CreateSessionLogInput = z.input<typeof createSessionLogInputSchema>;

// =============================================================================
// 7. Plugin Manifests (`plugin_manifests`)
// =============================================================================

export const pluginPdfBookmarkSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  page: z.number().int().min(1),
});

export const pluginDocumentSpecSchema = z.object({
  docKey: z.string().min(1).max(100),
  title: z.string().min(1).max(255),
  sourceType: z.enum(["bundled", "external", "user-slot"]),
  pathOrUrl: z.string().optional(),
  bookmarks: z.array(pluginPdfBookmarkSchema).default([]),
});

export const pluginCompendiumSpecSchema = z.object({
  collectionType: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  icon: z.string().optional(),
  jsonSchema: z.record(z.string(), z.unknown()).optional(),
});

export const pluginManifestDocumentSchema = z.object({
  _id: z.string().min(1),
  pluginId: z.string().min(1).max(64),
  version: z.string().min(1).max(32),
  sdkVersion: z.string().min(1).max(32),
  name: z.string().min(1).max(120),
  description: z.string().optional(),
  author: z.string().optional(),
  license: z.string().optional(),
  categories: z.array(z.string()).default([]),
  permissions: z.array(z.string()).default([]),
  characterSchema: z.record(z.string(), z.unknown()).optional(),
  compendiums: z.array(pluginCompendiumSpecSchema).default([]),
  documents: z.array(pluginDocumentSpecSchema).default([]),
  themes: z.array(z.string()).default([]),
  rawManifest: z.record(z.string(), z.unknown()).default({}),
  installedAt: z.date(),
  updatedAt: z.date(),
});

export const upsertPluginManifestInputSchema = pluginManifestDocumentSchema.omit({
  _id: true,
  installedAt: true,
  updatedAt: true,
});

export type PluginPdfBookmark = z.infer<typeof pluginPdfBookmarkSchema>;
export type PluginDocumentSpec = z.infer<typeof pluginDocumentSpecSchema>;
export type PluginCompendiumSpec = z.infer<typeof pluginCompendiumSpecSchema>;
export type PluginManifestDocument = z.infer<typeof pluginManifestDocumentSchema>;
export type UpsertPluginManifestInput = z.input<typeof upsertPluginManifestInputSchema>;
