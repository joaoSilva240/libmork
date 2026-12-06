"use client";

// =============================================================================
// Libmork — Ficha Pathfinder 2e: perícias agrupadas com proficiência TEML
// =============================================================================

import { useState } from "react";
import { useCharacterContentQuery } from "@/hooks/queries/useCharacterContentQueries";
import { getPf2eProficiencyBonus } from "@/lib/engine/pf2e-rules";
import { PF2E_PROFICIENCY_RANKS, type Pf2eProficiencyRank } from "@/lib/utils/constants";
import { Spinner } from "@/components/ui";
import {
  PF2E_RANK_INFO,
  Pf2eProficiencyBadge,
  formatPf2eBonus,
  isPf2eProficiencyRank,
} from "./Pf2eSheetProficiencyBadge";

type Pf2eSkillRow = {
  junction: { id: string; trained?: boolean; proficiencyRank?: string | null };
  content: Record<string, unknown>;
};

type GroupMode = "all" | "rank";

/** Maior grau primeiro (Lendário → Destreinado). */
const RANK_ORDER: Pf2eProficiencyRank[] = [...PF2E_PROFICIENCY_RANKS].reverse();

function getSkillName(content: Record<string, unknown>): string {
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
  return "Perícia";
}

function resolveSkillRank(row: Pf2eSkillRow): Pf2eProficiencyRank {
  const candidates = [row.junction.proficiencyRank, row.content.proficiencyRank, row.content.rank];
  for (const candidate of candidates) {
    if (isPf2eProficiencyRank(candidate)) return candidate;
  }
  return row.junction.trained ? "trained" : "untrained";
}

export type Pf2eSheetSkillsProps = {
  characterId: string;
  level: number;
};

export function Pf2eSheetSkills({ characterId, level }: Pf2eSheetSkillsProps) {
  const [groupMode, setGroupMode] = useState<GroupMode>("all");
  const skillsQuery = useCharacterContentQuery(characterId, "skills");
  const currentLevel = Math.max(1, level);

  const data = skillsQuery.data?.data ?? { linked: [], available: [] };
  const rows: Pf2eSkillRow[] = [
    ...data.linked,
    ...data.available
      .filter((available) => !data.linked.some((linked) => linked.content.id === available.id))
      .map((available) => ({
        junction: { id: `available-${String(available.id)}`, trained: false },
        content: available,
      })),
  ];

  const renderRow = (row: Pf2eSkillRow) => {
    const rank = resolveSkillRank(row);
    return (
      <div
        key={row.junction.id}
        className="flex items-center justify-between gap-2 rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
      >
        <span className="truncate text-xs font-semibold text-secondary-pure">
          {getSkillName(row.content)}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <Pf2eProficiencyBadge rank={rank} />
          <span className="min-w-8 text-right text-xs font-black text-secondary-pure">
            {formatPf2eBonus(getPf2eProficiencyBonus(rank, currentLevel))}
          </span>
        </div>
      </div>
    );
  };

  return (
    <section
      data-testid="pf2e-skills"
      className="rounded-2xl border border-secondary-border bg-secondary-card p-4 shadow-sm"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-muted">
          Perícias (TEML)
        </h3>
        <select
          aria-label="Agrupar perícias"
          value={groupMode}
          onChange={(event) => setGroupMode(event.target.value as GroupMode)}
          className="rounded-lg border border-secondary-border bg-dominant-deep/70 px-2 py-1 text-[11px] font-semibold text-secondary-pure"
        >
          <option value="all">Todas as perícias</option>
          <option value="rank">Por proficiência</option>
        </select>
      </div>

      {skillsQuery.isLoading ? (
        <div className="flex items-center justify-center py-4">
          <Spinner size="md" />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-2 text-center text-xs text-secondary-muted italic">
          Nenhuma perícia vinculada nesta ficha.
        </p>
      ) : groupMode === "rank" ? (
        <div className="space-y-3">
          {RANK_ORDER.map((rank) => {
            const groupRows = rows.filter((row) => resolveSkillRank(row) === rank);
            if (groupRows.length === 0) return null;
            return (
              <div key={rank} data-testid="pf2e-skill-group" data-rank={rank} className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-secondary-muted">
                  {PF2E_RANK_INFO[rank].label}
                </h4>
                {groupRows.map(renderRow)}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">{rows.map(renderRow)}</div>
      )}
    </section>
  );
}
