import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { CharacterDetail } from "../CharacterDetail";

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "char-rules-engine-123" }),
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

const fallenCharacter = {
  id: "char-rules-engine-123",
  name: "Thorin",
  level: 2,
  race: "anão",
  className: "guerreiro",
  hitPointsCurrent: 0,
  hitPointsMax: 20,
  manaPointsCurrent: 2,
  manaPointsMax: 10,
  attributes: {
    forca: 14,
    destreza: 10,
    vigor: 14, // mod +2
    inteligencia: 10,
    empatia: 10,
  },
  campaignId: "camp-rules-engine-123",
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
    if (urlStr.includes("/api/characters/")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: fallenCharacter }),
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

describe("CharacterDetail — motor de regras da campanha nos modais de combate", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("usa a CD de salvaguarda de morte do Pathfinder 2e em campanha pf2e", async () => {
    mockFetchWithCampaignDetails({ rulesEngine: "pf2e" });

    renderWithQuery(<CharacterDetail />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /CD 10/ })).toBeInTheDocument();
    });
  });

  it("mantém a CD do Libmork quando a campanha não informa o motor", async () => {
    mockFetchWithCampaignDetails({});

    renderWithQuery(<CharacterDetail />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /CD 8/ })).toBeInTheDocument();
    });
  });
});
