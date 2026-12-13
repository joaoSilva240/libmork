import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { CharacterContent } from "../CharacterContent";
import type { CombatSessionState } from "@/lib/engine";

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const { mockRollDice, mockRequestDefenseReaction, mockUpdateActorStatus } = vi.hoisted(() => ({
  mockRollDice: vi.fn(),
  mockRequestDefenseReaction: vi.fn(),
  mockUpdateActorStatus: vi.fn(),
}));

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    isConnected: true,
    rollDice: mockRollDice,
    requestDefenseReaction: mockRequestDefenseReaction,
    updateActorStatus: mockUpdateActorStatus,
    subscribeCharacterInventoryChange: () => () => {},
    notifyCharacterInventoryChange: vi.fn(),
  }),
  DICE_ROLL_LOADING_DELAY: 10,
}));

const spells = [
  {
    junction: { id: "spell-j1" },
    content: {
      id: "sp-1",
      name: "Bola de Fogo",
      circle: 1,
      manaCost: 2,
      damage: "2d6",
      rollExpression: "1d20+7",
    },
  },
];

function mockContentFetch() {
  globalThis.fetch = vi.fn().mockImplementation((url: string) => {
    if (url.includes("/content/spells")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: { linked: spells, available: [] } }),
      });
    }
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ data: { linked: [], available: [] } }),
    });
  });
}

const combatState: CombatSessionState = {
  id: "combat-1",
  campaignId: "camp-1",
  active: true,
  round: 1,
  currentTurnIndex: 0,
  pendingReaction: null,
  logs: [],
  combatants: [
    {
      id: "char-1",
      characterId: "char-1",
      name: "Valéria",
      type: "character",
      initiative: 20,
      actionsRemaining: 3,
      maxActions: 3,
      hpCurrent: 30,
      hpMax: 30,
      manaCurrent: 10,
      manaMax: 10,
      vigor: 14,
      destreza: 14,
      level: 3,
    },
    {
      id: "char-2",
      characterId: "char-2",
      name: "Outro Herói",
      type: "character",
      initiative: 10,
      actionsRemaining: 3,
      maxActions: 3,
      hpCurrent: 25,
      hpMax: 25,
      manaCurrent: 5,
      manaMax: 5,
      vigor: 12,
      destreza: 16,
      level: 2,
    },
  ],
};

describe("CharacterContent — dado natural enviado na reação defensiva", () => {
  beforeEach(() => {
    localStorage.clear();
    mockRollDice.mockClear();
    mockRequestDefenseReaction.mockClear();
    mockUpdateActorStatus.mockClear();
    vi.restoreAllMocks();
    mockContentFetch();
  });

  it("usa a segunda ação de ataque com MAP ágil e aguarda a confirmação do alvo", async () => {
    const changed = vi.fn();
    const state = {
      ...combatState,
      combatants: [{ ...combatState.combatants[0], pf2eAttacks: 1 }, combatState.combatants[1]],
    };
    renderWithQuery(
      <CharacterContent
        characterId="char-1"
        campaignId="camp-1"
        rulesEngine="pf2e"
        combatState={state}
        combatants={state.combatants}
        onCombatStateChange={changed}
        pf2eWeapons={{
          level: 3,
          attributes: { forca: 14 },
          rows: [
            {
              junction: { id: "w1" },
              content: { name: "Adaga", attackBonus: 7, traits: ["agile"], damageRoll: "1d4" },
            },
          ],
        }}
      />,
    );
    expect(screen.getByTestId("pf2e-weapon-0-attack-0")).toBeDisabled();
    fireEvent.click(screen.getByTestId("pf2e-weapon-0-attack-1"));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText("Outro Herói"));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Alvo/i }));
    const request = mockRequestDefenseReaction.mock.calls[0][0];
    expect(request.attackRoll).toBe(request.naturalRoll + 3);
    expect(changed.mock.calls[0][0].combatants[0]).toMatchObject({
      actionsRemaining: 2,
      pf2eAttacks: 2,
    });
  });

  it("inclui o natural do d20 no pedido de reação do alvo jogador", async () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.999);

    renderWithQuery(
      <CharacterContent
        characterId="char-1"
        campaignId="camp-1"
        defaultType="items"
        allowedTypes={["items", "spells", "conditions"]}
        combatState={combatState}
        combatants={combatState.combatants}
        characterManaCurrent={10}
        characterManaMax={10}
        characterHpCurrent={30}
        characterHpMax={30}
        characterLevel={3}
        rulesEngine="pf2e"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Bola de Fogo")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Bola de Fogo").closest(".snap-start")!);

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "⚔️ Em combate" }));

    await waitFor(() => {
      expect(screen.getByText("Selecione o Alvo")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Outro Herói"));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Alvo/i }));

    await waitFor(() => {
      expect(mockRequestDefenseReaction).toHaveBeenCalled();
    });

    expect(mockRequestDefenseReaction.mock.calls[0][0]).toEqual(
      expect.objectContaining({ naturalRoll: 20, attackRoll: 27, rawDamage: 12 }),
    );
    expect(mockRollDice).not.toHaveBeenCalled();
    randomSpy.mockRestore();
  });
});
