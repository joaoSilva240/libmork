import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ActorOverlay, type RosterActor } from "../ActorOverlay";

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    rollDice: vi.fn(),
    updateActorStatus: vi.fn(),
    updateCombatState: vi.fn(),
    requestDefenseReaction: vi.fn(),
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

function mockNpcFetch() {
  global.fetch = vi.fn().mockImplementation((url: string) => {
    if (String(url).includes("/api/npcs/")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: {
            // Destreza 12: Libmork = 10 + 1 = 11 | PF2e = 10 + 1 + (1 + 2) = 14
            attributes: { forca: 10, destreza: 12, vigor: 10, inteligencia: 8, empatia: 8 },
            pins: [],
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

/** Lê o valor exibido no card "Defesa Estática (Esquiva)". */
async function renderAndReadDefense(rulesEngine?: string): Promise<string> {
  render(
    <ActorOverlay
      actor={npcActor}
      campaignId="camp-1"
      rulesEngine={rulesEngine}
      onClose={vi.fn()}
      onChanged={vi.fn()}
    />,
  );

  const label = await screen.findByText("Defesa Estática (Esquiva)");
  const card = label.parentElement as HTMLElement;
  return card.lastElementChild?.textContent ?? "";
}

function mockNpcFetchWithAttributes(attributes: Record<string, number>, level: number) {
  global.fetch = vi.fn().mockImplementation((url: string) => {
    if (String(url).includes("/api/npcs/")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: {
            attributes,
            pins: [],
            block: 0,
            level,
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

async function renderAndReadCard(
  labelText: string,
  actor: RosterActor,
  rulesEngine?: string,
): Promise<string> {
  render(
    <ActorOverlay
      actor={actor}
      campaignId="camp-1"
      rulesEngine={rulesEngine}
      onClose={vi.fn()}
      onChanged={vi.fn()}
    />,
  );

  const label = await screen.findByText(labelText);
  const card = label.parentElement as HTMLElement;
  return card.lastElementChild?.textContent ?? "";
}

describe("ActorOverlay — defesa pelo sistema da campanha (rulesEngine)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNpcFetch();
  });

  it("usa a CA do Pathfinder 2e quando a campanha é pf2e", async () => {
    expect(await renderAndReadDefense("pf2e")).toBe("14");
  });

  it("mantém a defesa do Libmork quando a campanha não tem rulesEngine disponível", async () => {
    expect(await renderAndReadDefense(undefined)).toBe("11");
  });

  it("mantém a defesa do Libmork para motores sem sistema próprio (d20_mod)", async () => {
    expect(await renderAndReadDefense("d20_mod")).toBe("11");
  });

  it("mantém a defesa do Libmork para fallout_2d20", async () => {
    expect(await renderAndReadDefense("fallout_2d20")).toBe("11");
  });
});

describe("ActorOverlay — nível do NPC nas derivações do sistema", () => {
  const level3Actor: RosterActor = { ...npcActor, level: 3 };

  beforeEach(() => {
    vi.clearAllMocks();
    // Destreza 12 (mod +1) e Vigor 14 (mod +2), NPC de nível 3
    mockNpcFetchWithAttributes(
      { forca: 10, destreza: 12, vigor: 14, inteligencia: 8, empatia: 8 },
      3,
    );
  });

  it("considera o nível do NPC na CA do Pathfinder 2e", async () => {
    // PF2e: 10 + 1 (Destreza) + (3 + 2) (Treinado no nível 3) = 16
    expect(await renderAndReadCard("Defesa Estática (Esquiva)", level3Actor, "pf2e")).toBe("16");
  });

  it("usa o bloqueio do Pathfinder 2e na mitigação do escudo", async () => {
    // PF2e: max(5, mod Vigor 2 + nível 3) = 5
    expect(await renderAndReadCard("Mitigação Bloqueio", level3Actor, "pf2e")).toBe("5");
  });

  it("mantém o bloqueio do Libmork quando a campanha não tem rulesEngine", async () => {
    // Libmork: floor(14 / 2) * 3 = 21
    expect(await renderAndReadCard("Mitigação Bloqueio", level3Actor, undefined)).toBe("21");
  });
});
