import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pluginThemeDefinitionSchema, type PluginThemeDefinition } from "@libmork/sdk";
import { upsertThemeInputSchema, type ThemeDocument } from "@/lib/persistence/types";
import {
  ThemeRegistry,
  applyScopedPluginTheme,
  buildFontFaceCss,
  clearScopedPluginTheme,
  getThemeById,
  listThemes,
  pluginThemeDefinitionToConfig,
  registerDynamicTheme,
  resetDynamicThemes,
  subscribeThemeRegistry,
  themeConfigToDocument,
  themeConfigToPluginDefinition,
  themeDocumentToConfig,
  themes,
  unregisterDynamicTheme,
  unregisterPluginThemes,
  type ThemeConfig,
} from "@/lib/theme";

const sampleSdkTheme: PluginThemeDefinition = pluginThemeDefinitionSchema.parse({
  id: "pipboy",
  themeId: "plugin:fallout_2d20:pipboy",
  systemId: "fallout_2d20",
  label: "Pip-Boy 3000 (Fósforo)",
  description: "Terminal CRT monocromático verde do Fallout.",
  badge: "Pip-Boy",
  target: "sheet",
  scopeClass: "theme-pipboy crt-scanlines",
  cssFile: "styles/pipboy.css",
  origin: "plugin",
  tokens: {
    mode: "dark",
    colors: {
      dominant: {
        pure: "#020804",
        deep: "#06140b",
        dark: "#0a2112",
        container: "#10321c",
        border: "#1a4d2c",
      },
      secondary: {
        pure: "#e6fff0",
        offwhite: "#c4fad8",
        muted: "#7dd9a0",
        border: "#236b3e",
        card: "#081c10",
      },
      accent: {
        primary: "#10b981",
        vibrant: "#34d399",
        hover: "#6ee7b7",
        dark: "#047857",
        glow: "rgba(16, 185, 129, 0.25)",
      },
    },
    fonts: {
      heading: "'Overseer', sans-serif",
      body: "'Special Elite', monospace",
      headingId: "overseer",
      bodyId: "special-elite",
    },
    ui: {
      borderRadius: "sm",
      textScale: "md",
      iconScale: "md",
    },
    cssVariables: {
      "--pipboy-scanline": "0.18",
    },
  },
});

describe("ThemeRegistry dinâmico, conversões e escopo de plugins (#120)", () => {
  beforeEach(() => {
    resetDynamicThemes();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-theme-mode");
    document.documentElement.removeAttribute("data-plugin-theme");
    document.documentElement.removeAttribute("data-plugin-id");
    document.documentElement.style.cssText = "";
    document.head
      .querySelectorAll("[data-plugin-theme-fonts], [data-plugin-theme-css]")
      .forEach((el) => el.remove());
  });

  afterEach(() => {
    resetDynamicThemes();
  });

  describe("ThemeRegistry", () => {
    it("registra definições do SDK @libmork/sdk e resolve via getThemeById / listThemes", () => {
      const listener = vi.fn();
      const unsubscribe = subscribeThemeRegistry(listener);

      const registered = registerDynamicTheme(sampleSdkTheme);
      expect(registered.name).toBe("plugin:fallout_2d20:pipboy");
      expect(registered.origin).toBe("plugin");
      expect(registered.target).toBe("sheet");
      expect(registered.systemId).toBe("fallout_2d20");
      expect(listener).toHaveBeenCalledTimes(1);

      expect(getThemeById("plugin:fallout_2d20:pipboy")).toEqual(registered);
      expect(ThemeRegistry.getThemeById("crimson-dark")).toEqual(themes["crimson-dark"]);

      const sheetThemes = listThemes({ target: "sheet" });
      expect(sheetThemes.some((t) => t.name === "plugin:fallout_2d20:pipboy")).toBe(true);
      expect(sheetThemes.some((t) => t.name === "default-dark")).toBe(true);

      const shieldThemes = listThemes({ target: "shield" });
      expect(shieldThemes.some((t) => t.name === "plugin:fallout_2d20:pipboy")).toBe(false);

      const falloutOnly = listThemes({ systemId: "fallout_2d20" });
      expect(falloutOnly).toHaveLength(1);
      expect(falloutOnly[0]?.name).toBe("plugin:fallout_2d20:pipboy");

      unsubscribe();
    });

    it("normaliza IDs de plugin sem prefixo e suporta unregister por tema ou plugin", () => {
      const shieldTheme: ThemeConfig = {
        ...themes["vault-tec"],
        name: "overseer-shield",
        label: "Overseer Shield",
        origin: "plugin",
        systemId: "fallout_2d20",
        target: "shield",
      };

      const savedShield = registerDynamicTheme(shieldTheme);
      expect(savedShield.name).toBe("plugin:fallout_2d20:overseer-shield");

      registerDynamicTheme(sampleSdkTheme);
      registerDynamicTheme({
        ...themes["parchment-light"],
        name: "plugin:missing_zero:ruled-paper",
        label: "Papel Pautado",
        origin: "plugin",
        systemId: "missing_zero",
        target: "sheet",
      });

      expect(listThemes({ target: "shield", includeBoth: false }).map((t) => t.name)).toEqual([
        "plugin:fallout_2d20:overseer-shield",
      ]);

      expect(unregisterDynamicTheme("plugin:missing_zero:ruled-paper")).toBe(true);
      expect(unregisterDynamicTheme("plugin:missing_zero:ruled-paper")).toBe(false);
      expect(getThemeById("plugin:missing_zero:ruled-paper")).toBeUndefined();

      const removedFallout = unregisterPluginThemes("fallout_2d20");
      expect(removedFallout).toBe(2);
      expect(listThemes({ origin: "plugin" })).toHaveLength(0);
    });

    it("omite 'custom' por padrão e inclui quando includeCustom = true", () => {
      expect(listThemes().some((t) => t.name === "custom")).toBe(false);
      expect(listThemes({ includeCustom: true }).some((t) => t.name === "custom")).toBe(true);
    });
  });

  describe("Conversões puras (ThemeConfig <-> ThemeDocument <-> PluginThemeDefinition)", () => {
    it("converte ThemeConfig e PluginThemeDefinition para UpsertThemeInput válido no MongoDB", () => {
      const config = pluginThemeDefinitionToConfig(sampleSdkTheme, {
        stylesheetBaseUrl: "/api/plugins/fallout_2d20/1.0.0",
        customFaces: [
          {
            family: "Overseer",
            src: "/api/plugins/fallout_2d20/1.0.0/fonts/Overseer.woff2",
            weight: "700",
            format: "woff2",
          },
        ],
      });

      expect(config.stylesheetUrl).toBe("/api/plugins/fallout_2d20/1.0.0/styles/pipboy.css");
      expect(config.customFaces).toHaveLength(1);

      const docInput = themeConfigToDocument(config);
      const parsedDoc = upsertThemeInputSchema.parse(docInput);
      expect(parsedDoc.themeId).toBe("plugin:fallout_2d20:pipboy");
      expect(parsedDoc.name).toBe("Pip-Boy 3000 (Fósforo)");
      expect(parsedDoc.target).toBe("sheet");
      expect(parsedDoc.origin).toBe("plugin");
      expect(parsedDoc.systemId).toBe("fallout_2d20");
      expect(parsedDoc.fonts.customFaces).toHaveLength(1);

      const sdkRoundTrip = themeConfigToPluginDefinition(config);
      expect(() => pluginThemeDefinitionSchema.parse(sdkRoundTrip)).not.toThrow();
      expect(sdkRoundTrip.tokens.wcag?.isAaaCompliant).toBe(true);
    });

    it("reconstrói ThemeConfig a partir de ThemeDocument do MongoDB", () => {
      const now = new Date();
      const mongoDoc: ThemeDocument = {
        _id: "33333333-3333-4333-8333-333333333333",
        themeId: "plugin:missing_zero:dossier",
        name: "Dossiê ZERO",
        description: "Folha pautada investigativa",
        systemId: "missing_zero",
        target: "sheet",
        mode: "light",
        badge: "ZERO",
        colors: themes["parchment-light"].colors,
        fonts: {
          heading: "'Special Elite', monospace",
          body: "'Optima', sans-serif",
          headingId: "special-elite",
          bodyId: "optima",
          customFaces: [
            {
              family: "TypewriterZero",
              src: "/api/plugins/missing_zero/1.0.0/fonts/typewriter.woff2",
              format: "woff2",
            },
          ],
        },
        ui: { borderRadius: "none", textScale: "md", iconScale: "sm" },
        scopeClass: "theme-missing-dossier",
        origin: "plugin",
        ownerId: null,
        version: 2,
        createdAt: now,
        updatedAt: now,
      };

      const restored = themeDocumentToConfig(mongoDoc);
      expect(restored.name).toBe("plugin:missing_zero:dossier");
      expect(restored.label).toBe("Dossiê ZERO");
      expect(restored.target).toBe("sheet");
      expect(restored.systemId).toBe("missing_zero");
      expect(restored.scopeClass).toBe("theme-missing-dossier");
      expect(restored.customFaces).toEqual(mongoDoc.fonts.customFaces);
      expect(restored.ui).toEqual(mongoDoc.ui);
      expect(restored.version).toBe(2);
    });
  });

  describe("applyScopedPluginTheme & clearScopedPluginTheme", () => {
    it("aplica tema escopado no container sem vazar variáveis para documentElement e injeta/limpa fontes e CSS", () => {
      const container = document.createElement("div");
      container.className = "character-sheet-root";
      document.body.appendChild(container);

      const config = pluginThemeDefinitionToConfig(sampleSdkTheme, {
        stylesheetBaseUrl: "/api/plugins/fallout_2d20/1.0.0",
        customFaces: [
          {
            family: "Overseer",
            src: "/api/plugins/fallout_2d20/1.0.0/fonts/Overseer.woff2",
            weight: "700",
            format: "woff2",
          },
        ],
      });

      const cleanup = applyScopedPluginTheme(container, config);

      // Atributos e classes somente no escopo
      expect(container.getAttribute("data-plugin-theme")).toBe("plugin:fallout_2d20:pipboy");
      expect(container.getAttribute("data-theme-mode")).toBe("dark");
      expect(container.getAttribute("data-plugin-id")).toBe("fallout_2d20");
      expect(container.classList.contains("character-sheet-root")).toBe(true);
      expect(container.classList.contains("theme-pipboy")).toBe(true);
      expect(container.classList.contains("crt-scanlines")).toBe(true);
      expect(container.style.getPropertyValue("--accent-primary")).toBe("#10b981");
      expect(container.style.getPropertyValue("--pipboy-scanline")).toBe("0.18");

      // Não vaza para document.documentElement
      expect(document.documentElement.getAttribute("data-plugin-theme")).toBeNull();
      expect(document.documentElement.style.getPropertyValue("--pipboy-scanline")).toBe("");
      expect(document.documentElement.style.getPropertyValue("--accent-primary")).toBe("");

      // Injeta <style data-plugin-theme-fonts> e <link data-plugin-theme-css>
      const fontStyle = document.head.querySelector("style[data-plugin-theme-fonts]");
      const themeLink = document.head.querySelector("link[data-plugin-theme-css]");
      expect(fontStyle).not.toBeNull();
      expect(fontStyle?.getAttribute("data-plugin-theme-fonts")).toBe("plugin:fallout_2d20:pipboy");
      expect(fontStyle?.textContent).toContain('font-family: "Overseer"');
      expect(fontStyle?.textContent).toContain("/api/plugins/fallout_2d20/1.0.0/fonts/Overseer.woff2");

      expect(themeLink).not.toBeNull();
      expect(themeLink?.getAttribute("rel")).toBe("stylesheet");
      expect(themeLink?.getAttribute("href")).toContain("/api/plugins/fallout_2d20/1.0.0/styles/pipboy.css");

      // Cleanup remove apenas o escopo e limpa <head>
      cleanup();

      expect(container.getAttribute("data-plugin-theme")).toBeNull();
      expect(container.getAttribute("data-plugin-id")).toBeNull();
      expect(container.classList.contains("character-sheet-root")).toBe(true);
      expect(container.classList.contains("theme-pipboy")).toBe(false);
      expect(container.style.getPropertyValue("--accent-primary")).toBe("");
      expect(container.style.getPropertyValue("--pipboy-scanline")).toBe("");
      expect(document.head.querySelector("style[data-plugin-theme-fonts]")).toBeNull();
      expect(document.head.querySelector("link[data-plugin-theme-css]")).toBeNull();

      container.remove();
    });

    it("mantém assets compartilhados no head enquanto houver outro container usando o mesmo scopeKey", () => {
      const elA = document.createElement("div");
      const elB = document.createElement("div");
      document.body.append(elA, elB);

      const config = pluginThemeDefinitionToConfig(sampleSdkTheme, {
        stylesheetBaseUrl: "/api/plugins/fallout_2d20/1.0.0",
      });

      const cleanupA = applyScopedPluginTheme(elA, config, { scopeKey: "shared-pipboy" });
      const cleanupB = applyScopedPluginTheme(elB, config, { scopeKey: "shared-pipboy" });

      expect(document.head.querySelectorAll("link[data-plugin-theme-css]")).toHaveLength(1);

      cleanupA();
      expect(document.head.querySelector("link[data-plugin-theme-css]")).not.toBeNull();

      cleanupB();
      expect(document.head.querySelector("link[data-plugin-theme-css]")).toBeNull();

      clearScopedPluginTheme(null, "shared-pipboy");
      elA.remove();
      elB.remove();
    });

    it("bloqueia URLs perigosas em buildFontFaceCss e stylesheetUrl", () => {
      const css = buildFontFaceCss([
        { family: "EvilFont", src: "javascript:alert(1)" },
        { family: "DataFont", src: "data:text/plain;base64,AAAA" },
        { family: "SafeFont", src: "/fonts/safe.woff2", format: "woff2" },
      ]);

      expect(css).not.toContain("EvilFont");
      expect(css).not.toContain("DataFont");
      expect(css).toContain("SafeFont");

      const el = document.createElement("div");
      const cleanup = applyScopedPluginTheme(el, {
        ...themes["default-dark"],
        name: "plugin:test:unsafe",
        origin: "plugin",
        systemId: "test",
        stylesheetUrl: "javascript:alert(1)",
      });

      expect(document.head.querySelector("link[data-plugin-theme-css]")).toBeNull();
      cleanup();
    });
  });
});
