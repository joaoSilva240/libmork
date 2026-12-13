"use client";

// =============================================================================
// Libmork — Ficha Pathfinder 2e: perícias agrupadas com proficiência TEML
// =============================================================================

import { useState } from "react";
import { useCharacterContentQuery } from "@/hooks/queries/useCharacterContentQueries";
import { skillAttributes } from "@/lib/engine/pf2e-character";
import { normalizeAttributeMap, type AttributeMap } from "@/lib/engine/attributes";
import { getPf2eModifier, getPf2eProficiencyBonus } from "@/lib/engine/pf2e-rules";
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
  attributes?: AttributeMap;
  ranks?: Record<string, Pf2eProficiencyRank>;
  onRank?: (key: string, rank: Pf2eProficiencyRank) => Promise<void>;
  onCheck?: (name: string, bonus: number, dc: number, rank: Pf2eProficiencyRank) => void;
};

export function Pf2eSheetSkills({
  characterId,
  level,
  attributes,
  ranks,
  onRank,
  onCheck,
}: Pf2eSheetSkillsProps) {
  const [difficulty, setDifficulty] = useState("15");
  const dc = Number(difficulty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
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

  const nameOf = (row: Pf2eSkillRow) => getSkillName(row.content);
  const skillKey = (row: Pf2eSkillRow) => {
    const name = nameOf(row);
    return Object.hasOwn(skillAttributes, name) || name.startsWith("Saber ")
      ? name
      : String(row.content.id ?? name);
  };
  const rankOf = (row: Pf2eSkillRow) => {
    const rank = ranks?.[skillKey(row)];
    return isPf2eProficiencyRank(rank) ? rank : resolveSkillRank(row);
  };
  if (attributes) {
    const names = new Set(rows.map(nameOf));
    for (const name of [
      ...Object.keys(skillAttributes),
      ...Object.keys(ranks ?? {}).filter((k) => k.startsWith("Saber ")),
    ]) {
      if (!names.has(name)) rows.push({ junction: { id: "pf2e-" + name }, content: { name } });
    }
  }
  const renderRow = (row: Pf2eSkillRow) => {
    const rank = rankOf(row);
    const name = nameOf(row);
    const ability = skillAttributes[name] ?? "inteligencia";
    const bonus =
      getPf2eProficiencyBonus(rank, currentLevel) +
      (attributes ? getPf2eModifier(normalizeAttributeMap(attributes)[ability]) : 0);
    return (
      <div
        key={row.junction.id}
        className="flex items-center justify-between gap-2 rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
      >
        <span className="truncate text-xs font-semibold text-secondary-pure">
          {getSkillName(row.content)}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {onRank && (
            <select
              aria-label={`Proficiência de ${name}`}
              value={rank}
              disabled={saving}
              className="max-w-20 rounded-lg bg-dominant-deep p-1 text-xs"
              onChange={async (event) => {
                setSaving(true);
                setError(false);
                try {
                  await onRank(skillKey(row), event.target.value as Pf2eProficiencyRank);
                } catch {
                  setError(true);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {PF2E_PROFICIENCY_RANKS.map((r) => (
                <option key={r} value={r}>
                  {PF2E_RANK_INFO[r].label}
                </option>
              ))}
            </select>
          )}
          <Pf2eProficiencyBadge rank={rank} />
          <span className="min-w-8 text-right text-xs font-black text-secondary-pure">
            {formatPf2eBonus(bonus)}
          </span>
          {onCheck && (
            <button
              type="button"
              aria-label={`Rolar ${name}`}
              disabled={saving || !Number.isInteger(dc) || dc < 1 || dc > 100}
              className="rounded-lg bg-accent px-2 py-2 text-xs font-bold text-white disabled:opacity-40"
              onClick={() => onCheck(name, bonus, dc, rank)}
            >
              d20
            </button>
          )}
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

      {onCheck && (
        <label className="mb-3 flex items-center justify-between gap-2 text-sm">
          Classe de dificuldade
          <input
            type="number"
            min="1"
            max="100"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="w-20 rounded-lg border border-secondary-border bg-dominant-deep p-2"
          />
        </label>
      )}
      {error && <p role="alert">Não foi possível salvar a proficiência.</p>}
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
            const groupRows = rows.filter((row) => rankOf(row) === rank);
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
