// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ATTRIBUTE_FREE_POINTS } from "@/lib/utils/constants";
import { CharacterWizard } from "../CharacterWizard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/hooks/queries/useMetadataQueries", () => ({
  useRacesQuery: () => ({
    data: {
      data: [
        {
          id: "elf",
          name: "Elfo",
          description: "Viajante do deserto",
          speed: 30,
          size: "Médio",
          hitPointsBonus: 6,
          languages: ["Comum", "Élfico"],
          attributeBonuses: { destreza: 2 },
          traits: [{ name: "Visão no escuro", description: "Enxerga na penumbra." }],
          heritages: [],
          imageUrl: null,
        },
      ],
    },
    isLoading: false,
  }),
  useClassesQuery: () => ({ data: { data: [] }, isLoading: false }),
  useContentByTypeQuery: () => ({ data: { data: [] }, isLoading: false }),
}));

vi.mock("@/components/characters/CharacterAICreationOverlay", () => ({
  CharacterAICreationOverlay: () => null,
}));

function renderWizard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CharacterWizard />
    </QueryClientProvider>,
  );
}

describe("CharacterWizard — Adequação Mobile-First & Responsiva", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("posiciona o stepper sticky abaixo do PlayerHeader fixo e elimina scroll duplo", () => {
    const { container } = renderWizard();

    const heading = screen.getByRole("heading", { name: "Criar Personagem" });
    const stickyBar = heading.closest(".sticky");
    expect(stickyBar).not.toBeNull();
    expect(stickyBar?.className).toMatch(/top-\[calc\([^\]]+safe-area-inset-top/);
    expect(container.querySelector(".max-h-\\[calc\\(100vh-200px\\)\\]")).toBeNull();
  });

  it("abre a arte ampliada e só seleciona a raça na confirmação", () => {
    renderWizard();
    fireEvent.change(screen.getByPlaceholderText(/Gandalf/i), { target: { value: "Aldric" } });
    fireEvent.click(screen.getByRole("button", { name: "Raça" }));

    const card = screen.getByRole("button", { name: /Elfo/ });
    fireEvent.keyDown(card, { key: "Enter" });
    const dialog = screen.getByRole("dialog", { name: "Elfo" });
    expect(within(dialog).getByRole("img")).toHaveAttribute(
      "src",
      "/assets/ancestry-banners/elfo.webp",
    );
    expect(within(dialog).getByText("Visão no escuro")).toBeInTheDocument();
    expect(card).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(card).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(card);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(card).toHaveAttribute("aria-pressed", "true");
  });

  it("exibe botões táteis acessíveis (>= 40px) na distribuição de atributos", () => {
    renderWizard();

    // Preencher nome e avançar para Atributos (etapa 3)
    fireEvent.change(screen.getByPlaceholderText(/Gandalf/i), { target: { value: "Aldric" } });
    fireEvent.click(screen.getByRole("button", { name: "Atrib." }));

    const incBtn = screen.getByRole("button", { name: "Aumentar Força" });
    const decBtn = screen.getByRole("button", { name: "Diminuir Força" });
    expect(incBtn.className).toContain("h-10");
    expect(incBtn.className).toContain("w-10");
    expect(decBtn).toBeDisabled();

    fireEvent.click(incBtn);
    expect(decBtn).not.toBeDisabled();
    expect(
      screen.getByText(`${ATTRIBUTE_FREE_POINTS - 1} ponto(s) restante(s)`),
    ).toBeInTheDocument();
  });
});
