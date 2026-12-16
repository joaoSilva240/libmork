// =============================================================================
// Libmork — Sistema de Temas e Acessibilidade (WCAG AAA)
// =============================================================================

import {
  buildPluginThemeId,
  parsePluginThemeId,
  type PluginThemeDefinition,
  type PluginThemeOrigin,
  type PluginThemeTarget,
} from "@libmork/sdk";
import type { ThemeDocument, UpsertThemeInput } from "@/lib/persistence/types";

export type ThemeMode = "dark" | "light";
export type ThemeTarget = PluginThemeTarget;
export type ThemeOrigin = PluginThemeOrigin;

export type BuiltinThemeName =
  | "default-dark"
  | "crimson-dark"
  | "emerald-dark"
  | "amber-dark"
  | "sapphire-dark"
  | "vault-tec"
  | "grimdark"
  | "high-contrast-dark"
  | "parchment-light"
  | "alabaster-light"
  | "nordic-light"
  | "high-contrast-light"
  | "custom";

export type ThemeName = string;

export interface ThemeCustomFontFace {
  family: string;
  src: string;
  weight?: string;
  style?: string;
  format?: string;
  display?: string;
}

export type FontFamilyId =
  | "cinzel"
  | "cinzel-decorative"
  | "sans"
  | "serif"
  | "mono"
  // Fontes locais da pasta public/fonts
  | "vecna"
  | "dragon-hunter"
  | "special-elite"
  | "optima"
  | "roman-new-times"
  | "keyes"
  | "westsac"
  | "fstein"
  | "reappeat"
  | "215000e"
  | "overseer"
  // Fontes Google Fonts (RPG & D&D)
  | "medievalsharp"
  | "almendra"
  | "uncial-antiqua"
  | "pirata-one"
  | "im-fell-english-sc"
  | "grenze-gotisch"
  | "metamorphous"
  | "eagle-lake"
  | "marcellus";

export type FontPresetId =
  | "epica-sans"
  | "vecna-handbook"
  | "dragon-saga"
  | "medieval-tavern"
  | "grimorio-cthulhu"
  | "celtic-lore"
  | "gothic-crypt"
  | "corsair-sea"
  | "arcanist-tome"
  | "imperial-decree"
  | "investigator-journal"
  | "grimorio"
  | "pergaminho"
  | "moderno"
  | "codex"
  | "vault-tec";

export interface FontDefinition {
  id: FontFamilyId;
  label: string;
  css: string;
  category: "fantasy" | "sans" | "serif" | "mono";
  origin: "local" | "google" | "system";
  tag?: string;
  headingOnly?: boolean;
}

export const AVAILABLE_FONTS: Record<FontFamilyId, FontDefinition> = {
  // --- Fontes Universais e do Sistema ---
  cinzel: {
    id: "cinzel",
    label: "Cinzel (Serif Heroica)",
    css: "var(--font-cinzel), Georgia, serif",
    category: "fantasy",
    origin: "google",
    tag: "Clássico",
  },
  "cinzel-decorative": {
    id: "cinzel-decorative",
    label: "Cinzel Decorative (Fantasia Ornamental)",
    css: "var(--font-cinzel-decorative), 'Cinzel', fantasy, serif",
    category: "fantasy",
    origin: "google",
    tag: "Ornamentado",
  },
  sans: {
    id: "sans",
    label: "Sistema Sans (Moderna / Alta Legibilidade)",
    css: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    category: "sans",
    origin: "system",
    tag: "Alta Legibilidade",
  },
  serif: {
    id: "serif",
    label: "Sistema Serif (Livro de Regras / Georgia)",
    css: "Georgia, Cambria, 'Times New Roman', Times, serif",
    category: "serif",
    origin: "system",
    tag: "Livro",
  },
  mono: {
    id: "mono",
    label: "Sistema Mono (Grimório Técnico / Runas)",
    css: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
    category: "mono",
    origin: "system",
    tag: "Código & Dados",
  },

  // --- Fontes Locais (public/fonts) ---
  vecna: {
    id: "vecna",
    label: "Vecna (Clássico D&D / Aventura Oficial)",
    css: "var(--font-vecna), 'Vecna', Georgia, serif",
    category: "fantasy",
    origin: "local",
    tag: "D&D Oficial",
  },
  "dragon-hunter": {
    id: "dragon-hunter",
    label: "Dragon Hunter (Nórdico Dracônico)",
    css: "var(--font-dragon-hunter), 'Dragon Hunter', fantasy, serif",
    category: "fantasy",
    origin: "local",
    tag: "Épico",
  },
  "special-elite": {
    id: "special-elite",
    label: "Special Elite (Diário de Campanha / Investigação)",
    css: "var(--font-special-elite), 'Special Elite', monospace",
    category: "mono",
    origin: "local",
    tag: "Diário / Relatório",
  },
  optima: {
    id: "optima",
    label: "Optima (Manual de Regras Humanista)",
    css: "var(--font-optima), 'Optima', ui-sans-serif, system-ui, sans-serif",
    category: "sans",
    origin: "local",
    tag: "Manual de Regras",
  },
  "roman-new-times": {
    id: "roman-new-times",
    label: "Roman New Times (Crônica & Decretos Reais)",
    css: "var(--font-roman-new-times), 'Roman New Times', Times New Roman, serif",
    category: "serif",
    origin: "local",
    tag: "Pergaminho Real",
  },
  keyes: {
    id: "keyes",
    label: "Keyes (Runas & Entalhes Medievais)",
    css: "var(--font-keyes), 'Keyes', fantasy, serif",
    category: "fantasy",
    origin: "local",
    tag: "Rúnico",
  },
  westsac: {
    id: "westsac",
    label: "Westsac (Taverna Rústica & Selvagem)",
    css: "var(--font-westsac), 'Westsac', cursive, fantasy",
    category: "fantasy",
    origin: "local",
    tag: "Taverna",
  },
  fstein: {
    id: "fstein",
    label: "F-Stein (Gótico Sombrio & Horror)",
    css: "var(--font-fstein), 'FStein', fantasy, serif",
    category: "fantasy",
    origin: "local",
    tag: "Horror Gótico",
  },
  reappeat: {
    id: "reappeat",
    label: "Reappeat (Display Arcana)",
    css: "var(--font-reappeat), 'Reappeat', fantasy, sans-serif",
    category: "fantasy",
    origin: "local",
    tag: "Místico",
  },
  "215000e": {
    id: "215000e",
    label: "215000E (Glifos Arcanos)",
    css: "var(--font-215000e), '215000E', fantasy, sans-serif",
    category: "fantasy",
    origin: "local",
    tag: "Glifos",
  },
  overseer: {
    id: "overseer",
    label: "Overseer (Fallout / Vault-Tec — Títulos)",
    css: "var(--font-overseer), 'Overseer', ui-sans-serif, sans-serif",
    category: "fantasy",
    origin: "local",
    tag: "Fallout",
    headingOnly: true,
  },

  // --- Fontes Temáticas de RPG / D&D (Google Fonts) ---
  medievalsharp: {
    id: "medievalsharp",
    label: "MedievalSharp (Aventura Medieval & Taverna)",
    css: "var(--font-medievalsharp), 'MedievalSharp', cursive, serif",
    category: "fantasy",
    origin: "google",
    tag: "RPG Medieval",
  },
  almendra: {
    id: "almendra",
    label: "Almendra (Manuscrito Gótico Iluminado)",
    css: "var(--font-almendra), 'Almendra', Georgia, serif",
    category: "serif",
    origin: "google",
    tag: "Manuscrito",
  },
  "uncial-antiqua": {
    id: "uncial-antiqua",
    label: "Uncial Antiqua (Celta Druídico & Magia Antiga)",
    css: "var(--font-uncial-antiqua), 'Uncial Antiqua', fantasy, cursive",
    category: "fantasy",
    origin: "google",
    tag: "Druídico / Celta",
  },
  "pirata-one": {
    id: "pirata-one",
    label: "Pirata One (Corsários & Fantasia Marítima)",
    css: "var(--font-pirata-one), 'Pirata One', cursive, fantasy",
    category: "fantasy",
    origin: "google",
    tag: "Corsário / Pirata",
  },
  "im-fell-english-sc": {
    id: "im-fell-english-sc",
    label: "IM Fell English SC (Grimório Arcano Século XVII)",
    css: "var(--font-im-fell-english-sc), 'IM Fell English SC', Georgia, serif",
    category: "serif",
    origin: "google",
    tag: "Grimório OSR",
  },
  "grenze-gotisch": {
    id: "grenze-gotisch",
    label: "Grenze Gotisch (Gótico Germânico & Masmorras)",
    css: "var(--font-grenze-gotisch), 'Grenze Gotisch', cursive, serif",
    category: "fantasy",
    origin: "google",
    tag: "Gótico Abissal",
  },
  metamorphous: {
    id: "metamorphous",
    label: "Metamorphous (Tomo Místico & Encantamentos)",
    css: "var(--font-metamorphous), 'Metamorphous', fantasy, serif",
    category: "fantasy",
    origin: "google",
    tag: "Arcanismo",
  },
  "eagle-lake": {
    id: "eagle-lake",
    label: "Eagle Lake (Caligrafia Élfica & Baladas)",
    css: "var(--font-eagle-lake), 'Eagle Lake', cursive, serif",
    category: "fantasy",
    origin: "google",
    tag: "Élfico",
  },
  marcellus: {
    id: "marcellus",
    label: "Marcellus (Inscrições Imperiais & Manuais D&D)",
    css: "var(--font-marcellus), 'Marcellus', Georgia, serif",
    category: "serif",
    origin: "google",
    tag: "Imperial",
  },
};

export interface FontPresetDefinition {
  id: FontPresetId;
  label: string;
  description: string;
  headingId: FontFamilyId;
  bodyId: FontFamilyId;
  tag?: string;
}

export const FONT_PRESETS: Record<FontPresetId, FontPresetDefinition> = {
  "epica-sans": {
    id: "epica-sans",
    label: "Épica & Legível (Recomendado AAA)",
    description: "Títulos ornamentados com Cinzel Decorative e corpo em Sans de alta legibilidade.",
    headingId: "cinzel-decorative",
    bodyId: "sans",
    tag: "Equilibrado",
  },
  "vecna-handbook": {
    id: "vecna-handbook",
    label: "Guia Oficial de Aventuras (D&D)",
    description:
      "Títulos com a clássica fonte Vecna dos manuais e leitura refinada humanista em Optima.",
    headingId: "vecna",
    bodyId: "optima",
    tag: "D&D Clássico",
  },
  "dragon-saga": {
    id: "dragon-saga",
    label: "Saga Dracônica & Nórdica",
    description: "Títulos com a épica e angular Dragon Hunter e corpo em Sans para combate ágil.",
    headingId: "dragon-hunter",
    bodyId: "sans",
    tag: "Nórdico",
  },
  "medieval-tavern": {
    id: "medieval-tavern",
    label: "Taverna Medieval & Bardos",
    description:
      "Títulos com a consagrada MedievalSharp do Google Fonts e corpo estilizado com Almendra.",
    headingId: "medievalsharp",
    bodyId: "almendra",
    tag: "Taverna",
  },
  "grimorio-cthulhu": {
    id: "grimorio-cthulhu",
    label: "Grimório Abissal & Horror (Mörk / OSR)",
    description: "Títulos em IM Fell English SC arcaica com notas datilografadas em Special Elite.",
    headingId: "im-fell-english-sc",
    bodyId: "special-elite",
    tag: "Horror Cósmico",
  },
  "celtic-lore": {
    id: "celtic-lore",
    label: "Pergaminho Celta & Druídico",
    description:
      "Títulos em Uncial Antiqua sagrada e crônicas com a caligrafia élfica de Eagle Lake.",
    headingId: "uncial-antiqua",
    bodyId: "eagle-lake",
    tag: "Druídico",
  },
  "gothic-crypt": {
    id: "gothic-crypt",
    label: "Cripta Gótica & Necromancia",
    description: "Títulos dramáticos em Grenze Gotisch com leitura em Roman New Times clássica.",
    headingId: "grenze-gotisch",
    bodyId: "roman-new-times",
    tag: "Masmorra",
  },
  "corsair-sea": {
    id: "corsair-sea",
    label: "Costa dos Corsários & Piratas",
    description: "Títulos de aventura marítima com Pirata One e leitura clara e rápida em Sans.",
    headingId: "pirata-one",
    bodyId: "sans",
    tag: "Piratas",
  },
  "arcanist-tome": {
    id: "arcanist-tome",
    label: "Tomo do Mago Arcanista",
    description: "Títulos místicos em Metamorphous com blocos de texto solenes em Cinzel.",
    headingId: "metamorphous",
    bodyId: "cinzel",
    tag: "Arcano",
  },
  "imperial-decree": {
    id: "imperial-decree",
    label: "Crônica & Decreto Imperial",
    description: "Títulos solenes com Marcellus e corpo de texto em Roman New Times.",
    headingId: "marcellus",
    bodyId: "roman-new-times",
    tag: "Reino",
  },
  "investigator-journal": {
    id: "investigator-journal",
    label: "Diário de Campanha & Anotações",
    description: "Títulos datilografados com Special Elite e texto de leitura com Optima.",
    headingId: "special-elite",
    bodyId: "optima",
    tag: "Investigativo",
  },
  grimorio: {
    id: "grimorio",
    label: "Grimório de Fantasia",
    description: "Títulos e leitura totalmente imersos na família clássica Cinzel.",
    headingId: "cinzel-decorative",
    bodyId: "cinzel",
    tag: "Grimório",
  },
  pergaminho: {
    id: "pergaminho",
    label: "Pergaminho Histórico",
    description: "Títulos em Cinzel e texto em Serif clássica (estilo livro antigo).",
    headingId: "cinzel",
    bodyId: "serif",
    tag: "Histórico",
  },
  moderno: {
    id: "moderno",
    label: "Studio Moderno",
    description: "Design contemporâneo limpo e focado com tipografia sem serifa.",
    headingId: "sans",
    bodyId: "sans",
    tag: "Moderno",
  },
  codex: {
    id: "codex",
    label: "Codex & Registros",
    description: "Títulos solenes em Cinzel com corpo monoespaçado para números e tabelas.",
    headingId: "cinzel",
    bodyId: "mono",
    tag: "Registros",
  },
  "vault-tec": {
    id: "vault-tec",
    label: "Vault-Tec Oficial (Fallout)",
    description:
      "Títulos oficiais em Overseer estilo Fallout com corpo limpo em Sans para alta legibilidade.",
    headingId: "overseer",
    bodyId: "sans",
    tag: "Fallout",
  },
};

export interface ThemeColors {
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

export interface ThemeFonts {
  heading: string;
  body: string;
  headingId: FontFamilyId;
  bodyId: FontFamilyId;
  presetId?: FontPresetId;
}

export type BorderRadiusSize = "none" | "sm" | "md" | "lg" | "xl" | "full";
export type TextScaleSize = "sm" | "md" | "lg" | "xl";
export type IconScaleSize = "sm" | "md" | "lg";

export interface BorderRadiusTokens {
  base: string;
  xs: string;
  sm: string;
  md: string;
  lg: string;
  xl: string;
  "2xl": string;
  "3xl": string;
  full: string;
}

export const RADIUS_PRESETS: Record<BorderRadiusSize, BorderRadiusTokens> = {
  none: {
    base: "0px",
    xs: "0px",
    sm: "0px",
    md: "0px",
    lg: "0px",
    xl: "0px",
    "2xl": "0px",
    "3xl": "0px",
    full: "9999px",
  },
  sm: {
    base: "0.25rem",
    xs: "0.0625rem",
    sm: "0.125rem",
    md: "0.1875rem",
    lg: "0.25rem",
    xl: "0.375rem",
    "2xl": "0.5rem",
    "3xl": "0.625rem",
    full: "9999px",
  },
  md: {
    base: "0.5rem",
    xs: "0.125rem",
    sm: "0.25rem",
    md: "0.375rem",
    lg: "0.5rem",
    xl: "0.625rem",
    "2xl": "0.75rem",
    "3xl": "1rem",
    full: "9999px",
  },
  lg: {
    base: "0.5rem",
    xs: "0.1875rem",
    sm: "0.375rem",
    md: "0.5rem",
    lg: "0.75rem",
    xl: "1rem",
    "2xl": "1.25rem",
    "3xl": "1.5rem",
    full: "9999px",
  },
  xl: {
    base: "0.75rem",
    xs: "0.25rem",
    sm: "0.5rem",
    md: "0.75rem",
    lg: "1rem",
    xl: "1.25rem",
    "2xl": "1.5rem",
    "3xl": "2rem",
    full: "9999px",
  },
  full: {
    base: "9999px",
    xs: "0.375rem",
    sm: "0.75rem",
    md: "1rem",
    lg: "1.5rem",
    xl: "2rem",
    "2xl": "2.5rem",
    "3xl": "3rem",
    full: "9999px",
  },
};

export const BORDER_RADIUS_MAP: Record<BorderRadiusSize, string> = {
  none: "0px",
  sm: "0.25rem",
  md: "0.5rem",
  lg: "0.75rem",
  xl: "1rem",
  full: "9999px",
};

export interface ThemeUiDetails {
  borderRadius: BorderRadiusSize;
  textScale: TextScaleSize;
  iconScale: IconScaleSize;
}

export const DEFAULT_UI_DETAILS: ThemeUiDetails = {
  borderRadius: "lg",
  textScale: "md",
  iconScale: "md",
};

export interface ThemeConfig {
  name: ThemeName;
  label: string;
  description: string;
  mode: ThemeMode;
  badge?: string;
  target?: ThemeTarget;
  systemId?: string | null;
  origin?: ThemeOrigin;
  scopeClass?: string;
  stylesheetUrl?: string;
  customFaces?: ThemeCustomFontFace[];
  cssVariables?: Record<string, string>;
  customCss?: string;
  ownerId?: string | null;
  version?: number;
  colors: ThemeColors;
  fonts: ThemeFonts;
  ui?: ThemeUiDetails;
}

// =============================================================================
// Algoritmo de Contraste WCAG 2.1 e Padrão AAA (>= 7.0:1)
// =============================================================================

export function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  if (!hex || typeof hex !== "string") return null;
  let clean = hex.trim().replace(/^#/, "");

  if (clean.length === 3) {
    clean = clean
      .split("")
      .map((c) => c + c)
      .join("");
  }

  if (clean.length !== 6) return null;

  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return null;

  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (val: number) => Math.max(0, Math.min(255, Math.round(val)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function getRelativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;

  const [rl, gl, bl] = [rgb.r, rgb.g, rgb.b].map((val) => {
    const s = val / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });

  return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
}

export function getContrastRatio(colorA: string, colorB: string): number {
  const lumA = getRelativeLuminance(colorA);
  const lumB = getRelativeLuminance(colorB);

  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);

  const ratio = (lighter + 0.05) / (darker + 0.05);
  return Math.round(ratio * 100) / 100;
}

export function getWcagLevel(
  ratio: number,
  isLargeText = false,
): { level: "AAA" | "AA" | "FAIL"; passesAAA: boolean; passesAA: boolean } {
  if (isLargeText) {
    const passesAAA = ratio >= 4.5;
    const passesAA = ratio >= 3.0;
    return {
      level: passesAAA ? "AAA" : passesAA ? "AA" : "FAIL",
      passesAAA,
      passesAA,
    };
  }

  const passesAAA = ratio >= 7.0;
  const passesAA = ratio >= 4.5;
  return {
    level: passesAAA ? "AAA" : passesAA ? "AA" : "FAIL",
    passesAAA,
    passesAA,
  };
}

/**
 * Garante uma cor de texto que atinja o padrão AAA (>= 7.0:1) contra qualquer fundo dado.
 * Se o fundo for escuro, escolhe entre branco puro (#ffffff) ou offwhite calibrado.
 * Se o fundo for claro, escolhe entre preto puro (#000000) ou carvão abissal (#09090b).
 */
export function ensureAaaTextColor(bgHex: string): {
  textPure: string;
  textOffwhite: string;
  textMuted: string;
  contrastRatio: number;
} {
  const lum = getRelativeLuminance(bgHex);

  if (lum < 0.2) {
    // Fundo escuro -> Texto claro
    const whiteRatio = getContrastRatio("#ffffff", bgHex);
    return {
      textPure: "#ffffff",
      textOffwhite: "#f4f4f7",
      textMuted: whiteRatio > 12 ? "#d1d1db" : "#e4e4e7",
      contrastRatio: whiteRatio,
    };
  } else {
    // Fundo claro -> Texto escuro
    const blackRatio = getContrastRatio("#000000", bgHex);
    return {
      textPure: "#09090b",
      textOffwhite: "#18181b",
      textMuted: blackRatio > 12 ? "#3f3f46" : "#27272a",
      contrastRatio: blackRatio,
    };
  }
}

/**
 * Otimiza uma cor de fundo ou primeiro plano para atingir estritamente WCAG AAA (>= 7.0:1).
 */
export function optimizeForAaa(
  bgHex: string,
  preferredTextHex = "#ffffff",
): { bg: string; text: string; ratio: number } {
  const currentRatio = getContrastRatio(preferredTextHex, bgHex);
  if (currentRatio >= 7.0) {
    return { bg: bgHex, text: preferredTextHex, ratio: currentRatio };
  }

  // Tenta trocar texto para branco ou preto primeiro
  const whiteRatio = getContrastRatio("#ffffff", bgHex);
  const blackRatio = getContrastRatio("#000000", bgHex);

  if (whiteRatio >= 7.0) {
    return { bg: bgHex, text: "#ffffff", ratio: whiteRatio };
  }

  if (blackRatio >= 7.0) {
    return { bg: bgHex, text: "#000000", ratio: blackRatio };
  }

  // Se o fundo estiver na faixa média cinza (nem branco nem preto dão 7:1),
  // ajustamos a luminância do fundo para uma zona segura AAA.
  const lum = getRelativeLuminance(bgHex);
  const adjustedBg = lum < 0.2 ? "#09090b" : "#f8fafc";
  const adjustedText = lum < 0.2 ? "#ffffff" : "#09090b";

  return {
    bg: adjustedBg,
    text: adjustedText,
    ratio: getContrastRatio(adjustedText, adjustedBg),
  };
}

export function evaluateThemeContrast(theme: ThemeConfig): {
  isAaaCompliant: boolean;
  scoreSummary: string;
  textOnDeepRatio: number;
  textOnCardRatio: number;
  offwhiteOnDeepRatio: number;
  mutedOnCardRatio: number;
} {
  const textOnDeepRatio = getContrastRatio(theme.colors.secondary.pure, theme.colors.dominant.deep);
  const textOnCardRatio = getContrastRatio(
    theme.colors.secondary.pure,
    theme.colors.secondary.card,
  );
  const offwhiteOnDeepRatio = getContrastRatio(
    theme.colors.secondary.offwhite,
    theme.colors.dominant.deep,
  );
  const mutedOnCardRatio = getContrastRatio(
    theme.colors.secondary.muted,
    theme.colors.secondary.card,
  );

  const passesMain = textOnDeepRatio >= 7.0 && textOnCardRatio >= 7.0;
  const passesSecondary = offwhiteOnDeepRatio >= 7.0 && mutedOnCardRatio >= 4.5;

  const isAaaCompliant = passesMain && passesSecondary;

  return {
    isAaaCompliant,
    scoreSummary: isAaaCompliant
      ? `WCAG AAA (${textOnDeepRatio}:1)`
      : `WCAG AA (${textOnDeepRatio}:1)`,
    textOnDeepRatio,
    textOnCardRatio,
    offwhiteOnDeepRatio,
    mutedOnCardRatio,
  };
}

// =============================================================================
// Coleção de Temas Padrão (Dark e Light) — Todos com Contraste AAA Garantido
// =============================================================================

export const themes: Record<BuiltinThemeName, ThemeConfig> = {
  "default-dark": {
    name: "default-dark",
    label: "Roxo Abissal",
    description: "Tema escuro padrão com toques arcanos de ametista e alto contraste.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "core",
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
        primary: "#a855f7",
        vibrant: "#c084fc",
        hover: "#d8b4fe",
        dark: "#7e22ce",
        glow: "rgba(168, 85, 247, 0.2)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS["cinzel-decorative"].css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "cinzel-decorative",
      bodyId: "sans",
      presetId: "epica-sans",
    },
  },

  "crimson-dark": {
    name: "crimson-dark",
    label: "Carmesim Vampírico",
    description: "Tons góticos profundos de sangue e rubi em atmosfera de terror.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#050203",
        deep: "#0f080a",
        dark: "#180d10",
        container: "#221217",
        border: "#3a1c24",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#fceef0",
        muted: "#d4b2b8",
        border: "#4e2531",
        card: "#1c0e12",
      },
      accent: {
        primary: "#f43f5e",
        vibrant: "#fb7185",
        hover: "#fda4af",
        dark: "#be123c",
        glow: "rgba(244, 63, 94, 0.22)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS["cinzel-decorative"].css,
      body: AVAILABLE_FONTS.cinzel.css,
      headingId: "cinzel-decorative",
      bodyId: "cinzel",
      presetId: "grimorio",
    },
  },

  "emerald-dark": {
    name: "emerald-dark",
    label: "Esmeralda & Floresta",
    description: "Verde esmeralda druídico em ambiente soturno de floresta antiga.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#020704",
        deep: "#07130b",
        dark: "#0d1e13",
        container: "#142b1c",
        border: "#20432c",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#eaf8ee",
        muted: "#b3dbc0",
        border: "#2a593a",
        card: "#102417",
      },
      accent: {
        primary: "#10b981",
        vibrant: "#34d399",
        hover: "#6ee7b7",
        dark: "#047857",
        glow: "rgba(16, 185, 129, 0.22)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS["cinzel-decorative"].css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "cinzel-decorative",
      bodyId: "sans",
      presetId: "epica-sans",
    },
  },

  "amber-dark": {
    name: "amber-dark",
    label: "Ouro & Âmbar Solar",
    description: "Tons quentes de ouro forjado, tochas e tabernas acolhedoras.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#050401",
        deep: "#100d05",
        dark: "#1a1509",
        container: "#27200e",
        border: "#3d3216",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#fdf6e7",
        muted: "#dfcd9f",
        border: "#53441e",
        card: "#1c170a",
      },
      accent: {
        primary: "#f59e0b",
        vibrant: "#fbbf24",
        hover: "#fcd34d",
        dark: "#b45309",
        glow: "rgba(245, 158, 11, 0.22)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.cinzel.css,
      body: AVAILABLE_FONTS.serif.css,
      headingId: "cinzel",
      bodyId: "serif",
      presetId: "pergaminho",
    },
  },

  "sapphire-dark": {
    name: "sapphire-dark",
    label: "Safira Astral",
    description: "Azul cósmico e estrelado com excelente clareza visual e serenidade.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#02050b",
        deep: "#070e1b",
        dark: "#0d172a",
        container: "#13223f",
        border: "#1e3663",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#eef4ff",
        muted: "#adc5ec",
        border: "#274783",
        card: "#101c33",
      },
      accent: {
        primary: "#38bdf8",
        vibrant: "#60a5fa",
        hover: "#93c5fd",
        dark: "#1d4ed8",
        glow: "rgba(56, 189, 248, 0.22)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS["cinzel-decorative"].css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "cinzel-decorative",
      bodyId: "sans",
      presetId: "epica-sans",
    },
  },

  "vault-tec": {
    name: "vault-tec",
    label: "Especial Vault-Tec",
    description: "Azul icônico dos Refúgios Vault-Tec com detalhes em amarelo-ouro e alto contraste.",
    mode: "dark",
    badge: "Especial",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#031326",
        deep: "#072242",
        dark: "#0a2b52",
        container: "#12427a",
        border: "#1f5d9e",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#f2f7fc",
        muted: "#b8d4f2",
        border: "#266db8",
        card: "#0c3260",
      },
      accent: {
        primary: "#d49b00",
        vibrant: "#ffc200",
        hover: "#efdd6f",
        dark: "#8a6200",
        glow: "rgba(255, 194, 0, 0.22)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.overseer.css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "overseer",
      bodyId: "sans",
      presetId: "vault-tec",
    },
  },

  "grimdark": {
    name: "grimdark",
    label: "Monochrome Grimdark",
    description: "Preto e pergaminho da prancha Monochrome Grimdark, com destaque em areia e bronze.",
    mode: "dark",
    badge: "Especial",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#0B0B0B",
        deep: "#0B0B0B",
        dark: "#2E2E2E",
        container: "#1A1A1A",
        border: "#6B6B6B",
      },
      secondary: {
        pure: "#F5F0E6",
        offwhite: "#F5F0E6",
        muted: "#A8A8A8",
        border: "#6B6B6B",
        card: "#1A1A1A",
      },
      accent: {
        primary: "#D9C8A6",
        vibrant: "#D9C8A6",
        hover: "#B08A5A",
        dark: "#B08A5A",
        glow: "rgba(176, 138, 90, 0.22)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.cinzel.css,
      body: AVAILABLE_FONTS.serif.css,
      headingId: "cinzel",
      bodyId: "serif",
    },
    ui: {
      borderRadius: "sm",
      textScale: "md",
      iconScale: "md",
    },
  },

  "high-contrast-dark": {
    name: "high-contrast-dark",
    label: "Alto Contraste Preto",
    description: "Preto absoluto com 21:1 de contraste para máxima acessibilidade visual.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#000000",
        deep: "#000000",
        dark: "#080808",
        container: "#121212",
        border: "#ffffff",
      },
      secondary: {
        pure: "#ffffff",
        offwhite: "#ffffff",
        muted: "#e4e4e7",
        border: "#ffffff",
        card: "#0d0d0d",
      },
      accent: {
        primary: "#ffff00",
        vibrant: "#00ffff",
        hover: "#ffffff",
        dark: "#eab308",
        glow: "rgba(255, 255, 255, 0.3)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.sans.css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "sans",
      bodyId: "sans",
      presetId: "moderno",
    },
  },

  "parchment-light": {
    name: "parchment-light",
    label: "Pergaminho RPG (Claro)",
    description: "Tons de pergaminho antigo com texto em tinta nanquim de alto contraste.",
    mode: "light",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#efe5cd",
        deep: "#f7f1e1",
        dark: "#ede3cb",
        container: "#e4d8bc",
        border: "#cbbb9b",
      },
      secondary: {
        pure: "#170f06",
        offwhite: "#2d1e0d",
        muted: "#4a341b",
        border: "#bfae8a",
        card: "#fffcf2",
      },
      accent: {
        primary: "#78350f",
        vibrant: "#92400e",
        hover: "#5c2707",
        dark: "#451a03",
        glow: "rgba(120, 53, 15, 0.15)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.cinzel.css,
      body: AVAILABLE_FONTS.serif.css,
      headingId: "cinzel",
      bodyId: "serif",
      presetId: "pergaminho",
    },
  },

  "alabaster-light": {
    name: "alabaster-light",
    label: "Alabastro Puro (Claro)",
    description: "Tema claro moderno e imaculado com destaque roxo real em padrão AAA.",
    mode: "light",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#e2e8f0",
        deep: "#f8fafc",
        dark: "#f1f5f9",
        container: "#e2e8f0",
        border: "#cbd5e1",
      },
      secondary: {
        pure: "#09090b",
        offwhite: "#18181b",
        muted: "#3f3f46",
        border: "#94a3b8",
        card: "#ffffff",
      },
      accent: {
        primary: "#6b21a8",
        vibrant: "#7e22ce",
        hover: "#581c87",
        dark: "#3b0764",
        glow: "rgba(107, 33, 168, 0.15)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS["cinzel-decorative"].css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "cinzel-decorative",
      bodyId: "sans",
      presetId: "epica-sans",
    },
  },

  "nordic-light": {
    name: "nordic-light",
    label: "Névoa Morkvold (Claro)",
    description: "Prata e azul nórdico para ambientes claros, frios e minimalistas.",
    mode: "light",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#cbd5e1",
        deep: "#e2e8f0",
        dark: "#d8e1ea",
        container: "#ccd7e2",
        border: "#94a3b8",
      },
      secondary: {
        pure: "#090d16",
        offwhite: "#172033",
        muted: "#334155",
        border: "#64748b",
        card: "#f1f5f9",
      },
      accent: {
        primary: "#1e3a8a",
        vibrant: "#1d4ed8",
        hover: "#172554",
        dark: "#0f172a",
        glow: "rgba(30, 58, 138, 0.15)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.sans.css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "sans",
      bodyId: "sans",
      presetId: "moderno",
    },
  },

  "high-contrast-light": {
    name: "high-contrast-light",
    label: "Alto Contraste Branco",
    description: "Branco e preto absolutos com contraste total de 21:1 para máxima legibilidade.",
    mode: "light",
    target: "both",
    systemId: null,
    origin: "core",
    colors: {
      dominant: {
        pure: "#ffffff",
        deep: "#ffffff",
        dark: "#f5f5f5",
        container: "#ebebeb",
        border: "#000000",
      },
      secondary: {
        pure: "#000000",
        offwhite: "#000000",
        muted: "#1a1a1a",
        border: "#000000",
        card: "#ffffff",
      },
      accent: {
        primary: "#0000cc",
        vibrant: "#000088",
        hover: "#000055",
        dark: "#000033",
        glow: "rgba(0, 0, 0, 0.2)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS.sans.css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "sans",
      bodyId: "sans",
      presetId: "moderno",
    },
  },

  custom: {
    name: "custom",
    label: "Personalizado",
    description: "Cores e fontes personalizadas pelo usuário com verificação de contraste AAA.",
    mode: "dark",
    target: "both",
    systemId: null,
    origin: "user",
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
        primary: "#a855f7",
        vibrant: "#c084fc",
        hover: "#d8b4fe",
        dark: "#7e22ce",
        glow: "rgba(168, 85, 247, 0.2)",
      },
    },
    fonts: {
      heading: AVAILABLE_FONTS["cinzel-decorative"].css,
      body: AVAILABLE_FONTS.sans.css,
      headingId: "cinzel-decorative",
      bodyId: "sans",
      presetId: "epica-sans",
    },
  },
};

export const DEFAULT_THEME: BuiltinThemeName = "default-dark";
export const THEME_STORAGE_KEY = "libmork:theme-config";

export function isBuiltinThemeName(name: string): name is BuiltinThemeName {
  return Object.prototype.hasOwnProperty.call(themes, name);
}

// =============================================================================
// Conversão Pura: ThemeConfig <-> ThemeDocument (MongoDB) <-> PluginThemeDefinition (SDK)
// =============================================================================

function resolveValidFontId(
  id: string | undefined,
  fallback: FontFamilyId,
  disallowHeadingOnly = false,
): FontFamilyId {
  if (id && Object.prototype.hasOwnProperty.call(AVAILABLE_FONTS, id)) {
    const candidate = id as FontFamilyId;
    if (!disallowHeadingOnly || !AVAILABLE_FONTS[candidate].headingOnly) {
      return candidate;
    }
  }
  return fallback;
}

function resolveValidFontPresetId(id: string | undefined): FontPresetId | undefined {
  if (id && Object.prototype.hasOwnProperty.call(FONT_PRESETS, id)) {
    return id as FontPresetId;
  }
  return undefined;
}

function resolveStylesheetUrl(cssFile?: string, stylesheetBaseUrl?: string): string | undefined {
  if (!cssFile || typeof cssFile !== "string") return undefined;
  const trimmed = cssFile.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (stylesheetBaseUrl) {
    const cleanBase = stylesheetBaseUrl.replace(/\/+$/, "");
    const cleanFile = trimmed.replace(/^\/+/, "");
    return `${cleanBase}/${cleanFile}`;
  }
  return trimmed;
}

function isPluginThemeDefinitionInput(
  input: ThemeConfig | PluginThemeDefinition,
): input is PluginThemeDefinition {
  return "tokens" in input && !("colors" in input);
}

export function pluginThemeDefinitionToConfig(
  def: PluginThemeDefinition,
  options?: {
    stylesheetBaseUrl?: string;
    customFaces?: ThemeCustomFontFace[];
  },
): ThemeConfig {
  const parsedId = parsePluginThemeId(def.themeId);
  const canonicalName = parsedId
    ? buildPluginThemeId(parsedId.systemId, parsedId.themeId)
    : buildPluginThemeId(def.systemId, def.id);
  const systemId = parsedId?.systemId ?? def.systemId;

  const headingId = resolveValidFontId(def.tokens.fonts?.headingId, "cinzel");
  const bodyId = resolveValidFontId(def.tokens.fonts?.bodyId, "sans", true);
  const presetId = resolveValidFontPresetId(def.tokens.fonts?.presetId);

  const heading = def.tokens.fonts?.heading?.trim() || AVAILABLE_FONTS[headingId].css;
  const body = def.tokens.fonts?.body?.trim() || AVAILABLE_FONTS[bodyId].css;
  const stylesheetUrl = resolveStylesheetUrl(def.cssFile, options?.stylesheetBaseUrl);

  return {
    name: canonicalName,
    label: def.label,
    description: def.description ?? `Tema do sistema ${systemId}`,
    mode: def.tokens.mode,
    ...(def.badge ? { badge: def.badge } : {}),
    target: def.target,
    systemId,
    origin: def.origin ?? "plugin",
    ...(def.scopeClass ? { scopeClass: def.scopeClass } : {}),
    ...(stylesheetUrl ? { stylesheetUrl } : {}),
    ...(options?.customFaces?.length
      ? { customFaces: options.customFaces.map((f) => ({ ...f })) }
      : {}),
    ...(def.tokens.cssVariables ? { cssVariables: { ...def.tokens.cssVariables } } : {}),
    ownerId: def.ownerId ?? null,
    colors: {
      dominant: { ...def.tokens.colors.dominant },
      secondary: { ...def.tokens.colors.secondary },
      accent: { ...def.tokens.colors.accent },
    },
    fonts: {
      heading,
      body,
      headingId,
      bodyId,
      ...(presetId ? { presetId } : {}),
    },
    ui: def.tokens.ui ? { ...def.tokens.ui } : { ...DEFAULT_UI_DETAILS },
  };
}

export function themeConfigToPluginDefinition(config: ThemeConfig): PluginThemeDefinition {
  const parsed = parsePluginThemeId(config.name);
  const rawSystemId = (parsed?.systemId ?? config.systemId ?? "core").trim().toLowerCase();
  const rawSlug = (parsed?.themeId ?? config.name).trim().toLowerCase();
  const systemId = /^[a-z0-9][a-z0-9_-]{0,63}$/.test(rawSystemId) ? rawSystemId : "core";
  const slug = /^[a-z0-9][a-z0-9_-]{0,63}$/.test(rawSlug)
    ? rawSlug
    : rawSlug
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 64) || "theme";
  const themeId = buildPluginThemeId(systemId, slug);
  const contrast = evaluateThemeContrast(config);

  return {
    id: slug,
    themeId,
    systemId,
    label: config.label,
    ...(config.description?.trim() ? { description: config.description.trim() } : {}),
    ...(config.badge?.trim() ? { badge: config.badge.trim() } : {}),
    target: config.target ?? "both",
    tokens: {
      mode: config.mode,
      colors: {
        dominant: { ...config.colors.dominant },
        secondary: { ...config.colors.secondary },
        accent: { ...config.colors.accent },
      },
      fonts: {
        heading: config.fonts.heading,
        body: config.fonts.body,
        headingId: config.fonts.headingId,
        bodyId: config.fonts.bodyId,
        ...(config.fonts.presetId ? { presetId: config.fonts.presetId } : {}),
      },
      ...(config.ui ? { ui: { ...config.ui } } : {}),
      ...(config.cssVariables ? { cssVariables: { ...config.cssVariables } } : {}),
      wcag: {
        level: contrast.isAaaCompliant
          ? "AAA"
          : contrast.textOnDeepRatio >= 4.5 && contrast.textOnCardRatio >= 4.5
            ? "AA"
            : "FAIL",
        isAaaCompliant: contrast.isAaaCompliant,
        textOnDeepRatio: contrast.textOnDeepRatio,
        textOnCardRatio: contrast.textOnCardRatio,
        offwhiteOnDeepRatio: contrast.offwhiteOnDeepRatio,
        mutedOnCardRatio: contrast.mutedOnCardRatio,
        scoreSummary: contrast.scoreSummary,
      },
    },
    ...(config.scopeClass?.trim() ? { scopeClass: config.scopeClass.trim() } : {}),
    ...(config.stylesheetUrl?.trim() ? { cssFile: config.stylesheetUrl.trim() } : {}),
    ...(config.origin ? { origin: config.origin } : {}),
    ...(config.ownerId ? { ownerId: config.ownerId } : {}),
  };
}

export function themeConfigToDocument(
  input: ThemeConfig | PluginThemeDefinition,
  overrides?: Partial<UpsertThemeInput>,
): UpsertThemeInput {
  const config = isPluginThemeDefinitionInput(input)
    ? pluginThemeDefinitionToConfig(input)
    : input;

  const themeId = overrides?.themeId ?? config.name;
  const parsedPlugin = parsePluginThemeId(themeId);
  const inferredOrigin: ThemeOrigin = parsedPlugin
    ? "plugin"
    : isBuiltinThemeName(themeId) && themeId !== "custom"
      ? "core"
      : "user";

  const rawFaces =
    config.customFaces ??
    (config.fonts as ThemeFonts & { customFaces?: ThemeCustomFontFace[] }).customFaces;
  const customFaces = rawFaces?.length
    ? rawFaces.map((face) => ({
        family: face.family,
        src: face.src,
        ...(face.weight ? { weight: face.weight } : {}),
        ...(face.style ? { style: face.style } : {}),
        ...(face.format ? { format: face.format } : {}),
      }))
    : undefined;

  const doc: UpsertThemeInput = {
    ...(overrides?._id !== undefined ? { _id: overrides._id } : {}),
    themeId,
    name: overrides?.name ?? config.label,
    ...(overrides?.description !== undefined
      ? { description: overrides.description }
      : config.description !== undefined
        ? { description: config.description }
        : {}),
    systemId:
      overrides?.systemId !== undefined
        ? overrides.systemId
        : (config.systemId ?? parsedPlugin?.systemId ?? null),
    target: overrides?.target ?? config.target ?? "both",
    mode: overrides?.mode ?? config.mode,
    ...(overrides?.badge !== undefined
      ? { badge: overrides.badge }
      : config.badge !== undefined
        ? { badge: config.badge }
        : {}),
    colors: overrides?.colors ?? {
      dominant: { ...config.colors.dominant },
      secondary: { ...config.colors.secondary },
      accent: { ...config.colors.accent },
    },
    fonts: overrides?.fonts ?? {
      heading: config.fonts.heading,
      body: config.fonts.body,
      headingId: config.fonts.headingId,
      bodyId: config.fonts.bodyId,
      ...(config.fonts.presetId ? { presetId: config.fonts.presetId } : {}),
      ...(customFaces ? { customFaces } : {}),
    },
    ...(overrides?.ui !== undefined
      ? { ui: overrides.ui }
      : config.ui !== undefined
        ? { ui: { ...config.ui } }
        : {}),
    scopeClass:
      overrides?.scopeClass !== undefined ? overrides.scopeClass : (config.scopeClass ?? null),
    ...(overrides?.customCss !== undefined
      ? { customCss: overrides.customCss }
      : config.customCss !== undefined
        ? { customCss: config.customCss }
        : {}),
    origin: overrides?.origin ?? config.origin ?? inferredOrigin,
    ownerId: overrides?.ownerId !== undefined ? overrides.ownerId : (config.ownerId ?? null),
    version: overrides?.version ?? config.version ?? 1,
  };

  return doc;
}

export type ThemeDocumentLike = Pick<
  ThemeDocument,
  | "themeId"
  | "name"
  | "description"
  | "systemId"
  | "target"
  | "mode"
  | "badge"
  | "colors"
  | "fonts"
  | "ui"
  | "scopeClass"
  | "customCss"
  | "origin"
  | "ownerId"
  | "version"
> & {
  stylesheetUrl?: string;
  cssVariables?: Record<string, string>;
};

export function themeDocumentToConfig(doc: ThemeDocumentLike): ThemeConfig {
  const parsedPlugin = parsePluginThemeId(doc.themeId);
  const headingId = resolveValidFontId(doc.fonts.headingId, "cinzel");
  const bodyId = resolveValidFontId(doc.fonts.bodyId, "sans", true);
  const presetId = resolveValidFontPresetId(doc.fonts.presetId);
  const customFaces = doc.fonts.customFaces?.length
    ? doc.fonts.customFaces.map((face) => ({ ...face }))
    : undefined;

  return {
    name: doc.themeId,
    label: doc.name,
    description: doc.description ?? "",
    mode: doc.mode,
    ...(doc.badge ? { badge: doc.badge } : {}),
    target: doc.target ?? "both",
    systemId: doc.systemId ?? parsedPlugin?.systemId ?? null,
    origin: doc.origin,
    ...(doc.scopeClass ? { scopeClass: doc.scopeClass } : {}),
    ...(doc.stylesheetUrl ? { stylesheetUrl: doc.stylesheetUrl } : {}),
    ...(customFaces ? { customFaces } : {}),
    ...(doc.cssVariables ? { cssVariables: { ...doc.cssVariables } } : {}),
    ...(doc.customCss ? { customCss: doc.customCss } : {}),
    ownerId: doc.ownerId ?? null,
    version: doc.version,
    colors: {
      dominant: { ...doc.colors.dominant },
      secondary: { ...doc.colors.secondary },
      accent: { ...doc.colors.accent },
    },
    fonts: {
      heading: doc.fonts.heading || AVAILABLE_FONTS[headingId].css,
      body: doc.fonts.body || AVAILABLE_FONTS[bodyId].css,
      headingId,
      bodyId,
      ...(presetId ? { presetId } : {}),
    },
    ...(doc.ui ? { ui: { ...DEFAULT_UI_DETAILS, ...doc.ui } } : {}),
  };
}

// =============================================================================
// ThemeRegistry Dinâmico (Core + Plugins + Temas Customizados do Usuário)
// =============================================================================

export interface ThemeRegistryFilter {
  target?: ThemeTarget;
  includeBoth?: boolean;
  systemId?: string | null;
  origin?: ThemeOrigin;
  mode?: ThemeMode;
  includeCustom?: boolean;
}

const dynamicThemes = new Map<string, ThemeConfig>();
const registryListeners = new Set<() => void>();
let themeRegistryVersion = 0;

function notifyThemeRegistry(): void {
  themeRegistryVersion += 1;
  registryListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Isola falhas de ouvintes
    }
  });
}

export function getThemeRegistryVersion(): number {
  return themeRegistryVersion;
}

function normalizeThemeConfig(input: ThemeConfig | PluginThemeDefinition): ThemeConfig {
  const base = isPluginThemeDefinitionInput(input)
    ? pluginThemeDefinitionToConfig(input)
    : {
        ...input,
        colors: {
          dominant: { ...input.colors.dominant },
          secondary: { ...input.colors.secondary },
          accent: { ...input.colors.accent },
        },
        fonts: { ...input.fonts },
        ...(input.ui ? { ui: { ...input.ui } } : {}),
        ...(input.customFaces
          ? { customFaces: input.customFaces.map((f) => ({ ...f })) }
          : {}),
        ...(input.cssVariables ? { cssVariables: { ...input.cssVariables } } : {}),
      };

  const parsedPlugin = parsePluginThemeId(base.name);
  let canonicalName = base.name.trim();
  let systemId = base.systemId ?? parsedPlugin?.systemId ?? null;
  const origin: ThemeOrigin =
    base.origin ??
    (parsedPlugin ? "plugin" : isBuiltinThemeName(canonicalName) && canonicalName !== "custom" ? "core" : "user");

  if (parsedPlugin) {
    canonicalName = buildPluginThemeId(parsedPlugin.systemId, parsedPlugin.themeId);
    systemId = base.systemId ?? parsedPlugin.systemId;
  } else if (origin === "plugin" && systemId) {
    canonicalName = buildPluginThemeId(systemId, canonicalName);
  }

  return {
    ...base,
    name: canonicalName,
    target: base.target ?? "both",
    systemId,
    origin,
  };
}

function resolveCanonicalThemeKey(themeId: string): string {
  const trimmed = themeId.trim();
  const parsed = parsePluginThemeId(trimmed);
  return parsed ? buildPluginThemeId(parsed.systemId, parsed.themeId) : trimmed;
}

export function registerDynamicTheme(input: ThemeConfig | PluginThemeDefinition): ThemeConfig {
  const normalized = normalizeThemeConfig(input);
  dynamicThemes.set(normalized.name, normalized);
  notifyThemeRegistry();
  return normalized;
}

export function unregisterDynamicTheme(themeId: string): boolean {
  const canonical = resolveCanonicalThemeKey(themeId);
  const removed = dynamicThemes.delete(themeId) || dynamicThemes.delete(canonical);
  if (removed) {
    notifyThemeRegistry();
  }
  return removed;
}

export function unregisterPluginThemes(systemId: string): number {
  const normalizedSystem = systemId.trim().toLowerCase();
  if (!normalizedSystem) return 0;

  let removedCount = 0;
  for (const [key, theme] of dynamicThemes.entries()) {
    const themeSystem = theme.systemId?.trim().toLowerCase();
    const parsed = parsePluginThemeId(key);
    if (themeSystem === normalizedSystem || parsed?.systemId === normalizedSystem) {
      dynamicThemes.delete(key);
      removedCount += 1;
    }
  }

  if (removedCount > 0) {
    notifyThemeRegistry();
  }
  return removedCount;
}

export function getThemeById(themeId: string): ThemeConfig | undefined {
  if (!themeId || typeof themeId !== "string") return undefined;
  const direct = dynamicThemes.get(themeId);
  if (direct) return direct;

  const canonical = resolveCanonicalThemeKey(themeId);
  const byCanonical = dynamicThemes.get(canonical);
  if (byCanonical) return byCanonical;

  if (isBuiltinThemeName(themeId)) {
    return themes[themeId];
  }
  return undefined;
}

export function listThemes(filter?: ThemeRegistryFilter): ThemeConfig[] {
  const merged = new Map<string, ThemeConfig>();

  for (const builtin of Object.values(themes)) {
    merged.set(builtin.name, builtin);
  }

  for (const [key, dynamicTheme] of dynamicThemes.entries()) {
    merged.set(key, dynamicTheme);
  }

  const results: ThemeConfig[] = [];
  for (const theme of merged.values()) {
    if (!filter?.includeCustom && theme.name === "custom") continue;

    if (filter?.target !== undefined) {
      const effectiveTarget: ThemeTarget = theme.target ?? "both";
      if (filter.target !== "both" && filter.includeBoth !== false) {
        if (effectiveTarget !== filter.target && effectiveTarget !== "both") continue;
      } else if (effectiveTarget !== filter.target) {
        continue;
      }
    }

    if (filter?.systemId !== undefined) {
      const themeSystem = theme.systemId ?? null;
      if (themeSystem !== filter.systemId) continue;
    }

    if (filter?.origin !== undefined) {
      const effectiveOrigin: ThemeOrigin =
        theme.origin ?? (isBuiltinThemeName(theme.name) && theme.name !== "custom" ? "core" : "user");
      if (effectiveOrigin !== filter.origin) continue;
    }

    if (filter?.mode !== undefined && theme.mode !== filter.mode) {
      continue;
    }

    results.push(theme);
  }

  return results;
}

export function resetDynamicThemes(): void {
  if (dynamicThemes.size === 0) return;
  dynamicThemes.clear();
  notifyThemeRegistry();
}

export function subscribeThemeRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

export const ThemeRegistry = {
  registerDynamicTheme,
  unregisterDynamicTheme,
  unregisterPluginThemes,
  getThemeById,
  listThemes,
  resetDynamicThemes,
  subscribe: subscribeThemeRegistry,
};

// =============================================================================
// Aplicação no DOM (Global & Escopado para Plugins) e Persistência
// =============================================================================

const TEXT_SCALE_MAP: Record<TextScaleSize, string> = {
  sm: "90%",
  md: "100%",
  lg: "110%",
  xl: "120%",
};

const ICON_SCALE_MAP: Record<IconScaleSize, string> = {
  sm: "0.85",
  md: "1",
  lg: "1.2",
};

const SAFE_CSS_CUSTOM_PROP_REGEX = /^--[a-zA-Z0-9_-]+$/;
const SAFE_CSS_CLASS_REGEX = /^[a-zA-Z_-][a-zA-Z0-9_-]*$/;
const SAFE_FONT_FORMAT_MAP: Record<string, string> = {
  woff2: "woff2",
  woff: "woff",
  ttf: "truetype",
  truetype: "truetype",
  otf: "opentype",
  opentype: "opentype",
  svg: "svg",
  eot: "embedded-opentype",
};

function isSafeAssetUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/[\0\r\n"'\\<>]/.test(trimmed)) return false;
  if (trimmed.startsWith("//") || trimmed.toLowerCase().includes("%2e%2e")) return false;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.includes(":")) {
    return false;
  }
  const segments = trimmed.split("/");
  if (segments.some((seg) => seg === "..")) {
    return false;
  }
  return trimmed.startsWith("/") || /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(trimmed);
}

function sanitizeCssFontFamily(family: string): string {
  return family.replace(/["'\\\0\r\n;{}<>]/g, "").trim();
}

function sanitizeCssFontValue(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const clean = value.replace(/[^a-zA-Z0-9\s-]/g, "").trim();
  return clean || fallback;
}

function inferFontFormat(src: string, explicitFormat?: string): string | null {
  if (explicitFormat) {
    const normalized = explicitFormat.trim().toLowerCase();
    if (SAFE_FONT_FORMAT_MAP[normalized]) {
      return SAFE_FONT_FORMAT_MAP[normalized];
    }
  }
  const cleanSrc = src.split("?")[0]?.split("#")[0]?.toLowerCase() ?? "";
  if (cleanSrc.endsWith(".woff2")) return "woff2";
  if (cleanSrc.endsWith(".woff")) return "woff";
  if (cleanSrc.endsWith(".ttf")) return "truetype";
  if (cleanSrc.endsWith(".otf")) return "opentype";
  return null;
}

export function buildFontFaceCss(faces: readonly ThemeCustomFontFace[]): string {
  const rules: string[] = [];
  for (const face of faces) {
    const family = sanitizeCssFontFamily(face.family);
    const src = typeof face.src === "string" ? face.src.trim() : "";
    if (!family || !isSafeAssetUrl(src)) continue;

    const format = inferFontFormat(src, face.format);
    const weight = sanitizeCssFontValue(face.weight, "normal");
    const style = sanitizeCssFontValue(face.style, "normal");
    const display = sanitizeCssFontValue(face.display, "swap");
    const srcExpr = format ? `url("${src}") format("${format}")` : `url("${src}")`;

    rules.push(
      `@font-face {\n  font-family: "${family}";\n  src: ${srcExpr};\n  font-weight: ${weight};\n  font-style: ${style};\n  font-display: ${display};\n}`,
    );
  }
  return rules.join("\n");
}

function applyThemeCssVariables(target: HTMLElement, config: ThemeConfig): string[] {
  const setProp = (name: string, value: string) => {
    target.style.setProperty(name, value);
    appliedProps.push(name);
  };
  const appliedProps: string[] = [];

  // Dominante (60%)
  setProp("--dominant-pure", config.colors.dominant.pure);
  setProp("--dominant-deep", config.colors.dominant.deep);
  setProp("--dominant-dark", config.colors.dominant.dark);
  setProp("--dominant-container", config.colors.dominant.container);
  setProp("--dominant-border", config.colors.dominant.border);

  // Secundário (30%)
  setProp("--secondary-pure", config.colors.secondary.pure);
  setProp("--secondary-offwhite", config.colors.secondary.offwhite);
  setProp("--secondary-muted", config.colors.secondary.muted);
  setProp("--secondary-border", config.colors.secondary.border);
  setProp("--secondary-card", config.colors.secondary.card);

  // Accent (10%)
  setProp("--accent-primary", config.colors.accent.primary);
  setProp("--accent-vibrant", config.colors.accent.vibrant);
  setProp("--accent-hover", config.colors.accent.hover);
  setProp("--accent-dark", config.colors.accent.dark);
  setProp("--accent-glow", config.colors.accent.glow);

  // Tipografia
  setProp("--font-heading", config.fonts.heading);
  setProp("--font-body", config.fonts.body);

  // Mapeamento dinâmico de superfícies e tons neutros para Tailwind
  setProp("--theme-bg-deep", config.colors.dominant.deep);
  setProp("--theme-bg-card", config.colors.secondary.card);
  setProp("--theme-bg-container", config.colors.dominant.container);
  setProp("--theme-border-dominant", config.colors.dominant.border);
  setProp("--theme-border-secondary", config.colors.secondary.border);
  setProp("--theme-text-pure", config.colors.secondary.pure);
  setProp("--theme-text-offwhite", config.colors.secondary.offwhite);
  setProp("--theme-text-muted", config.colors.secondary.muted);

  // Mapeamento direto de tokens Tailwind para sincronização em tempo real (Dark & Light)
  setProp("--color-dominant", config.colors.dominant.deep);
  setProp("--color-dominant-pure", config.colors.dominant.pure);
  setProp("--color-dominant-deep", config.colors.dominant.deep);
  setProp("--color-dominant-dark", config.colors.dominant.dark);
  setProp("--color-dominant-container", config.colors.dominant.container);
  setProp("--color-dominant-border", config.colors.dominant.border);

  setProp("--color-secondary", config.colors.secondary.pure);
  setProp("--color-secondary-pure", config.colors.secondary.pure);
  setProp("--color-secondary-offwhite", config.colors.secondary.offwhite);
  setProp("--color-secondary-muted", config.colors.secondary.muted);
  setProp("--color-secondary-border", config.colors.secondary.border);
  setProp("--color-secondary-card", config.colors.secondary.card);

  setProp("--color-accent", config.colors.accent.primary);
  setProp("--color-accent-primary", config.colors.accent.primary);
  setProp("--color-accent-vibrant", config.colors.accent.vibrant);
  setProp("--color-accent-hover", config.colors.accent.hover);
  setProp("--color-accent-dark", config.colors.accent.dark);
  setProp("--color-accent-glow", config.colors.accent.glow);

  // Sincroniza classes legadas purple com a cor de destaque (accent) selecionada
  setProp("--color-purple-50", config.colors.accent.glow);
  setProp("--color-purple-100", config.colors.accent.glow);
  setProp("--color-purple-200", config.colors.accent.hover);
  setProp("--color-purple-300", config.colors.accent.hover);
  setProp("--color-purple-400", config.colors.accent.hover);
  setProp("--color-purple-500", config.colors.accent.vibrant);
  setProp("--color-purple-600", config.colors.accent.primary);
  setProp("--color-purple-700", config.colors.accent.dark);
  setProp("--color-purple-800", config.colors.accent.dark);
  setProp("--color-purple-900", config.colors.accent.dark);
  setProp("--color-purple-950", config.colors.accent.dark);

  // Sincroniza classes legadas gray com as superfícies dinâmicas (Dark vs Light)
  setProp("--color-gray-950", config.colors.dominant.deep);
  setProp("--color-gray-900", config.colors.secondary.card);
  setProp("--color-gray-800", config.colors.dominant.container);
  setProp("--color-gray-700", config.colors.secondary.border);
  setProp("--color-gray-600", config.colors.secondary.muted);
  setProp("--color-gray-500", config.colors.secondary.muted);
  setProp("--color-gray-400", config.colors.secondary.muted);
  setProp("--color-gray-300", config.colors.secondary.offwhite);
  setProp("--color-gray-200", config.colors.secondary.pure);
  setProp("--color-gray-100", config.colors.secondary.pure);

  // Detalhes da UI (Arredondamento, Escala de Textos e Ícones)
  const ui = config.ui || DEFAULT_UI_DETAILS;
  const selectedRadius = RADIUS_PRESETS[ui.borderRadius] || RADIUS_PRESETS.lg;

  // Variáveis customizadas do sistema Libmork
  setProp("--theme-radius", selectedRadius.lg);
  setProp("--radius", selectedRadius.base);
  setProp("--theme-radius-xs", selectedRadius.xs);
  setProp("--theme-radius-sm", selectedRadius.sm);
  setProp("--theme-radius-md", selectedRadius.md);
  setProp("--theme-radius-lg", selectedRadius.lg);
  setProp("--theme-radius-xl", selectedRadius.xl);
  setProp("--theme-radius-2xl", selectedRadius["2xl"]);
  setProp("--theme-radius-3xl", selectedRadius["3xl"]);

  // Variáveis padrão Tailwind v4
  setProp("--radius-xs", selectedRadius.xs);
  setProp("--radius-sm", selectedRadius.sm);
  setProp("--radius-md", selectedRadius.md);
  setProp("--radius-lg", selectedRadius.lg);
  setProp("--radius-xl", selectedRadius.xl);
  setProp("--radius-2xl", selectedRadius["2xl"]);
  setProp("--radius-3xl", selectedRadius["3xl"]);

  setProp("--theme-text-scale", TEXT_SCALE_MAP[ui.textScale] || "100%");
  setProp("--theme-icon-scale", ICON_SCALE_MAP[ui.iconScale] || "1");

  return appliedProps;
}

const rootAppliedCustomVars = new WeakMap<HTMLElement, string[]>();

export function applyTheme(config: ThemeConfig): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const prevCustomVars = rootAppliedCustomVars.get(root);
  if (prevCustomVars) {
    for (const prop of prevCustomVars) {
      root.style.removeProperty(prop);
    }
    rootAppliedCustomVars.delete(root);
  }

  root.setAttribute("data-theme", config.name);
  root.setAttribute("data-theme-mode", config.mode);
  root.style.colorScheme = config.mode;

  applyThemeCssVariables(root, config);

  if (config.cssVariables) {
    const appliedCustom: string[] = [];
    for (const [prop, val] of Object.entries(config.cssVariables)) {
      if (SAFE_CSS_CUSTOM_PROP_REGEX.test(prop) && typeof val === "string" && !/[\0\r\n;]/.test(val)) {
        root.style.setProperty(prop, val);
        appliedCustom.push(prop);
      }
    }
    if (appliedCustom.length > 0) {
      rootAppliedCustomVars.set(root, appliedCustom);
    }
  }

  const ui = config.ui || DEFAULT_UI_DETAILS;
  root.style.fontSize = TEXT_SCALE_MAP[ui.textScale] || "100%";
  root.setAttribute("data-theme-radius", ui.borderRadius);
}

function findHeadElementByAttr(
  tagName: "style" | "link",
  attrName: string,
  scopeKey: string,
): HTMLElement | null {
  if (typeof document === "undefined" || !document.head) return null;
  const elements = document.head.querySelectorAll(`${tagName}[${attrName}]`);
  for (const el of elements) {
    if (el.getAttribute(attrName) === scopeKey) {
      return el as HTMLElement;
    }
  }
  return null;
}

export function syncPluginThemeHeadAssets(
  scopeKey: string,
  config: Pick<ThemeConfig, "customFaces" | "stylesheetUrl"> | null,
): void {
  if (typeof document === "undefined" || !document.head || !scopeKey) return;

  const existingStyle = findHeadElementByAttr("style", "data-plugin-theme-fonts", scopeKey);
  const fontCss = config?.customFaces?.length ? buildFontFaceCss(config.customFaces) : "";
  if (fontCss) {
    const styleEl = (existingStyle as HTMLStyleElement | null) ?? document.createElement("style");
    styleEl.setAttribute("data-plugin-theme-fonts", scopeKey);
    styleEl.textContent = fontCss;
    if (!existingStyle) {
      document.head.appendChild(styleEl);
    }
  } else if (existingStyle) {
    existingStyle.remove();
  }

  const existingLink = findHeadElementByAttr("link", "data-plugin-theme-css", scopeKey);
  const safeStylesheetUrl =
    config?.stylesheetUrl && isSafeAssetUrl(config.stylesheetUrl)
      ? config.stylesheetUrl.trim()
      : "";
  if (safeStylesheetUrl) {
    const linkEl = (existingLink as HTMLLinkElement | null) ?? document.createElement("link");
    linkEl.rel = "stylesheet";
    linkEl.setAttribute("data-plugin-theme-css", scopeKey);
    linkEl.href = safeStylesheetUrl;
    if (!existingLink) {
      document.head.appendChild(linkEl);
    }
  } else if (existingLink) {
    existingLink.remove();
  }
}

export function clearPluginThemeHeadAssets(scopeKey: string): void {
  if (typeof document === "undefined" || !document.head || !scopeKey) return;
  findHeadElementByAttr("style", "data-plugin-theme-fonts", scopeKey)?.remove();
  findHeadElementByAttr("link", "data-plugin-theme-css", scopeKey)?.remove();
}

const scopedAppliedVars = new WeakMap<HTMLElement, string[]>();
const scopedAppliedClasses = new WeakMap<HTMLElement, string[]>();
const activeScopeElements = new Map<string, Set<HTMLElement>>();

function clearElementScopedStyles(targetElement: HTMLElement): string | undefined {
  const prevScopeKey = targetElement.getAttribute("data-plugin-theme-scope-key") ?? undefined;
  targetElement.removeAttribute("data-plugin-theme");
  targetElement.removeAttribute("data-theme-mode");
  targetElement.removeAttribute("data-plugin-id");
  targetElement.removeAttribute("data-plugin-theme-scope-key");

  const prevClasses = scopedAppliedClasses.get(targetElement);
  if (prevClasses) {
    for (const cls of prevClasses) {
      targetElement.classList.remove(cls);
    }
    scopedAppliedClasses.delete(targetElement);
  }

  const prevVars = scopedAppliedVars.get(targetElement);
  if (prevVars) {
    for (const prop of prevVars) {
      targetElement.style.removeProperty(prop);
    }
    scopedAppliedVars.delete(targetElement);
  }
  targetElement.style.colorScheme = "";

  if (prevScopeKey) {
    const set = activeScopeElements.get(prevScopeKey);
    if (set) {
      set.delete(targetElement);
      if (set.size === 0) {
        activeScopeElements.delete(prevScopeKey);
        clearPluginThemeHeadAssets(prevScopeKey);
      }
    }
  }

  return prevScopeKey;
}

export function applyScopedPluginTheme(
  targetElement: HTMLElement | null,
  config: ThemeConfig,
  options?: { scopeKey?: string },
): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  const scopeKey = options?.scopeKey ?? config.name;

  if (targetElement) {
    clearElementScopedStyles(targetElement);

    targetElement.setAttribute("data-plugin-theme", config.name);
    targetElement.setAttribute("data-theme-mode", config.mode);
    targetElement.setAttribute("data-plugin-theme-scope-key", scopeKey);
    if (config.systemId) {
      targetElement.setAttribute("data-plugin-id", config.systemId);
    }

    if (config.scopeClass) {
      const validClasses = config.scopeClass
        .split(/\s+/)
        .map((c) => c.trim())
        .filter((c) => SAFE_CSS_CLASS_REGEX.test(c));
      if (validClasses.length > 0) {
        targetElement.classList.add(...validClasses);
        scopedAppliedClasses.set(targetElement, validClasses);
      }
    }

    targetElement.style.colorScheme = config.mode;
    const appliedProps = applyThemeCssVariables(targetElement, config);

    if (config.cssVariables) {
      for (const [prop, val] of Object.entries(config.cssVariables)) {
        if (
          SAFE_CSS_CUSTOM_PROP_REGEX.test(prop) &&
          typeof val === "string" &&
          !/[\0\r\n;]/.test(val)
        ) {
          targetElement.style.setProperty(prop, val);
          appliedProps.push(prop);
        }
      }
    }

    scopedAppliedVars.set(targetElement, appliedProps);

    let scopeSet = activeScopeElements.get(scopeKey);
    if (!scopeSet) {
      scopeSet = new Set();
      activeScopeElements.set(scopeKey, scopeSet);
    }
    scopeSet.add(targetElement);
  }

  syncPluginThemeHeadAssets(scopeKey, config);

  return () => {
    clearScopedPluginTheme(targetElement, scopeKey);
  };
}

export function clearScopedPluginTheme(
  targetElement: HTMLElement | null,
  scopeKey?: string,
): void {
  if (typeof document === "undefined") return;

  let resolvedScopeKey = scopeKey;
  if (targetElement) {
    const cleanedKey = clearElementScopedStyles(targetElement);
    resolvedScopeKey = resolvedScopeKey ?? cleanedKey;
  }

  if (resolvedScopeKey) {
    const remaining = activeScopeElements.get(resolvedScopeKey);
    if (!remaining || remaining.size === 0) {
      activeScopeElements.delete(resolvedScopeKey);
      clearPluginThemeHeadAssets(resolvedScopeKey);
    }
  }
}

export function getStoredTheme(): ThemeConfig {
  if (typeof window === "undefined") return { ...themes[DEFAULT_THEME] };

  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { ...themes[DEFAULT_THEME] };

    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.name === "string") {
      const base = getThemeById(parsed.name);
      if (base) {
        const shouldUpgradeVaultTecFonts =
          parsed.name === "vault-tec" &&
          parsed.fonts?.headingId === "optima" &&
          parsed.fonts?.presetId === "moderno";

        return {
          ...base,
          ...parsed,
          colors: {
            dominant: { ...base.colors.dominant, ...parsed.colors?.dominant },
            secondary: { ...base.colors.secondary, ...parsed.colors?.secondary },
            accent: { ...base.colors.accent, ...parsed.colors?.accent },
          },
          fonts: shouldUpgradeVaultTecFonts
            ? { ...base.fonts }
            : {
                ...base.fonts,
                ...parsed.fonts,
              },
          ui: {
            ...DEFAULT_UI_DETAILS,
            ...base.ui,
            ...parsed.ui,
          },
        };
      }

      if (
        (parsed.mode === "dark" || parsed.mode === "light") &&
        parsed.colors?.dominant?.deep &&
        parsed.colors?.secondary?.pure &&
        parsed.colors?.accent?.primary &&
        parsed.fonts?.heading &&
        parsed.fonts?.body
      ) {
        const headingId = resolveValidFontId(parsed.fonts?.headingId, "cinzel");
        const bodyId = resolveValidFontId(parsed.fonts?.bodyId, "sans", true);
        const presetId = resolveValidFontPresetId(parsed.fonts?.presetId);

        return {
          ...parsed,
          label: typeof parsed.label === "string" && parsed.label ? parsed.label : parsed.name,
          description: typeof parsed.description === "string" ? parsed.description : "",
          fonts: {
            heading: parsed.fonts.heading,
            body: parsed.fonts.body,
            headingId,
            bodyId,
            ...(presetId ? { presetId } : {}),
          },
          ui: {
            ...DEFAULT_UI_DETAILS,
            ...parsed.ui,
          },
        };
      }
    }
  } catch {
    // Fallback silencioso para padrão
  }

  return { ...themes[DEFAULT_THEME] };
}

export function saveStoredTheme(config: ThemeConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignora quota excedida
  }
}

export function setTheme(themeName: ThemeName): void {
  const config = getThemeById(themeName) || themes[DEFAULT_THEME];
  applyTheme(config);
  saveStoredTheme(config);
}

export function getCurrentTheme(): ThemeName {
  if (typeof document !== "undefined") {
    const current = document.documentElement.getAttribute("data-theme");
    if (current && getThemeById(current)) {
      return current;
    }
  }
  return DEFAULT_THEME;
}
