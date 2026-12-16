import { describe, it, expect } from "vitest";
import { createDefaultExampleCharacter, exampleRulesAdapter } from "../rules/index";

describe("exampleRulesAdapter", () => {
  it("calcula atributos derivados e projeção summary corretamente", () => {
    const character = createDefaultExampleCharacter({
      name: "Kael",
      level: 4,
      attributes: { might: 14, agility: 16, mind: 12 },
      hp: { current: 8, max: 20 },
    });

    const derived = exampleRulesAdapter.computeDerived(character);
    expect(derived.defense).toBe(15);
    expect(derived.initiativeBonus).toBe(5);
    expect(derived.isBloodied).toBe(true);

    const summary = exampleRulesAdapter.projectSummary(character, derived);
    expect(summary.name).toBe("Kael");
    expect(summary.conditions).toHaveLength(1);
    expect(summary.resources[0]).toMatchObject({ id: "hp", current: 8, max: 20 });
  });

  it("resolve ações de dano, cura e gasto de energia", () => {
    const character = createDefaultExampleCharacter({
      hp: { current: 16, max: 16 },
      energy: { current: 2, max: 4 },
    });

    const damaged = exampleRulesAdapter.resolveAction("damage", { amount: 6 }, { data: character });
    expect(damaged.success).toBe(true);
    expect(damaged.data?.hp.current).toBe(10);

    const spent = exampleRulesAdapter.resolveAction(
      "spend_energy",
      { cost: 3 },
      { data: character },
    );
    expect(spent.success).toBe(false);
  });
});
