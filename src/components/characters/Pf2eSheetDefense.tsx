"use client";

// =============================================================================
// Libmork — Ficha Pathfinder 2e: Classe de Armadura, Percepção e Salvaguardas
// =============================================================================

import { Brain, Eye, Heart, Shield, Zap, type LucideIcon } from "lucide-react";
import { getGameSystemForRulesEngine } from "@/lib/engine/registry";
import {
  calculatePf2eSave,
  getPf2eModifier,
  getPf2eProficiencyBonus,
} from "@/lib/engine/pf2e-rules";
import { normalizeAttributeMap, type NormalizableAttributes } from "@/lib/engine/attributes";
import {
  PF2E_SAVES,
  type Attribute,
  type Pf2eProficiencyRank,
  type Pf2eSave,
} from "@/lib/utils/constants";
import { Pf2eProficiencyBadge, formatPf2eBonus } from "./Pf2eSheetProficiencyBadge";

const SAVE_META: Record<Pf2eSave, { label: string; attribute: Attribute; Icon: LucideIcon }> = {
  fortitude: { label: "Fortitude", attribute: "vigor", Icon: Heart },
  reflex: { label: "Reflexos", attribute: "destreza", Icon: Zap },
  will: { label: "Vontade", attribute: "empatia", Icon: Brain },
};

export type Pf2eSheetDefenseProps = {
  /** Motor de regras da campanha (`campaigns.rules_engine`). */
  rulesEngine?: string | null;
  attributes: NormalizableAttributes;
  level: number;
  /** Graus de proficiência por salvaguarda/percepção; padrão: treinado. */
  armorRank?: Pf2eProficiencyRank;
  saveRanks?: Partial<Record<Pf2eSave | "perception", Pf2eProficiencyRank>>;
  /** Bônus extra de CA proveniente da Árvore de Habilidades. */
  armorClassBonus?: number;
  /** Bônus extra nas salvaguardas proveniente da Árvore de Habilidades. */
  saveBonus?: number;
};

export function Pf2eSheetDefense({
  rulesEngine,
  attributes,
  level,
  armorRank,
  saveRanks,
  armorClassBonus = 0,
  saveBonus = 0,
}: Pf2eSheetDefenseProps) {
  const system = getGameSystemForRulesEngine(rulesEngine);
  const normalized = normalizeAttributeMap(attributes);
  const currentLevel = Math.max(1, level);

  const armorClass =
    system.getDefenseValue(normalized.destreza, currentLevel, { armorProficiency: armorRank }) +
    (armorClassBonus || 0);

  const perceptionRank = saveRanks?.perception ?? "trained";
  const perception = calculatePf2eSave({
    attributeMod: getPf2eModifier(normalized.empatia),
    proficiencyBonus: getPf2eProficiencyBonus(perceptionRank, currentLevel),
  });

  return (
    <section
      data-testid="pf2e-defense"
      className="rounded-2xl border border-secondary-border bg-secondary-card p-4 shadow-sm"
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-muted">
          Defesa & Salvaguardas
        </h3>
        <span className="text-[10px] text-accent-vibrant [data-theme-mode=light]:text-accent-dark font-medium">
          Pathfinder 2e
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div
          data-testid="pf2e-ac"
          title={
            armorClassBonus
              ? `Classe de Armadura inclui ${armorClassBonus > 0 ? "+" : ""}${armorClassBonus} da Árvore de Habilidades`
              : undefined
          }
          className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
        >
          <div className="flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-accent-vibrant" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-secondary-muted">
              Classe de Armadura
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="block text-lg font-black text-secondary-pure">{armorClass}</span>
            {armorClassBonus !== 0 && (
              <span className="text-[10px] font-bold text-emerald-400">
                ({armorClassBonus > 0 ? `+${armorClassBonus}` : armorClassBonus} Árvore)
              </span>
            )}
          </div>
        </div>

        <div
          data-testid="pf2e-perception"
          className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
        >
          <div className="flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-accent-vibrant" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-secondary-muted">
              Percepção
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-lg font-black text-secondary-pure">
              {formatPf2eBonus(perception)}
            </span>
            <Pf2eProficiencyBadge rank={perceptionRank} />
          </div>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        {PF2E_SAVES.map((save) => {
          const meta = SAVE_META[save];
          const rank = saveRanks?.[save] ?? "trained";
          const value =
            calculatePf2eSave({
              attributeMod: getPf2eModifier(normalized[meta.attribute]),
              proficiencyBonus: getPf2eProficiencyBonus(rank, currentLevel),
            }) + (saveBonus || 0);
          const Icon = meta.Icon;
          return (
            <div
              key={save}
              data-testid={`pf2e-save-${save}`}
              title={
                saveBonus
                  ? `${meta.label} inclui ${saveBonus > 0 ? "+" : ""}${saveBonus} da Árvore de Habilidades`
                  : undefined
              }
              className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
            >
              <div className="flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 text-accent-vibrant" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-secondary-muted">
                  {meta.label}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-lg font-black text-secondary-pure">
                  {formatPf2eBonus(value)}
                </span>
                <Pf2eProficiencyBadge rank={rank} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
