import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ActorOverlay, type RosterActor, type NpcPinItem } from "../ActorOverlay";
import type { CombatSessionState } from "@/lib/engine/combat";

const mockRollDice = vi.fn();
const mockUpdateCombatState = vi.fn();

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    rollDice: mockRollDice,
    updateActorStatus: vi.fn(),
    updateCombatState: mockUpdateCombatState,
    requestDefenseReaction: vi.fn(),
    isConnected: true,
  }),
}));

const spendSpellSpy = vi.fn();
const applyResolvedDamageSpy = vi.fn();

vi.mock("@/lib/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/engine")>();
  return {
    ...actual,
    spendSpell: (...args: unknown[]) => {
      spendSpellSpy(...args);
      return actual.spendSpell(...(args as Parameters<typeof actual.spendSpell>));
    },
    applyResolvedDamage: (...args: unknown[]) => {
      applyResolvedDamageSpy(...args);
      return actual.applyResolvedDamage(...(args as Parameters<typeof actual.applyResolvedDamage>));
    },
  };
});

const npcActor: RosterActor = {
  id: "npc-1",
  kind: "npc",
  name: "Goblin Chefe",
  imageUrl: null,
  level: 1,
  xp: 0,
  hitPoints: 12,
  hitPointsMax: 12,
  manaPoints: 5,
  manaPointsMax: 5,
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
            manaPoints: 5,
            manaPointsMax: 5,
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
      manaCurrent: 5,
      manaMax: 5,
      vigor: 10,
      destreza: 12,
      level: 1,
    },
    {
      id: "npc-2",
      type: "npc",
      npcId: "npc-2",
      name: "Lobo",
      initiative: 5,
      actionsRemaining: 3,
      maxActions: 3,
      hpCurrent: 10,
      hpMax: 10,
      vigor: 10,
      destreza: 10,
      level: 1,
    },
  ],
} as unknown as CombatSessionState;

async function attackTarget(rulesEngine: string | undefined, pin: NpcPinItem) {
  mockNpcFetch([pin]);
  render(
    <ActorOverlay
      actor={npcActor}
      campaignId="camp-1"
      rulesEngine={rulesEngine}
      onClose={vi.fn()}
      onChanged={vi.fn()}
      combatState={combatState}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: /Atacar/i }));
  fireEvent.click(await screen.findByText("Lobo"));
  fireEvent.click(screen.getByRole("button", { name: /Confirmar Alvo/i }));

  await waitFor(() => {
    expect(applyResolvedDamageSpy).toHaveBeenCalled();
  });
}

describe("ActorOverlay — regras de combate pelo sistema da campanha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("repassa o rulesEngine da campanha para applyResolvedDamage", async () => {
    await attackTarget("pf2e", makePin());

    expect(applyResolvedDamageSpy.mock.calls[0][6]).toBe("pf2e");
  });

  it("PF2e envia dano simples ao motor e publica o crítico contra a CA do NPC", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
    try {
      await attackTarget("pf2e", makePin({ attackExpression: "1d20", damageExpression: "1d6+2" }));
      expect(applyResolvedDamageSpy.mock.calls[0][7]).toBe(20);
      expect(applyResolvedDamageSpy.mock.calls[0][2]).toBe(8);
      await waitFor(() =>
        expect(mockRollDice).toHaveBeenCalledWith(
          expect.objectContaining({
            degree: "critical_success",
            diceDetail: expect.stringContaining("Dano dobrado: 16"),
          }),
        ),
      );
    } finally {
      random.mockRestore();
    }
  });

  it("repassa undefined quando a campanha não tem rulesEngine disponível", async () => {
    await attackTarget(undefined, makePin());

    expect(applyResolvedDamageSpy.mock.calls[0][6]).toBeUndefined();
  });

  it("repassa o rulesEngine da campanha para spendSpell", async () => {
    await attackTarget("pf2e", makePin({ pinType: "spell", circle: 1, manaCost: 1 }));

    expect(spendSpellSpy).toHaveBeenCalled();
    expect(spendSpellSpy.mock.calls[0][5]).toBe("pf2e");
  });

  it("repassa undefined para spendSpell quando a campanha não tem rulesEngine", async () => {
    await attackTarget(undefined, makePin({ pinType: "spell", circle: 1, manaCost: 1 }));

    expect(spendSpellSpy).toHaveBeenCalled();
    expect(spendSpellSpy.mock.calls[0][5]).toBeUndefined();
  });
});
