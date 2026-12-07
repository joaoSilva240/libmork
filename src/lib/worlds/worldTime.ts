// =============================================================================
// Libmork — Motor Puro de Tempo do Mundo, Horários e Preços por Confiança
// =============================================================================

export const WORLD_TIME_PERIODS = ["morning", "afternoon", "night"] as const;
export type WorldTimeOfDay = (typeof WORLD_TIME_PERIODS)[number];

export const ESTABLISHMENT_OVERRIDES = ["auto", "force_open", "force_closed"] as const;
export type EstablishmentOverride = (typeof ESTABLISHMENT_OVERRIDES)[number];

export interface TimeOfDayMeta {
  value: WorldTimeOfDay;
  label: string;
  shortLabel: string;
  index: number;
}

export const TIME_OF_DAY_META: Record<WorldTimeOfDay, TimeOfDayMeta> = {
  morning: { value: "morning", label: "Manhã", shortLabel: "M", index: 0 },
  afternoon: { value: "afternoon", label: "Tarde", shortLabel: "T", index: 1 },
  night: { value: "night", label: "Noite", shortLabel: "N", index: 2 },
};

export function sanitizeTimeOfDay(value: unknown): WorldTimeOfDay {
  if (typeof value === "string" && (WORLD_TIME_PERIODS as readonly string[]).includes(value)) {
    return value as WorldTimeOfDay;
  }
  return "morning";
}

export function sanitizeOpenPeriods(value: unknown): WorldTimeOfDay[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return null;

  const validSet = new Set<WorldTimeOfDay>();
  for (const item of value) {
    if (typeof item === "string" && (WORLD_TIME_PERIODS as readonly string[]).includes(item)) {
      validSet.add(item as WorldTimeOfDay);
    }
  }

  return WORLD_TIME_PERIODS.filter((period) => validSet.has(period));
}

export function sanitizeManualOverride(value: unknown): EstablishmentOverride {
  if (
    typeof value === "string" &&
    (ESTABLISHMENT_OVERRIDES as readonly string[]).includes(value)
  ) {
    return value as EstablishmentOverride;
  }
  return "auto";
}

export function nextTimeOfDay(current: WorldTimeOfDay): {
  next: WorldTimeOfDay;
  dayDelta: 0 | 1;
} {
  if (current === "morning") return { next: "afternoon", dayDelta: 0 };
  if (current === "afternoon") return { next: "night", dayDelta: 0 };
  return { next: "morning", dayDelta: 1 };
}

export function defaultOpenPeriodsForType(type?: string | null): WorldTimeOfDay[] {
  const normalized = (type ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (
    normalized.includes("tavern") ||
    normalized.includes("bar") ||
    normalized.includes("mercado negro") ||
    normalized.includes("black_market") ||
    normalized.includes("black market")
  ) {
    return ["afternoon", "night"];
  }

  if (
    normalized.includes("estalagem") ||
    normalized.includes("pousada") ||
    normalized.includes("inn") ||
    normalized.includes("templo") ||
    normalized.includes("temple") ||
    normalized.includes("hospital")
  ) {
    return ["morning", "afternoon", "night"];
  }

  return ["morning", "afternoon"];
}

export function resolveEstablishmentOpenState(
  est: {
    isOpen?: boolean;
    openPeriods?: WorldTimeOfDay[] | null;
    manualOverride?: EstablishmentOverride | null;
  },
  timeOfDay: WorldTimeOfDay,
): boolean {
  const override = sanitizeManualOverride(est.manualOverride);
  if (override === "force_open") return true;
  if (override === "force_closed") return false;

  if (Array.isArray(est.openPeriods) && est.openPeriods.length > 0) {
    return est.openPeriods.includes(timeOfDay);
  }

  return Boolean(est.isOpen);
}

export const TRUST_MIN = -5;
export const TRUST_MAX = 5;

export function clampTrustLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  const rounded = Math.round(level);
  const clamped = Math.max(TRUST_MIN, Math.min(TRUST_MAX, rounded));
  return clamped === 0 ? 0 : clamped;
}

export type TrustTone = "hostile" | "distrustful" | "neutral" | "trusted" | "allied";

export interface TrustMeta {
  clamped: number;
  percentDelta: number;
  label: string;
  tone: TrustTone;
}

export function getTrustMeta(trustLevel: number): TrustMeta {
  const clamped = clampTrustLevel(trustLevel);
  const percentDelta = clamped === 0 ? 0 : -clamped * 10;

  if (clamped <= -3) {
    return { clamped, percentDelta, label: "Hostil", tone: "hostile" };
  }
  if (clamped <= -1) {
    return { clamped, percentDelta, label: "Desconfiado", tone: "distrustful" };
  }
  if (clamped === 0) {
    return { clamped, percentDelta, label: "Neutro", tone: "neutral" };
  }
  if (clamped <= 2) {
    return { clamped, percentDelta, label: "Confiável", tone: "trusted" };
  }
  return { clamped, percentDelta, label: "Aliado", tone: "allied" };
}

export function computeEstablishmentPrice(baseGold: number, trustLevel = 0): number {
  if (!Number.isFinite(baseGold) || baseGold <= 0) return 0;
  const clamped = clampTrustLevel(trustLevel);
  return Math.max(1, Math.round(baseGold * (1 - clamped * 0.1)));
}
