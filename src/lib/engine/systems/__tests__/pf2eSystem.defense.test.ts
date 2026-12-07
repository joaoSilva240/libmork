// =============================================================================
// Libmork — Testes: getDefenseValue com nível, armadura, item e escudo
// =============================================================================

import { describe, it, expect } from "vitest";
import { pf2eSystem } from "../pf2eSystem";
import { libmorkSystem } from "../libmorkSystem";

describe("Pf2eSystem.getDefenseValue — CA por nível, armadura, item e escudo", () => {
  it("mantém o padrão Treinado nível 1 quando nada é informado", () => {
    // 10 + 2 (Destreza 14) + 3 (Treinado nv 1)
    expect(pf2eSystem.getDefenseValue(14)).toBe(15);
  });

  it("usa o nível do personagem na proficiência de armadura", () => {
    // 10 + 2 + (5 + 2) = 19
    expect(pf2eSystem.getDefenseValue(14, 5)).toBe(19);
  });

  it("respeita a proficiência de armadura informada", () => {
    // Expert nv 5 = 5 + 4 = 9 -> 10 + 2 + 9 = 21
    expect(pf2eSystem.getDefenseValue(14, 5, { armorProficiency: "expert" })).toBe(21);
    // Untrained = 0 -> 10 + 2 = 12
    expect(pf2eSystem.getDefenseValue(14, 5, { armorProficiency: "untrained" })).toBe(12);
    // Master nv 5 = 5 + 6 = 11 -> 10 + 2 + 11 = 23
    expect(pf2eSystem.getDefenseValue(14, 5, { armorProficiency: "master" })).toBe(23);
  });

  it("soma bônus de item e respeita o limite de Destreza da armadura", () => {
    // Destreza 18 (+4) limitada a +1; Treinado nv 3 = 5; item +2 -> 10 + 1 + 5 + 2 = 18
    expect(
      pf2eSystem.getDefenseValue(18, 3, { armorProficiency: "trained", itemBonus: 2, maxDexBonus: 1 }),
    ).toBe(18);
  });

  it("soma o escudo quando levantado", () => {
    // 10 + 2 + 5 (Treinado nv 3) + 2 (escudo) = 19
    expect(pf2eSystem.getDefenseValue(14, 3, { shieldRaised: true, shieldBonus: 2 })).toBe(19);
    // Escudo não levantado não soma nada
    expect(pf2eSystem.getDefenseValue(14, 3, { shieldRaised: false, shieldBonus: 2 })).toBe(17);
  });

  it("ignora o limite de Destreza quando ele é nulo", () => {
    expect(pf2eSystem.getDefenseValue(18, 1, { maxDexBonus: null })).toBe(10 + 4 + 3);
  });
});

describe("LibmorkSystem.getDefenseValue — retrocompatibilidade", () => {
  it("ignora nível e opções recebidos", () => {
    expect(libmorkSystem.getDefenseValue(14)).toBe(12);
    expect(libmorkSystem.getDefenseValue(14, 10)).toBe(12);
    expect(
      libmorkSystem.getDefenseValue(14, 10, {
        armorProficiency: "legendary",
        itemBonus: 5,
        maxDexBonus: 0,
        shieldRaised: true,
        shieldBonus: 2,
      }),
    ).toBe(12);
  });
});
