import { z } from "zod";
import { pluginSecurityLevelSchema } from "./rules.js";
import {
  pluginThemeTargetSchema,
  pluginThemeTokensSchema,
  type PluginThemeTarget,
  type PluginThemeTokens,
} from "./theme.js";

/** Versão atual do contrato `@libmork/sdk`. */
export const LIBMORK_SDK_VERSION = "1.0.0";

const PLUGIN_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const SHA256_REGEX = /^[a-fA-F0-9]{64}$/;

interface ParsedSemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

interface ParsedComparator {
  op: "=" | ">" | ">=" | "<" | "<=";
  version: ParsedSemVer;
}

function parseSemVer(raw: string): ParsedSemVer | null {
  const match = SEMVER_REGEX.exec(raw.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

function compareIdentifiers(a: string, b: string): number {
  const aIsNum = /^\d+$/.test(a);
  const bIsNum = /^\d+$/.test(b);
  if (aIsNum && bIsNum) {
    const aNum = Number(a);
    const bNum = Number(b);
    return aNum === bNum ? 0 : aNum < bNum ? -1 : 1;
  }
  if (aIsNum !== bIsNum) {
    return aIsNum ? -1 : 1;
  }
  return a === b ? 0 : a < b ? -1 : 1;
}

function compareSemVer(a: ParsedSemVer, b: ParsedSemVer): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;

  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const cmp = compareIdentifiers(aPre[i], bPre[i]);
    if (cmp !== 0) return cmp;
  }
  return 0;
}

function expandRangeToken(token: string): ParsedComparator[] | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("^")) {
    const ver = parseSemVer(trimmed.slice(1));
    if (!ver) return null;

    let upper: ParsedSemVer;
    if (ver.major > 0) {
      upper = { major: ver.major + 1, minor: 0, patch: 0, prerelease: [] };
    } else if (ver.minor > 0) {
      upper = { major: 0, minor: ver.minor + 1, patch: 0, prerelease: [] };
    } else {
      upper = { major: 0, minor: 0, patch: ver.patch + 1, prerelease: [] };
    }

    return [
      { op: ">=", version: ver },
      { op: "<", version: upper },
    ];
  }

  if (trimmed.startsWith("~")) {
    const ver = parseSemVer(trimmed.slice(1));
    if (!ver) return null;
    const upper: ParsedSemVer = {
      major: ver.major,
      minor: ver.minor + 1,
      patch: 0,
      prerelease: [],
    };
    return [
      { op: ">=", version: ver },
      { op: "<", version: upper },
    ];
  }

  const opMatch = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(trimmed);
  if (!opMatch) return null;

  const op = (opMatch[1] || "=") as ParsedComparator["op"];
  const ver = parseSemVer(opMatch[2]);
  if (!ver) return null;

  return [{ op, version: ver }];
}

function parseSemverRange(rawRange: string): ParsedComparator[][] | null {
  if (typeof rawRange !== "string" || !rawRange.trim()) return null;

  const orBranches = rawRange.split("||");
  const parsedBranches: ParsedComparator[][] = [];

  for (const branch of orBranches) {
    const tokens = branch.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;

    const comparators: ParsedComparator[] = [];
    for (const token of tokens) {
      const expanded = expandRangeToken(token);
      if (!expanded) return null;
      comparators.push(...expanded);
    }
    parsedBranches.push(comparators);
  }

  return parsedBranches;
}

function matchesComparator(current: ParsedSemVer, comparator: ParsedComparator): boolean {
  const cmp = compareSemVer(current, comparator.version);
  switch (comparator.op) {
    case "=":
      return cmp === 0;
    case ">":
      return cmp > 0;
    case ">=":
      return cmp >= 0;
    case "<":
      return cmp < 0;
    case "<=":
      return cmp <= 0;
  }
}

function matchesComparatorGroup(current: ParsedSemVer, group: ParsedComparator[]): boolean {
  for (const comparator of group) {
    if (!matchesComparator(current, comparator)) return false;
  }

  if (current.prerelease.length > 0) {
    const hasMatchingTuplePrerelease = group.some(
      (c) =>
        c.version.prerelease.length > 0 &&
        c.version.major === current.major &&
        c.version.minor === current.minor &&
        c.version.patch === current.patch,
    );
    if (!hasMatchingTuplePrerelease) {
      return false;
    }
  }

  return true;
}

/**
 * Verifica se a versão atual do SDK satisfaz a faixa SemVer declarada pelo plugin.
 * Suporta versões exatas, `=`, `>`, `>=`, `<`, `<=`, `^`, `~`, conjunções por espaço e disjunções `||`.
 */
export function isSdkVersionCompatible(
  requiredRange: string,
  currentSdkVersion: string = LIBMORK_SDK_VERSION,
): boolean {
  const current = parseSemVer(currentSdkVersion);
  const branches = parseSemverRange(requiredRange);
  if (!current || !branches) return false;

  return branches.some((group) => matchesComparatorGroup(current, group));
}

function isSafeRelativePath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes("\0") || trimmed.includes("\\")) return false;
  if (trimmed.startsWith("/") || /^[a-zA-Z]:/.test(trimmed) || trimmed.includes("://")) {
    return false;
  }
  const segments = trimmed.split("/");
  if (segments.some((segment) => segment === "..")) {
    return false;
  }
  return true;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const safeRelativePathSchema = z
  .string()
  .trim()
  .min(1, "Caminho de arquivo não pode ser vazio.")
  .refine(
    isSafeRelativePath,
    "Caminho deve ser relativo ao pacote do plugin, sem prefixo '/', '\\' ou segmentos '..'.",
  );

const safeRelativePdfPathSchema = safeRelativePathSchema.refine(
  (value) => /\.pdf$/i.test(value),
  "Documento bundled deve apontar para um arquivo .pdf.",
);

const httpUrlSchema = z
  .string()
  .trim()
  .refine(isValidHttpUrl, "URL deve usar protocolo http:// ou https:// válido.");

const assetRefSchema = z.union([httpUrlSchema, safeRelativePathSchema]);

const slugSchema = z
  .string()
  .trim()
  .regex(
    SLUG_REGEX,
    "Identificador deve começar com [a-z0-9] e conter apenas [a-z0-9_-] (máx. 64 caracteres).",
  );

/** Permissões granulares declaradas no manifesto do plugin. */
export const PLUGIN_PERMISSIONS = [
  "characters:read",
  "characters:write",
  "campaign:state:read",
  "campaign:state:write",
  "compendium:read",
  "compendium:write",
  "realtime:emit",
  "realtime:subscribe",
  "dice3d:roll",
  "pdf:open",
  "theme:apply",
  "session-log:write",
  "rules:worker",
] as const;

export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];
export const pluginPermissionSchema = z.enum(PLUGIN_PERMISSIONS);

/** Asset tipográfico empacotado pelo plugin para registro dinâmico `@font-face`. */
export interface PluginFontAsset {
  family: string;
  file: string;
  format?: "woff2" | "woff" | "truetype" | "opentype";
  weight?: string;
  style?: "normal" | "italic";
  display?: "auto" | "block" | "swap" | "fallback" | "optional";
  headingOnly?: boolean;
}

export const pluginFontAssetSchema: z.ZodType<PluginFontAsset> = z.object({
  family: z.string().trim().min(1),
  file: safeRelativePathSchema,
  format: z.enum(["woff2", "woff", "truetype", "opentype"]).optional(),
  weight: z.string().trim().min(1).optional(),
  style: z.enum(["normal", "italic"]).optional(),
  display: z.enum(["auto", "block", "swap", "fallback", "optional"]).optional(),
  headingOnly: z.boolean().optional(),
});

/** Entrada de tema declarada no `manifest.json` de um plugin. */
export interface PluginThemeManifest {
  id: string;
  label: string;
  description?: string;
  badge?: string;
  target: PluginThemeTarget;
  tokensFile?: string;
  tokens?: PluginThemeTokens;
  cssFile?: string;
  scopeClass?: string;
  isDefault?: boolean;
}

export const pluginThemeManifestSchema: z.ZodType<PluginThemeManifest> = z
  .object({
    id: slugSchema,
    label: z.string().trim().min(1),
    description: z.string().trim().min(1).optional(),
    badge: z.string().trim().min(1).optional(),
    target: pluginThemeTargetSchema,
    tokensFile: safeRelativePathSchema.optional(),
    tokens: pluginThemeTokensSchema.optional(),
    cssFile: safeRelativePathSchema.optional(),
    scopeClass: z.string().trim().min(1).optional(),
    isDefault: z.boolean().optional(),
  })
  .superRefine((theme, ctx) => {
    if (!theme.tokens && !theme.tokensFile) {
      ctx.addIssue({
        code: "custom",
        path: ["tokens"],
        message: "Tema do manifesto deve informar `tokens` inline ou `tokensFile`.",
      });
    }
  });

/** Coleção de compêndio registrada pelo plugin na Biblioteca (`compendium_entries`). */
export interface PluginCompendiumManifest {
  collectionType: string;
  label: string;
  singularLabel?: string;
  description?: string;
  icon?: string;
  seedFile?: string;
  itemSchema?: Record<string, unknown>;
  searchableFields?: string[];
  facetFields?: string[];
  hasCustomEditor?: boolean;
  tradable?: boolean;
}

export const pluginCompendiumManifestSchema: z.ZodType<PluginCompendiumManifest> = z.object({
  collectionType: slugSchema,
  label: z.string().trim().min(1),
  singularLabel: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1).optional(),
  icon: z.string().trim().min(1).optional(),
  seedFile: safeRelativePathSchema.optional(),
  itemSchema: z.record(z.string(), z.unknown()).optional(),
  searchableFields: z.array(z.string().trim().min(1)).optional(),
  facetFields: z.array(z.string().trim().min(1)).optional(),
  hasCustomEditor: z.boolean().optional(),
  tradable: z.boolean().optional(),
});

/** Marcador de página para deep-link contextual em um documento PDF do sistema. */
export interface PluginDocumentBookmark {
  key: string;
  label: string;
  page: number;
  section?: string;
  description?: string;
}

export const pluginDocumentBookmarkSchema: z.ZodType<PluginDocumentBookmark> = z.object({
  key: slugSchema,
  label: z.string().trim().min(1),
  page: z.number().int().min(1),
  section: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1).optional(),
});

/** Origem de PDF empacotado junto ao `.lmpkg` (SRD, ORC, CC ou homebrew aberto). */
export interface PluginDocumentSourceBundled {
  type: "bundled";
  path: string;
  license?: string;
  checksumSha256?: string;
}

/** Origem de PDF externo aberto hospedado via HTTP(S). */
export interface PluginDocumentSourceExternal {
  type: "external";
  url: string;
  license?: string;
}

/** Slot comercial de PDF sem conteúdo protegido distribuído no pacote; vinculado pelo Mestre. */
export interface PluginDocumentSourceUserSlot {
  type: "user-slot";
  expectedEdition?: string;
  isbn?: string;
  publisher?: string;
  purchaseUrl?: string;
  required?: boolean;
}

export type PluginDocumentSource =
  PluginDocumentSourceBundled | PluginDocumentSourceExternal | PluginDocumentSourceUserSlot;

export const pluginDocumentSourceSchema: z.ZodType<PluginDocumentSource> = z.discriminatedUnion(
  "type",
  [
    z.object({
      type: z.literal("bundled"),
      path: safeRelativePdfPathSchema,
      license: z.string().trim().min(1).optional(),
      checksumSha256: z
        .string()
        .trim()
        .regex(SHA256_REGEX, "checksumSha256 deve conter 64 dígitos hexadecimais.")
        .optional(),
    }),
    z.object({
      type: z.literal("external"),
      url: httpUrlSchema,
      license: z.string().trim().min(1).optional(),
    }),
    z.object({
      type: z.literal("user-slot"),
      expectedEdition: z.string().trim().min(1).optional(),
      isbn: z.string().trim().min(1).optional(),
      publisher: z.string().trim().min(1).optional(),
      purchaseUrl: httpUrlSchema.optional(),
      required: z.boolean().optional(),
    }),
  ],
);

/** Declaração de documento/livro de regras esperado ou distribuído pelo plugin. */
export interface PluginDocumentManifest {
  docKey: string;
  title: string;
  description?: string;
  language?: string;
  source: PluginDocumentSource;
  bookmarks?: PluginDocumentBookmark[];
}

export const pluginDocumentManifestSchema: z.ZodType<PluginDocumentManifest> = z
  .object({
    docKey: slugSchema,
    title: z.string().trim().min(1),
    description: z.string().trim().min(1).optional(),
    language: z.string().trim().min(1).optional(),
    source: pluginDocumentSourceSchema,
    bookmarks: z.array(pluginDocumentBookmarkSchema).optional(),
  })
  .superRefine((doc, ctx) => {
    if (!doc.bookmarks) return;
    const seen = new Set<string>();
    doc.bookmarks.forEach((bookmark, index) => {
      if (seen.has(bookmark.key)) {
        ctx.addIssue({
          code: "custom",
          path: ["bookmarks", index, "key"],
          message: `Chave de bookmark duplicada "${bookmark.key}" no documento "${doc.docKey}".`,
        });
      }
      seen.add(bookmark.key);
    });
  });

/** Capacidades de UI e motor declaradas pelo plugin para descoberta pelo Core. */
export interface PluginCapabilities {
  characterSheet?: boolean;
  characterCreator?: boolean;
  publicSheet?: boolean;
  actorOverlay?: boolean;
  shieldPanels?: boolean;
  shieldMainView?: boolean;
  sessionLogItem?: boolean;
  diceRoller?: boolean;
  skillTree?: boolean;
  catalogPicker?: boolean;
  compendiumEditor?: boolean;
  d20Combat?: boolean;
  securityLevel?: z.infer<typeof pluginSecurityLevelSchema>;
}

export const pluginCapabilitiesSchema: z.ZodType<PluginCapabilities> = z.object({
  characterSheet: z.boolean().optional(),
  characterCreator: z.boolean().optional(),
  publicSheet: z.boolean().optional(),
  actorOverlay: z.boolean().optional(),
  shieldPanels: z.boolean().optional(),
  shieldMainView: z.boolean().optional(),
  sessionLogItem: z.boolean().optional(),
  diceRoller: z.boolean().optional(),
  skillTree: z.boolean().optional(),
  catalogPicker: z.boolean().optional(),
  compendiumEditor: z.boolean().optional(),
  d20Combat: z.boolean().optional(),
  securityLevel: pluginSecurityLevelSchema.optional(),
});

/** Arquivos de entrada ESM/CSS dentro do bundle `.lmpkg` do plugin. */
export interface PluginEntries {
  client: string;
  rules: string;
  styles?: string;
}

export const pluginEntriesSchema: z.ZodType<PluginEntries> = z.object({
  client: safeRelativePathSchema,
  rules: safeRelativePathSchema,
  styles: safeRelativePathSchema.optional(),
});

/** Autor do plugin em formato textual curto ou objeto estruturado. */
export type PluginAuthor =
  | string
  | {
      name: string;
      email?: string;
      url?: string;
    };

export const pluginAuthorSchema: z.ZodType<PluginAuthor> = z.union([
  z.string().trim().min(1),
  z.object({
    name: z.string().trim().min(1),
    email: z.string().trim().email().optional(),
    url: httpUrlSchema.optional(),
  }),
]);

/** Manifesto completo (`manifest.json`) de um plugin de sistema do Libmork. */
export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  sdkVersion: string;
  description: string;
  author?: PluginAuthor;
  license?: string;
  homepage?: string;
  repository?: string;
  categories?: string[];
  tags?: string[];
  icon?: string;
  screenshots?: string[];
  schemaVersion?: number;
  characterJsonSchema?: Record<string, unknown>;
  entries: PluginEntries;
  permissions: PluginPermission[];
  capabilities?: PluginCapabilities;
  themes?: PluginThemeManifest[];
  fonts?: PluginFontAsset[];
  compendiums?: PluginCompendiumManifest[];
  documents?: PluginDocumentManifest[];
  metadata?: Record<string, unknown>;
}

export const pluginManifestSchema: z.ZodType<PluginManifest> = z
  .object({
    id: z
      .string()
      .trim()
      .regex(
        PLUGIN_ID_REGEX,
        "id do plugin deve ter 2-64 caracteres [a-z0-9_-] iniciando com [a-z0-9].",
      ),
    name: z.string().trim().min(1, "Nome do plugin é obrigatório."),
    version: z
      .string()
      .trim()
      .regex(SEMVER_REGEX, "version deve seguir SemVer válido (ex.: 1.0.0)."),
    sdkVersion: z
      .string()
      .trim()
      .refine((range) => parseSemverRange(range) !== null, {
        message: "sdkVersion deve ser uma faixa SemVer válida (ex.: ^1.0.0 ou >=1.0.0 <2.0.0).",
      }),
    description: z.string().trim().min(1, "Descrição do plugin é obrigatória."),
    author: pluginAuthorSchema.optional(),
    license: z.string().trim().min(1).optional(),
    homepage: httpUrlSchema.optional(),
    repository: httpUrlSchema.optional(),
    categories: z.array(z.string().trim().min(1)).optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
    icon: assetRefSchema.optional(),
    screenshots: z.array(assetRefSchema).optional(),
    schemaVersion: z.number().int().positive().optional(),
    characterJsonSchema: z.record(z.string(), z.unknown()).optional(),
    entries: pluginEntriesSchema,
    permissions: z.array(pluginPermissionSchema),
    capabilities: pluginCapabilitiesSchema.optional(),
    themes: z.array(pluginThemeManifestSchema).optional(),
    fonts: z.array(pluginFontAssetSchema).optional(),
    compendiums: z.array(pluginCompendiumManifestSchema).optional(),
    documents: z.array(pluginDocumentManifestSchema).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((manifest, ctx) => {
    if (manifest.themes) {
      const seenThemes = new Set<string>();
      manifest.themes.forEach((theme, index) => {
        if (seenThemes.has(theme.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["themes", index, "id"],
            message: `Tema duplicado "${theme.id}" no manifesto.`,
          });
        }
        seenThemes.add(theme.id);
      });
    }

    if (manifest.compendiums) {
      const seenCollections = new Set<string>();
      manifest.compendiums.forEach((compendium, index) => {
        if (seenCollections.has(compendium.collectionType)) {
          ctx.addIssue({
            code: "custom",
            path: ["compendiums", index, "collectionType"],
            message: `Coleção de compêndio duplicada "${compendium.collectionType}" no manifesto.`,
          });
        }
        seenCollections.add(compendium.collectionType);
      });
    }

    if (manifest.documents) {
      const seenDocs = new Set<string>();
      manifest.documents.forEach((doc, index) => {
        if (seenDocs.has(doc.docKey)) {
          ctx.addIssue({
            code: "custom",
            path: ["documents", index, "docKey"],
            message: `Documento duplicado "${doc.docKey}" no manifesto.`,
          });
        }
        seenDocs.add(doc.docKey);
      });
    }

    if (
      manifest.capabilities?.securityLevel === "level2_worker" &&
      !manifest.permissions.includes("rules:worker")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["permissions"],
        message:
          'Plugins com capabilities.securityLevel = "level2_worker" devem declarar a permissão "rules:worker".',
      });
    }
  });

/** Erro estruturado retornado por `validatePluginManifest`. */
export interface PluginManifestValidationIssue {
  path: string;
  message: string;
}

/** Resultado discriminado da validação de um manifesto de plugin. */
export type PluginManifestValidationResult =
  | { ok: true; data: PluginManifest }
  | { ok: false; issues: PluginManifestValidationIssue[]; error: z.ZodError };

/**
 * Valida um objeto desconhecido contra o schema oficial de `PluginManifest`.
 * Retorna resultado discriminado com `data` tipado ou lista legível de falhas.
 */
export function validatePluginManifest(input: unknown): PluginManifestValidationResult {
  const parsed = pluginManifestSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  return {
    ok: false,
    error: parsed.error,
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.length > 0 ? issue.path.join(".") : "<root>",
      message: issue.message,
    })),
  };
}
