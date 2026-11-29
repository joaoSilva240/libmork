import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { FalloutDiceRollerModal } from "../FalloutDiceRollerModal";
import { createInitialFalloutCharacter } from "@/lib/systems/fallout/rules";
import * as rules from "@/lib/systems/fallout/rules";
import type { CombatSessionState } from "@/lib/engine/combat";

const mockRollDice = vi.fn();
const mockEmitFalloutDiceRoll = vi.fn();
const mockUpdateCombatState = vi.fn();
const mockUpdateActorStatus = vi.fn();
const mockSubscribeCombatState = vi.fn(() => () => {});

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    rollDice: mockRollDice,
    emitFalloutDiceRoll: mockEmitFalloutDiceRoll,
    subscribeCombatState: mockSubscribeCombatState,
    updateCombatState: mockUpdateCombatState,
    updateActorStatus: mockUpdateActorStatus,
  }),
}));

vi.mock("@/lib/dice3d", () => ({
  showDice3D: vi.fn(),
}));

describe("FalloutDiceRollerModal — DC, Alvo e Munição", () => {
  function buildCharacter() {
    const char = createInitialFalloutCharacter(
      {
        name: "Vault Dweller",
        origin: "vault_dweller",
        level: 1,
        xp: 0,
        attributes: { str: 6, per: 7, end: 6, cha: 5, int: 6, agi: 8, luc: 6 },
        tagSkills: ["small_guns"],
        perks: [],
        caps: 50,
      },
      "user-1",
      "char-1",
    );
    char.campaignId = "camp-1";
    char.items = [
      {
        id: "w-1",
        name: "10mm Pistol",
        type: "weapon",
        damageDiceRating: 4,
        damageType: "physical",
        damageEffects: [],
        qualities: [],
        ammoType: "10mm",
        ammoPerShot: 1,
        fireRate: 2,
        range: "close",
        weight: 4,
        costCaps: 50,
        equipped: true,
        skill: "small_guns",
        stashed: false,
        installedMods: [],
        installedModsData: {},
      },
      {
        id: "a-1",
        name: "Munição 10mm",
        type: "ammo",
        quantity: 12,
        weight: 0.1,
        costCaps: 2,
        shotsCurrent: 12,
        shotsMax: 12,
        stashed: false,
      },
    ];
    return char;
  }

  const combatState: CombatSessionState = {
    id: "combat-1",
    campaignId: "camp-1",
    active: true,
    round: 1,
    currentTurnIndex: 0,
    combatants: [
      {
        id: "char-1",
        name: "Vault Dweller",
        type: "character",
        characterId: "char-1",
        initiative: 14,
        actionsRemaining: 3,
        maxActions: 3,
        hpCurrent: 20,
        hpMax: 20,
        vigor: 6,
        destreza: 8,
        level: 1,
      },
      {
        id: "npc-1",
        name: "Raider",
        type: "npc",
        npcId: "npc-1",
        initiative: 10,
        actionsRemaining: 3,
        maxActions: 3,
        hpCurrent: 12,
        hpMax: 12,
        vigor: 5,
        destreza: 5,
        level: 1,
      },
    ],
    pendingReaction: null,
    logs: [],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockRollDice.mockClear();
    mockEmitFalloutDiceRoll.mockClear();
    mockUpdateCombatState.mockClear();
    mockUpdateActorStatus.mockClear();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) as any;
  });

  it("abre na aba DC com arma, DC, municao e custo pre-preenchidos quando initialMode=combatDice", () => {
    const char = buildCharacter();
    render(
      <FalloutDiceRollerModal
        isOpen
        onClose={vi.fn()}
        character={char}
        campaignId="camp-1"
        initialMode="combatDice"
        initialWeapon={char.items[0] as any}
        combatState={combatState}
      />,
    );

    expect(screen.getByLabelText("Arma / Ataque")).toHaveValue("w-1");
    expect(screen.getByLabelText("Quantidade de Dados (DC)")).toHaveValue(4);
    expect(screen.getByLabelText("Munição")).toHaveValue("a-1");
    expect(screen.getByLabelText("Custo de Munição")).toHaveValue(1);
  });

  it("rolar DC deduz municao e deduz vida do alvo NPC selecionado", () => {
    vi.spyOn(rules, "rollCombatDice").mockReturnValue({
      diceCount: 4,
      dice: [
        { dieValue: 2, damage: 2, effect: false },
        { dieValue: 5, damage: 1, effect: true },
        { dieValue: 3, damage: 0, effect: false },
        { dieValue: 1, damage: 1, effect: false },
      ],
      totalDamage: 4,
      totalEffects: 1,
    });

    const char = buildCharacter();
    const onConsumeAmmo = vi.fn();

    render(
      <FalloutDiceRollerModal
        isOpen
        onClose={vi.fn()}
        character={char}
        campaignId="camp-1"
        initialMode="combatDice"
        initialWeapon={char.items[0] as any}
        onConsumeAmmo={onConsumeAmmo}
        combatState={combatState}
      />,
    );

    fireEvent.change(screen.getByLabelText("Alvo"), { target: { value: "npc-1" } });
    fireEvent.click(screen.getByRole("button", { name: /Rolar 4 Dados de Combate/i }));

    expect(onConsumeAmmo).toHaveBeenCalledWith("a-1", 1);
    expect(mockUpdateCombatState).toHaveBeenCalledWith(
      expect.objectContaining({
        combatants: expect.arrayContaining([
          expect.objectContaining({ id: "npc-1", hpCurrent: 8 }),
        ]),
      }),
    );
    expect(mockUpdateActorStatus).toHaveBeenCalledWith({
      campaignId: "camp-1",
      actorId: "npc-1",
      currentHp: 8,
      maxHp: 12,
    });
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/campaigns/camp-1/actors/npc-1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ hitPointsCurrent: 8, reason: "combate" }),
      }),
    );
    expect(screen.getByTestId("fallout-combat-result")).toHaveTextContent("Raider: -4 HP (12 → 8/12)");
    expect(screen.getByTestId("fallout-combat-result")).toHaveTextContent("Munição consumida: -1 (Munição 10mm)");
  });
});
