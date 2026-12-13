import { describe, expect, it } from "vitest";
import { createCharacterSchema, updateCharacterSchema } from "@/lib/validators/character";
import { PF2E_CLASSES } from "@/lib/content/pf2e-classes";
import { normalizeAttributeMap } from "../attributes";
import {
  buildAttributes,
  classTraining,
  initialRanks,
  pf2eStats,
  type Pf2eBuild,
} from "../pf2e-character";
import { advanceCombatTurn, createCombatSession } from "../combat";
import { applyResolvedDamage } from "../combat-actions";
import { recordPf2eAttack, pf2eAttackExpression } from "../pf2e-rules";

const pf2e: Pf2eBuild = {
  raceKey: "human",
  heritageName: "Humano Versátil",
  backgroundKey: "scholar",
  classKey: "fighter",
  ancestryBoosts: ["strength", "dexterity"],
  freeBoosts: ["strength", "dexterity", "constitution", "intelligence"],
};
const attributes = buildAttributes(pf2e);
const input = { name: "Valeros", pf2e, attributes };
describe("PF2e integrado", () => {
  it("valida os aumentos contra o catálogo e aplica PV e proficiências", () => {
    expect(createCharacterSchema.safeParse(input).success).toBe(true);
    expect(pf2eStats(normalizeAttributeMap(attributes), 1, pf2e).hitPointsMax).toBe(19);
    expect(initialRanks(pf2e)).toMatchObject({ Atletismo: "trained", Conhecimento: "trained" });
    expect(classTraining("fighter").saves.reflex).toBe("expert");
    for (const cls of PF2E_CLASSES) expect(classTraining(cls.key).skill).toBeTruthy();
  });
  it("rejeita atributos adulterados e escolhas inválidas", () => {
    expect(
      createCharacterSchema.safeParse({ ...input, attributes: { ...attributes, strength: 18 } })
        .success,
    ).toBe(false);
    for (const invalid of [
      { heritageName: "Outra" },
      { classKey: "inexistente" },
      { ancestryBoosts: ["strength", "strength"] },
      { freeBoosts: ["strength"] },
    ]) {
      expect(
        createCharacterSchema.safeParse({ ...input, pf2e: { ...pf2e, ...invalid } }).success,
      ).toBe(false);
    }
    expect(updateCharacterSchema.safeParse({ pf2eRanks: { Acrobacia: "master" } }).success).toBe(
      true,
    );
    expect(updateCharacterSchema.safeParse({ pf2eRanks: { Acrobacia: "invalid" } }).success).toBe(
      false,
    );
  });
  it("respeita a CA importada e reinicia a MAP no próximo turno", () => {
    const session = createCombatSession("camp", [
      {
        id: "npc",
        type: "npc",
        name: "Alvo",
        level: 1,
        initiative: 1,
        hpCurrent: 20,
        hpMax: 20,
        destreza: 10,
        vigor: 10,
        pf2eAc: 25,
      },
    ]);
    expect(
      applyResolvedDamage(session, "npc", 8, 21, "dodge", true, "pf2e", 15).result.degree,
    ).toBe("failure");
    const after = recordPf2eAttack(session);
    expect(pf2eAttackExpression("1d20+9", after.combatants[0].pf2eAttacks, true)).toBe("1d20+9-4");
    expect(advanceCombatTurn(after).combatants[0].pf2eAttacks).toBe(0);
  });
});
