"use client";

import { useMemo, useState } from "react";
import { Check, Lock, Plus, Sparkles } from "lucide-react";
import {
  FALLOUT_ATTRIBUTES,
  FALLOUT_ATTRIBUTE_CONFIGS,
  type FalloutAttribute,
} from "@/lib/systems/fallout/types";
import {
  getPerkRequirementAttributes,
  getUnmetPerkRequirements,
} from "@/lib/systems/fallout/perkRequirements";
import { applyLayout } from "@/lib/skill-tree/engine";
import type {
  ComputedSkillNodeState,
  SkillTreeEdgeDTO,
  SkillTreeNodeDTO,
} from "@/lib/skill-tree/types";
import { SkillTreeCanvas } from "./SkillTreeCanvas";

export interface FalloutPerkCatalogEntry {
  id: string;
  name: string;
  description?: string | null;
  requirements?: string | null;
  maxRank?: number;
}

export interface FalloutCharacterPerkEntry {
  name: string;
  rank: number;
  description?: string | null;
}

export interface FalloutPerksTreeProps {
  catalog: FalloutPerkCatalogEntry[];
  ownedPerks: FalloutCharacterPerkEntry[];
  attributes: Record<FalloutAttribute, number>;
  level: number;
  onSelectPerk?: (perk: FalloutPerkCatalogEntry) => void;
}

const SPECIAL_COLORS: Record<FalloutAttribute, string> = {
  str: "#ef4444",
  per: "#06b6d4",
  end: "#22c55e",
  cha: "#eab308",
  int: "#3b82f6",
  agi: "#a855f7",
  luc: "#f97316",
};

const SPECIAL_ICONS: Record<FalloutAttribute, string> = {
  str: "Hammer",
  per: "Eye",
  end: "Shield",
  cha: "Crown",
  int: "Brain",
  agi: "Wind",
  luc: "Dices",
};

/**
 * Visão em Constelação S.P.E.C.I.A.L. dos Perks de Fallout 2d20,
 * reutilizando o motor `<SkillTreeCanvas mode="player" />` com validação
 * de requisitos via `getUnmetPerkRequirements`.
 */
export function FalloutPerksTree({
  catalog,
  ownedPerks,
  attributes,
  level,
  onSelectPerk,
}: FalloutPerksTreeProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const ownedRankByName = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of ownedPerks) {
      map.set(p.name.trim().toLowerCase(), Math.max(1, p.rank || 1));
    }
    return map;
  }, [ownedPerks]);

  const { nodes, edges, nodeStates, perkByNodeId } = useMemo(() => {
    const rawNodes: SkillTreeNodeDTO[] = [];
    const rawEdges: SkillTreeEdgeDTO[] = [];
    const perkMap = new Map<string, FalloutPerkCatalogEntry>();

    // 7 raízes S.P.E.C.I.A.L.
    for (const attr of FALLOUT_ATTRIBUTES) {
      const cfg = FALLOUT_ATTRIBUTE_CONFIGS[attr];
      rawNodes.push({
        id: `special_${attr}`,
        treeId: "fallout-special",
        slug: `special_${attr}`,
        name: `${cfg.label} (${attributes[attr] ?? 5})`,
        description: cfg.description,
        icon: SPECIAL_ICONS[attr],
        nodeType: "root",
        branchName: cfg.label,
        branchColor: SPECIAL_COLORS[attr],
        x: 0,
        y: 0,
        tier: 1,
        minLevel: 1,
        pointCost: 0,
        maxRank: 1,
        exclusiveGroup: null,
        prerequisiteMode: "any",
        activationType: "passive",
        resourceConfig: {},
        effects: [],
      });
    }

    catalog.forEach((perk, idx) => {
      const reqAttrs = getPerkRequirementAttributes(perk.requirements);
      const primaryAttr: FalloutAttribute = reqAttrs[0] ?? "luc";
      const cfg = FALLOUT_ATTRIBUTE_CONFIGS[primaryAttr];
      const nodeId = `perk_${perk.id || idx}`;
      perkMap.set(nodeId, perk);

      rawNodes.push({
        id: nodeId,
        treeId: "fallout-special",
        slug: nodeId,
        name: perk.name,
        description: perk.description ?? null,
        icon: SPECIAL_ICONS[primaryAttr],
        nodeType: (perk.maxRank ?? 1) > 1 ? "minor" : "notable",
        branchName: cfg.label,
        branchColor: SPECIAL_COLORS[primaryAttr],
        x: 0,
        y: 0,
        tier: 2,
        minLevel: 1,
        pointCost: 1,
        maxRank: Math.max(1, perk.maxRank ?? 1),
        exclusiveGroup: null,
        prerequisiteMode: "any",
        activationType: "passive",
        resourceConfig: {},
        effects: perk.requirements
          ? [{ type: "narrative", summary: `Requisitos: ${perk.requirements}` }]
          : [],
      });

      rawEdges.push({
        id: `edge_${primaryAttr}_${nodeId}`,
        treeId: "fallout-special",
        sourceNodeId: `special_${primaryAttr}`,
        targetNodeId: nodeId,
      });
    });

    const laidOut = applyLayout(rawNodes, rawEdges, "radial");
    const states: Record<string, ComputedSkillNodeState> = {};

    for (const node of laidOut) {
      if (node.nodeType === "root") {
        states[node.id] = {
          nodeId: node.id,
          state: "unlocked",
          committedRank: 1,
          draftRank: 0,
          effectiveRank: 1,
          maxRank: 1,
          canUpgrade: false,
          isFreeRoot: true,
          lockReasons: [],
          willSealNodeIds: [],
        };
        continue;
      }

      const perk = perkMap.get(node.id);
      const currentRank = perk ? (ownedRankByName.get(perk.name.trim().toLowerCase()) ?? 0) : 0;
      const unmet = perk ? getUnmetPerkRequirements(perk.requirements, attributes, level) : [];
      const canUpgrade = currentRank < node.maxRank && unmet.length === 0;

      states[node.id] = {
        nodeId: node.id,
        state: currentRank > 0 ? "unlocked" : unmet.length === 0 ? "available" : "locked",
        committedRank: currentRank,
        draftRank: 0,
        effectiveRank: currentRank,
        maxRank: node.maxRank,
        canUpgrade,
        isFreeRoot: false,
        lockReasons: unmet.map((u) => `Requer ${u}`),
        willSealNodeIds: [],
      };
    }

    return { nodes: laidOut, edges: rawEdges, nodeStates: states, perkByNodeId: perkMap };
  }, [catalog, ownedRankByName, attributes, level]);

  const selectedPerk = selectedNodeId ? perkByNodeId.get(selectedNodeId) ?? null : null;
  const selectedState = selectedNodeId ? nodeStates[selectedNodeId] ?? null : null;

  return (
    <div data-testid="fallout-perks-tree" className="space-y-2.5">
      <SkillTreeCanvas
        nodes={nodes}
        edges={edges}
        layoutMode="radial"
        mode="player"
        nodeStates={nodeStates}
        selectedNodeId={selectedNodeId}
        onSelectNode={(id) => setSelectedNodeId(id)}
        minHeightClass="h-[420px]"
        emptyMessage="Nenhum Perk Fallout cadastrado no catálogo."
      />

      {selectedPerk && selectedState && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dominant-border bg-secondary-card p-3 text-xs">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2">
              <Sparkles size={13} className="text-accent shrink-0" aria-hidden="true" />
              <span className="font-bold text-secondary-pure">{selectedPerk.name}</span>
              <span className="text-[10px] tabular-nums text-secondary-muted">
                Rank {selectedState.effectiveRank}/{selectedState.maxRank}
              </span>
            </div>
            {selectedPerk.description && (
              <p className="text-secondary-offwhite">{selectedPerk.description}</p>
            )}
            {selectedState.lockReasons.length > 0 && (
              <p className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                <Lock size={11} aria-hidden="true" />
                <span>{selectedState.lockReasons.join(" · ")}</span>
              </p>
            )}
          </div>

          {onSelectPerk && (
            <button
              type="button"
              disabled={!selectedState.canUpgrade}
              onClick={() => onSelectPerk(selectedPerk)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {selectedState.effectiveRank >= selectedState.maxRank ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  <span>Rank Máximo</span>
                </>
              ) : (
                <>
                  <Plus size={13} aria-hidden="true" />
                  <span>Adicionar Perk</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
