import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ShieldCommandPalette, type ShieldCommandPaletteProps } from "../ShieldCommandPalette";

function makeProps(overrides: Partial<ShieldCommandPaletteProps> = {}): ShieldCommandPaletteProps {
  return {
    isOpen: true,
    onClose: vi.fn(),
    isMissing: false,
    activeScene: null,
    onSelectScene: vi.fn(),
    worlds: [
      { id: "w1", name: "Cidadela de Cinzas", campaignId: "c1" } as any,
      { id: "w2", name: "Porto Sombrio", campaignId: "c1" } as any,
    ],
    selectedWorldId: "w1",
    onSelectWorld: vi.fn(),
    onOpenWorld: vi.fn(),
    isFocusMode: false,
    onToggleFocus: vi.fn(),
    isMesaPopped: false,
    onTogglePopOut: vi.fn(),
    onToggleJukebox: vi.fn(),
    onOpenLayoutDrawer: vi.fn(),
    onOpenContentOverlay: vi.fn(),
    onOpenSettingsModal: vi.fn(),
    onOpenShortcutsModal: vi.fn(),
    combatActive: true,
    onNextTurn: vi.fn(),
    ...overrides,
  };
}

describe("ShieldCommandPalette (Fase 4)", () => {
  it("não renderiza nada quando isOpen=false", () => {
    render(<ShieldCommandPalette {...makeProps({ isOpen: false })} />);
    expect(screen.queryByTestId("shield-command-palette")).not.toBeInTheDocument();
  });

  it("exibe categorias Cenas, Mundos / Locais e Ações do Escudo e filtra comandos por busca", () => {
    const props = makeProps();
    render(<ShieldCommandPalette {...props} />);

    expect(screen.getByTestId("shield-command-palette")).toBeInTheDocument();
    expect(screen.getByText("Cenas")).toBeInTheDocument();
    expect(screen.getByText("Mundos / Locais")).toBeInTheDocument();
    expect(screen.getByText("Ações do Escudo")).toBeInTheDocument();

    const input = screen.getByRole("textbox", { name: "Buscar comando" });
    fireEvent.change(input, { target: { value: "porto" } });

    expect(screen.getByTestId("command-item-world-select-w2")).toBeInTheDocument();
    expect(screen.getByTestId("command-item-world-open-w2")).toBeInTheDocument();
    expect(screen.queryByTestId("command-item-scene-combat")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("command-item-world-select-w2"));
    expect(props.onSelectWorld).toHaveBeenCalledWith("w2");
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("navega com setas e executa o comando selecionado com Enter, fechando com Escape", () => {
    const props = makeProps();
    render(<ShieldCommandPalette {...props} />);

    const input = screen.getByRole("textbox", { name: "Buscar comando" });
    // 1º item é scene-combat (índice 0); ArrowDown vai para scene-interlude (índice 1)
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(props.onSelectScene).toHaveBeenCalledWith("interlude");
    expect(props.onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("oculta Cenas e Gerenciar Conteúdo em campanhas MISSING", () => {
    render(<ShieldCommandPalette {...makeProps({ isMissing: true })} />);

    expect(screen.queryByText("Cenas")).not.toBeInTheDocument();
    expect(screen.queryByTestId("command-item-action-content")).not.toBeInTheDocument();
    expect(screen.getByTestId("command-item-action-settings")).toBeInTheDocument();
  });
});
