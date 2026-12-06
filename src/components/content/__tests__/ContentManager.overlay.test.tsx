import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { ContentManager } from "@/components/content/ContentManager";

vi.mock("@/components/classes/LibraryClasses", () => ({
  LibraryClasses: () => <div data-testid="classes-view">Classes View</div>,
}));
vi.mock("@/components/classes/LibraryClassFeatures", () => ({
  LibraryClassFeatures: () => <div data-testid="class-features-view">Features View</div>,
}));
vi.mock("@/components/races/LibraryRaces", () => ({
  LibraryRaces: () => <div data-testid="races-view">Races View</div>,
}));
vi.mock("@/components/npcs/LibraryNpcs", () => ({
  LibraryNpcs: () => <div data-testid="npcs-view">NPCs View</div>,
}));
vi.mock("@/components/worlds/LibraryWorlds", () => ({
  LibraryWorlds: () => <div data-testid="worlds-view">Worlds View</div>,
}));
vi.mock("@/components/library/LibraryDocuments", () => ({
  LibraryDocuments: () => <div data-testid="documents-view">Docs View</div>,
}));

const MOCK_ITEMS: Record<string, unknown[]> = {
  skills: [
    {
      id: "skill-1",
      name: "Furtividade",
      keyAttribute: "destreza",
      rollExpression: "1d20 + destreza",
      description: "Permite mover-se em silêncio e permanecer oculto nas sombras.",
      campaignId: null,
    },
  ],
  conditions: [
    {
      id: "cond-1",
      name: "Atordoado",
      description: "Perde todas as ações até recuperar a consciência.",
      campaignId: null,
    },
  ],
  attacks: [
    {
      id: "atk-1",
      name: "Espada Longa",
      attackExpression: "1d20+7",
      damageExpression: "1d8+4",
      damageType: "cortante",
      criticalRange: 19,
      description: "Lâmina versátil de aço temperado.",
      campaignId: null,
    },
  ],
};

describe("ContentManager - Overlays de Detalhes e Edição", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockImplementation((url: string) => {
      const matched = Object.keys(MOCK_ITEMS).find((key) => url.includes(`/${key}`));
      return Promise.resolve({
        ok: true,
        json: async () => ({ data: matched ? MOCK_ITEMS[matched] : [] }),
      });
    }) as unknown as typeof fetch;
  });

  it("abre overlay de detalhes ao clicar no card de Perícia e fecha com Escape", async () => {
    render(<ContentManager basePath="/api/content" title="Biblioteca Mestre" />);

    const cardTitle = await screen.findByText("Furtividade");
    fireEvent.click(cardTitle);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Furtividade");
    expect(dialog).toHaveTextContent("Perícia");
    expect(dialog).toHaveTextContent("1d20 + destreza");
    expect(dialog).toHaveTextContent("Permite mover-se em silêncio");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("abre overlay de detalhes e overlay de edição (Editar Condição) na aba Condições sem inline edit", async () => {
    render(<ContentManager basePath="/api/content" title="Biblioteca Mestre" />);

    fireEvent.click(screen.getByRole("button", { name: "Condições" }));

    const cardTitle = await screen.findByText("Atordoado");
    fireEvent.click(cardTitle);

    const detailsDialog = await screen.findByRole("dialog");
    expect(detailsDialog).toHaveTextContent("Condição");
    expect(detailsDialog).toHaveTextContent("Perde todas as ações até recuperar a consciência.");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const editBtn = screen.getByRole("button", { name: "Editar Atordoado" });
    fireEvent.click(editBtn);

    const editDialog = await screen.findByRole("dialog");
    expect(editDialog).toHaveTextContent("Editar Condição");
    expect(editDialog).not.toHaveTextContent("Editar Condiçõe");
    expect(screen.getByDisplayValue("Atordoado")).toBeInTheDocument();
  });

  it("abre overlay de detalhes e overlay de edição na aba Ataques", async () => {
    render(<ContentManager basePath="/api/content" title="Biblioteca Mestre" />);

    fireEvent.click(screen.getByRole("button", { name: "Ataques" }));

    const cardTitle = await screen.findByText("Espada Longa");
    fireEvent.click(cardTitle);

    const detailsDialog = await screen.findByRole("dialog");
    expect(detailsDialog).toHaveTextContent("Ataque");
    expect(detailsDialog).toHaveTextContent("1d20+7");
    expect(detailsDialog).toHaveTextContent("1d8+4");
    expect(detailsDialog).toHaveTextContent("Lâmina versátil de aço temperado.");

    fireEvent.click(screen.getByRole("button", { name: "Fechar detalhes" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Editar Espada Longa" }));
    const editDialog = await screen.findByRole("dialog");
    expect(editDialog).toHaveTextContent("Editar Ataque");
  });
});
