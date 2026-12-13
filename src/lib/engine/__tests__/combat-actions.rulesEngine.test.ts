// =============================================================================
// Libmork — Testes: combat-actions respeitando o motor de regras da campanha
// =============================================================================

import { describe, it, expect } from "vitest";
import { createCombatSession } from "../combat";
import type { CombatSessionState } from "../combat";
import { spendSpell, applyResolvedDamage } from "../combat-actions";
import { pf2eSystem } from "../systems/pf2eSystem";

function makeSession(): CombatSessionState {
  return createCombatSession("camp-1", [
    {
      id: "att",
      name: "Atacante",
      type: "character",
      initiative: 20,
      hpCurrent: 30,
      hpMax: 30,
      manaCurrent: 10,
      manaMax: 10,
      vigor: 14,
      destreza: 14,
      level: 5,
    },
    {
      id: "tgt",
      name: "Alvo",
      type: "npc",
      initiative: 10,
      hpCurrent: 40,
      hpMax: 40,
      vigor: 14,
      destreza: 14,
      level: 5,
    },
  ]);
}

describe("spendSpell — custo de ações por motor de regras", () => {
  it("usa o custo de ações do PF2e quando rulesEngine = pf2e", () => {
    const session = makeSession();
    // PF2e: 2 ações por padrão (Libmork cobraria 1 para o 1º círculo)
    const result = spendSpell(session, "att", 1, 2, undefined, "pf2e");

    expect(result.success).toBe(true);
    const attacker = result.session.combatants.find((c) => c.id === "att");
    expect(attacker?.actionsRemaining).toBe(1);
    expect(attacker?.manaCurrent).toBe(8);
  });

  it("mantém o custo do Libmork quando o motor não é informado", () => {
    const session = makeSession();
    const result = spendSpell(session, "att", 1, 2);

    expect(result.success).toBe(true);
    const attacker = result.session.combatants.find((c) => c.id === "att");
    expect(attacker?.actionsRemaining).toBe(2);
  });

  it("rejeita override fora da faixa do PF2e usando o padrão de 2 ações", () => {
    const session = makeSession();
    // PF2e só aceita 1-3 ações; override 5 cai no padrão de 2 ações
    const result = spendSpell(session, "att", 1, 2, 5, "pf2e");

    expect(result.success).toBe(true);
    const attacker = result.session.combatants.find((c) => c.id === "att");
    expect(attacker?.actionsRemaining).toBe(1);
  });

  it("rejeita override inválido no Libmork (comportamento atual)", () => {
    const session = makeSession();
    const result = spendSpell(session, "att", 1, 2, 5);

    expect(result.success).toBe(false);
    expect(result.message).toContain("Ações insuficientes");
  });

  it("valida mana insuficiente usando o sistema do motor", () => {
    const session = makeSession();
    const result = spendSpell(session, "att", 1, 99, undefined, "pf2e");

    expect(result.success).toBe(false);
    expect(result.message).toContain("Mana insuficiente");
  });
});

describe("applyResolvedDamage — defesa, bloqueio e ataque por motor de regras", () => {
  it.each([
    [20, 18, "success", 10],
    [20, 20, "critical_success", 20],
    [19, 29, "critical_success", 20],
    [1, 19, "failure", 0],
    [1, 15, "critical_failure", 0],
  ] as const)("PF2e contra CA 19: d20 %i, total %i → %s", (die, total, degree, damage) => {
    const { session, result } = applyResolvedDamage(
      makeSession(),
      "tgt",
      10,
      total,
      "dodge",
      true,
      "pf2e",
      die,
    );
    expect(result).toMatchObject({ degree, damageTaken: damage });
    expect(session.combatants[1].hpCurrent).toBe(40 - damage);
  });

  it("usa a CA do PF2e (com nível) quando rulesEngine = pf2e", () => {
    const session = makeSession();
    // CA PF2e: 10 + 2 (Destreza 14) + 7 (Treinado nv 5) = 19 -> rolagem 15 erra
    const { result } = applyResolvedDamage(session, "tgt", 10, 15, "dodge", true, "pf2e");

    expect(result.hit).toBe(false);
    expect(result.damageTaken).toBe(0);
  });

  it("mantém a defesa do Libmork quando o motor não é informado", () => {
    const session = makeSession();
    // Defesa Libmork: 10 + 2 = 12 -> rolagem 15 acerta
    const { result } = applyResolvedDamage(session, "tgt", 10, 15, "dodge", true);

    expect(result.hit).toBe(true);
    expect(result.damageTaken).toBe(10);
  });

  it("usa a dureza do escudo do sistema no bloqueio", () => {
    const session = makeSession();
    const hardness = pf2eSystem.getBlockValue(14, 5); // max(5, 2 + 5) = 7
    const { result, session: next } = applyResolvedDamage(
      session,
      "tgt",
      12,
      20,
      "block",
      true,
      "pf2e",
    );

    expect(result.hit).toBe(true);
    expect(result.blocked).toBe(hardness);
    expect(result.damageTaken).toBe(12 - hardness);
    expect(next.combatants.find((c) => c.id === "tgt")?.hpCurrent).toBe(40 - (12 - hardness));
  });

  it("mantém o bloqueio do Libmork quando o motor não é informado", () => {
    const session = makeSession();
    // getBlockValue Libmork: floor(14 / 2) * 5 = 35 -> mitiga todo o dano
    const { result } = applyResolvedDamage(session, "tgt", 12, 20, "block", true);

    expect(result.blocked).toBe(12);
    expect(result.damageTaken).toBe(0);
  });

  it("funciona com alvo inexistente sem lançar erro", () => {
    const session = makeSession();
    expect(() =>
      applyResolvedDamage(session, "fantasma", 10, 20, "dodge", true, "pf2e"),
    ).not.toThrow();
  });
});
