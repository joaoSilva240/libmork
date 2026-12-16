import { describe, it, expect } from "vitest";
import {
  buildPluginThemeId,
  parsePluginThemeId,
  pluginThemeDefinitionSchema,
  pluginThemeTokensSchema,
  type PluginThemeDefinition,
  type PluginThemeTokens,
} from "@libmork/sdk";

function makeTokens(overrides: Partial<PluginThemeTokens> = {}): PluginThemeTokens {
  return {
    mode: "dark",
    colors: {
      dominant: {
        pure: "#000000",
        deep: "#0a0f0d",
        dark: "#101a16",
        container: "#16261f",
        border: "#223b30",
      },
      secondary: {
        pure: "#f8fafc",
        offwhite: "#e2e8f0",
        muted: "#94a3b8",
        border: "#334155",
        card: "#111c17",
      },
      accent: {
        primary: "#22c55e",
        vibrant: "#4ade80",
        hover: "#86efac",
        dark: "#15803d",
        glow: "rgba(34, 197, 94, 0.2)",
      },
    },
    fonts: {
      heading: "'Overseer', sans-serif",
      body: "'Inter', sans-serif",
      headingId: "overseer",
      bodyId: "sans",
    },
    ui: {
      borderRadius: "md",
      textScale: "md",
      iconScale: "md",
    },
    cssVariables: {
      "--plugin-crt-scanline": "rgba(34, 197, 94, 0.08)",
    },
    wcag: {
      level: "AAA",
      isAaaCompliant: true,
      textOnDeepRatio: 18.4,
      textOnCardRatio: 16.9,
      scoreSummary: "WCAG AAA (18.4:1)",
    },
    ...overrides,
  };
}

describe("buildPluginThemeId & parsePluginThemeId", () => {
  it("normaliza e gera o ID canônico plugin:<systemId>:<themeId>", () => {
    expect(buildPluginThemeId("Fallout_2D20", " PipBoy-Green ")).toBe(
      "plugin:fallout_2d20:pipboy-green",
    );
    expect(buildPluginThemeId("missing-zero", "ruled-paper")).toBe(
      "plugin:missing-zero:ruled-paper",
    );
  });

  it("rejeita systemId ou themeId vazios, com dois-pontos, espaços ou traversal", () => {
    expect(() => buildPluginThemeId("", "theme")).toThrow(/systemId/i);
    expect(() => buildPluginThemeId("sys", "")).toThrow(/themeId/i);
    expect(() => buildPluginThemeId("sys:bad", "theme")).toThrow(/systemId/i);
    expect(() => buildPluginThemeId("sys", "theme:bad")).toThrow(/themeId/i);
    expect(() => buildPluginThemeId("my system", "theme")).toThrow(/systemId/i);
    expect(() => buildPluginThemeId("sys", "../theme")).toThrow(/themeId/i);
  });

  it("faz parse apenas de identificadores válidos no formato plugin:<systemId>:<themeId>", () => {
    expect(parsePluginThemeId("plugin:fallout_2d20:pipboy-green")).toEqual({
      systemId: "fallout_2d20",
      themeId: "pipboy-green",
    });

    expect(parsePluginThemeId("default-dark")).toBeNull();
    expect(parsePluginThemeId("plugin:only-one")).toBeNull();
    expect(parsePluginThemeId("plugin:a:b:c")).toBeNull();
    expect(parsePluginThemeId("plugin:Uppercase:theme")).toBeNull();
  });
});

describe("pluginThemeTokensSchema & pluginThemeDefinitionSchema", () => {
  it("aceita alvos shield, sheet e both com paleta e metadados WCAG", () => {
    const tokensResult = pluginThemeTokensSchema.safeParse(makeTokens());
    expect(tokensResult.success).toBe(true);

    for (const target of ["shield", "sheet", "both"] as const) {
      const definition: PluginThemeDefinition = {
        id: "pipboy-green",
        themeId: buildPluginThemeId("fallout-2d20", "pipboy-green"),
        systemId: "fallout-2d20",
        label: "Pip-Boy Verde",
        description: "Terminal CRT de alto contraste.",
        badge: "WCAG AAA",
        target,
        tokens: makeTokens(),
        scopeClass: "theme-pipboy-green",
        origin: "plugin",
      };

      const parsed = pluginThemeDefinitionSchema.safeParse(definition);
      expect(parsed.success).toBe(true);
    }
  });

  it("rejeita alvo inválido ou cor hexadecimal malformada", () => {
    const badColor = makeTokens();
    badColor.colors.accent.primary = "rgb(0, 255, 0)";
    expect(pluginThemeTokensSchema.safeParse(badColor).success).toBe(false);

    const badGlow = makeTokens();
    badGlow.colors.accent.glow = "   ";
    expect(pluginThemeTokensSchema.safeParse(badGlow).success).toBe(false);

    const badTarget = pluginThemeDefinitionSchema.safeParse({
      id: "pipboy",
      themeId: "plugin:fallout:pipboy",
      systemId: "fallout",
      label: "Pipboy",
      target: "sidebar",
      tokens: makeTokens(),
    });
    expect(badTarget.success).toBe(false);
  });
});
