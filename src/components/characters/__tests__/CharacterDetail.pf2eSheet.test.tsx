import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { CharacterDetail } from "../CharacterDetail";

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "char-pf2e-sheet" }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    isConnected: true,
    joinCampaign: vi.fn(),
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

const character = {
  id: "char-pf2e-sheet",
  name: "Valéria",
  level: 3,
  xp: 120,
  hitPointsCurrent: 30,
  hitPointsMax: 30,
  manaPointsCurrent: 2,
  manaPointsMax: 3,
  attributes: {
    forca: 16,
    destreza: 14,
    vigor: 14,
    inteligencia: 10,
    empatia: 12,
    sorte: 10,
  },
  campaignId: "camp-pf2e-sheet",
};

const weaponRows = [
  {
    junction: { id: "wj-1", quantity: 1 },
    content: { id: "w1", name: "Espada Longa", attackBonus: 7, damageRoll: "1d8+4", weight: 1 },
  },
];

const skillsData = {
  linked: [{ junction: { id: "sk-j1", trained: true }, content: { id: "sk-1", name: "Acrobacia" } }],
  available: [],
};

function mockFetchWithCampaignDetails(detailsData: Record<string, unknown>) {
  global.fetch = vi.fn((url: RequestInfo | URL) => {
    const urlStr = String(url);
    if (urlStr.includes("/details")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: detailsData }),
      } as Response);
    }
    if (urlStr.includes("/content/items")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: weaponRows }),
      } as Response);
    }
    if (urlStr.includes("/content/skills")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: skillsData }),
      } as Response);
    }
    if (urlStr.includes("/api/characters/")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: character }),
      } as Response);
    }
    if (urlStr.includes("/api/auth/me")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ user: { shadowPoints: 0 } }),
      } as Response);
    }
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({}),
    } as Response);
  });
}

describe("CharacterDetail — blocos da ficha Pathfinder 2e", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("exibe CA, percepção, salvaguardas, armas e perícias em campanha pf2e", async () => {
    mockFetchWithCampaignDetails({ rulesEngine: "pf2e" });

    renderWithQuery(<CharacterDetail />);

    await waitFor(() => {
      expect(screen.getByTestId("pf2e-defense")).toBeInTheDocument();
    });

    expect(screen.getByText("Classe de Armadura")).toBeInTheDocument();
    expect(screen.getByText("Fortitude")).toBeInTheDocument();
    expect(screen.getByText("Reflexos")).toBeInTheDocument();
    expect(screen.getByText("Vontade")).toBeInTheDocument();

    // Armas com os três ataques (MAP)
    await waitFor(() => {
      expect(screen.getByText("Espada Longa")).toBeInTheDocument();
    });
    expect(screen.getByTestId("pf2e-weapon-0-attack-0")).toHaveTextContent("+7");
    expect(screen.getByTestId("pf2e-weapon-0-attack-1")).toHaveTextContent("+2");
    expect(screen.getByTestId("pf2e-weapon-0-attack-2")).toHaveTextContent("-3");

    // Perícias com badge TEML
    fireEvent.click(screen.getByRole("button", { name: "Perícias" }));
    await waitFor(() => {
      expect(screen.getByTestId("pf2e-skills")).toBeInTheDocument();
    });
    expect(screen.getAllByTestId("pf2e-proficiency-badge")[0]).toHaveAttribute(
      "data-rank",
      "trained",
    );
  });

  it("não exibe nenhum bloco PF2e quando a campanha usa outro motor", async () => {
    mockFetchWithCampaignDetails({ rulesEngine: "d20_mod" });

    renderWithQuery(<CharacterDetail />);

    await waitFor(() => {
      expect(screen.getByText("Valéria")).toBeInTheDocument();
    });

    expect(screen.queryByTestId("pf2e-defense")).not.toBeInTheDocument();
    expect(screen.queryByText("Espada Longa")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Perícias" }));
    await waitFor(() => {
      expect(screen.getByTestId("character-content")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("pf2e-skills")).not.toBeInTheDocument();
  });
});
