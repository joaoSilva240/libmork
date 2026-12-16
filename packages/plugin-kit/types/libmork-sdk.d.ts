import type { z } from "zod";

export declare const LIBMORK_SDK_VERSION: string;

export type PluginSecurityLevel = "level1_declarative" | "level2_worker";
export type PluginThemeTarget = "shield" | "sheet" | "both";
export type PluginThemeMode = "dark" | "light";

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

export interface PluginThemeFonts {
  heading: string;
  body: string;
  headingId?: string;
  bodyId?: string;
  presetId?: string;
}

export interface PluginThemeUiTokens {
  borderRadius: "none" | "sm" | "md" | "lg" | "xl" | "full";
  textScale: "sm" | "md" | "lg" | "xl";
  iconScale: "sm" | "md" | "lg";
}

export interface PluginThemeWcagSummary {
  level: "AAA" | "AA" | "FAIL";
  isAaaCompliant: boolean;
  textOnDeepRatio?: number;
  textOnCardRatio?: number;
  offwhiteOnDeepRatio?: number;
  mutedOnCardRatio?: number;
  scoreSummary?: string;
}

export interface PluginThemeTokens {
  mode: PluginThemeMode;
  colors: PluginThemeColorPalette;
  fonts?: PluginThemeFonts;
  ui?: PluginThemeUiTokens;
  cssVariables?: Record<string, string>;
  wcag?: PluginThemeWcagSummary;
}

export type PluginPermission =
  | "characters:read"
  | "characters:write"
  | "campaign:state:read"
  | "campaign:state:write"
  | "compendium:read"
  | "compendium:write"
  | "realtime:emit"
  | "realtime:subscribe"
  | "dice3d:roll"
  | "pdf:open"
  | "theme:apply"
  | "session-log:write"
  | "rules:worker";

export interface PluginFontAsset {
  family: string;
  file: string;
  format?: "woff2" | "woff" | "truetype" | "opentype";
  weight?: string;
  style?: "normal" | "italic";
  display?: "auto" | "block" | "swap" | "fallback" | "optional";
  headingOnly?: boolean;
}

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

export interface PluginDocumentBookmark {
  key: string;
  label: string;
  page: number;
  section?: string;
  description?: string;
}

export interface PluginDocumentSourceBundled {
  type: "bundled";
  path: string;
  license?: string;
  checksumSha256?: string;
}

export interface PluginDocumentSourceExternal {
  type: "external";
  url: string;
  license?: string;
}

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

export interface PluginDocumentManifest {
  docKey: string;
  title: string;
  description?: string;
  language?: string;
  source: PluginDocumentSource;
  bookmarks?: PluginDocumentBookmark[];
}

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
  securityLevel?: PluginSecurityLevel;
}

export interface PluginEntries {
  client: string;
  rules: string;
  styles?: string;
}

export type PluginAuthor =
  | string
  | {
      name: string;
      email?: string;
      url?: string;
    };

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

export interface PluginManifestValidationIssue {
  path: string;
  message: string;
}

export type PluginManifestValidationResult =
  | { ok: true; data: PluginManifest }
  | { ok: false; issues: PluginManifestValidationIssue[]; error: z.ZodError };

export declare function validatePluginManifest(input: unknown): PluginManifestValidationResult;

export declare function isSdkVersionCompatible(
  requiredRange: string,
  currentSdkVersion?: string,
): boolean;
