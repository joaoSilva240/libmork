// =============================================================================
// Libmork — Motor de Regras: Bulk / Peso e Sobrecarga (PF2e + Libmork)
// =============================================================================
// Parametrização de limite confortável (5 + mod FOR), limite máximo (10 + mod FOR)
// e conversão de Bulk do Pathfinder 2e (10 itens L [0,1] = 1 Bulk) e itens custom.
// =============================================================================

import { getModifier } from "./attributes";

/** Limite base confortável de carga sem sobrecarga (PF2e: 5 + mod FOR). */
export const ENCUMBRANCE_BASE_LIMIT = 5;

/** Limite base máximo absoluto de carga (PF2e: 10 + mod FOR). */
export const ENCUMBRANCE_MAX_BASE = 10;

/** Valor numérico de um item de Volume Leve (L): 10 itens L = 1 Bulk. */
export const LIGHT_BULK_VALUE = 0.1;

export type EncumbranceStatus = "normal" | "encumbered" | "overloaded";

export type EncumbranceInventoryEntry = {
  content?: unknown;
  junction?: {
    quantity?: number | null;
  } | null;
  quantity?: number | null;
};

export type CharacterEncumbranceResult = {
  forcaValue: number;
  forcaModifier: number;
  encumberedLimit: number;
  maxLimit: number;
  rawBulk: number;
  ignoredBulk: number;
  effectiveBulk: number;
  status: EncumbranceStatus;
  percentOfEncumbered: number;
  percentOfMax: number;
  encumberedThresholdPercent: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

/**
 * Arredonda para 1 casa decimal evitando imprecisão IEEE 754 (ex.: 0.1 + 0.2 = 0.3).
 */
function roundBulk(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 10) / 10;
}

/**
 * Converte um valor bruto de bulk/peso em número não negativo, ou null se ausente/inválido.
 */
function parseRawBulkValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return raw;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (
      trimmed === "" ||
      trimmed === "-" ||
      trimmed === "—" ||
      trimmed === "–" ||
      trimmed.toLowerCase() === "negligível" ||
      trimmed.toLowerCase() === "negligivel"
    ) {
      return 0;
    }

    if (trimmed.toUpperCase() === "L") {
      return LIGHT_BULK_VALUE;
    }

    const normalized = trimmed.replace(",", ".");
    const direct = Number(normalized);
    if (Number.isFinite(direct) && direct >= 0) {
      return direct;
    }

    const unitMatch = normalized.match(/^(\d+(?:\.\d+)?)\s*(?:bulk|kg|g)?$/i);
    if (unitMatch) {
      const parsed = Number(unitMatch[1]);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return parsed;
      }
    }

    return null;
  }

  const record = asRecord(raw);
  if (record && "value" in record) {
    return parseRawBulkValue(record.value);
  }

  return null;
}

/**
 * Extrai o valor numérico de Bulk/Peso de um item em ordem de precedência:
 * 1. sourceData.system.bulk.value (padrão PF2e dos 5.736 itens importados)
 * 2. sourceData.system.bulk
 * 3. sourceData.bulk.value / sourceData.bulk
 * 4. content.bulk
 * 5. sourceData.weight / content.weight (fallback para itens customizados)
 */
export function parseItemBulk(content: unknown): number {
  const obj = asRecord(content);
  if (!obj) return 0;

  const sourceData = asRecord(obj.sourceData);
  const system = asRecord(sourceData?.system);

  const candidates: unknown[] = [
    asRecord(system?.bulk)?.value,
    system?.bulk,
    asRecord(sourceData?.bulk)?.value,
    sourceData?.bulk,
    asRecord(obj.bulk)?.value,
    obj.bulk,
    sourceData?.weight,
    obj.weight,
  ];

  for (const candidate of candidates) {
    const parsed = parseRawBulkValue(candidate);
    if (parsed !== null) {
      return parsed;
    }
  }

  return 0;
}

/**
 * Extrai o bônus de Bulk ignorado por um container/mochila (ex.: Mochila ignora 2 Bulk).
 */
export function getItemIgnoredBulk(content: unknown): number {
  const obj = asRecord(content);
  if (!obj) return 0;

  const sourceData = asRecord(obj.sourceData);
  const system = asRecord(sourceData?.system);

  const candidates: unknown[] = [
    asRecord(system?.bulk)?.ignored,
    asRecord(sourceData?.bulk)?.ignored,
    asRecord(obj.bulk)?.ignored,
  ];

  for (const candidate of candidates) {
    const parsed = parseRawBulkValue(candidate);
    if (parsed !== null && parsed > 0) {
      return roundBulk(parsed);
    }
  }

  return 0;
}

/**
 * Formata o total acumulado de Bulk em PT-BR (ex.: "0", "0,3", "4,5", "6").
 */
export function formatTotalBulk(value: number): string {
  const rounded = roundBulk(value);
  if (rounded === 0) return "0";
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

/**
 * Formata o valor unitário de Bulk em PT-BR (0 → "0", 0.1 → "L (0,1)", demais → número PT-BR).
 */
export function formatBulkValue(value: number): string {
  const rounded = roundBulk(value);
  if (rounded === 0) return "0";
  if (rounded === LIGHT_BULK_VALUE) return "L (0,1)";
  return formatTotalBulk(rounded);
}

/**
 * Formata o rótulo completo de Bulk de um item para cards e modais de detalhe.
 * 0 → "Negligível", 0.1 → "L (0,1)", demais → "X Bulk".
 */
export function formatItemBulkLabel(value: number): string {
  const rounded = roundBulk(value);
  if (rounded === 0) return "Negligível";
  if (rounded === LIGHT_BULK_VALUE) return "L (0,1)";
  return `${formatTotalBulk(rounded)} Bulk`;
}

/**
 * Calcula a carga total, redução de mochilas, limites (confortável e máximo) e status
 * de sobrecarga de um personagem a partir do seu inventário e atributo Força.
 */
export function calculateCharacterEncumbrance(
  inventoryItems: ReadonlyArray<EncumbranceInventoryEntry> | null | undefined,
  forcaValue: number = 10,
): CharacterEncumbranceResult {
  const safeForca = typeof forcaValue === "number" && Number.isFinite(forcaValue) ? forcaValue : 10;
  const forcaModifier = getModifier(safeForca);
  const encumberedLimit = Math.max(1, ENCUMBRANCE_BASE_LIMIT + forcaModifier);
  const maxLimit = Math.max(2, ENCUMBRANCE_MAX_BASE + forcaModifier);

  const items = Array.isArray(inventoryItems) ? inventoryItems : [];

  let rawSum = 0;
  let nonContainerSum = 0;
  let maxContainerIgnored = 0;

  for (const entry of items) {
    if (!entry) continue;
    const rawQty = entry.junction?.quantity ?? entry.quantity;
    const quantity =
      rawQty === null || rawQty === undefined
        ? 1
        : typeof rawQty === "number" && Number.isFinite(rawQty)
          ? Math.max(0, rawQty)
          : 1;

    if (quantity <= 0) continue;

    const itemContent = entry.content !== undefined ? entry.content : entry;
    const unitBulk = parseItemBulk(itemContent);
    const entryBulk = unitBulk * quantity;
    rawSum += entryBulk;

    const ignored = getItemIgnoredBulk(itemContent);
    if (ignored > 0) {
      if (ignored > maxContainerIgnored) {
        maxContainerIgnored = ignored;
      }
    } else {
      nonContainerSum += entryBulk;
    }
  }

  const rawBulk = roundBulk(rawSum);
  const nonContainerBulk = roundBulk(nonContainerSum);
  const ignoredBulk = roundBulk(Math.min(maxContainerIgnored, nonContainerBulk));
  const effectiveBulk = roundBulk(Math.max(0, rawBulk - ignoredBulk));

  let status: EncumbranceStatus = "normal";
  if (effectiveBulk > maxLimit) {
    status = "overloaded";
  } else if (effectiveBulk > encumberedLimit) {
    status = "encumbered";
  }

  const percentOfEncumbered = Math.min(100, Math.round((effectiveBulk / encumberedLimit) * 100));
  const percentOfMax = Math.min(100, Math.round((effectiveBulk / maxLimit) * 100));
  const encumberedThresholdPercent = Math.min(
    100,
    Math.round((encumberedLimit / maxLimit) * 100),
  );

  return {
    forcaValue: safeForca,
    forcaModifier,
    encumberedLimit,
    maxLimit,
    rawBulk,
    ignoredBulk,
    effectiveBulk,
    status,
    percentOfEncumbered,
    percentOfMax,
    encumberedThresholdPercent,
  };
}
