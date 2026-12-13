"use client";

// =============================================================================
// Libmork — Ficha Pathfinder 2e: armas com Penalidade de Ataque Múltiplo (MAP)
// =============================================================================

import { Swords } from "lucide-react";
import {
  getPf2eModifier,
  getPf2eMultipleAttackPenalty,
  getPf2eProficiencyBonus,
} from "@/lib/engine/pf2e-rules";
import { normalizeAttributeMap, type NormalizableAttributes } from "@/lib/engine/attributes";
import { rollD20WithModifier } from "@/lib/engine/dice";
import type { Attribute, Pf2eProficiencyRank } from "@/lib/utils/constants";
import { formatPf2eBonus, isPf2eProficiencyRank } from "./Pf2eSheetProficiencyBadge";

export type Pf2eWeaponRow = {
  junction: {
    id: string;
    hitRoll?: string | null;
    damageRoll?: string | null;
    attackBonus?: number | string | null;
    proficiencyRank?: string | null;
    quantity?: number;
    [key: string]: unknown;
  };
  content: Record<string, unknown>;
};

export type Pf2eAttackRollPayload = {
  weaponName: string;
  attackIndex: number;
  bonus: number;
  die: number;
  total: number;
};

const ATTACK_INDEXES = [0, 1, 2];

const ABILITY_ALIASES: Record<string, Attribute> = {
  forca: "forca",
  força: "forca",
  strength: "forca",
  str: "forca",
  destreza: "destreza",
  dexterity: "destreza",
  dex: "destreza",
  vigor: "vigor",
  constitution: "vigor",
  con: "vigor",
  inteligencia: "inteligencia",
  intelligence: "inteligencia",
  int: "inteligencia",
  empatia: "empatia",
  wisdom: "empatia",
  wis: "empatia",
  sorte: "sorte",
  charisma: "sorte",
  cha: "sorte",
};

function getWeaponName(content: Record<string, unknown>): string {
  const translation =
    content.translation && typeof content.translation === "object"
      ? (content.translation as Record<string, unknown>)
      : null;
  if (typeof translation?.name === "string" && translation.name.trim()) {
    return translation.name.trim();
  }
  if (typeof content.name === "string" && content.name.trim()) {
    return content.name.trim();
  }
  return "Arma";
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^[+-]?\d+$/.test(trimmed)) return Number(trimmed);
  }
  return null;
}

function isWeaponRow(row: Pf2eWeaponRow): boolean {
  return Boolean(
    row.content.attackBonus != null ||
    row.content.hitRoll != null ||
    row.content.damageRoll != null ||
    row.junction.hitRoll != null ||
    row.junction.damageRoll != null ||
    row.junction.attackBonus != null,
  );
}

export function isAgileWeapon(content: Record<string, unknown>): boolean {
  const raw = content.traits;
  const traits = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  return traits.some(
    (trait) =>
      typeof trait === "string" &&
      /agil|agile/.test(
        trait
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase(),
      ),
  );
}

function resolveRank(row: Pf2eWeaponRow, fallback: Pf2eProficiencyRank): Pf2eProficiencyRank {
  const candidates = [row.junction.proficiencyRank, row.content.proficiencyRank];
  for (const candidate of candidates) {
    if (isPf2eProficiencyRank(candidate)) return candidate;
  }
  return fallback;
}

function resolveAbility(row: Pf2eWeaponRow): Attribute {
  const raw = row.content.ability ?? row.content.attribute;
  if (typeof raw === "string") {
    const ability = ABILITY_ALIASES[raw.trim().toLowerCase()];
    if (ability) return ability;
  }
  return "forca";
}

function resolveBaseAttackBonus(
  row: Pf2eWeaponRow,
  attributes: Record<Attribute, number>,
  level: number,
  weaponRank: Pf2eProficiencyRank,
): number {
  const explicit =
    toFiniteNumber(row.content.attackBonus) ??
    toFiniteNumber(row.junction.attackBonus) ??
    toFiniteNumber(row.junction.hitRoll) ??
    toFiniteNumber(row.content.hitRoll);
  if (explicit !== null) return explicit;

  const ability = resolveAbility(row);
  const itemBonus = toFiniteNumber(row.content.itemBonus) ?? 0;
  return (
    getPf2eModifier(attributes[ability]) +
    getPf2eProficiencyBonus(resolveRank(row, weaponRank), level) +
    itemBonus
  );
}

export type Pf2eSheetWeaponsProps = {
  rows: Pf2eWeaponRow[];
  level: number;
  attributes: NormalizableAttributes;
  weaponRank?: Pf2eProficiencyRank;
  attackIndex?: number;
  onTarget?: (row: Pf2eWeaponRow, name: string, base: number) => void;
  onRollAttack?: (payload: Pf2eAttackRollPayload) => void;
};

export function Pf2eSheetWeapons({
  rows,
  level,
  attributes,
  weaponRank = "trained",
  attackIndex: currentAttack,
  onTarget,
  onRollAttack,
}: Pf2eSheetWeaponsProps) {
  const normalized = normalizeAttributeMap(attributes);
  const currentLevel = Math.max(1, level);
  const weapons = rows.filter(isWeaponRow);

  const handleRoll = (weaponName: string, attackIndex: number, bonus: number) => {
    const roll = rollD20WithModifier(bonus);
    onRollAttack?.({ weaponName, attackIndex, bonus, die: roll.die, total: roll.total });
  };

  return (
    <section
      data-testid="pf2e-weapons"
      className="rounded-2xl border border-secondary-border bg-secondary-card p-4 shadow-sm"
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-muted">Armas</h3>
        <span className="text-[10px] text-accent-vibrant [data-theme-mode=light]:text-accent-dark font-medium">
          3 ataques (MAP)
        </span>
      </div>

      {weapons.length === 0 ? (
        <p className="py-2 text-center text-xs text-secondary-muted italic">
          Nenhuma arma com fórmula de ataque na ficha.
        </p>
      ) : (
        <div className="space-y-2">
          {weapons.map((row, weaponIndex) => {
            const name = getWeaponName(row.content);
            const agile = isAgileWeapon(row.content);
            const base = resolveBaseAttackBonus(row, normalized, currentLevel, weaponRank);
            return (
              <div
                key={row.junction.id}
                className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <Swords className="h-3.5 w-3.5 text-accent-vibrant" />
                  <span className="truncate text-xs font-semibold text-secondary-pure">{name}</span>
                  {agile && (
                    <span className="rounded border border-secondary-border bg-dominant-container/60 px-1.5 py-0.5 text-[10px] font-medium text-secondary-muted">
                      Ágil
                    </span>
                  )}
                </div>

                <div className="mt-2 flex items-center gap-2">
                  {ATTACK_INDEXES.map((attackIndex) => {
                    const bonus = base + getPf2eMultipleAttackPenalty(attackIndex, agile);
                    return (
                      <button
                        key={attackIndex}
                        type="button"
                        data-testid={`pf2e-weapon-${weaponIndex}-attack-${attackIndex}`}
                        aria-label={`${attackIndex + 1}º ataque com ${name} (${formatPf2eBonus(bonus)})`}
                        disabled={currentAttack != null && currentAttack !== attackIndex}
                        onClick={() =>
                          onTarget
                            ? onTarget(row, name, base)
                            : handleRoll(name, attackIndex, bonus)
                        }
                        className="disabled:opacity-40 flex-1 rounded-lg border border-secondary-border bg-dominant-container/60 py-1.5 text-xs font-black text-secondary-pure transition-all hover:border-accent/60 hover:bg-accent-glow/20 active:scale-[0.98]"
                      >
                        {formatPf2eBonus(bonus)}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
