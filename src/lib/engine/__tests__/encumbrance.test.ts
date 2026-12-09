import { describe, expect, it } from "vitest";
import {
  ENCUMBRANCE_BASE_LIMIT,
  ENCUMBRANCE_MAX_BASE,
  LIGHT_BULK_VALUE,
  calculateCharacterEncumbrance,
  formatBulkValue,
  formatItemBulkLabel,
  formatTotalBulk,
  getItemIgnoredBulk,
  parseItemBulk,
} from "@/lib/engine/encumbrance";

describe("Motor de Bulk/Peso e Sobrecarga (encumbrance.ts)", () => {
  it("exporta constantes parametrizadas padrão PF2e", () => {
    expect(ENCUMBRANCE_BASE_LIMIT).toBe(5);
    expect(ENCUMBRANCE_MAX_BASE).toBe(10);
    expect(LIGHT_BULK_VALUE).toBe(0.1);
  });

  describe("parseItemBulk", () => {
    it("lê sourceData.system.bulk.value nos formatos reais do banco PF2e (0, 0.1, 1, 2, 50)", () => {
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: 0 } } } })).toBe(0);
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: 0.1 } } } })).toBe(0.1);
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: 1 } } } })).toBe(1);
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: 2 } } } })).toBe(2);
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: 50 } } } })).toBe(50);
    });

    it("converte strings L, l, '-', '—', '' e números com vírgula ou ponto", () => {
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: "L" } } } })).toBe(0.1);
      expect(parseItemBulk({ sourceData: { system: { bulk: "l" } } })).toBe(0.1);
      expect(parseItemBulk({ sourceData: { system: { bulk: "-" } } })).toBe(0);
      expect(parseItemBulk({ sourceData: { system: { bulk: "—" } } })).toBe(0);
      expect(parseItemBulk({ sourceData: { system: { bulk: "" } } })).toBe(0);
      expect(parseItemBulk({ sourceData: { bulk: "1,5" } })).toBe(1.5);
      expect(parseItemBulk({ bulk: "2.5" })).toBe(2.5);
    });

    it("respeita ordem de precedência e usa sourceData.weight / content.weight como fallback", () => {
      // sourceData.system.bulk.value prevalece sobre weight legado
      expect(
        parseItemBulk({
          weight: 9,
          sourceData: { weight: 8, system: { bulk: { value: 2 } } },
        }),
      ).toBe(2);

      // fallback para sourceData.weight e content.weight em itens customizados
      expect(parseItemBulk({ sourceData: { weight: 3.5 } })).toBe(3.5);
      expect(parseItemBulk({ weight: 4 })).toBe(4);
      expect(parseItemBulk({ weight: "1,5" })).toBe(1.5);
    });

    it("retorna 0 para valores nulos, indefinidos, negativos ou inválidos", () => {
      expect(parseItemBulk(null)).toBe(0);
      expect(parseItemBulk(undefined)).toBe(0);
      expect(parseItemBulk({})).toBe(0);
      expect(parseItemBulk({ sourceData: { system: { bulk: { value: -2 } } } })).toBe(0);
      expect(parseItemBulk({ bulk: "invalido" })).toBe(0);
    });
  });

  describe("getItemIgnoredBulk", () => {
    it("extrai bulk.ignored de mochilas/containers PF2e e retorna 0 quando ausente", () => {
      expect(
        getItemIgnoredBulk({ sourceData: { system: { bulk: { value: 0.1, ignored: 2 } } } }),
      ).toBe(2);
      expect(getItemIgnoredBulk({ sourceData: { system: { bulk: { value: 1 } } } })).toBe(0);
      expect(getItemIgnoredBulk(null)).toBe(0);
    });
  });

  describe("formatadores PT-BR", () => {
    it("formata corretamente valores unitários, rótulos de item e totais", () => {
      expect(formatBulkValue(0)).toBe("0");
      expect(formatBulkValue(0.1)).toBe("L (0,1)");
      expect(formatBulkValue(1.5)).toBe("1,5");
      expect(formatBulkValue(2)).toBe("2");

      expect(formatItemBulkLabel(0)).toBe("Negligível");
      expect(formatItemBulkLabel(0.1)).toBe("L (0,1)");
      expect(formatItemBulkLabel(1)).toBe("1 Bulk");
      expect(formatItemBulkLabel(2.5)).toBe("2,5 Bulk");

      expect(formatTotalBulk(0)).toBe("0");
      expect(formatTotalBulk(0.3)).toBe("0,3");
      expect(formatTotalBulk(4.5)).toBe("4,5");
      expect(formatTotalBulk(6)).toBe("6");
    });
  });

  describe("calculateCharacterEncumbrance", () => {
    it("calcula limites confortável (5 + mod FOR) e máximo (10 + mod FOR) corretamente", () => {
      expect(calculateCharacterEncumbrance([], 8)).toMatchObject({
        forcaModifier: -1,
        encumberedLimit: 4,
        maxLimit: 9,
        status: "normal",
      });
      expect(calculateCharacterEncumbrance([], 10)).toMatchObject({
        forcaModifier: 0,
        encumberedLimit: 5,
        maxLimit: 10,
      });
      expect(calculateCharacterEncumbrance([], 14)).toMatchObject({
        forcaModifier: 2,
        encumberedLimit: 7,
        maxLimit: 12,
      });
      expect(calculateCharacterEncumbrance([], 18)).toMatchObject({
        forcaModifier: 4,
        encumberedLimit: 9,
        maxLimit: 14,
      });
    });

    it("acumula itens Leves (0.1) multiplicados por quantidade sem erro de ponto flutuante", () => {
      const result10 = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 10 },
            content: { sourceData: { system: { bulk: { value: 0.1 } } } },
          },
        ],
        10,
      );
      expect(result10.rawBulk).toBe(1);
      expect(result10.effectiveBulk).toBe(1);

      const result3 = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 0.1 } } } },
          },
          {
            junction: { quantity: 2 },
            content: { sourceData: { system: { bulk: { value: 0.1 } } } },
          },
        ],
        10,
      );
      expect(result3.rawBulk).toBe(0.3);
      expect(result3.effectiveBulk).toBe(0.3);
    });

    it("aplica redução de mochila (ignored) apenas sobre itens não-container sem negativar", () => {
      const backpackOnly = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 0.1, ignored: 2 } } } },
          },
        ],
        10,
      );
      expect(backpackOnly.rawBulk).toBe(0.1);
      expect(backpackOnly.ignoredBulk).toBe(0);
      expect(backpackOnly.effectiveBulk).toBe(0.1);

      const backpackWithGear = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 0.1, ignored: 2 } } } },
          },
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 1 } } } },
          },
          {
            junction: { quantity: 5 },
            content: { sourceData: { system: { bulk: { value: 0.1 } } } },
          },
        ],
        10,
      );
      // 0.1 (mochila) + 1 (espada) + 0.5 (5x ração) = 1.6 bruto; ignora 1.5 dos demais itens -> 0.1 efetivo
      expect(backpackWithGear.rawBulk).toBe(1.6);
      expect(backpackWithGear.ignoredBulk).toBe(1.5);
      expect(backpackWithGear.effectiveBulk).toBe(0.1);

      const backpackCapped = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 0.1, ignored: 2 } } } },
          },
          {
            junction: { quantity: 4 },
            content: { sourceData: { system: { bulk: { value: 1 } } } },
          },
        ],
        10,
      );
      expect(backpackCapped.rawBulk).toBe(4.1);
      expect(backpackCapped.ignoredBulk).toBe(2);
      expect(backpackCapped.effectiveBulk).toBe(2.1);
    });

    it("transiciona corretamente entre normal, encumbered e overloaded", () => {
      // FOR 10 => encumberedLimit = 5, maxLimit = 10
      const normal = calculateCharacterEncumbrance(
        [{ junction: { quantity: 5 }, content: { sourceData: { system: { bulk: { value: 1 } } } } }],
        10,
      );
      expect(normal.status).toBe("normal");
      expect(normal.percentOfEncumbered).toBe(100);
      expect(normal.percentOfMax).toBe(50);

      const encumbered = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 6 } } } },
          },
        ],
        10,
      );
      expect(encumbered.status).toBe("encumbered");
      expect(encumbered.percentOfMax).toBe(60);

      const overloaded = calculateCharacterEncumbrance(
        [
          {
            junction: { quantity: 1 },
            content: { sourceData: { system: { bulk: { value: 11 } } } },
          },
        ],
        10,
      );
      expect(overloaded.status).toBe("overloaded");
      expect(overloaded.percentOfMax).toBe(100);
    });
  });
});
