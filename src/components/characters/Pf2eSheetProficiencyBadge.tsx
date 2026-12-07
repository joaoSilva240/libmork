"use client";

// =============================================================================
// Libmork — Ficha Pathfinder 2e: badge de proficiência TEML
// =============================================================================

import type { Pf2eProficiencyRank } from "@/lib/utils/constants";
import { PF2E_PROFICIENCY_RANKS } from "@/lib/utils/constants";

/** Metadados visuais dos graus de proficiência (docs §5.3). */
export const PF2E_RANK_INFO: Record<
  Pf2eProficiencyRank,
  { letter: string; label: string; className: string }
> = {
  untrained: {
    letter: "D",
    label: "Destreinado",
    className:
      "border-gray-300 bg-gray-50 text-gray-700 [data-theme-mode=dark]:border-gray-700/60 [data-theme-mode=dark]:bg-gray-900 [data-theme-mode=dark]:text-gray-400",
  },
  trained: {
    letter: "T",
    label: "Treinado",
    className:
      "border-blue-300 bg-blue-50 text-blue-800 [data-theme-mode=dark]:border-blue-800/60 [data-theme-mode=dark]:bg-blue-950 [data-theme-mode=dark]:text-blue-400",
  },
  expert: {
    letter: "E",
    label: "Especialista",
    className:
      "border-purple-300 bg-purple-50 text-purple-800 [data-theme-mode=dark]:border-purple-800/60 [data-theme-mode=dark]:bg-purple-950 [data-theme-mode=dark]:text-purple-400",
  },
  master: {
    letter: "M",
    label: "Mestre",
    className:
      "border-amber-300 bg-amber-50 text-amber-800 [data-theme-mode=dark]:border-amber-800/60 [data-theme-mode=dark]:bg-amber-950 [data-theme-mode=dark]:text-amber-400",
  },
  legendary: {
    letter: "L",
    label: "Lendário",
    className:
      "border-orange-300 bg-orange-50 text-orange-800 [data-theme-mode=dark]:border-orange-800/60 [data-theme-mode=dark]:bg-orange-950 [data-theme-mode=dark]:text-orange-400",
  },
};

/** Formata um bônus no padrão PF2e (+7 / -3). */
export function formatPf2eBonus(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

/** Type guard para valores vindos do JSONB da ficha. */
export function isPf2eProficiencyRank(value: unknown): value is Pf2eProficiencyRank {
  return (
    typeof value === "string" && (PF2E_PROFICIENCY_RANKS as readonly string[]).includes(value)
  );
}

export function Pf2eProficiencyBadge({
  rank,
  className = "",
}: {
  rank: Pf2eProficiencyRank;
  className?: string;
}) {
  const info = PF2E_RANK_INFO[rank];
  return (
    <span
      data-testid="pf2e-proficiency-badge"
      data-rank={rank}
      title={info.label}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${info.className} ${className}`}
    >
      [{info.letter}] {info.label}
    </span>
  );
}
