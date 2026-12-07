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
      rollExpression: "1d20",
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
      id: "npc-1",
      npcId: "npc-1",
      name: "Goblin",
      type: "npc",
      initiative: 10,
      actionsRemaining: 3,
      maxActions: 3,
      hpCurrent: 20,
      hpMax: 20,
      vigor: 12,
      destreza: 16,
      level: 5,
      defenseReaction: "dodge",
    },
  ],
};

async function castSpellInCombat(props: {
  rulesEngine?: string | null;
  onCombatStateChange: (state: CombatSessionState) => void;
  onActionResult: (result: { title: string; formula: string; result: number; detail: string }) => void;
}) {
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
      onCombatStateChange={props.onCombatStateChange}
      onActionResult={props.onActionResult}
      rulesEngine={props.rulesEngine}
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

  fireEvent.click(screen.getByText("Goblin"));
  fireEvent.click(screen.getByRole("button", { name: /Confirmar Alvo/i }));
}

describe("CharacterContent — custo de ações de magia pelo sistema da campanha", () => {
  beforeEach(() => {
    localStorage.clear();
    mockRollDice.mockClear();
    mockRequestDefenseReaction.mockClear();
    mockUpdateActorStatus.mockClear();
    vi.restoreAllMocks();
    mockContentFetch();
  });

  it("usa o custo de ações do sistema PF2e (2 ações) quando a campanha é pf2e", async () => {
    renderWithQuery(
      <CharacterContent
        characterId="char-1"
        defaultType="items"
        allowedTypes={["items", "spells", "conditions"]}
        rulesEngine="pf2e"
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Custo: 2 ação(ões)")).toBeInTheDocument();
    });
  });

  it("mantém o custo do motor Libmork quando não há motor informado", async () => {
    renderWithQuery(
      <CharacterContent
        characterId="char-1"
        defaultType="items"
        allowedTypes={["items", "spells", "conditions"]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Custo: 1 ação(ões)")).toBeInTheDocument();
    });
  });

  it("gasta 2 ações ao conjurar em combate pf2e e resolve o dano pelo sistema", async () => {
    const onCombatStateChange = vi.fn();
    const onActionResult = vi.fn();

    await castSpellInCombat({ rulesEngine: "pf2e", onCombatStateChange, onActionResult });

    await waitFor(() => {
      expect(onCombatStateChange).toHaveBeenCalled();
    });

    const firstSession = onCombatStateChange.mock.calls[0][0] as CombatSessionState;
    expect(firstSession.combatants[0].actionsRemaining).toBe(1);

    await waitFor(() => {
      expect(onActionResult).toHaveBeenCalled();
    });
    expect(onActionResult.mock.calls[0][0].detail).toContain("CA");
  });

  it("gasta 1 ação ao conjurar em combate sem motor informado", async () => {
    const onCombatStateChange = vi.fn();
    const onActionResult = vi.fn();

    await castSpellInCombat({ onCombatStateChange, onActionResult });

    await waitFor(() => {
      expect(onCombatStateChange).toHaveBeenCalled();
    });

    const firstSession = onCombatStateChange.mock.calls[0][0] as CombatSessionState;
    expect(firstSession.combatants[0].actionsRemaining).toBe(2);
    expect(onActionResult.mock.calls[0][0].detail).not.toContain("CA");
  });
});
