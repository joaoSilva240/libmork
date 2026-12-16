// =============================================================================
// Libmork — Serviço Server-Side de Temas JSON e Preferências no MongoDB (#120)
// =============================================================================

import type { Db } from "mongodb";
import { z } from "zod";
import { parsePluginThemeId } from "@libmork/sdk";
import { isMongoConfigured } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";
import { ThemeRepo, type IThemeRepo } from "@/lib/persistence/theme-repo";
import {
  UserPreferencesRepo,
  type IUserPreferencesRepo,
} from "@/lib/persistence/user-preferences-repo";
import {
  themeFontsSchema,
  themeModeSchema,
  themeTargetSchema,
  themeUiPartialSchema,
  themeUiSchema,
  userPreferencesFontsSchema,
  type ThemeDocument,
  type ThemeTarget,
  type UserPreferencesDocument,
} from "@/lib/persistence/types";
import {
  AVAILABLE_FONTS,
  DEFAULT_THEME,
  DEFAULT_UI_DETAILS,
  FONT_PRESETS,
  evaluateThemeContrast,
  getThemeById,
  isBuiltinThemeName,
  listThemes,
  themeConfigToDocument,
  themeDocumentToConfig,
  themes,
  type FontFamilyId,
  type FontPresetId,
  type ThemeConfig,
  type ThemeUiDetails,
} from "@/lib/theme";

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const CUSTOM_SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;

const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Cor deve estar no formato hexadecimal (#RGB, #RRGGBB ou #RRGGBBAA).");

const strictThemeColorsSchema = z.object({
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
    glow: z.string().trim().min(1).max(120),
  }),
});

export const createCustomThemeSchema = z.object({
  themeId: z
    .string()
    .trim()
    .regex(
      CUSTOM_SLUG_REGEX,
      "themeId deve conter 2-64 caracteres [a-z0-9_-] iniciando por caractere alfanumérico.",
    )
    .optional(),
  name: z.string().trim().min(2, "Nome deve ter pelo menos 2 caracteres.").max(120),
  description: z.string().trim().max(500).optional(),
  target: themeTargetSchema.default("both"),
  mode: themeModeSchema,
  badge: z.string().trim().max(40).optional(),
  colors: strictThemeColorsSchema,
  fonts: themeFontsSchema,
  ui: themeUiSchema.optional(),
});

export const updateCustomThemeSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    target: themeTargetSchema.optional(),
    mode: themeModeSchema.optional(),
    badge: z.string().trim().max(40).optional(),
    colors: strictThemeColorsSchema.optional(),
    fonts: themeFontsSchema.optional(),
    ui: themeUiSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Informe ao menos um campo para atualização.",
  });

export const updateUserThemePreferencesSchema = z.object({
  themeId: z.string().trim().min(1).max(120).nullable().optional(),
  sheetThemeId: z.string().trim().min(1).max(120).nullable().optional(),
  shieldThemeId: z.string().trim().min(1).max(120).nullable().optional(),
  fonts: userPreferencesFontsSchema.optional(),
  ui: themeUiPartialSchema.optional(),
  shieldConfigByCampaign: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  customOverrides: z.record(z.string(), z.unknown()).optional(),
});

export type CreateCustomThemeInput = z.input<typeof createCustomThemeSchema>;
export type UpdateCustomThemeInput = z.input<typeof updateCustomThemeSchema>;
export type UpdateUserThemePreferencesInput = z.input<typeof updateUserThemePreferencesSchema>;

export interface UserThemePreferencesPayload {
  themeId: string | null;
  sheetThemeId: string | null;
  shieldThemeId: string | null;
  fonts?: {
    headingId?: string;
    bodyId?: string;
    presetId?: string;
  };
  ui?: Partial<ThemeUiDetails>;
  shieldConfigByCampaign: Record<string, Record<string, unknown>>;
  customOverrides: Record<string, unknown>;
  updatedAt: string | null;
}

export class ThemeServiceError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ThemeServiceError";
  }
}

export interface ThemeServiceDeps {
  themeRepo?: IThemeRepo;
  preferencesRepo?: IUserPreferencesRepo;
  mongoConfigured?: boolean;
  db?: Db;
}

function resolveMongoAvailable(deps?: ThemeServiceDeps): boolean {
  if (typeof deps?.mongoConfigured === "boolean") {
    return deps.mongoConfigured;
  }
  return Boolean(deps?.themeRepo || deps?.preferencesRepo || deps?.db || isMongoConfigured());
}

function resolveThemeRepo(deps?: ThemeServiceDeps): IThemeRepo {
  return deps?.themeRepo ?? new ThemeRepo(deps?.db);
}

function resolvePreferencesRepo(deps?: ThemeServiceDeps): IUserPreferencesRepo {
  return deps?.preferencesRepo ?? new UserPreferencesRepo(deps?.db);
}

function resolveFontId(id: string | undefined, fallback: FontFamilyId, noHeadingOnly = false): FontFamilyId {
  if (id && Object.prototype.hasOwnProperty.call(AVAILABLE_FONTS, id)) {
    const candidate = id as FontFamilyId;
    if (!noHeadingOnly || !AVAILABLE_FONTS[candidate].headingOnly) {
      return candidate;
    }
  }
  return fallback;
}

function resolveFontPresetId(id: string | undefined): FontPresetId | undefined {
  if (id && Object.prototype.hasOwnProperty.call(FONT_PRESETS, id)) {
    return id as FontPresetId;
  }
  return undefined;
}

let coreSeedPromise: Promise<{
  seeded: boolean;
  count: number;
  source: "mongodb" | "memory";
}> | null = null;

export function resetThemeSeedState(): void {
  coreSeedPromise = null;
}

/**
 * Realiza seed idempotente dos 12 temas built-in na coleção `themes` do MongoDB
 * quando `MONGODB_URI` estiver configurado, degradando com segurança em memória.
 */
export async function seedCoreThemesIfNeeded(
  deps?: ThemeServiceDeps,
): Promise<{ seeded: boolean; count: number; source: "mongodb" | "memory" }> {
  if (!resolveMongoAvailable(deps)) {
    return { seeded: false, count: 0, source: "memory" };
  }

  const useSingletonCache = !deps?.themeRepo && !deps?.db;
  if (useSingletonCache && coreSeedPromise) {
    return coreSeedPromise;
  }

  const runSeed = async (): Promise<{
    seeded: boolean;
    count: number;
    source: "mongodb" | "memory";
  }> => {
    try {
      const repo = resolveThemeRepo(deps);
      const corePresets = Object.values(themes).filter((t) => t.name !== "custom");
      for (const preset of corePresets) {
        await repo.upsert(
          themeConfigToDocument(preset, {
            origin: "core",
            systemId: null,
            target: "both",
            ownerId: null,
            version: 1,
          }),
        );
      }
      return { seeded: true, count: corePresets.length, source: "mongodb" };
    } catch (error) {
      if (useSingletonCache) {
        coreSeedPromise = null;
      }
      logger.warn(
        { err: error },
        "Falha ao executar seed dos temas core no MongoDB; operando em memória",
      );
      return { seeded: false, count: 0, source: "memory" };
    }
  };

  if (useSingletonCache) {
    coreSeedPromise = runSeed();
    return coreSeedPromise;
  }

  return runSeed();
}

export async function listAvailableThemes(
  options?: { target?: ThemeTarget; systemId?: string | null; userId?: string | null },
  deps?: ThemeServiceDeps,
): Promise<{ themes: ThemeConfig[]; source: "mongodb" | "memory" }> {
  const fallbackFromMemory = () => ({
    themes: listThemes({
      target: options?.target,
      ...(options?.systemId !== undefined ? { systemId: options.systemId } : {}),
    }),
    source: "memory" as const,
  });

  if (!resolveMongoAvailable(deps)) {
    return fallbackFromMemory();
  }

  try {
    const seedResult = await seedCoreThemesIfNeeded(deps);
    if (seedResult.source === "memory") {
      return fallbackFromMemory();
    }

    const repo = resolveThemeRepo(deps);
    const docs = await repo.list({
      ...(options?.target !== undefined ? { target: options.target } : {}),
      ...(options?.systemId !== undefined ? { systemId: options.systemId } : {}),
    });

    const visibleDocs = docs.filter((doc) => {
      if (doc.origin === "core" || doc.origin === "plugin") return true;
      if (doc.origin === "user") {
        return Boolean(options?.userId && doc.ownerId === options.userId);
      }
      return false;
    });

    const merged = new Map<string, ThemeConfig>();

    if (options?.systemId === undefined || options?.systemId === null) {
      const builtinMatches = listThemes({
        target: options?.target,
        systemId: options?.systemId ?? null,
        origin: "core",
      });
      for (const builtin of builtinMatches) {
        merged.set(builtin.name, builtin);
      }
    }

    for (const doc of visibleDocs) {
      if (doc.themeId === "custom") continue;
      merged.set(doc.themeId, themeDocumentToConfig(doc));
    }

    return {
      themes: Array.from(merged.values()),
      source: "mongodb",
    };
  } catch (error) {
    logger.warn({ err: error }, "Erro ao listar temas no MongoDB; degradando para memória");
    return fallbackFromMemory();
  }
}

export async function getThemeByIdForUser(
  themeId: string,
  userId?: string | null,
  deps?: ThemeServiceDeps,
): Promise<ThemeConfig | null> {
  if (!themeId || typeof themeId !== "string") return null;

  if (!resolveMongoAvailable(deps)) {
    const mem = getThemeById(themeId);
    return mem && mem.name !== "custom" ? mem : null;
  }

  try {
    const seedResult = await seedCoreThemesIfNeeded(deps);
    if (seedResult.source === "memory") {
      const mem = getThemeById(themeId);
      return mem && mem.name !== "custom" ? mem : null;
    }

    const repo = resolveThemeRepo(deps);
    const doc = await repo.findByThemeId(themeId);

    if (doc) {
      if (doc.origin === "user") {
        if (!userId) {
          throw new ThemeServiceError("Autenticação necessária para acessar este tema.", 401, "UNAUTHORIZED");
        }
        if (doc.ownerId !== userId) {
          throw new ThemeServiceError("Acesso negado a este tema personalizado.", 403, "FORBIDDEN");
        }
      }
      return themeDocumentToConfig(doc);
    }

    const mem = getThemeById(themeId);
    return mem && mem.name !== "custom" ? mem : null;
  } catch (error) {
    if (error instanceof ThemeServiceError) {
      throw error;
    }
    logger.warn({ err: error, themeId }, "Erro ao buscar tema no MongoDB; degradando para memória");
    const mem = getThemeById(themeId);
    return mem && mem.name !== "custom" ? mem : null;
  }
}

function buildUserThemeId(userId: string, rawSlug?: string, fallbackName?: string): string {
  const userPrefix = userId.slice(0, 8).toLowerCase();
  const candidate = (rawSlug ?? fallbackName ?? "custom")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  const slug = candidate || `theme-${Date.now().toString(36)}`;
  return `user:${userPrefix}:${slug}`;
}

export async function createUserTheme(
  userId: string,
  rawInput: unknown,
  deps?: ThemeServiceDeps,
): Promise<ThemeConfig> {
  if (!resolveMongoAvailable(deps)) {
    throw new ThemeServiceError(
      "MongoDB não está configurado para persistência de temas personalizados.",
      503,
      "MONGO_NOT_CONFIGURED",
    );
  }

  const parsed = createCustomThemeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ThemeServiceError(
      "Dados inválidos para criação do tema.",
      400,
      "VALIDATION_ERROR",
      parsed.error.issues,
    );
  }

  if (parsed.data.themeId && isBuiltinThemeName(parsed.data.themeId)) {
    throw new ThemeServiceError(
      `Identificador "${parsed.data.themeId}" é reservado para temas built-in.`,
      400,
      "RESERVED_THEME_ID",
    );
  }

  const canonicalThemeId = buildUserThemeId(userId, parsed.data.themeId, parsed.data.name);

  const headingId = resolveFontId(parsed.data.fonts.headingId, "cinzel");
  const bodyId = resolveFontId(parsed.data.fonts.bodyId, "sans", true);
  const presetId = resolveFontPresetId(parsed.data.fonts.presetId);

  const candidateConfig: ThemeConfig = {
    name: canonicalThemeId,
    label: parsed.data.name,
    description: parsed.data.description ?? "Tema personalizado pelo usuário",
    mode: parsed.data.mode,
    ...(parsed.data.badge ? { badge: parsed.data.badge } : {}),
    target: parsed.data.target,
    systemId: null,
    origin: "user",
    ownerId: userId,
    version: 1,
    ...(parsed.data.fonts.customFaces ? { customFaces: parsed.data.fonts.customFaces } : {}),
    colors: {
      dominant: { ...parsed.data.colors.dominant },
      secondary: { ...parsed.data.colors.secondary },
      accent: { ...parsed.data.colors.accent },
    },
    fonts: {
      heading: parsed.data.fonts.heading,
      body: parsed.data.fonts.body,
      headingId,
      bodyId,
      ...(presetId ? { presetId } : {}),
    },
    ui: parsed.data.ui ?? { ...DEFAULT_UI_DETAILS },
  };

  const contrast = evaluateThemeContrast(candidateConfig);
  if (!contrast.isAaaCompliant) {
    throw new ThemeServiceError(
      `O tema não atinge o padrão de contraste WCAG AAA (>= 7.0:1). Resultado: ${contrast.scoreSummary}.`,
      400,
      "CONTRAST_ERROR",
      contrast,
    );
  }

  const repo = resolveThemeRepo(deps);
  const existing = await repo.findByThemeId(canonicalThemeId);
  if (existing) {
    throw new ThemeServiceError(
      `Já existe um tema com identificador "${canonicalThemeId}".`,
      409,
      "CONFLICT",
    );
  }

  const saved = await repo.upsert(themeConfigToDocument(candidateConfig));
  return themeDocumentToConfig(saved);
}

function assertMutableOwnedTheme(
  existing: ThemeDocument | null,
  themeId: string,
  userId: string,
): ThemeDocument {
  if (!existing) {
    if (isBuiltinThemeName(themeId) || parsePluginThemeId(themeId)) {
      throw new ThemeServiceError(
        "Temas core ou de plugins não podem ser modificados ou removidos.",
        403,
        "IMMUTABLE_THEME",
      );
    }
    throw new ThemeServiceError("Tema não encontrado.", 404, "NOT_FOUND");
  }

  if (existing.origin === "core" || existing.origin === "plugin") {
    throw new ThemeServiceError(
      "Temas core ou de plugins não podem ser modificados ou removidos.",
      403,
      "IMMUTABLE_THEME",
    );
  }

  if (existing.ownerId !== userId) {
    throw new ThemeServiceError(
      "Você não tem permissão para alterar este tema.",
      403,
      "FORBIDDEN",
    );
  }

  return existing;
}

export async function updateUserTheme(
  themeId: string,
  userId: string,
  rawInput: unknown,
  deps?: ThemeServiceDeps,
): Promise<ThemeConfig> {
  if (!resolveMongoAvailable(deps)) {
    throw new ThemeServiceError(
      "MongoDB não está configurado para edição de temas personalizados.",
      503,
      "MONGO_NOT_CONFIGURED",
    );
  }

  const repo = resolveThemeRepo(deps);
  const existing = assertMutableOwnedTheme(await repo.findByThemeId(themeId), themeId, userId);

  const parsed = updateCustomThemeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ThemeServiceError(
      "Dados inválidos para atualização do tema.",
      400,
      "VALIDATION_ERROR",
      parsed.error.issues,
    );
  }

  const baseConfig = themeDocumentToConfig(existing);
  const patch = parsed.data;
  const nextFonts = patch.fonts
    ? {
        heading: patch.fonts.heading,
        body: patch.fonts.body,
        headingId: resolveFontId(patch.fonts.headingId, baseConfig.fonts.headingId),
        bodyId: resolveFontId(patch.fonts.bodyId, baseConfig.fonts.bodyId, true),
        ...(patch.fonts.presetId ? { presetId: resolveFontPresetId(patch.fonts.presetId) } : {}),
      }
    : baseConfig.fonts;

  const mergedConfig: ThemeConfig = {
    ...baseConfig,
    label: patch.name ?? baseConfig.label,
    description: patch.description ?? baseConfig.description,
    target: patch.target ?? baseConfig.target,
    mode: patch.mode ?? baseConfig.mode,
    badge: patch.badge ?? baseConfig.badge,
    colors: patch.colors
      ? {
          dominant: { ...patch.colors.dominant },
          secondary: { ...patch.colors.secondary },
          accent: { ...patch.colors.accent },
        }
      : baseConfig.colors,
    fonts: nextFonts,
    customFaces: patch.fonts?.customFaces ?? baseConfig.customFaces,
    ui: patch.ui ?? baseConfig.ui,
    origin: "user",
    ownerId: userId,
    version: existing.version + 1,
  };

  const contrast = evaluateThemeContrast(mergedConfig);
  if (!contrast.isAaaCompliant) {
    throw new ThemeServiceError(
      `O tema atualizado não atinge o padrão WCAG AAA (>= 7.0:1). Resultado: ${contrast.scoreSummary}.`,
      400,
      "CONTRAST_ERROR",
      contrast,
    );
  }

  const saved = await repo.upsert(
    themeConfigToDocument(mergedConfig, {
      _id: existing._id,
      themeId: existing.themeId,
      origin: "user",
      ownerId: userId,
      version: existing.version + 1,
    }),
  );

  return themeDocumentToConfig(saved);
}

export async function deleteUserTheme(
  themeId: string,
  userId: string,
  deps?: ThemeServiceDeps,
): Promise<{ deleted: true; themeId: string }> {
  if (!resolveMongoAvailable(deps)) {
    throw new ThemeServiceError(
      "MongoDB não está configurado para exclusão de temas personalizados.",
      503,
      "MONGO_NOT_CONFIGURED",
    );
  }

  const repo = resolveThemeRepo(deps);
  assertMutableOwnedTheme(await repo.findByThemeId(themeId), themeId, userId);

  const deleted = await repo.deleteByThemeId(themeId);
  if (!deleted) {
    throw new ThemeServiceError("Tema não encontrado para remoção.", 404, "NOT_FOUND");
  }

  return { deleted: true, themeId };
}

function defaultUserThemePreferences(): UserThemePreferencesPayload {
  return {
    themeId: DEFAULT_THEME,
    sheetThemeId: null,
    shieldThemeId: null,
    shieldConfigByCampaign: {},
    customOverrides: {},
    updatedAt: null,
  };
}

function docToPreferencesPayload(doc: UserPreferencesDocument): UserThemePreferencesPayload {
  return {
    themeId: doc.themeId ?? DEFAULT_THEME,
    sheetThemeId: doc.sheetThemeId ?? null,
    shieldThemeId: doc.shieldThemeId ?? null,
    ...(doc.fonts ? { fonts: doc.fonts } : {}),
    ...(doc.ui ? { ui: doc.ui } : {}),
    shieldConfigByCampaign: doc.shieldConfigByCampaign ?? {},
    customOverrides: doc.customOverrides ?? {},
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function getUserThemePreferences(
  userId: string,
  deps?: ThemeServiceDeps,
): Promise<{ preferences: UserThemePreferencesPayload; persisted: boolean }> {
  if (!resolveMongoAvailable(deps)) {
    return { preferences: defaultUserThemePreferences(), persisted: false };
  }

  try {
    const repo = resolvePreferencesRepo(deps);
    const doc = await repo.findByUserId(userId);
    if (!doc) {
      return { preferences: defaultUserThemePreferences(), persisted: true };
    }
    return { preferences: docToPreferencesPayload(doc), persisted: true };
  } catch (error) {
    logger.warn(
      { err: error, userId },
      "Falha ao ler user_preferences do MongoDB; degradando para fallback local",
    );
    return { preferences: defaultUserThemePreferences(), persisted: false };
  }
}

export async function saveUserThemePreferences(
  userId: string,
  rawInput: unknown,
  deps?: ThemeServiceDeps,
): Promise<{ preferences: UserThemePreferencesPayload; persisted: boolean }> {
  const parsed = updateUserThemePreferencesSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ThemeServiceError(
      "Preferências de tema inválidas.",
      400,
      "VALIDATION_ERROR",
      parsed.error.issues,
    );
  }

  const input = parsed.data;
  const fallbackPayload: UserThemePreferencesPayload = {
    themeId: input.themeId !== undefined ? input.themeId : DEFAULT_THEME,
    sheetThemeId: input.sheetThemeId ?? null,
    shieldThemeId: input.shieldThemeId ?? null,
    ...(input.fonts ? { fonts: input.fonts } : {}),
    ...(input.ui ? { ui: input.ui } : {}),
    shieldConfigByCampaign: input.shieldConfigByCampaign ?? {},
    customOverrides: input.customOverrides ?? {},
    updatedAt: null,
  };

  if (!resolveMongoAvailable(deps)) {
    return { preferences: fallbackPayload, persisted: false };
  }

  try {
    const repo = resolvePreferencesRepo(deps);
    const saved = await repo.upsert(userId, input);
    return { preferences: docToPreferencesPayload(saved), persisted: true };
  } catch (error) {
    logger.warn(
      { err: error, userId },
      "Falha ao salvar user_preferences no MongoDB; mantendo fallback local",
    );
    return { preferences: fallbackPayload, persisted: false };
  }
}

export function serializeThemeServiceError(
  error: unknown,
  fallbackMessage: string,
): {
  status: number;
  body: { success: false; error: string; code?: string; details?: unknown };
} {
  if (error instanceof ThemeServiceError) {
    return {
      status: error.status,
      body: {
        success: false,
        error: error.message,
        code: error.code,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    };
  }

  logger.error({ err: error }, fallbackMessage);
  return {
    status: 500,
    body: { success: false, error: "Erro interno do servidor" },
  };
}
