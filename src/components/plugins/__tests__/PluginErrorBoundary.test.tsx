import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { LibmorkPluginDefinition } from "@libmork/sdk";
import { PluginRegistry } from "@/lib/plugins/registry";
import { PluginErrorBoundary } from "../PluginErrorBoundary";
import { PluginSlotRenderer } from "../PluginSlotRenderer";

function createDemoPlugin(sheetComponent: React.ComponentType<{ label?: string }>): LibmorkPluginDefinition {
  return {
    manifest: {
      id: "demo-plugin",
      name: "Demo System",
      version: "1.0.0",
      sdkVersion: "^1.0.0",
      description: "Plugin de demonstração",
      entries: { client: "client.mjs", rules: "rules.mjs" },
      permissions: ["characters:read"],
    },
    rules: {
      systemId: "demo-plugin",
      characterSchema: z.object({ name: z.string() }),
      computeDerived: (data) => data,
      roll: () => ({ total: 5, dice: [{ sides: 6, value: 5 }], details: "1d6 = 5" }),
      resolveAction: () => ({ success: true }),
      projectSummary: () => ({ name: "Hero", resources: [], conditions: [] }),
    },
    character: {
      sheet: sheetComponent as unknown as LibmorkPluginDefinition["character"]["sheet"],
    },
  };
}

describe("PluginErrorBoundary & PluginSlotRenderer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("captura falha de renderização sem derrubar irmãos e permite recuperação via Tentar novamente", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();
    const onReset = vi.fn();
    let shouldThrow = true;

    function UnstableWidget() {
      if (shouldThrow) {
        throw new Error("Boom ao renderizar ficha");
      }
      return <div>Ficha carregada com sucesso</div>;
    }

    render(
      <div>
        <div data-testid="core-sibling">Core Host intacto</div>
        <PluginErrorBoundary
          pluginId="fallout_2d20"
          pluginName="Fallout 2d20"
          slotName="character.sheet"
          onError={onError}
          onReset={onReset}
        >
          <UnstableWidget />
        </PluginErrorBoundary>
      </div>,
    );

    expect(screen.getByTestId("core-sibling")).toHaveTextContent("Core Host intacto");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-plugin-error-boundary", "fallout_2d20");
    expect(alert).toHaveTextContent("Fallout 2d20 (fallout_2d20)");
    expect(alert).toHaveTextContent("character.sheet");
    expect(alert).toHaveTextContent("Boom ao renderizar ficha");
    expect(onError).toHaveBeenCalledTimes(1);

    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Ficha carregada com sucesso")).toBeInTheDocument();
    consoleErrorSpy.mockRestore();
  });

  it("PluginSlotRenderer resolve slot do PluginRegistry dentro de data-plugin-id e isola crashes", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const registry = new PluginRegistry();

    const HealthySheet = ({ label }: { label?: string }) => (
      <div data-testid="sheet-ok">Sheet {label ?? "default"}</div>
    );

    registry.registerPlugin(createDemoPlugin(HealthySheet));

    const { rerender } = render(
      <PluginSlotRenderer
        systemId="demo-plugin"
        slot="character.sheet"
        registry={registry}
        componentProps={{ label: "Vault" }}
      />,
    );

    const wrapper = screen.getByTestId("sheet-ok").closest("[data-plugin-id]");
    expect(wrapper).toHaveAttribute("data-plugin-id", "demo-plugin");
    expect(wrapper).toHaveAttribute("data-plugin-slot", "character.sheet");
    expect(screen.getByTestId("sheet-ok")).toHaveTextContent("Sheet Vault");

    // Substitui por um slot que lança erro
    const CrashSheet = () => {
      throw new Error("Slot crashou");
    };
    registry.registerPlugin(createDemoPlugin(CrashSheet), { overwrite: true });

    rerender(
      <PluginSlotRenderer
        systemId="demo-plugin"
        slot="character.sheet"
        registry={registry}
        componentProps={{ label: "Vault" }}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Demo System (demo-plugin)");
    expect(screen.getByRole("alert")).toHaveTextContent("Slot crashou");

    // Slot ausente renderiza fallback
    rerender(
      <PluginSlotRenderer
        systemId="missing-plugin"
        slot="character.sheet"
        registry={registry}
        fallback={<div data-testid="empty-fallback">Plugin ausente</div>}
      />,
    );
    expect(screen.getByTestId("empty-fallback")).toBeInTheDocument();
    consoleErrorSpy.mockRestore();
  });
});
