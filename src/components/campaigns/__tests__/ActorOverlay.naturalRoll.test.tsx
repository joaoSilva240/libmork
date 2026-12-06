import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ActorOverlay, type RosterActor, type NpcPinItem } from "../ActorOverlay";
import type { CombatSessionState } from "@/lib/engine/combat";

const { mockRequestDefenseReaction } = vi.hoisted(() => ({
  mockRequestDefenseReaction: vi.fn(),
}));

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    rollDice: vi.fn(),
    updateActorStatus: vi.fn(),
    updateCombatState: vi.fn(),
    requestDefenseReaction: mockRequestDefenseReaction,
    isConnected: true,
  }),
}));

const npcActor: RosterActor = {
  id: "npc-1",
  kind: "npc",
  name: "Goblin Chefe",
  imageUrl: null,
  level: 1,
  xp: 0,
  hitPoints: 12,
  hitPointsMax: 12,
  manaPoints: 0,
  manaPointsMax: 0,
  conditions: [],
};

function makePin(overrides: Partial<NpcPinItem> = {}): NpcPinItem {
  return {
    id: "pin-1",
    pinType: "attack",
    label: "Mordissa",
    rollExpression: null,
    attackExpression: "1d20+9",
    damageExpression: "3d6+5",
    damageType: "cortante",
    criticalRange: null,
    ...overrides,
  };
}

function mockNpcFetch(pins: NpcPinItem[]) {
  global.fetch = vi.fn().mockImplementation((url: string) => {
    if (String(url).includes("/api/npcs/")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: {
            attributes: { forca: 10, destreza: 12, vigor: 10, inteligencia: 8, empatia: 8 },
            pins,
            block: 0,
            level: 1,
            xpReward: 10,
            hitPoints: 20,
            hitPointsMax: 20,
            manaPoints: 0,
            manaPointsMax: 0,
          },
        }),
      });
    }
    return Promise.resolve({ ok: true, json: async () => ({ success: true, data: [] }) });
  }) as unknown as typeof fetch;
}

const combatState = {
  active: true,
  round: 1,
  currentTurnIndex: 0,
  combatants: [
    {
      id: "npc-1",
      type: "npc",
      npcId: "npc-1",
      name: "Goblin Chefe",
      initiative: 10,
      actionsRemaining: 3,
      maxActions: 3,
      hpCurrent: 12,
      hpMax: 12,
      vigor: 10,
      destreza: 12,
      level: 1,
    },
    {
      id: "char-2",
      type: "character",
      characterId: "char-2",
      name: "Valéria",
      initiative: 5,
      actionsRemaining: 3,
      maxActions: 3,
      hpCurrent: 30,
      hpMax: 30,
      vigor: 14,
      destreza: 14,
      level: 3,
    },
  ],
} as unknown as CombatSessionState;

describe("ActorOverlay — dado natural enviado na reação defensiva", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inclui o natural do d20 no pedido de reação do alvo jogador", async () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.999);
    mockNpcFetch([makePin()]);

    render(
      <ActorOverlay
        actor={npcActor}
        campaignId="camp-1"
        rulesEngine="pf2e"
        onClose={vi.fn()}
        onChanged={vi.fn()}
        combatState={combatState}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: /⚔️ Atacar/i }));
    fireEvent.click(await screen.findByText("Valéria"));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Alvo/i }));

    await waitFor(() => {
      expect(mockRequestDefenseReaction).toHaveBeenCalled();
    });

    expect(mockRequestDefenseReaction.mock.calls[0][0]).toEqual(
      expect.objectContaining({ naturalRoll: 20, attackRoll: 29 }),
    );
    randomSpy.mockRestore();
  });
});
