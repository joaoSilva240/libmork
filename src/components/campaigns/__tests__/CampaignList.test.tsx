import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CampaignList } from "../CampaignList";

const mockCampaigns = [
  {
    id: "camp-dnd",
    name: "A Maldição de Strahd",
    description: "Horror gótico em Barovia",
    rulesEngine: "d20_mod",
    pvpEnabled: false,
    difficultyModifierShadowPoints: 2,
    coverImageUrl: null,
    worldMapUrl: "https://example.com/map.jpg",
  },
  {
    id: "camp-fallout",
    name: "Ermos de Boston",
    description: "Sobrevivência pós-nuclear",
    rulesEngine: "fallout_2d20",
    pvpEnabled: true,
    difficultyModifierShadowPoints: 0,
    coverImageUrl: null,
    worldMapUrl: null,
  },
  {
    id: "camp-missing",
    name: "Arquivo 09",
    description: "Investigação de desaparecimentos",
    rulesEngine: "missing_zero",
    pvpEnabled: false,
    difficultyModifierShadowPoints: 0,
    coverImageUrl: null,
    worldMapUrl: null,
  },
];

describe("CampaignList — Hub Central do Mestre (Fase 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: mockCampaigns }),
    }) as unknown as typeof fetch;
  });

  it("exibe faixa 'Retomar Mesa' quando libmork:last-campaign-id corresponde a uma campanha", async () => {
    localStorage.setItem("libmork:last-campaign-id", "camp-fallout");

    render(<CampaignList />);

    const banner = await screen.findByTestId("resume-campaign-banner");
    expect(banner).toHaveTextContent("Retomar Mesa");
    expect(banner).toHaveTextContent("Ermos de Boston");

    const cta = screen.getByRole("link", { name: /Abrir Escudo/i });
    expect(cta).toHaveAttribute("href", "/master/campaigns/camp-fallout");
  });

  it("filtra campanhas por busca textual e chips de sistema, com empty state e Limpar filtros", async () => {
    render(<CampaignList />);

    await waitFor(() => {
      expect(screen.getByText("A Maldição de Strahd")).toBeInTheDocument();
    });

    // Badge de mapa sem emoji (usa ícone SVG)
    const mapBadge = screen.getByText("Mapa");
    expect(mapBadge.parentElement?.querySelector("svg")).toBeInTheDocument();

    // Filtro por sistema Fallout 2d20
    const falloutChip = screen.getByRole("button", { name: /Fallout 2d20/i });
    fireEvent.click(falloutChip);
    expect(falloutChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Ermos de Boston")).toBeInTheDocument();
    expect(screen.queryByText("A Maldição de Strahd")).not.toBeInTheDocument();

    // Busca sem resultado → empty state com Limpar filtros
    const searchInput = screen.getByRole("textbox", { name: "Buscar campanhas" });
    fireEvent.change(searchInput, { target: { value: "inexistente" } });
    expect(screen.getByTestId("campaigns-empty-filter")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("A Maldição de Strahd")).toBeInTheDocument();
    expect(screen.getByText("Ermos de Boston")).toBeInTheDocument();
    expect(screen.getByText("Arquivo 09")).toBeInTheDocument();
  });
});
