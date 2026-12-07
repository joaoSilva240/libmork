import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MasterRoster } from "../MasterRoster";
import type { CombatSessionState } from "@/lib/engine";

const socketMocks = vi.hoisted(() => ({
  combatCallback: null as null | ((state: CombatSessionState | null) => void),
  updateCombatState: vi.fn(),
  updateActorStatus: vi.fn(),
}));

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: null,
    isConnected: true,
    presenceList: [],
    joinCampaign: vi.fn(),
    subscribeActorStatus: vi.fn(() => vi.fn()),
    subscribeDiceRoll: vi.fn(() => vi.fn()),
    subscribeCombatState: vi.fn((cb: (state: CombatSessionState | null) => void) => {
      socketMocks.combatCallback = cb;
      return vi.fn();
    }),
    updateCombatState: socketMocks.updateCombatState,
    updateActorStatus: socketMocks.updateActorStatus,
  }),
}));

vi.mock("@/components/campaigns/InfiniteCanvas", () => ({
  InfiniteCanvas: () => <div data-testid="infinite-canvas" />,
}));

vi.mock("@/components/campaigns/MapEditor", () => ({
  MapEditor: () => <div data-testid="map-editor" />,
}));

describe("MasterRoster — Combate Contextual, Guarda Anti-Erro e HP Rápido (Fase 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    socketMocks.combatCallback = null;

    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/roster/characters/char-1") && init?.method === "PATCH") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              hitPointsCurrent: 15,
              hitPointsMax: 20,
              manaPointsCurrent: 8,
              manaPointsMax: 10,
            },
          }),
        });
      }
      if (url.includes("/npcs/npc-1/session") && init?.method === "PATCH") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              hitPoints: 11,
              hitPointsMax: 12,
              manaPoints: 0,
              manaPointsMax: 0,
            },
          }),
        });
      }
      if (url.includes("/api/campaigns/c1/roster")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              players: [
                {
                  id: "char-1",
                  name: "Valeria",
                  imageUrl: null,
                  level: 4,
                  xp: 400,
                  hitPointsCurrent: 20,
                  hitPointsMax: 20,
                  manaPointsCurrent: 8,
                  manaPointsMax: 10,
                  conditions: [],
                },
              ],
              npcs: [
                {
                  id: "npc-1",
                  name: "Goblin Batedor",
                  worldId: "w1",
                  imageUrl: null,
                  level: 1,
                  xp: 50,
                  hitPoints: 10,
                  hitPointsMax: 12,
                  manaPoints: 0,
                  manaPointsMax: 0,
                  npcType: "enemy",
                },
              ],
            },
          }),
        });
      }
      if (url.includes("/worlds") && !url.includes("/encounters")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: [{ id: "w1", name: "Floresta Rubra" }],
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      });
    }) as unknown as typeof fetch;
  });

  const activeCombat: CombatSessionState = {
    id: "combat-1",
    campaignId: "c1",
    active: true,
    round: 3,
    currentTurnIndex: 0,
    pendingReaction: null,
    logs: [],
    combatants: [
      {
        id: "char-1",
        name: "Valeria",
        type: "character",
        initiative: 18,
        actionsRemaining: 2,
        hpCurrent: 20,
        hpMax: 20,
      } as any,
    ],
  };

  it("exibe o banner explícito do turno atual (nome, rodada e ações) e exige 2 cliques para encerrar", async () => {
    render(<MasterRoster campaignId="c1" selectedWorldId="w1" />);

    await waitFor(() => {
      expect(screen.getByText("Valeria")).toBeInTheDocument();
    });

    act(() => {
      socketMocks.combatCallback?.(activeCombat);
    });

    const turnBanner = await screen.findByTestId("active-turn-banner");
    expect(turnBanner).toHaveTextContent("Turno: Valeria");
    expect(turnBanner).toHaveTextContent("Rodada 3");
    expect(turnBanner).toHaveTextContent("2/3 ações");

    // 1º clique em Encerrar: apenas abre confirmação inline
    fireEvent.click(screen.getByTestId("end-combat-btn"));
    expect(screen.getByTestId("confirm-end-combat-btn")).toHaveTextContent("Confirmar?");
    expect(socketMocks.updateCombatState).not.toHaveBeenCalled();

    // Cancelar volta para o botão Encerrar
    fireEvent.click(screen.getByTestId("cancel-end-combat-btn"));
    expect(screen.getByTestId("end-combat-btn")).toBeInTheDocument();
    expect(socketMocks.updateCombatState).not.toHaveBeenCalled();

    // 2 cliques (Encerrar -> Confirmar?) encerra de fato o combate
    fireEvent.click(screen.getByTestId("end-combat-btn"));
    fireEvent.click(screen.getByTestId("confirm-end-combat-btn"));

    await waitFor(() => {
      expect(socketMocks.updateCombatState).toHaveBeenCalledWith(
        expect.objectContaining({ active: false }),
      );
    });
  });

  it("ajusta HP inline de personagem e NPC via PATCH nos endpoints corretos", async () => {
    render(<MasterRoster campaignId="c1" selectedWorldId="w1" />);

    await waitFor(() => {
      expect(screen.getByTestId("quick-hp-char-1--5")).toBeInTheDocument();
      expect(screen.getByTestId("quick-hp-npc-1-1")).toBeInTheDocument();
    });

    // Personagem: -5 HP
    fireEvent.click(screen.getByTestId("quick-hp-char-1--5"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/campaigns/c1/roster/characters/char-1",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ hpDelta: -5 }),
        }),
      );
      expect(socketMocks.updateActorStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          campaignId: "c1",
          actorId: "char-1",
          currentHp: 15,
        }),
      );
    });

    // NPC: +1 HP
    fireEvent.click(screen.getByTestId("quick-hp-npc-1-1"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/campaigns/c1/npcs/npc-1/session",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ hpDelta: 1 }),
        }),
      );
      expect(socketMocks.updateActorStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          campaignId: "c1",
          actorId: "npc-1",
          currentHp: 11,
        }),
      );
    });
  });
});
