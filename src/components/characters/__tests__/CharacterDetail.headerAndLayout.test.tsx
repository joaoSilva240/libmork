// @vitest-environment jsdom
import React from "react";
import { render, screen, waitFor, fireEvent, act, within } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CharacterDetail } from "../CharacterDetail";

function renderWithQuery(ui: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "char-header-1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

type SocketHandler = (...args: unknown[]) => void;
const socketListeners = new Map<string, Set<SocketHandler>>();
const mockSocketEmit = vi.fn();
const mockJoinCampaign = vi.fn();

const mockSocket = {
  emit: mockSocketEmit,
  on: vi.fn((event: string, handler: SocketHandler) => {
    if (!socketListeners.has(event)) socketListeners.set(event, new Set());
    socketListeners.get(event)!.add(handler);
  }),
  off: vi.fn((event: string, handler: SocketHandler) => {
    socketListeners.get(event)?.delete(handler);
  }),
};

function dispatchSocketEvent(event: string, payload: unknown) {
  const handlers = socketListeners.get(event);
  if (!handlers) return;
  for (const h of handlers) {
    h(payload);
  }
}

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: mockSocket,
    isConnected: true,
    joinCampaign: mockJoinCampaign,
    subscribeInitiativeRequest: vi.fn(() => vi.fn()),
    subscribeDefenseRequest: vi.fn(() => vi.fn()),
    subscribeCombatState: vi.fn(() => vi.fn()),
    subscribeActorStatus: vi.fn(() => vi.fn()),
    subscribeDuelInvite: vi.fn(() => vi.fn()),
    subscribeDuelResponse: vi.fn(() => vi.fn()),
    subscribeDuelState: vi.fn(() => vi.fn()),
    subscribeDuelFinish: vi.fn(() => vi.fn()),
    rollDice: vi.fn(),
    updateActorStatus: vi.fn(),
    respondDefenseReaction: vi.fn(),
    updateCombatState: vi.fn(),
    updateDuelState: vi.fn(),
    setCampaignDice3DSettings: vi.fn(),
  }),
  DICE_ROLL_LOADING_DELAY: 10,
}));

vi.mock("@/components/characters/CharacterContent", () => ({
  CharacterContent: () => <div data-testid="character-content">Character Content</div>,
}));

vi.mock("@/components/characters/ShareLink", () => ({
  ShareLink: () => <div>ShareLink</div>,
}));

vi.mock("@/components/characters/ImageUpload", () => ({
  ImageUpload: () => <div>ImageUpload</div>,
}));

vi.mock("@/components/characters/NfcManager", () => ({
  NfcManager: () => <div>NfcManager</div>,
}));

const multiCampaignCharacter = {
  id: "char-header-1",
  name: "Lyra Ventobravo",
  level: 4,
  hitPointsCurrent: 22,
  hitPointsMax: 30,
  manaPointsCurrent: 8,
  manaPointsMax: 12,
  xp: 40,
  block: 2,
  attributes: {
    forca: 10,
    destreza: 14,
    vigor: 12,
    inteligencia: 14,
    empatia: 12,
    sorte: 10,
  },
  campaignId: "camp-a",
  campaignContexts: [
    {
      campaignId: "camp-a",
      campaignName: "Crônicas do Norte",
      approvalStatus: "approved",
      worlds: [
        {
          id: "world-a1",
          name: "Valfenda Gélida",
          coverUrl: "https://cdn.example.com/valfenda.jpg",
        },
      ],
    },
    {
      campaignId: "camp-b",
      campaignName: "Império das Cinzas",
      approvalStatus: "approved",
      worlds: [
        {
          id: "world-b1",
          name: "Cidadela Rubra",
          coverUrl: "https://cdn.example.com/cidadela.jpg",
        },
      ],
    },
  ],
};

describe("CharacterDetail — Cabeçalho Reativo ao Mundo, Configurações Overlay e Hero Card Retrátil", () => {
  beforeEach(() => {
    localStorage.clear();
    socketListeners.clear();
    vi.clearAllMocks();

    global.fetch = vi.fn((url: RequestInfo | URL) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/characters/char-header-1/skill-tree")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, data: { tree: null } }),
        } as Response);
      }
      if (urlStr.includes("/api/characters/char-header-1")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, data: multiCampaignCharacter }),
        } as Response);
      }
      if (urlStr.includes("/api/auth/me")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ user: { shadowPoints: 2 } }),
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: {} }),
      } as Response);
    });
  });

  it("exibe nome e capa do mundo ativo no cabeçalho e prioriza campanha com mestre online em tempo real", async () => {
    renderWithQuery(<CharacterDetail />);

    // Inicialmente exibe o primeiro mundo da campanha padrão (camp-a -> Valfenda Gélida)
    expect(await screen.findByTestId("character-header-title")).toHaveTextContent(
      "Valfenda Gélida",
    );
    const initialCover = screen.getByTestId("character-header-world-cover") as HTMLImageElement;
    expect(initialCover).toHaveAttribute("src", "https://cdn.example.com/valfenda.jpg");

    // Emitiu campaign:watch-contexts com ambas as campanhas
    expect(mockSocketEmit).toHaveBeenCalledWith("campaign:watch-contexts", {
      campaignIds: ["camp-a", "camp-b"],
    });

    // Mestre da campanha B (camp-b) está online -> prioriza camp-b automaticamente
    act(() => {
      dispatchSocketEvent("campaign:contexts-state", {
        states: [
          { campaignId: "camp-a", masterOnline: false, activeWorld: null },
          {
            campaignId: "camp-b",
            masterOnline: true,
            activeWorld: {
              id: "world-b1",
              name: "Cidadela Rubra",
              coverUrl: "https://cdn.example.com/cidadela.jpg",
            },
          },
        ],
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("character-header-title")).toHaveTextContent("Cidadela Rubra");
      expect(screen.getByTestId("character-header-world-cover")).toHaveAttribute(
        "src",
        "https://cdn.example.com/cidadela.jpg",
      );
      expect(mockJoinCampaign).toHaveBeenCalledWith(
        expect.objectContaining({ campaignId: "camp-b" }),
      );
    });

    // Mestre troca o mundo ativo em tempo real -> cabeçalho atualiza nome e capa
    act(() => {
      dispatchSocketEvent("campaign:world-selected", {
        campaignId: "camp-b",
        world: {
          id: "world-b2",
          name: "Mar de Cinzas",
          coverUrl: "https://cdn.example.com/mar-cinzas.jpg",
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("character-header-title")).toHaveTextContent("Mar de Cinzas");
      expect(screen.getByTestId("character-header-world-cover")).toHaveAttribute(
        "src",
        "https://cdn.example.com/mar-cinzas.jpg",
      );
    });
  });

  it("move Configurações para overlay na extrema direita do cabeçalho e remove aba do BottomNav", async () => {
    renderWithQuery(<CharacterDetail />);

    await screen.findByText("Lyra Ventobravo");

    // BottomNav possui apenas Status, Perícias e Inventário (sem aba Configurações)
    const nav = screen.getByRole("navigation");
    expect(within(nav).getByRole("button", { name: /status/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /perícias/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /inventário/i })).toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /configurações/i })).not.toBeInTheDocument();

    // Cabeçalho unificado inclui sininho de Notificações e Menu do jogador
    const header = screen.getByTestId("character-sheet-header");
    expect(within(header).getByRole("button", { name: "Notificações" })).toBeInTheDocument();
    const menuBtn = within(header).getByRole("button", { name: "Menu do jogador" });
    fireEvent.click(menuBtn);
    expect(screen.getByRole("link", { name: "Meus Personagens" })).toHaveAttribute(
      "href",
      "/player?tab=characters",
    );
    fireEvent.keyDown(window, { key: "Escape" });

    // Botão de Configurações no cabeçalho abre o overlay
    expect(screen.queryByTestId("character-settings-overlay")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("character-header-settings-btn"));

    const overlay = screen.getByTestId("character-settings-overlay");
    expect(overlay).toBeInTheDocument();
    expect(overlay).toHaveTextContent("Gerenciamento da Ficha");
    expect(overlay).toHaveTextContent("Duelo P2P");
    expect(overlay).toHaveTextContent("Gastar Sombra (2)");
    expect(overlay).toHaveTextContent("Avatar");
    expect(overlay).toHaveTextContent("Compartilhar");
    expect(overlay).toHaveTextContent("NFC");
    expect(overlay).toHaveTextContent("Excluir Personagem");

    // Fecha via botão X
    fireEvent.click(screen.getByTestId("character-settings-close-btn"));
    expect(screen.queryByTestId("character-settings-overlay")).not.toBeInTheDocument();

    // Reabre e fecha via Escape
    fireEvent.click(screen.getByTestId("character-header-settings-btn"));
    expect(screen.getByTestId("character-settings-overlay")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("character-settings-overlay")).not.toBeInTheDocument();
  });

  it("permite ocultar 100% o Hero Card de resumo e reabri-lo pelo botão do cabeçalho", async () => {
    renderWithQuery(<CharacterDetail />);

    await screen.findByTestId("character-status-summary");

    const toggleBtn = screen.getByTestId("toggle-status-card-btn");
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    // Recolhe 100% o Hero Card
    fireEvent.click(toggleBtn);
    expect(screen.queryByTestId("character-status-summary")).not.toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("libmork_status_card_collapsed_char-header-1")).toBe("true");

    // Expande novamente
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId("character-status-summary")).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(localStorage.getItem("libmork_status_card_collapsed_char-header-1")).toBe("false");
  });
});
