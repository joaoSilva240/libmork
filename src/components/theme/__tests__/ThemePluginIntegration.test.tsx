import React from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { ThemeConfigPanel } from "@/components/theme/ThemeConfigPanel";
import { CampaignForm } from "@/components/campaigns/CampaignForm";
import { createCampaignSchema, updateCampaignSchema } from "@/lib/validators/campaign";
import { resetDynamicThemes, themes, type ThemeConfig } from "@/lib/theme";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

const pluginShieldTheme: ThemeConfig = {
  ...themes["vault-tec"],
  name: "plugin:fallout_2d20:overseer-vault",
  label: "Fallout Overseer Escudo",
  description: "Tema oficial de escudo para Fallout 2d20.",
  badge: "Fallout",
  target: "shield",
  systemId: "fallout_2d20",
  origin: "plugin",
  scopeClass: "fallout-shield",
};

const pluginSheetTheme: ThemeConfig = {
  ...themes["emerald-dark"],
  name: "plugin:fallout_2d20:pipboy-sheet",
  label: "Pip-Boy 3000 Ficha",
  description: "Tema verde-fósforo exclusivo para ficha.",
  badge: "Pip-Boy",
  target: "sheet",
  systemId: "fallout_2d20",
  origin: "plugin",
  scopeClass: "pipboy-sheet-scope",
  stylesheetUrl: "/api/plugins/fallout_2d20/1.0.0/pipboy.css",
  customFaces: [
    {
      family: "PipBoyMono",
      src: "/api/plugins/fallout_2d20/1.0.0/fonts/pipboy.woff2",
      format: "woff2",
    },
  ],
};

describe("Integração de Temas de Plugins, Escudo/Ficha e Sync (#120)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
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

  it("ThemeProvider suporta registro dinâmico de plugins e overrides independentes de Escudo e Ficha", () => {
    const sheetContainer = document.createElement("div");
    document.body.appendChild(sheetContainer);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ThemeProvider>{children}</ThemeProvider>
    );

    const { result } = renderHook(() => useTheme(), { wrapper });

    act(() => {
      result.current.registerPluginThemes([pluginShieldTheme, pluginSheetTheme]);
    });

    expect(
      result.current.availableThemes.some((t) => t.name === "plugin:fallout_2d20:overseer-vault"),
    ).toBe(true);
    expect(
      result.current.availableThemes.some((t) => t.name === "plugin:fallout_2d20:pipboy-sheet"),
    ).toBe(true);

    // Ativa Escudo e Ficha escopada simultaneamente
    act(() => {
      result.current.applyCampaignThemeOverride("plugin:fallout_2d20:overseer-vault");
      result.current.applySheetThemeOverride("plugin:fallout_2d20:pipboy-sheet", sheetContainer);
    });

    // Escudo ativo no root global
    expect(result.current.theme.name).toBe("plugin:fallout_2d20:overseer-vault");
    expect(document.documentElement.getAttribute("data-theme")).toBe(
      "plugin:fallout_2d20:overseer-vault",
    );
    expect(document.documentElement.getAttribute("data-plugin-id")).toBe("fallout_2d20");
    expect(document.documentElement.style.getPropertyValue("--accent-primary")).toBe(
      pluginShieldTheme.colors.accent.primary,
    );

    // Ficha escopada no container próprio sem conflitar com Escudo
    expect(result.current.sheetThemeOverride?.name).toBe("plugin:fallout_2d20:pipboy-sheet");
    expect(sheetContainer.getAttribute("data-plugin-theme")).toBe(
      "plugin:fallout_2d20:pipboy-sheet",
    );
    expect(sheetContainer.classList.contains("pipboy-sheet-scope")).toBe(true);
    expect(sheetContainer.style.getPropertyValue("--accent-primary")).toBe(
      pluginSheetTheme.colors.accent.primary,
    );
    expect(document.head.querySelector("style[data-plugin-theme-fonts]")).not.toBeNull();
    expect(document.head.querySelector("link[data-plugin-theme-css]")).not.toBeNull();

    // Limpa apenas o override da ficha mantendo o escudo ativo
    act(() => {
      result.current.clearSheetThemeOverride();
    });
    expect(sheetContainer.getAttribute("data-plugin-theme")).toBeNull();
    expect(document.head.querySelector("style[data-plugin-theme-fonts]")).toBeNull();
    expect(document.head.querySelector("link[data-plugin-theme-css]")).toBeNull();
    expect(result.current.theme.name).toBe("plugin:fallout_2d20:overseer-vault");

    // Unregister remove os temas do plugin
    act(() => {
      result.current.clearCampaignThemeOverride();
      result.current.unregisterPluginThemes("fallout_2d20");
    });
    expect(
      result.current.availableThemes.some((t) => t.systemId === "fallout_2d20"),
    ).toBe(false);

    sheetContainer.remove();
  });

  it("ThemeProvider sincroniza catálogo e preferências com o servidor quando syncWithServer = true", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/themes" && (!init?.method || init.method === "GET")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: [themes["default-dark"], pluginShieldTheme],
            meta: { source: "mongodb", count: 2 },
          }),
        } as Response;
      }
      if (url === "/api/themes/preferences" && (!init?.method || init.method === "GET")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              themeId: "plugin:fallout_2d20:overseer-vault",
              fonts: { headingId: "overseer", bodyId: "sans", presetId: "vault-tec" },
              ui: { borderRadius: "none", textScale: "lg", iconScale: "md" },
            },
            meta: { persisted: true },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: {}, meta: { persisted: true } }),
      } as Response;
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ThemeProvider syncWithServer={true}>{children}</ThemeProvider>
    );

    const { result } = renderHook(() => useTheme(), { wrapper });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(result.current.theme.name).toBe("plugin:fallout_2d20:overseer-vault");
    expect(result.current.theme.ui?.borderRadius).toBe("none");
    expect(result.current.theme.ui?.textScale).toBe("lg");

    await act(async () => {
      result.current.setThemeName("crimson-dark");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/themes/preferences",
      expect.objectContaining({
        method: "PUT",
        credentials: "include",
      }),
    );
  });

  it("ThemeConfigPanel exibe badge de plugin e permite selecionar tema dinâmico", async () => {
    function Harness() {
      const { registerPluginThemes } = useTheme();
      React.useEffect(() => {
        registerPluginThemes([pluginShieldTheme]);
      }, [registerPluginThemes]);
      return <ThemeConfigPanel />;
    }

    await act(async () => {
      render(
        <ThemeProvider>
          <Harness />
        </ThemeProvider>,
      );
    });

    const pluginBadge = screen.getByTestId(
      "theme-plugin-badge-plugin:fallout_2d20:overseer-vault",
    );
    expect(pluginBadge).toHaveTextContent("Plugin · fallout_2d20");

    const card = screen.getByText("Fallout Overseer Escudo").closest("[role='radio']");
    expect(card).not.toBeNull();
    fireEvent.click(card!);

    expect(document.documentElement.getAttribute("data-theme")).toBe(
      "plugin:fallout_2d20:overseer-vault",
    );
  });

  it("CampaignForm exibe apenas temas compatíveis com shield/both e aceita IDs plugin:<systemId>:<themeId>", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/plugins") {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, data: [] }) });
      }
      if (url === "/api/campaigns" && init?.method === "POST") {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { id: "camp-plugin-1" } }),
        });
      }
      return Promise.resolve({ ok: false, json: async () => ({}) });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    function FormHarness() {
      const { registerPluginThemes } = useTheme();
      React.useEffect(() => {
        registerPluginThemes([pluginShieldTheme, pluginSheetTheme]);
      }, [registerPluginThemes]);
      return <CampaignForm />;
    }

    await act(async () => {
      render(
        <ThemeProvider>
          <FormHarness />
        </ThemeProvider>,
      );
    });

    // Shield theme aparece; sheet-only theme não aparece
    expect(screen.getByText("Fallout Overseer Escudo")).toBeInTheDocument();
    expect(screen.queryByText("Pip-Boy 3000 Ficha")).not.toBeInTheDocument();

    const nameInput = screen.getByPlaceholderText(/As Crônicas de Morkvold/i);
    fireEvent.change(nameInput, { target: { value: "Mesa Fallout" } });

    const shieldCard = screen.getByText("Fallout Overseer Escudo").closest("[role='radio']");
    fireEvent.click(shieldCard!);

    fireEvent.click(screen.getByRole("button", { name: /Concluir e Criar Campanha/i }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => url === "/api/campaigns"),
      ).toBe(true);
    });

    const createCall = fetchMock.mock.calls.find(([url]) => url === "/api/campaigns");
    const payload = JSON.parse(createCall?.[1]?.body as string);
    expect(payload.theme).toBe("plugin:fallout_2d20:overseer-vault");
  });

  it("validators de campanha aceitam IDs plugin:<systemId>:<themeId> até 120 caracteres", () => {
    const longPluginThemeId = `plugin:custom_system_name_v2:${"a".repeat(80)}`;
    expect(longPluginThemeId.length).toBeGreaterThan(50);
    expect(longPluginThemeId.length).toBeLessThanOrEqual(120);

    expect(
      createCampaignSchema.parse({
        name: "Campanha Plugin",
        theme: longPluginThemeId,
      }).theme,
    ).toBe(longPluginThemeId);

    expect(
      updateCampaignSchema.parse({
        theme: longPluginThemeId,
      }).theme,
    ).toBe(longPluginThemeId);

    expect(() =>
      createCampaignSchema.parse({
        name: "Campanha Inválida",
        theme: `plugin:sys:${"x".repeat(120)}`,
      }),
    ).toThrow();
  });
});
