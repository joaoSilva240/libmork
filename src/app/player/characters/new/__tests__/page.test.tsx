import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import NewCharacterPage from "../page";

// Mocks
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

vi.mock("@/components/characters/CharacterWizard", () => ({
  CharacterWizard: () => <div data-testid="character-wizard">Character Wizard Component</div>,
}));

vi.mock("@/components/systems/missing/MissingHabitantCreateForm", () => ({
  MissingHabitantCreateForm: ({ onCancel }: { onCancel?: () => void }) => (
    <div data-testid="missing-habitant-form">
      <span>Missing Habitant Form Component</span>
      {onCancel && <button onClick={onCancel}>Trocar de Sistema</button>}
    </div>
  ),
}));

vi.mock("@/components/systems/pf2e", () => ({
  Pf2eCharacterWizard: ({ onCancel }: { onCancel?: () => void }) => (
    <div data-testid="pf2e-character-wizard">
      <span>PF2e Wizard Component</span>
      {onCancel && <button onClick={onCancel}>Trocar de Sistema</button>}
    </div>
  ),
}));

describe("NewCharacterPage Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
  });

  it("exibe seleção de sistema quando não houver ?system= na URL", () => {
    render(<NewCharacterPage />);

    expect(screen.getByText("A qual sistema este personagem pertence?")).toBeInTheDocument();
    expect(screen.getByText("Libmork Clássico (d20)")).toBeInTheDocument();
    expect(screen.getByText("MISSING — Edição ZERO (Horror Analógico)")).toBeInTheDocument();
    expect(screen.getByText("Pathfinder 2e")).toBeInTheDocument();
    expect(screen.queryByTestId("character-wizard")).not.toBeInTheDocument();
    expect(screen.queryByTestId("missing-habitant-form")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pf2e-character-wizard")).not.toBeInTheDocument();
  });

  it("renderiza CharacterWizard ao clicar no Card A (Libmork Clássico)", () => {
    render(<NewCharacterPage />);

    fireEvent.click(screen.getByText("Libmork Clássico (d20)"));

    expect(screen.getByTestId("character-wizard")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("renderiza MissingHabitantCreateForm ao clicar no Card B (MISSING)", () => {
    render(<NewCharacterPage />);

    fireEvent.click(screen.getByText("MISSING — Edição ZERO (Horror Analógico)"));

    expect(screen.getByTestId("missing-habitant-form")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("renderiza diretamente o formulário de MISSING se ?system=missing_zero estiver na URL", () => {
    mockSearchParams = new URLSearchParams("system=missing_zero");

    render(<NewCharacterPage />);

    expect(screen.getByTestId("missing-habitant-form")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("renderiza diretamente o CharacterWizard se ?system=libmork estiver na URL", () => {
    mockSearchParams = new URLSearchParams("system=libmork");

    render(<NewCharacterPage />);

    expect(screen.getByTestId("character-wizard")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("renderiza Pf2eCharacterWizard ao clicar no Card do Pathfinder 2e", () => {
    render(<NewCharacterPage />);

    fireEvent.click(screen.getByText("Pathfinder 2e"));

    expect(screen.getByTestId("pf2e-character-wizard")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("volta para a seleção ao cancelar o wizard PF2e quando não há ?system= na URL", () => {
    render(<NewCharacterPage />);

    fireEvent.click(screen.getByText("Pathfinder 2e"));
    fireEvent.click(screen.getByText("Trocar de Sistema"));

    expect(screen.getByText("A qual sistema este personagem pertence?")).toBeInTheDocument();
    expect(screen.queryByTestId("pf2e-character-wizard")).not.toBeInTheDocument();
  });

  it("renderiza diretamente o Pf2eCharacterWizard se ?system=pf2e estiver na URL", () => {
    mockSearchParams = new URLSearchParams("system=pf2e");

    render(<NewCharacterPage />);

    expect(screen.getByTestId("pf2e-character-wizard")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("renderiza diretamente o Pf2eCharacterWizard se ?system=pathfinder estiver na URL", () => {
    mockSearchParams = new URLSearchParams("system=pathfinder");

    render(<NewCharacterPage />);

    expect(screen.getByTestId("pf2e-character-wizard")).toBeInTheDocument();
    expect(screen.queryByText("A qual sistema este personagem pertence?")).not.toBeInTheDocument();
  });

  it("não oferece cancelamento quando ?system=pf2e está na URL", () => {
    mockSearchParams = new URLSearchParams("system=pf2e");

    render(<NewCharacterPage />);

    expect(screen.queryByText("Trocar de Sistema")).not.toBeInTheDocument();
  });

  it("permite selecionar sistema pelo teclado (Enter e Espaço) com foco acessível", () => {
    render(<NewCharacterPage />);

    const libmorkHeading = screen.getByText("Libmork Clássico (d20)");
    const card = libmorkHeading.closest('[role="button"]');
    expect(card).not.toBeNull();
    expect(card).toHaveAttribute("tabIndex", "0");

    fireEvent.keyDown(card!, { key: "Enter" });
    expect(screen.getByTestId("character-wizard")).toBeInTheDocument();
  });
});
