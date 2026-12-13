import { it, expect, vi } from "vitest";
import { fetchAndParsePf2eMonster } from "../pf2e-monsters";

it("preserva o bloco de criatura e o ataque ágil ao importar", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        name: "Goblin",
        system: {
          details: { level: { value: -1 } },
          attributes: { ac: { value: 17 }, hp: { max: 8 }, speed: { value: 25 } },
          perception: { mod: 5 },
          saves: { fortitude: { value: 3 }, reflex: { value: 7 }, will: { value: 0 } },
        },
        items: [
          {
            type: "melee",
            name: "Garra",
            system: {
              traits: { value: ["agile"] },
              bonus: { value: 6 },
              damageRolls: { a: { damage: "1d4+2" } },
            },
          },
        ],
      }),
    }),
  );
  try {
    const monster = await fetchAndParsePf2eMonster("packs/pf2e/pathfinder-bestiary/goblin.json");
    expect(monster?.pf2eStats).toEqual({
      level: -1,
      ac: 17,
      speed: 25,
      perception: 5,
      fortitude: 3,
      reflex: 7,
      will: 0,
      agileAttacks: ["Garra"],
    });
    expect(monster?.pins[0]).toMatchObject({
      attackExpression: "1d20+6",
      damageExpression: "1d4+2",
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
