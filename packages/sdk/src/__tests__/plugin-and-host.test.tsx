import * as React from "react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { z } from "zod";
import {
  HostBridgeContext,
  buildPluginThemeId,
  defineLibmorkPlugin,
  getLibmorkHost,
  useLibmorkHost,
  type CharacterSheetProps,
  type LibmorkHostBridge,
  type PluginManifest,
  type PluginThemeDefinition,
  type RulesEngineAdapter,
  type ShieldPanelProps,
} from "@libmork/sdk";

interface TestCharacterData {
  name: string;
  level: number;
  hpCurrent: number;
  hpMax: number;
  armorClass: number;
}

interface TestDerivedStats {
  bloodied: boolean;
}

const testCharacterSchema = z.object({
  name: z.string().min(1),
  level: z.number().int().min(1),
  hpCurrent: z.number().int(),
  hpMax: z.number().int().min(1),
  armorClass: z.number().int(),
});

function createManifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
  return {
    id: "pf2e-test",
    name: "PF2e Teste",
    version: "1.0.0",
    sdkVersion: "^1.0.0",
    description: "Plugin de teste com D20CombatAdapter.",
    entries: {
      client: "./client.mjs",
      rules: "./rules.mjs",
    },
    permissions: ["characters:read", "characters:write", "dice3d:roll", "pdf:open"],
    capabilities: {
      characterSheet: true,
      shieldPanels: true,
      d20Combat: true,
      securityLevel: "level1_declarative",
    },
    ...overrides,
  };
}

function createRulesAdapter(
  systemId = "pf2e-test",
): RulesEngineAdapter<TestCharacterData, TestDerivedStats> {
  return {
    systemId,
    securityLevel: "level1_declarative",
    characterSchema: testCharacterSchema,
    computeDerived: (data) => ({
      bloodied: data.hpCurrent <= Math.floor(data.hpMax / 2),
    }),
    roll: (input) => ({
      total: 18 + (input.modifier ?? 0),
      dice: [{ sides: 20, value: 18, kept: true }],
      success: true,
      degree: "success",
      details: "1d20(18)",
    }),
    resolveAction: (action, payload, ctx) => ({
      success: action === "heal",
      data: ctx?.data
        ? {
            ...ctx.data,
            hpCurrent: Math.min(ctx.data.hpMax, ctx.data.hpCurrent + Number(payload.amount ?? 0)),
          }
        : undefined,
      message: `Ação ${action} resolvida`,
    }),
    projectSummary: (data, derived) => ({
      name: data.name,
      subtitle: `Nível ${data.level}`,
      level: data.level,
      status: data.hpCurrent <= 0 ? "falling" : "alive",
      resources: [
        {
          id: "hp",
          label: "PV",
          current: data.hpCurrent,
          max: data.hpMax,
          tone: derived?.bloodied ? "warning" : "danger",
          primary: true,
        },
      ],
      conditions: [],
    }),
    d20Combat: {
      actionsPerTurn: 3,
      getInitiativeModifier: (data) => data.level + 2,
      getDefenseValue: (data) => data.armorClass,
      resolveAttack: ({ rawDamage, attackRoll, defenseValue }) => {
        const hit = attackRoll >= defenseValue;
        return {
          hit,
          degree:
            attackRoll >= defenseValue + 10 ? "critical_success" : hit ? "success" : "failure",
          damageTaken: hit ? rawDamage : 0,
          blocked: 0,
          details: hit ? "Acerto" : "Erro",
        };
      },
      getMultipleAttackPenalty: (attackIndex, isAgile) => {
        if (attackIndex <= 0) return 0;
        const step = isAgile ? -4 : -5;
        return Math.max(step * 2, step * attackIndex);
      },
    },
  };
}

function createHostBridgeMock(overrides: Partial<LibmorkHostBridge> = {}): LibmorkHostBridge {
  return {
    sdkVersion: "1.0.0",
    api: {
      get: vi.fn(async () => ({})) as unknown as LibmorkHostBridge["api"]["get"],
      post: vi.fn(async () => ({})) as unknown as LibmorkHostBridge["api"]["post"],
      patch: vi.fn(async () => ({})) as unknown as LibmorkHostBridge["api"]["patch"],
      put: vi.fn(async () => ({})) as unknown as LibmorkHostBridge["api"]["put"],
      delete: vi.fn(async () => ({})) as unknown as LibmorkHostBridge["api"]["delete"],
    },
    realtime: {
      emit: vi.fn(),
      subscribe: vi.fn(() => vi.fn()),
      isConnected: vi.fn(() => true),
    },
    dice3d: {
      roll: vi.fn(),
      isEnabled: vi.fn(() => true),
    },
    pdf: {
      openDocument: vi.fn(),
      isDocumentAvailable: vi.fn(() => true),
    },
    theme: {
      activeThemeId: "default-dark",
      mode: "dark",
    },
    toast: {
      show: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    },
    ui: {},
    deps: {
      react: React,
    },
    ...overrides,
  };
}

const BaseSheet: React.FC<CharacterSheetProps<TestCharacterData>> = ({ character }) => (
  <div>{character.data.name}</div>
);

const MemoSheet = React.memo(BaseSheet);

const ForwardRefSheet = React.forwardRef<HTMLDivElement, CharacterSheetProps<TestCharacterData>>(
  function ForwardRefSheet({ character }, ref) {
    return <div ref={ref}>{character.data.name}</div>;
  },
);

const DummyPanel: React.FC<ShieldPanelProps> = () => <div>Painel</div>;
const DummyIcon: React.FC<{ size?: number; className?: string; "aria-hidden"?: boolean }> = () => (
  <svg />
);

function makeThemeDefinition(systemId = "pf2e-test", id = "golarion"): PluginThemeDefinition {
  return {
    id,
    themeId: buildPluginThemeId(systemId, id),
    systemId,
    label: "Golarion",
    target: "both",
    tokens: {
      mode: "dark",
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
          primary: "#eab308",
          vibrant: "#facc15",
          hover: "#fde047",
          dark: "#a16207",
          glow: "rgba(234, 179, 8, 0.25)",
        },
      },
    },
  };
}

afterEach(() => {
  cleanup();
  delete window.__LIBMORK_HOST__;
  vi.restoreAllMocks();
});

describe("defineLibmorkPlugin", () => {
  it("aceita definição válida com D20CombatAdapter, temas e slots React", () => {
    const plugin = defineLibmorkPlugin({
      manifest: createManifest(),
      rules: createRulesAdapter("pf2e-test"),
      themes: [makeThemeDefinition("pf2e-test", "golarion")],
      character: {
        sheet: BaseSheet,
      },
      shield: {
        panels: [
          {
            id: "combat-tracker",
            label: "Combate PF2e",
            icon: DummyIcon,
            component: DummyPanel,
          },
        ],
      },
    });

    expect(plugin.manifest.id).toBe("pf2e-test");
    expect(plugin.rules.d20Combat?.actionsPerTurn).toBe(3);

    const summary = plugin.rules.projectSummary(
      { name: "Valeros", level: 3, hpCurrent: 12, hpMax: 36, armorClass: 20 },
      { bloodied: true },
    );
    expect(summary.resources[0]).toMatchObject({
      id: "hp",
      current: 12,
      max: 36,
      tone: "warning",
    });
  });

  it("aceita componentes encapsulados com React.memo e React.forwardRef em character.sheet", () => {
    const withMemo = defineLibmorkPlugin({
      manifest: createManifest(),
      rules: createRulesAdapter(),
      character: { sheet: MemoSheet },
    });
    expect(withMemo.character.sheet).toBe(MemoSheet);

    const withForwardRef = defineLibmorkPlugin({
      manifest: createManifest(),
      rules: createRulesAdapter(),
      character: { sheet: ForwardRefSheet },
    });
    expect(withForwardRef.character.sheet).toBe(ForwardRefSheet);
  });

  it("rejeita manifesto inválido, systemId divergente, sheet ausente e IDs duplicados", () => {
    expect(() =>
      defineLibmorkPlugin({
        manifest: createManifest({ id: "BAD" }),
        rules: createRulesAdapter("BAD"),
        character: { sheet: BaseSheet },
      }),
    ).toThrow(/Manifesto inválido/);

    expect(() =>
      defineLibmorkPlugin({
        manifest: createManifest({ id: "pf2e-test" }),
        rules: createRulesAdapter("outro-sistema"),
        character: { sheet: BaseSheet },
      }),
    ).toThrow(/rules\.systemId/);

    expect(() =>
      defineLibmorkPlugin({
        manifest: createManifest(),
        rules: createRulesAdapter(),
        character: {
          sheet: null as unknown as React.ComponentType<CharacterSheetProps<TestCharacterData>>,
        },
      }),
    ).toThrow(/character\.sheet/);

    expect(() =>
      defineLibmorkPlugin({
        manifest: createManifest(),
        rules: createRulesAdapter(),
        themes: [makeThemeDefinition("outro", "t1")],
        character: { sheet: BaseSheet },
      }),
    ).toThrow(/systemId/);

    expect(() =>
      defineLibmorkPlugin({
        manifest: createManifest(),
        rules: createRulesAdapter(),
        themes: [makeThemeDefinition("pf2e-test", "dup"), makeThemeDefinition("pf2e-test", "dup")],
        character: { sheet: BaseSheet },
      }),
    ).toThrow(/Tema duplicado/);

    expect(() =>
      defineLibmorkPlugin({
        manifest: createManifest(),
        rules: createRulesAdapter(),
        character: { sheet: BaseSheet },
        shield: {
          panels: [
            { id: "tab-1", label: "Tab 1", icon: DummyIcon, component: DummyPanel },
            { id: "tab-1", label: "Tab 2", icon: DummyIcon, component: DummyPanel },
          ],
        },
      }),
    ).toThrow(/Painel de escudo duplicado/);
  });
});

describe("getLibmorkHost & useLibmorkHost", () => {
  it("lança erro descritivo quando o Host Bridge não foi inicializado", () => {
    expect(() => getLibmorkHost()).toThrow(/__LIBMORK_HOST__/);
    expect(() => renderHook(() => useLibmorkHost())).toThrow(/__LIBMORK_HOST__/);
  });

  it("lê window.__LIBMORK_HOST__ quando disponível sem Provider", () => {
    const windowHost = createHostBridgeMock({
      theme: { activeThemeId: "vault-tec", mode: "dark" },
    });
    window.__LIBMORK_HOST__ = windowHost;

    expect(getLibmorkHost()).toBe(windowHost);

    const { result } = renderHook(() => useLibmorkHost());
    expect(result.current).toBe(windowHost);
    expect(result.current.theme.activeThemeId).toBe("vault-tec");
  });

  it("prioriza HostBridgeContext.Provider sobre window.__LIBMORK_HOST__ e expõe bridge tipada", () => {
    const windowHost = createHostBridgeMock({
      theme: { activeThemeId: "window-theme", mode: "dark" },
    });
    const contextHost = createHostBridgeMock({
      theme: { activeThemeId: "context-theme", mode: "light" },
    });
    window.__LIBMORK_HOST__ = windowHost;

    function SampleSlot() {
      const host = useLibmorkHost();

      React.useEffect(() => {
        return host.realtime.subscribe("roll:result", () => {});
      }, [host]);

      return (
        <div>
          <span data-testid="active-theme">{host.theme.activeThemeId}</span>
          <button
            type="button"
            onClick={() => {
              host.pdf.openDocument("core-rulebook", { page: 42, bookmark: "combat" });
              host.dice3d.roll([{ sides: 20, value: 20 }]);
              host.toast.success("Rolagem enviada!");
            }}
          >
            Acionar Host
          </button>
        </div>
      );
    }

    render(
      <HostBridgeContext.Provider value={contextHost}>
        <SampleSlot />
      </HostBridgeContext.Provider>,
    );

    expect(screen.getByTestId("active-theme")).toHaveTextContent("context-theme");
    expect(contextHost.realtime.isConnected).toBeDefined();
    expect(contextHost.realtime.subscribe).toHaveBeenCalledWith(
      "roll:result",
      expect.any(Function),
    );
    expect(windowHost.realtime.subscribe).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Acionar Host" }));

    expect(contextHost.pdf.openDocument).toHaveBeenCalledWith("core-rulebook", {
      page: 42,
      bookmark: "combat",
    });
    expect(contextHost.dice3d.roll).toHaveBeenCalledWith([{ sides: 20, value: 20 }]);
    expect(contextHost.toast.success).toHaveBeenCalledWith("Rolagem enviada!");
  });
});
