import { describe, expect, it } from "vitest";
import { createFalloutCharacter, falloutCharacterSchema, projectFalloutSummary } from "../rules";
import { evaluateRollDice, evaluateCombatDieFace, getRadiationCondition } from "../rules/rules";

describe("Fallout 2d20 plugin", () => {
  it("creates a schema-valid Pip-Boy character and projects normalized resources", () => {
    const character = createFalloutCharacter("Sole Survivor");
    expect(falloutCharacterSchema.safeParse(character).success).toBe(true);
    expect(projectFalloutSummary(character).resources.map(({ id }) => id)).toEqual(["hp", "luck", "radiation"]);
  });

  it("resolves 2d20 successes, Tag criticals and complications deterministically", () => {
    const roll = evaluateRollDice([1, 4, 20], { attributeValue: 8, skillRank: 2, isTagSkill: true, difficulty: 2 });
    expect(roll.totalSuccesses).toBe(3);
    expect(roll.totalComplications).toBe(1);
    expect(roll.apGenerated).toBe(1);
  });

  it("maps combat-die faces and radiation thresholds", () => {
    expect(evaluateCombatDieFace(6)).toMatchObject({ damage: 1, effect: true });
    expect(getRadiationCondition(5, 20).stage).toBe("sickened");
  });
});
