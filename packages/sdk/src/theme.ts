import { z } from "zod";

/** Alvo de aplicação do tema dentro da plataforma. */
export const PLUGIN_THEME_TARGETS = ["shield", "sheet", "both"] as const;
export type PluginThemeTarget = (typeof PLUGIN_THEME_TARGETS)[number];

/** Polaridade visual do tema. */
export const PLUGIN_THEME_MODES = ["dark", "light"] as const;
export type PluginThemeMode = (typeof PLUGIN_THEME_MODES)[number];

/** Origem do registro de tema persistido no banco. */
export const PLUGIN_THEME_ORIGINS = ["core", "plugin", "user"] as const;
export type PluginThemeOrigin = (typeof PLUGIN_THEME_ORIGINS)[number];

/** Nível de contraste WCAG avaliado para o tema. */
export const PLUGIN_THEME_WCAG_LEVELS = ["AAA", "AA", "FAIL"] as const;
export type PluginThemeWcagLevel = (typeof PLUGIN_THEME_WCAG_LEVELS)[number];

/** Presets suportados de arredondamento de borda. */
export const PLUGIN_THEME_BORDER_RADII = ["none", "sm", "md", "lg", "xl", "full"] as const;
export type PluginThemeBorderRadius = (typeof PLUGIN_THEME_BORDER_RADII)[number];

/** Presets suportados de escala tipográfica. */
export const PLUGIN_THEME_TEXT_SCALES = ["sm", "md", "lg", "xl"] as const;
export type PluginThemeTextScale = (typeof PLUGIN_THEME_TEXT_SCALES)[number];

/** Presets suportados de escala de ícones. */
export const PLUGIN_THEME_ICON_SCALES = ["sm", "md", "lg"] as const;
export type PluginThemeIconScale = (typeof PLUGIN_THEME_ICON_SCALES)[number];

const SLUG_SEGMENT_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Cor deve ser um hexadecimal válido (#RGB, #RRGGBB ou #RRGGBBAA).");

const slugSegmentSchema = z
  .string()
  .trim()
  .regex(
    SLUG_SEGMENT_REGEX,
    "Identificador deve começar com [a-z0-9] e conter apenas [a-z0-9_-] (máx. 64 caracteres).",
  );

export const pluginThemeTargetSchema = z.enum(PLUGIN_THEME_TARGETS);
export const pluginThemeModeSchema = z.enum(PLUGIN_THEME_MODES);
export const pluginThemeOriginSchema = z.enum(PLUGIN_THEME_ORIGINS);
export const pluginThemeWcagLevelSchema = z.enum(PLUGIN_THEME_WCAG_LEVELS);
export const pluginThemeBorderRadiusSchema = z.enum(PLUGIN_THEME_BORDER_RADII);
export const pluginThemeTextScaleSchema = z.enum(PLUGIN_THEME_TEXT_SCALES);
export const pluginThemeIconScaleSchema = z.enum(PLUGIN_THEME_ICON_SCALES);

/** Paleta de cores alinhada aos tokens `dominant`, `secondary` e `accent` do Core. */
export interface PluginThemeColorPalette {
  dominant: {
    pure: string;
    deep: string;
    dark: string;
    container: string;
    border: string;
  };
  secondary: {
    pure: string;
    offwhite: string;
    muted: string;
    border: string;
    card: string;
  };
  accent: {
    primary: string;
    vibrant: string;
    hover: string;
    dark: string;
    glow: string;
  };
}

export const pluginThemeColorPaletteSchema: z.ZodType<PluginThemeColorPalette> = z.object({
  dominant: z.object({
    pure: hexColorSchema,
    deep: hexColorSchema,
    dark: hexColorSchema,
    container: hexColorSchema,
    border: hexColorSchema,
  }),
  secondary: z.object({
    pure: hexColorSchema,
    offwhite: hexColorSchema,
    muted: hexColorSchema,
    border: hexColorSchema,
    card: hexColorSchema,
  }),
  accent: z.object({
    primary: hexColorSchema,
    vibrant: hexColorSchema,
    hover: hexColorSchema,
    dark: hexColorSchema,
    glow: z.string().trim().min(1, "accent.glow não pode ser vazio."),
  }),
});

/** Configuração tipográfica aplicada quando o tema está ativo. */
export interface PluginThemeFonts {
  heading: string;
  body: string;
  headingId?: string;
  bodyId?: string;
  presetId?: string;
}

export const pluginThemeFontsSchema: z.ZodType<PluginThemeFonts> = z.object({
  heading: z.string().trim().min(1),
  body: z.string().trim().min(1),
  headingId: z.string().trim().min(1).optional(),
  bodyId: z.string().trim().min(1).optional(),
  presetId: z.string().trim().min(1).optional(),
});

/** Detalhes de escala e geometria de interface do tema. */
export interface PluginThemeUiTokens {
  borderRadius: PluginThemeBorderRadius;
  textScale: PluginThemeTextScale;
  iconScale: PluginThemeIconScale;
}

export const pluginThemeUiTokensSchema: z.ZodType<PluginThemeUiTokens> = z.object({
  borderRadius: pluginThemeBorderRadiusSchema,
  textScale: pluginThemeTextScaleSchema,
  iconScale: pluginThemeIconScaleSchema,
});

/** Metadados de acessibilidade WCAG calculados ou declarados para o tema. */
export interface PluginThemeWcagSummary {
  level: PluginThemeWcagLevel;
  isAaaCompliant: boolean;
  textOnDeepRatio?: number;
  textOnCardRatio?: number;
  offwhiteOnDeepRatio?: number;
  mutedOnCardRatio?: number;
  scoreSummary?: string;
}

export const pluginThemeWcagSummarySchema: z.ZodType<PluginThemeWcagSummary> = z.object({
  level: pluginThemeWcagLevelSchema,
  isAaaCompliant: z.boolean(),
  textOnDeepRatio: z.number().nonnegative().optional(),
  textOnCardRatio: z.number().nonnegative().optional(),
  offwhiteOnDeepRatio: z.number().nonnegative().optional(),
  mutedOnCardRatio: z.number().nonnegative().optional(),
  scoreSummary: z.string().trim().min(1).optional(),
});

/** Conjunto completo de tokens visuais de um tema de plugin. */
export interface PluginThemeTokens {
  mode: PluginThemeMode;
  colors: PluginThemeColorPalette;
  fonts?: PluginThemeFonts;
  ui?: PluginThemeUiTokens;
  cssVariables?: Record<string, string>;
  wcag?: PluginThemeWcagSummary;
}

export const pluginThemeTokensSchema: z.ZodType<PluginThemeTokens> = z.object({
  mode: pluginThemeModeSchema,
  colors: pluginThemeColorPaletteSchema,
  fonts: pluginThemeFontsSchema.optional(),
  ui: pluginThemeUiTokensSchema.optional(),
  cssVariables: z.record(z.string(), z.string()).optional(),
  wcag: pluginThemeWcagSummarySchema.optional(),
});

/** Definição completa de um tema registrado em runtime ou persistido no MongoDB. */
export interface PluginThemeDefinition {
  id: string;
  themeId: string;
  systemId: string;
  label: string;
  description?: string;
  badge?: string;
  target: PluginThemeTarget;
  tokens: PluginThemeTokens;
  scopeClass?: string;
  cssFile?: string;
  origin?: PluginThemeOrigin;
  ownerId?: string;
}

export const pluginThemeDefinitionSchema: z.ZodType<PluginThemeDefinition> = z.object({
  id: slugSegmentSchema,
  themeId: z
    .string()
    .trim()
    .regex(
      /^plugin:[a-z0-9][a-z0-9_-]{0,63}:[a-z0-9][a-z0-9_-]{0,63}$/,
      "themeId deve seguir o formato plugin:<systemId>:<themeId>.",
    ),
  systemId: slugSegmentSchema,
  label: z.string().trim().min(1),
  description: z.string().trim().min(1).optional(),
  badge: z.string().trim().min(1).optional(),
  target: pluginThemeTargetSchema,
  tokens: pluginThemeTokensSchema,
  scopeClass: z.string().trim().min(1).optional(),
  cssFile: z.string().trim().min(1).optional(),
  origin: pluginThemeOriginSchema.optional(),
  ownerId: z.string().trim().min(1).optional(),
});

function normalizeSlugSegment(raw: string, fieldName: string): string {
  if (typeof raw !== "string") {
    throw new Error(`${fieldName} deve ser uma string válida.`);
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized || !SLUG_SEGMENT_REGEX.test(normalized)) {
    throw new Error(
      `${fieldName} inválido ("${raw}"): use apenas letras minúsculas, números, "-" ou "_", iniciando por caractere alfanumérico.`,
    );
  }
  return normalized;
}

/**
 * Gera o identificador canônico de tema de plugin no formato `plugin:<systemId>:<themeId>`.
 * Rejeita valores vazios, espaços, `:` ou caracteres fora de `[a-z0-9_-]`.
 */
export function buildPluginThemeId(systemId: string, themeId: string): string {
  const normalizedSystem = normalizeSlugSegment(systemId, "systemId");
  const normalizedTheme = normalizeSlugSegment(themeId, "themeId");
  return `plugin:${normalizedSystem}:${normalizedTheme}`;
}

/**
 * Extrai `systemId` e `themeId` de um identificador `plugin:<systemId>:<themeId>`.
 * Retorna `null` caso o identificador não corresponda ao formato esperado.
 */
export function parsePluginThemeId(id: string): { systemId: string; themeId: string } | null {
  if (typeof id !== "string") return null;
  const match = /^plugin:([a-z0-9][a-z0-9_-]{0,63}):([a-z0-9][a-z0-9_-]{0,63})$/.exec(id.trim());
  if (!match) return null;
  return {
    systemId: match[1],
    themeId: match[2],
  };
}
