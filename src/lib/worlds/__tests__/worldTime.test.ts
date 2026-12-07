import { describe, it, expect } from "vitest";
import {
  TIME_OF_DAY_META,
  TRUST_MAX,
  TRUST_MIN,
  WORLD_TIME_PERIODS,
  clampTrustLevel,
  computeEstablishmentPrice,
  defaultOpenPeriodsForType,
  getTrustMeta,
  nextTimeOfDay,
  resolveEstablishmentOpenState,
  sanitizeManualOverride,
  sanitizeOpenPeriods,
  sanitizeTimeOfDay,
} from "../worldTime";

describe("worldTime — motor puro de tempo, horários e preços", () => {
  it("expõe metadados ordenados para Manhã, Tarde e Noite", () => {
    expect(WORLD_TIME_PERIODS).toEqual(["morning", "afternoon", "night"]);
    expect(TIME_OF_DAY_META.morning).toEqual({
      value: "morning",
      label: "Manhã",
      shortLabel: "M",
      index: 0,
    });
    expect(TIME_OF_DAY_META.afternoon.index).toBe(1);
    expect(TIME_OF_DAY_META.night.index).toBe(2);
  });

  it("avança o ciclo Manhã → Tarde → Noite → Manhã (+1 dia)", () => {
    expect(nextTimeOfDay("morning")).toEqual({ next: "afternoon", dayDelta: 0 });
    expect(nextTimeOfDay("afternoon")).toEqual({ next: "night", dayDelta: 0 });
    expect(nextTimeOfDay("night")).toEqual({ next: "morning", dayDelta: 1 });
  });

  it("sanitiza timeOfDay, openPeriods e manualOverride com fallbacks seguros", () => {
    expect(sanitizeTimeOfDay("night")).toBe("night");
    expect(sanitizeTimeOfDay("midnight")).toBe("morning");
    expect(sanitizeTimeOfDay(null)).toBe("morning");

    expect(sanitizeOpenPeriods(null)).toBeNull();
    expect(sanitizeOpenPeriods(undefined)).toBeNull();
    expect(sanitizeOpenPeriods("morning")).toBeNull();
    expect(sanitizeOpenPeriods([])).toEqual([]);
    expect(sanitizeOpenPeriods(["night", "morning", "night", "invalid"])).toEqual([
      "morning",
      "night",
    ]);

    expect(sanitizeManualOverride("force_open")).toBe("force_open");
    expect(sanitizeManualOverride("force_closed")).toBe("force_closed");
    expect(sanitizeManualOverride("weird")).toBe("auto");
  });

  it("sugere horários padrão coerentes por tipo de estabelecimento", () => {
    expect(defaultOpenPeriodsForType("Taverna")).toEqual(["afternoon", "night"]);
    expect(defaultOpenPeriodsForType("black_market")).toEqual(["afternoon", "night"]);
    expect(defaultOpenPeriodsForType("Mercado Negro")).toEqual(["afternoon", "night"]);
    expect(defaultOpenPeriodsForType("Estalagem")).toEqual(["morning", "afternoon", "night"]);
    expect(defaultOpenPeriodsForType("Templo")).toEqual(["morning", "afternoon", "night"]);
    expect(defaultOpenPeriodsForType("Ferreiro")).toEqual(["morning", "afternoon"]);
    expect(defaultOpenPeriodsForType(null)).toEqual(["morning", "afternoon"]);
  });

  it("resolve estado aberto/fechado respeitando prioridade: override > openPeriods > isOpen", () => {
    // Override sempre vence o horário
    expect(
      resolveEstablishmentOpenState(
        { isOpen: false, openPeriods: ["morning"], manualOverride: "force_open" },
        "night",
      ),
    ).toBe(true);
    expect(
      resolveEstablishmentOpenState(
        { isOpen: true, openPeriods: ["morning", "afternoon"], manualOverride: "force_closed" },
        "morning",
      ),
    ).toBe(false);

    // Horário cravado em modo auto
    expect(
      resolveEstablishmentOpenState(
        { isOpen: false, openPeriods: ["afternoon", "night"], manualOverride: "auto" },
        "night",
      ),
    ).toBe(true);
    expect(
      resolveEstablishmentOpenState(
        { isOpen: true, openPeriods: ["afternoon", "night"], manualOverride: "auto" },
        "morning",
      ),
    ).toBe(false);

    // Legado sem openPeriods preserva isOpen
    expect(
      resolveEstablishmentOpenState(
        { isOpen: true, openPeriods: null, manualOverride: "auto" },
        "night",
      ),
    ).toBe(true);
    expect(
      resolveEstablishmentOpenState(
        { isOpen: false, openPeriods: [], manualOverride: "auto" },
        "morning",
      ),
    ).toBe(false);
  });

  it("aplica clamp e classifica tiers de confiança (-5 a +5)", () => {
    expect(TRUST_MIN).toBe(-5);
    expect(TRUST_MAX).toBe(5);
    expect(clampTrustLevel(99)).toBe(5);
    expect(clampTrustLevel(-99)).toBe(-5);
    expect(clampTrustLevel(Number.NaN)).toBe(0);

    expect(getTrustMeta(-5)).toEqual({
      clamped: -5,
      percentDelta: 50,
      label: "Hostil",
      tone: "hostile",
    });
    expect(getTrustMeta(-2)).toEqual({
      clamped: -2,
      percentDelta: 20,
      label: "Desconfiado",
      tone: "distrustful",
    });
    expect(getTrustMeta(0)).toEqual({
      clamped: 0,
      percentDelta: 0,
      label: "Neutro",
      tone: "neutral",
    });
    expect(getTrustMeta(2)).toEqual({
      clamped: 2,
      percentDelta: -20,
      label: "Confiável",
      tone: "trusted",
    });
    expect(getTrustMeta(4)).toEqual({
      clamped: 4,
      percentDelta: -40,
      label: "Aliado",
      tone: "allied",
    });
  });

  it("calcula preço final com desconto/ágio, mínimo de 1 ouro para itens pagos e 0 para grátis", () => {
    expect(computeEstablishmentPrice(0, 5)).toBe(0);
    expect(computeEstablishmentPrice(-10, -5)).toBe(0);
    expect(computeEstablishmentPrice(100, 0)).toBe(100);
    expect(computeEstablishmentPrice(100, 3)).toBe(70); // -30%
    expect(computeEstablishmentPrice(100, 5)).toBe(50); // -50%
    expect(computeEstablishmentPrice(100, -3)).toBe(130); // +30%
    expect(computeEstablishmentPrice(100, -5)).toBe(150); // +50%
    expect(computeEstablishmentPrice(1, 5)).toBe(1); // piso de 1 ouro
  });
});
