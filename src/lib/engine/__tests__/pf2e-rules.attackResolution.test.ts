// =============================================================================
// Libmork — Testes: Resolução de Ataque PF2e (grau por dado natural + dureza do escudo)
// =============================================================================

import { describe, it, expect } from "vitest";
import { resolvePf2eAttack } from "../pf2e-rules";

const baseAttack = {
  rawDamage: 10,
  reaction: "dodge" as const,
  attackRoll: 20,
  defenseValue: 25,
  vigor: 10,
  level: 1,
  isPhysical: true,
};

describe("resolvePf2eAttack — grau de sucesso com dado natural (naturalRoll)", () => {
  it("natural 20 eleva Falha para Sucesso e o ataque acerta", () => {
    // total 20 vs CA 25 seria falha; o natural 20 sobe um degrau
    const res = resolvePf2eAttack({ ...baseAttack, naturalRoll: 20 });
    expect(res.hit).toBe(true);
    expect(res.damageTaken).toBe(10);
  });

  it("natural 20 eleva Sucesso para Sucesso Crítico e dobra o dano", () => {
    // total 20 vs CA 15 seria sucesso simples; o natural 20 vira crítico
    const res = resolvePf2eAttack({
      ...baseAttack,
      attackRoll: 20,
      defenseValue: 15,
      naturalRoll: 20,
    });
    expect(res.hit).toBe(true);
    expect(res.damageTaken).toBe(20);
    expect(res.details).toContain("ACERTO CRÍTICO");
  });

  it("natural 1 rebaixa Sucesso para Falha e o ataque erra", () => {
    // total 16 vs CA 15 seria sucesso; o natural 1 desce um degrau
    const res = resolvePf2eAttack({
      ...baseAttack,
      attackRoll: 16,
      defenseValue: 15,
      naturalRoll: 1,
    });
    expect(res.hit).toBe(false);
    expect(res.damageTaken).toBe(0);
  });

  it("natural 1 rebaixa Sucesso Crítico para Sucesso e não dobra o dano", () => {
    // total 26 vs CA 15 seria crítico; o natural 1 desce para sucesso simples
    const res = resolvePf2eAttack({
      ...baseAttack,
      attackRoll: 26,
      defenseValue: 15,
      naturalRoll: 1,
    });
    expect(res.hit).toBe(true);
    expect(res.damageTaken).toBe(10);
    expect(res.details).not.toContain("ACERTO CRÍTICO");
  });

  it("natural 1 rebaixa Falha para Falha Crítica", () => {
    const res = resolvePf2eAttack({
      ...baseAttack,
      attackRoll: 12,
      defenseValue: 15,
      naturalRoll: 1,
    });
    expect(res.hit).toBe(false);
    expect(res.details).toContain("Falha Crítica");
  });

  it("sem naturalRoll mantém o grau calculado apenas pelo total", () => {
    const miss = resolvePf2eAttack({ ...baseAttack });
    expect(miss.hit).toBe(false);

    const critical = resolvePf2eAttack({ ...baseAttack, attackRoll: 26, defenseValue: 15 });
    expect(critical.hit).toBe(true);
    expect(critical.damageTaken).toBe(20);
  });

  it("ignora naturalRoll fora do intervalo do d20 sem quebrar o cálculo", () => {
    const res = resolvePf2eAttack({ ...baseAttack, naturalRoll: 11 });
    expect(res.hit).toBe(false);
  });
});

describe("resolvePf2eAttack — mitigação de escudo (shieldHardness)", () => {
  const blockAttack = {
    rawDamage: 12,
    reaction: "block" as const,
    attackRoll: 18,
    defenseValue: 15,
    vigor: 14,
    level: 2,
    isPhysical: true,
  };

  it("usa a dureza informada na mitigação", () => {
    const res = resolvePf2eAttack({ ...blockAttack, shieldHardness: 6 });
    expect(res.hit).toBe(true);
    expect(res.blocked).toBe(6);
    expect(res.damageTaken).toBe(6);
  });

  it("não mitiga nada quando a dureza não é informada (sem fórmula inventada)", () => {
    const res = resolvePf2eAttack({ ...blockAttack });
    expect(res.hit).toBe(true);
    expect(res.blocked).toBe(0);
    expect(res.damageTaken).toBe(12);
  });

  it("nunca mitiga mais do que o dano sofrido", () => {
    const res = resolvePf2eAttack({ ...blockAttack, shieldHardness: 50 });
    expect(res.blocked).toBe(12);
    expect(res.damageTaken).toBe(0);
  });

  it("aplica a dureza sobre o dano já dobrado no acerto crítico", () => {
    const res = resolvePf2eAttack({
      ...blockAttack,
      attackRoll: 26, // CA 15 + 10 -> crítico
      shieldHardness: 7,
    });
    expect(res.blocked).toBe(7);
    expect(res.damageTaken).toBe(24 - 7);
  });

  it("dureza zero não altera o dano", () => {
    const res = resolvePf2eAttack({ ...blockAttack, shieldHardness: 0 });
    expect(res.blocked).toBe(0);
    expect(res.damageTaken).toBe(12);
  });
});
