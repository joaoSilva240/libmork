// =============================================================================
// Libmork — Testes: seleção de sistema de regras a partir do motor da campanha
// =============================================================================

import { describe, it, expect } from "vitest";
import { getGameSystemForRulesEngine } from "../registry";

describe("getGameSystemForRulesEngine", () => {
  it("seleciona o sistema PF2e em campanhas pf2e", () => {
    expect(getGameSystemForRulesEngine("pf2e").id).toBe("pf2e");
  });

  it("mantém o sistema Libmork nos motores d20", () => {
    expect(getGameSystemForRulesEngine("d20_mod").id).toBe("libmork");
    expect(getGameSystemForRulesEngine("dual_d20_sum").id).toBe("libmork");
  });

  it("cai no Libmork para motores sem sistema registrado no registry", () => {
    expect(getGameSystemForRulesEngine("missing_zero").id).toBe("libmork");
    expect(getGameSystemForRulesEngine("fallout_2d20").id).toBe("libmork");
  });

  it("cai no Libmork quando o motor é ausente ou desconhecido", () => {
    expect(getGameSystemForRulesEngine(undefined).id).toBe("libmork");
    expect(getGameSystemForRulesEngine(null).id).toBe("libmork");
    expect(getGameSystemForRulesEngine("motor_inexistente").id).toBe("libmork");
  });
});
