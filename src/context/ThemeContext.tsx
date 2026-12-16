"use client";

// =============================================================================
// Libmork — Contexto Global de Temas, Plugins e Acessibilidade (WCAG AAA)
// =============================================================================

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { parsePluginThemeId, type PluginThemeDefinition } from "@libmork/sdk";
import {
  type ThemeConfig,
  type ThemeMode,
  type ThemeName,
  type FontFamilyId,
  type FontPresetId,
  type ThemeUiDetails,
  DEFAULT_UI_DETAILS,
  themes,
  DEFAULT_THEME,
  AVAILABLE_FONTS,
  FONT_PRESETS,
  applyTheme,
  applyScopedPluginTheme,
  clearPluginThemeHeadAssets,
  getStoredTheme,
  getThemeById,
  getThemeRegistryVersion,
  isBuiltinThemeName,
  listThemes,
  registerDynamicTheme,
  saveStoredTheme,
  subscribeThemeRegistry,
  syncPluginThemeHeadAssets,
  unregisterPluginThemes as unregisterPluginThemesFromRegistry,
  evaluateThemeContrast,
  optimizeForAaa,
  ensureAaaTextColor,
} from "@/lib/theme";

const SAFE_SCOPE_CLASS_REGEX = /^[a-zA-Z_-][a-zA-Z0-9_-]*$/;

const DEFAULT_SYNC_WITH_SERVER =
  typeof process === "undefined" ||
  (process.env.NODE_ENV !== "test" && !process.env.VITEST);

export interface ThemeProviderProps {
  children: React.ReactNode;
  syncWithServer?: boolean;
}

export interface ThemeContextValue {
  theme: ThemeConfig;
  mode: ThemeMode;
  availableThemes: ThemeConfig[];
  campaignThemeOverride: ThemeConfig | null;
  sheetThemeOverride: ThemeConfig | null;
  setThemeName: (name: ThemeName) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setThemeConfig: (config: ThemeConfig) => void;
  updateColor: (section: "dominant" | "secondary" | "accent", key: string, value: string) => void;
  setFontPreset: (presetId: FontPresetId) => void;
  setFonts: (headingId: FontFamilyId, bodyId: FontFamilyId) => void;
  updateUiDetails: (patch: Partial<ThemeUiDetails>) => void;
  optimizeContrast: () => void;
  resetTheme: () => void;
  applyCampaignThemeOverride: (themeName?: string | null) => void;
  clearCampaignThemeOverride: () => void;
  applySheetThemeOverride: (themeName?: string | null, container?: HTMLElement | null) => void;
  clearSheetThemeOverride: () => void;
  registerPluginThemes: (pluginThemes: Array<ThemeConfig | PluginThemeDefinition>) => void;
  unregisterPluginThemes: (systemId: string) => number;
  refreshThemes: () => Promise<void>;
  isAaaCompliant: boolean;
  contrastEvaluation: ReturnType<typeof evaluateThemeContrast>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function mergeOverrideWithUserPreferences(
  baseUserTheme: ThemeConfig,
  overrideTheme: ThemeConfig,
): ThemeConfig {
  return {
    ...baseUserTheme,
    name: overrideTheme.name,
    label: overrideTheme.label,
    description: overrideTheme.description,
    mode: overrideTheme.mode,
    badge: overrideTheme.badge,
    target: overrideTheme.target,
    systemId: overrideTheme.systemId,
    origin: overrideTheme.origin,
    scopeClass: overrideTheme.scopeClass,
    stylesheetUrl: overrideTheme.stylesheetUrl,
    customFaces: overrideTheme.customFaces,
    cssVariables: overrideTheme.cssVariables,
    customCss: overrideTheme.customCss,
    colors: overrideTheme.colors,
    fonts: baseUserTheme.fonts,
    ui: baseUserTheme.ui,
  };
}

function hasPluginThemeAssets(config: ThemeConfig): boolean {
  return Boolean(
    config.origin === "plugin" ||
      parsePluginThemeId(config.name) ||
      config.customFaces?.length ||
      config.stylesheetUrl ||
      config.scopeClass,
  );
}

export function ThemeProvider({
  children,
  syncWithServer = DEFAULT_SYNC_WITH_SERVER,
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<ThemeConfig>(() => {
    if (typeof window === "undefined") {
      return { ...themes[DEFAULT_THEME] };
    }
    return getStoredTheme();
  });

  const registryVersion = useSyncExternalStore(
    subscribeThemeRegistry,
    getThemeRegistryVersion,
    () => 0,
  );
  const [campaignOverrideName, setCampaignOverrideName] = useState<string | null>(null);
  const [sheetOverrideName, setSheetOverrideName] = useState<string | null>(null);
  const [sheetContainer, setSheetContainer] = useState<HTMLElement | null>(null);
  const [userMutationSeq, setUserMutationSeq] = useState(0);

  const availableThemes = useMemo(() => {
    void registryVersion;
    return listThemes();
  }, [registryVersion]);

  const campaignThemeOverride = useMemo<ThemeConfig | null>(() => {
    void registryVersion;
    if (!campaignOverrideName) return null;
    const resolved = getThemeById(campaignOverrideName);
    if (!resolved) return null;
    if ((resolved.target ?? "both") === "sheet") return null;
    return resolved;
  }, [campaignOverrideName, registryVersion]);

  const sheetThemeOverride = useMemo<ThemeConfig | null>(() => {
    void registryVersion;
    if (!sheetOverrideName) return null;
    const resolved = getThemeById(sheetOverrideName);
    if (!resolved) return null;
    if ((resolved.target ?? "both") === "shield") return null;
    return resolved;
  }, [sheetOverrideName, registryVersion]);

  // O tema da campanha (Escudo) ou da ficha standalone sobrescreve a paleta e
  // eventuais assets de plugin; tipografia e detalhes de UI seguem o usuário.
  const activeTheme = useMemo<ThemeConfig>(() => {
    if (campaignThemeOverride) {
      return mergeOverrideWithUserPreferences(theme, campaignThemeOverride);
    }
    if (sheetThemeOverride && !sheetContainer) {
      return mergeOverrideWithUserPreferences(theme, sheetThemeOverride);
    }
    return theme;
  }, [campaignThemeOverride, sheetThemeOverride, sheetContainer, theme]);

  // Aplica o tema ativo no DOM e gerencia assets dinâmicos de plugins globais
  useEffect(() => {
    applyTheme(activeTheme);

    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const isPlugin = hasPluginThemeAssets(activeTheme);
    const addedClasses: string[] = [];

    if (isPlugin) {
      root.setAttribute("data-plugin-theme", activeTheme.name);
      if (activeTheme.systemId) {
        root.setAttribute("data-plugin-id", activeTheme.systemId);
      } else {
        root.removeAttribute("data-plugin-id");
      }

      if (activeTheme.scopeClass) {
        for (const cls of activeTheme.scopeClass.split(/\s+/)) {
          const trimmed = cls.trim();
          if (SAFE_SCOPE_CLASS_REGEX.test(trimmed) && !root.classList.contains(trimmed)) {
            root.classList.add(trimmed);
            addedClasses.push(trimmed);
          }
        }
      }

      syncPluginThemeHeadAssets("active", activeTheme);
    } else {
      root.removeAttribute("data-plugin-theme");
      root.removeAttribute("data-plugin-id");
      clearPluginThemeHeadAssets("active");
    }

    return () => {
      root.removeAttribute("data-plugin-theme");
      root.removeAttribute("data-plugin-id");
      for (const cls of addedClasses) {
        root.classList.remove(cls);
      }
      clearPluginThemeHeadAssets("active");
    };
  }, [activeTheme]);

  // Aplica tema da Ficha de forma independente e escopada quando houver container
  useEffect(() => {
    if (!sheetThemeOverride) return;

    const scopeKey = `sheet:${sheetThemeOverride.name}`;
    if (sheetContainer) {
      return applyScopedPluginTheme(sheetContainer, sheetThemeOverride, { scopeKey });
    }

    // Se a ficha estiver em modo standalone mas houver override de escudo ativo,
    // mantém fontes e CSS da ficha disponíveis no <head> sem sobrescrever o escudo global.
    if (campaignThemeOverride && hasPluginThemeAssets(sheetThemeOverride)) {
      syncPluginThemeHeadAssets(scopeKey, sheetThemeOverride);
      return () => {
        clearPluginThemeHeadAssets(scopeKey);
      };
    }

    return undefined;
  }, [sheetThemeOverride, sheetContainer, campaignThemeOverride]);

  const refreshThemes = useCallback(async () => {
    if (typeof fetch !== "function") return;
    try {
      const response = await fetch("/api/themes", { credentials: "include" });
      if (!response.ok) return;
      const payload = await response.json();
      if (!payload?.success || !Array.isArray(payload.data)) return;

      for (const item of payload.data as ThemeConfig[]) {
        if (!item || typeof item.name !== "string") continue;
        if (!isBuiltinThemeName(item.name) || item.origin === "plugin" || item.origin === "user") {
          registerDynamicTheme(item);
        }
      }
    } catch {
      // Fallback silencioso: preserva temas built-in e dinâmicos locais
    }
  }, []);

  // Carrega temas do MongoDB/plugins e sincroniza preferências do usuário após hidratação
  useEffect(() => {
    if (!syncWithServer) return;
    let cancelled = false;

    const loadServerState = async () => {
      await refreshThemes();
      if (cancelled || typeof fetch !== "function") return;

      try {
        const response = await fetch("/api/themes/preferences", { credentials: "include" });
        if (!response.ok || cancelled) return;
        const payload = await response.json();
        if (!payload?.success || !payload.data || payload?.meta?.persisted === false) {
          return;
        }

        const prefs = payload.data as {
          themeId?: string | null;
          fonts?: { headingId?: string; bodyId?: string; presetId?: string };
          ui?: Partial<ThemeUiDetails>;
        };

        setThemeState((current) => {
          const resolvedBase =
            prefs.themeId && getThemeById(prefs.themeId)
              ? getThemeById(prefs.themeId)!
              : current;

          let nextFonts = { ...resolvedBase.fonts };
          if (prefs.fonts) {
            const preset =
              prefs.fonts.presetId &&
              Object.prototype.hasOwnProperty.call(FONT_PRESETS, prefs.fonts.presetId)
                ? FONT_PRESETS[prefs.fonts.presetId as FontPresetId]
                : undefined;

            if (preset) {
              nextFonts = {
                heading: AVAILABLE_FONTS[preset.headingId].css,
                body: AVAILABLE_FONTS[preset.bodyId].css,
                headingId: preset.headingId,
                bodyId: preset.bodyId,
                presetId: preset.id,
              };
            } else {
              const headingId =
                prefs.fonts.headingId &&
                Object.prototype.hasOwnProperty.call(AVAILABLE_FONTS, prefs.fonts.headingId)
                  ? (prefs.fonts.headingId as FontFamilyId)
                  : resolvedBase.fonts.headingId;
              const candidateBodyId =
                prefs.fonts.bodyId &&
                Object.prototype.hasOwnProperty.call(AVAILABLE_FONTS, prefs.fonts.bodyId)
                  ? (prefs.fonts.bodyId as FontFamilyId)
                  : resolvedBase.fonts.bodyId;
              const bodyId = AVAILABLE_FONTS[candidateBodyId].headingOnly
                ? resolvedBase.fonts.bodyId
                : candidateBodyId;

              nextFonts = {
                heading: AVAILABLE_FONTS[headingId].css,
                body: AVAILABLE_FONTS[bodyId].css,
                headingId,
                bodyId,
                presetId: undefined,
              };
            }
          }

          const merged: ThemeConfig = {
            ...resolvedBase,
            fonts: nextFonts,
            ui: {
              ...DEFAULT_UI_DETAILS,
              ...resolvedBase.ui,
              ...prefs.ui,
            },
          };
          saveStoredTheme(merged);
          return merged;
        });
      } catch {
        // Usuário não autenticado ou servidor indisponível: mantém cache local
      }
    };

    void loadServerState();

    return () => {
      cancelled = true;
    };
  }, [syncWithServer, refreshThemes]);

  // Persiste alterações do usuário no backend (MongoDB user_preferences) quando ativo
  useEffect(() => {
    if (!syncWithServer || userMutationSeq === 0 || typeof fetch !== "function") return;

    void fetch("/api/themes/preferences", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        themeId: theme.name,
        fonts: {
          headingId: theme.fonts.headingId,
          bodyId: theme.fonts.bodyId,
          ...(theme.fonts.presetId ? { presetId: theme.fonts.presetId } : {}),
        },
        ...(theme.ui ? { ui: theme.ui } : {}),
      }),
    }).catch(() => {});
  }, [syncWithServer, userMutationSeq, theme]);

  // Sincroniza tema entre abas caso o usuário altere em outra janela
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "libmork:theme-config" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed && typeof parsed.name === "string") {
            setThemeState(getStoredTheme());
          }
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setThemeName = useCallback((name: ThemeName) => {
    const next = getThemeById(name) || themes[DEFAULT_THEME];
    setThemeState(next);
    saveStoredTheme(next);
    setUserMutationSeq((s) => s + 1);
  }, []);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeState((current) => {
      if (current.mode === mode) return current;

      let targetName: string = mode === "light" ? "alabaster-light" : "default-dark";

      if (current.name.includes("high-contrast")) {
        targetName = mode === "light" ? "high-contrast-light" : "high-contrast-dark";
      } else if (current.name.includes("amber") || current.name.includes("parchment")) {
        targetName = mode === "light" ? "parchment-light" : "amber-dark";
      } else if (
        current.name.includes("sapphire") ||
        current.name.includes("nordic") ||
        current.name === "vault-tec"
      ) {
        targetName = mode === "light" ? "nordic-light" : "sapphire-dark";
      }

      const next = getThemeById(targetName) || themes[DEFAULT_THEME];
      saveStoredTheme(next);
      return next;
    });
    setUserMutationSeq((s) => s + 1);
  }, []);

  const setThemeConfig = useCallback((newConfig: ThemeConfig) => {
    setThemeState(newConfig);
    saveStoredTheme(newConfig);
    setUserMutationSeq((s) => s + 1);
  }, []);

  const updateColor = useCallback(
    (section: "dominant" | "secondary" | "accent", key: string, value: string) => {
      setThemeState((current) => {
        const next: ThemeConfig = {
          ...current,
          name: "custom",
          colors: {
            ...current.colors,
            [section]: {
              ...current.colors[section],
              [key]: value,
            },
          },
        };

        if (section === "dominant" && (key === "deep" || key === "pure")) {
          const auto = ensureAaaTextColor(value);
          next.colors.secondary.pure = auto.textPure;
          next.colors.secondary.offwhite = auto.textOffwhite;
          next.colors.secondary.muted = auto.textMuted;
        }

        saveStoredTheme(next);
        return next;
      });
      setUserMutationSeq((s) => s + 1);
    },
    [],
  );

  const setFontPreset = useCallback((presetId: FontPresetId) => {
    const preset = FONT_PRESETS[presetId];
    if (!preset) return;

    setThemeState((current) => {
      const next: ThemeConfig = {
        ...current,
        fonts: {
          heading: AVAILABLE_FONTS[preset.headingId].css,
          body: AVAILABLE_FONTS[preset.bodyId].css,
          headingId: preset.headingId,
          bodyId: preset.bodyId,
          presetId,
        },
      };
      saveStoredTheme(next);
      return next;
    });
    setUserMutationSeq((s) => s + 1);
  }, []);

  const setFonts = useCallback((headingId: FontFamilyId, bodyId: FontFamilyId) => {
    const headingDef = AVAILABLE_FONTS[headingId];
    const bodyDef = AVAILABLE_FONTS[bodyId];
    if (!headingDef || !bodyDef || bodyDef.headingOnly) return;

    setThemeState((current) => {
      const next: ThemeConfig = {
        ...current,
        fonts: {
          heading: headingDef.css,
          body: bodyDef.css,
          headingId,
          bodyId,
          presetId: undefined,
        },
      };
      saveStoredTheme(next);
      return next;
    });
    setUserMutationSeq((s) => s + 1);
  }, []);

  const updateUiDetails = useCallback((patch: Partial<ThemeUiDetails>) => {
    setThemeState((current) => {
      const next: ThemeConfig = {
        ...current,
        ui: {
          ...(current.ui || DEFAULT_UI_DETAILS),
          ...patch,
        },
      };
      saveStoredTheme(next);
      return next;
    });
    setUserMutationSeq((s) => s + 1);
  }, []);

  const optimizeContrast = useCallback(() => {
    setThemeState((current) => {
      const optimized = optimizeForAaa(current.colors.dominant.deep, current.colors.secondary.pure);
      const autoText = ensureAaaTextColor(optimized.bg);

      const next: ThemeConfig = {
        ...current,
        colors: {
          ...current.colors,
          dominant: {
            ...current.colors.dominant,
            deep: optimized.bg,
          },
          secondary: {
            ...current.colors.secondary,
            pure: autoText.textPure,
            offwhite: autoText.textOffwhite,
            muted: autoText.textMuted,
          },
        },
      };

      saveStoredTheme(next);
      return next;
    });
    setUserMutationSeq((s) => s + 1);
  }, []);

  const resetTheme = useCallback(() => {
    const def = themes[DEFAULT_THEME];
    setThemeState(def);
    saveStoredTheme(def);
    setUserMutationSeq((s) => s + 1);
  }, []);

  const applyCampaignThemeOverride = useCallback((themeName?: string | null) => {
    if (!themeName) {
      setCampaignOverrideName(null);
      return;
    }
    setCampaignOverrideName(themeName);
  }, []);

  const clearCampaignThemeOverride = useCallback(() => {
    setCampaignOverrideName(null);
  }, []);

  const applySheetThemeOverride = useCallback(
    (themeName?: string | null, container?: HTMLElement | null) => {
      if (!themeName) {
        setSheetOverrideName(null);
        setSheetContainer(null);
        return;
      }
      setSheetOverrideName(themeName);
      setSheetContainer(container ?? null);
    },
    [],
  );

  const clearSheetThemeOverride = useCallback(() => {
    setSheetOverrideName(null);
    setSheetContainer(null);
  }, []);

  const registerPluginThemes = useCallback(
    (pluginThemes: Array<ThemeConfig | PluginThemeDefinition>) => {
      for (const item of pluginThemes) {
        registerDynamicTheme(item);
      }
    },
    [],
  );

  const unregisterPluginThemes = useCallback((systemId: string) => {
    return unregisterPluginThemesFromRegistry(systemId);
  }, []);

  const contrastEvaluation = useMemo(() => {
    return evaluateThemeContrast(activeTheme);
  }, [activeTheme]);

  const value = useMemo<ThemeContextValue>(() => {
    return {
      theme: activeTheme,
      mode: activeTheme.mode,
      availableThemes,
      campaignThemeOverride,
      sheetThemeOverride,
      setThemeName,
      setThemeMode,
      setThemeConfig,
      updateColor,
      setFontPreset,
      setFonts,
      updateUiDetails,
      optimizeContrast,
      resetTheme,
      applyCampaignThemeOverride,
      clearCampaignThemeOverride,
      applySheetThemeOverride,
      clearSheetThemeOverride,
      registerPluginThemes,
      unregisterPluginThemes,
      refreshThemes,
      isAaaCompliant: contrastEvaluation.isAaaCompliant,
      contrastEvaluation,
    };
  }, [
    activeTheme,
    availableThemes,
    campaignThemeOverride,
    sheetThemeOverride,
    setThemeName,
    setThemeMode,
    setThemeConfig,
    updateColor,
    setFontPreset,
    setFonts,
    updateUiDetails,
    optimizeContrast,
    resetTheme,
    applyCampaignThemeOverride,
    clearCampaignThemeOverride,
    applySheetThemeOverride,
    clearSheetThemeOverride,
    registerPluginThemes,
    unregisterPluginThemes,
    refreshThemes,
    contrastEvaluation,
  ]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

const defaultThemeValue: ThemeContextValue = {
  theme: themes[DEFAULT_THEME],
  mode: "dark",
  availableThemes: listThemes(),
  campaignThemeOverride: null,
  sheetThemeOverride: null,
  setThemeName: () => {},
  setThemeMode: () => {},
  setThemeConfig: () => {},
  updateColor: () => {},
  setFontPreset: () => {},
  setFonts: () => {},
  updateUiDetails: () => {},
  optimizeContrast: () => {},
  resetTheme: () => {},
  applyCampaignThemeOverride: () => {},
  clearCampaignThemeOverride: () => {},
  applySheetThemeOverride: () => {},
  clearSheetThemeOverride: () => {},
  registerPluginThemes: () => {},
  unregisterPluginThemes: () => 0,
  refreshThemes: async () => {},
  isAaaCompliant: true,
  contrastEvaluation: evaluateThemeContrast(themes[DEFAULT_THEME]),
};

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  return context || defaultThemeValue;
}
