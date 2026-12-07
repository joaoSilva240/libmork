"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Flame,
  GitBranch,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { Spinner } from "@/components/ui";
import { useSocket } from "@/context/SocketContext";
import {
  computeNodeStates,
  computeSkillTreeEffects,
  validateDraftCommit,
} from "@/lib/skill-tree/engine";
import type {
  AggregatedSkillTreeEffects,
  CharacterSkillAllocationDTO,
  ClassSkillTreeDTO,
  SkillTreeNodeDTO,
} from "@/lib/skill-tree/types";
import type { Character } from "@/types";
import { SkillTreeCanvas } from "./SkillTreeCanvas";
import { SkillTreeIcon, formatSkillEffectLabel } from "./SkillTreeIcons";

function useOptionalSocket() {
  try {
    return useSocket();
  } catch {
    return null;
  }
}

export interface CharacterSkillTreeTabProps {
  characterId: string;
  characterLevel: number;
  campaignId?: string | null;
  refreshNonce?: number;
  onCharacterUpdate?: (updated: Partial<Character>) => void;
  onAvailablePointsChange?: (points: number) => void;
}

interface SkillTreeApiData {
  tree: ClassSkillTreeDTO | null;
  allocations: CharacterSkillAllocationDTO[];
  character: {
    id: string;
    name: string;
    level: number;
    classId: string | null;
    className: string | null;
    campaignId: string | null;
    bonusSkillPoints: number;
    manaPointsCurrent: number;
    manaPointsMax: number;
  };
}

export function CharacterSkillTreeTab({
  characterId,
  characterLevel,
  campaignId,
  refreshNonce = 0,
  onCharacterUpdate,
  onAvailablePointsChange,
}: CharacterSkillTreeTabProps) {
  const socketCtx = useOptionalSocket();
  const [data, setData] = useState<SkillTreeApiData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Rascunho local (nodeId -> targetRank)
  const [draftRanks, setDraftRanks] = useState<Record<string, number>>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showExclusiveModal, setShowExclusiveModal] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [activatingNodeId, setActivatingNodeId] = useState<string | null>(null);

  const loadSkillTree = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/characters/${characterId}/skill-tree`, {
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Erro ao carregar a Árvore de Habilidades.");
        return;
      }
      setData(json.data as SkillTreeApiData);
      setDraftRanks({});
    } catch {
      setError("Erro de conexão ao carregar a Árvore de Habilidades.");
    } finally {
      setIsLoading(false);
    }
  }, [characterId]);

  useEffect(() => {
    void loadSkillTree();
  }, [loadSkillTree, characterLevel, refreshNonce]);

  // Escuta atualizações em tempo real do Mestre (Respec, +1 ponto)
  useEffect(() => {
    const socket = socketCtx?.socket;
    if (!socket) return;

    const handleSkillTreeUpdated = (payload: { characterId?: string; campaignId?: string }) => {
      if (payload.characterId && payload.characterId !== characterId) return;
      void loadSkillTree();
    };

    socket.on("skill-tree-updated", handleSkillTreeUpdated);
    return () => {
      socket.off("skill-tree-updated", handleSkillTreeUpdated);
    };
  }, [socketCtx?.socket, characterId, loadSkillTree]);

  const tree = data?.tree ?? null;
  const committedAllocations = useMemo(() => data?.allocations ?? [], [data?.allocations]);
  const effectiveLevel = Math.max(characterLevel, data?.character?.level ?? 1);
  const bonusPoints = data?.character?.bonusSkillPoints ?? 0;

  const draftAllocations: CharacterSkillAllocationDTO[] = useMemo(
    () =>
      Object.entries(draftRanks)
        .filter(([, rank]) => rank > 0)
        .map(([nodeId, rank]) => ({ nodeId, rank })),
    [draftRanks],
  );

  const snapshot = useMemo(() => {
    if (!tree) return null;
    return computeNodeStates({
      nodes: tree.nodes,
      edges: tree.edges,
      level: effectiveLevel,
      treeConfig: {
        pointsPerLevel: tree.pointsPerLevel,
        pointsByLevel: tree.pointsByLevel,
      },
      bonusSkillPoints: bonusPoints,
      committedAllocations,
      draftAllocations,
    });
  }, [tree, effectiveLevel, bonusPoints, committedAllocations, draftAllocations]);

  // Reporta pontos disponíveis (sem contar rascunho pendente) para o badge do Inventário
  useEffect(() => {
    if (!snapshot) return;
    const baseRemaining = Math.max(0, snapshot.totalPoints - snapshot.committedSpentPoints);
    onAvailablePointsChange?.(baseRemaining);
  }, [snapshot, onAvailablePointsChange]);

  const draftValidation = useMemo(() => {
    if (!tree || draftAllocations.length === 0) return null;
    return validateDraftCommit({
      nodes: tree.nodes,
      edges: tree.edges,
      level: effectiveLevel,
      treeConfig: {
        pointsPerLevel: tree.pointsPerLevel,
        pointsByLevel: tree.pointsByLevel,
      },
      bonusSkillPoints: bonusPoints,
      committedAllocations,
      draftAllocations,
    });
  }, [tree, effectiveLevel, bonusPoints, committedAllocations, draftAllocations]);

  const activeEffects: AggregatedSkillTreeEffects | null = useMemo(() => {
    if (!tree || !snapshot) return null;
    const effectiveAllocs = tree.nodes
      .map((n) => ({ nodeId: n.id, rank: snapshot.nodeStates[n.id]?.effectiveRank ?? 0 }))
      .filter((e) => e.rank > 0);
    return computeSkillTreeEffects(tree.nodes, effectiveAllocs);
  }, [tree, snapshot]);

  const committedEffects: AggregatedSkillTreeEffects | null = useMemo(() => {
    if (!tree || !snapshot) return null;
    const committedAllocs = tree.nodes
      .map((n) => ({ nodeId: n.id, rank: snapshot.nodeStates[n.id]?.committedRank ?? 0 }))
      .filter((e) => e.rank > 0);
    return computeSkillTreeEffects(tree.nodes, committedAllocs);
  }, [tree, snapshot]);

  const nodeMap = useMemo(
    () => new Map((tree?.nodes ?? []).map((n) => [n.id, n])),
    [tree?.nodes],
  );

  const selectedNode: SkillTreeNodeDTO | null = selectedNodeId
    ? (nodeMap.get(selectedNodeId) ?? null)
    : null;

  const selectedNodeState =
    selectedNode && snapshot ? snapshot.nodeStates[selectedNode.id] : null;

  // Alterna / incrementa nó no rascunho local (sem persistir ainda)
  const handleToggleOrIncrementDraft = useCallback(
    (nodeId: string) => {
      if (!tree || !snapshot) return;
      const node = nodeMap.get(nodeId);
      const st = snapshot.nodeStates[nodeId];
      if (!node || !st) return;

      setFeedback(null);

      if (st.state === "sealed_permanent" || st.state === "locked") {
        return;
      }

      setDraftRanks((prev) => {
        const currentDraft = prev[nodeId] ?? 0;
        const baseCommitted = st.committedRank;
        const currentEffective = Math.max(baseCommitted, currentDraft);

        // Se já está em rascunho e atingiu maxRank ou sem pontos para mais 1 rank -> desfaz do rascunho
        if (currentDraft > baseCommitted) {
          if (currentEffective < node.maxRank && snapshot.remainingPoints >= node.pointCost) {
            return { ...prev, [nodeId]: currentEffective + 1 };
          }
          // Desfaz o rascunho deste nó e limpa eventuais dependentes em rascunho que perderam pai
          const next = { ...prev };
          delete next[nodeId];
          return next;
        }

        // Disponível ou desbloqueado com espaço para próximo rank
        if (
          (st.state === "available" || (st.state === "unlocked" && st.canUpgrade)) &&
          snapshot.remainingPoints >= node.pointCost
        ) {
          return { ...prev, [nodeId]: currentEffective + 1 };
        }

        return prev;
      });
    },
    [tree, snapshot, nodeMap],
  );

  const handleDecrementDraft = (nodeId: string) => {
    const st = snapshot?.nodeStates[nodeId];
    if (!st) return;
    setDraftRanks((prev) => {
      const curr = prev[nodeId] ?? 0;
      if (curr <= st.committedRank) return prev;
      const nextVal = curr - 1;
      const next = { ...prev };
      if (nextVal <= st.committedRank) {
        delete next[nodeId];
      } else {
        next[nodeId] = nextVal;
      }
      return next;
    });
  };

  const executeCommit = async () => {
    if (!tree || draftAllocations.length === 0) return;
    setIsCommitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/characters/${characterId}/skill-tree/allocate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          treeId: tree.id,
          allocations: draftAllocations,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ text: json.error || "Erro ao confirmar escolhas.", isError: true });
        return;
      }

      const responseData = json.data;
      setData({
        tree: responseData.tree,
        allocations: responseData.allocations,
        character: {
          ...(data?.character ?? {
            id: characterId,
            name: "",
            level: effectiveLevel,
            classId: tree.classId,
            className: null,
            campaignId: campaignId ?? null,
            bonusSkillPoints: bonusPoints,
            manaPointsCurrent: 0,
            manaPointsMax: 0,
          }),
          ...(responseData.character ?? {}),
        },
      });
      setDraftRanks({});
      setShowExclusiveModal(false);
      setFeedback({ text: "Escolhas confirmadas e bônus aplicados à ficha!" });

      if (responseData.character && onCharacterUpdate) {
        onCharacterUpdate({
          attributes: responseData.character.attributes,
          hitPointsMax: responseData.character.hitPointsMax,
          hitPointsCurrent: responseData.character.hitPointsCurrent,
          manaPointsMax: responseData.character.manaPointsMax,
          manaPointsCurrent: responseData.character.manaPointsCurrent,
          block: responseData.character.block,
          bonusSkillPoints: responseData.character.bonusSkillPoints,
        });
      }

      const activeCampId = campaignId || data?.character?.campaignId;
      if (activeCampId && socketCtx?.socket) {
        socketCtx.socket.emit("skill-tree-updated", {
          campaignId: activeCampId,
          characterId,
          action: "allocate",
          log: responseData.log ?? null,
        });
      }
    } catch {
      setFeedback({ text: "Erro de conexão ao salvar escolhas.", isError: true });
    } finally {
      setIsCommitting(false);
    }
  };

  const handleRequestCommit = () => {
    if (!draftValidation) return;
    if (!draftValidation.valid) {
      setFeedback({ text: draftValidation.errors[0] || "Rascunho inválido.", isError: true });
      return;
    }
    if (draftValidation.newlyLockedExclusiveNodes.length > 0) {
      setShowExclusiveModal(true);
      return;
    }
    void executeCommit();
  };

  const handleActivateAbility = async (nodeId: string) => {
    setActivatingNodeId(nodeId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/characters/${characterId}/skill-tree/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          nodeId,
          campaignId: campaignId || data?.character?.campaignId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ text: json.error || "Não foi possível ativar habilidade.", isError: true });
        return;
      }

      const result = json.data;
      setFeedback({
        text: `${result.nodeName} ativada!${
          result.manaCost > 0 ? ` (-${result.manaCost} Mana)` : ""
        }${result.rollExpression ? ` · Rolagem: ${result.rollExpression}` : ""}`,
      });

      if (typeof result.manaPointsCurrent === "number") {
        onCharacterUpdate?.({ manaPointsCurrent: result.manaPointsCurrent });
      }

      const activeCampId = campaignId || data?.character?.campaignId;
      if (activeCampId && socketCtx?.socket) {
        socketCtx.socket.emit("skill-tree-updated", {
          campaignId: activeCampId,
          characterId,
          action: "activate",
          summary: result.nodeName,
          log: result.log ?? null,
        });
      }
    } catch {
      setFeedback({ text: "Erro de conexão ao ativar habilidade.", isError: true });
    } finally {
      setActivatingNodeId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dominant-border bg-secondary-card/60 py-12">
        <Spinner size="md" />
        <span className="text-xs text-secondary-muted">Carregando Árvore de Habilidades...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-800/60 bg-rose-950/30 p-4 text-center text-xs text-rose-300 space-y-2">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void loadSkillTree()}
          className="rounded-md border border-rose-700 bg-rose-900/50 px-3 py-1 font-semibold text-white hover:bg-rose-800 cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!tree || !snapshot) {
    return (
      <div className="rounded-xl border border-dominant-border bg-secondary-card/70 p-6 text-center space-y-2">
        <GitBranch size={24} className="mx-auto text-secondary-muted" aria-hidden="true" />
        <p className="text-sm font-semibold text-secondary-pure">
          Nenhuma classe vinculada a este personagem
        </p>
        <p className="text-xs text-secondary-muted">
          Defina uma classe na ficha para desbloquear sua Árvore de Habilidades.
        </p>
      </div>
    );
  }

  // Chips de resumo de bônus acumulados
  const bonusChips: string[] = [];
  if (activeEffects) {
    for (const [attr, val] of Object.entries(activeEffects.attributeBonuses)) {
      if (val !== 0) bonusChips.push(`${val > 0 ? "+" : ""}${val} ${attr.toUpperCase().slice(0, 3)}`);
    }
    if (activeEffects.statBonuses.hp_max) bonusChips.push(`+${activeEffects.statBonuses.hp_max} HP`);
    if (activeEffects.statBonuses.mana_max)
      bonusChips.push(`+${activeEffects.statBonuses.mana_max} Mana`);
    if (activeEffects.statBonuses.block)
      bonusChips.push(`+${activeEffects.statBonuses.block} Bloqueio`);
    if (activeEffects.statBonuses.speed)
      bonusChips.push(`+${activeEffects.statBonuses.speed} Desl.`);
  }

  const content = (
    <div
      data-testid="character-skill-tree-tab"
      className={`flex flex-col gap-3 ${
        isFullscreen
          ? "fixed inset-0 z-50 overflow-y-auto bg-dominant-deep p-4"
          : ""
      }`}
    >
      {/* Header Compacto: Título, Pontos Disponíveis, Rascunho e Bônus */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dominant-border bg-secondary-card p-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <GitBranch size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold text-secondary-pure truncate">{tree.name}</h3>
            {data?.character?.className && (
              <span className="rounded-full border border-secondary-border bg-dominant-deep px-2 py-0.5 text-[10px] font-semibold text-secondary-muted">
                {data.character.className} · Nv {effectiveLevel}
              </span>
            )}
          </div>
          {bonusChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {bonusChips.map((chip) => (
                <span
                  key={chip}
                  className="rounded border border-emerald-700/50 bg-emerald-950/50 px-1.5 py-0.2 text-[10px] font-semibold tabular-nums text-emerald-300"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            data-testid="skill-tree-points-badge"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums ${
              snapshot.remainingPoints > 0
                ? "border-amber-400/70 bg-amber-950/50 text-amber-200"
                : "border-secondary-border bg-dominant-deep text-secondary-muted"
            }`}
          >
            <Sparkles size={13} aria-hidden="true" className="text-amber-400" />
            <span>
              {snapshot.remainingPoints}{" "}
              {snapshot.remainingPoints === 1 ? "ponto disponível" : "pontos disponíveis"}
            </span>
            <span className="text-[10px] font-normal text-secondary-muted">
              ({snapshot.spentPoints}/{snapshot.totalPoints})
            </span>
          </div>

          {isFullscreen && (
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              aria-label="Fechar tela cheia"
              className="rounded-lg border border-secondary-border bg-dominant-deep p-1.5 text-secondary-muted hover:text-secondary-pure cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Feedback de sucesso/erro */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
            feedback.isError
              ? "border-rose-700/60 bg-rose-950/50 text-rose-200"
              : "border-emerald-700/60 bg-emerald-950/50 text-emerald-200"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Barra de Ações do Rascunho */}
      {draftAllocations.length > 0 && (
        <div
          data-testid="skill-tree-draft-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/60 bg-amber-950/35 px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-2 text-amber-200">
            <Sparkles size={14} className="shrink-0 text-amber-400" aria-hidden="true" />
            <span>
              <strong>Rascunho:</strong> {snapshot.draftDeltaPoints}{" "}
              {snapshot.draftDeltaPoints === 1 ? "ponto" : "pontos"} em prévia
              {snapshot.newlySealedByDraft.length > 0 && (
                <span className="ml-1.5 font-semibold text-rose-300">
                  · Selará {snapshot.newlySealedByDraft.length} nó(s) permanentemente
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="skill-tree-discard-draft"
              disabled={isCommitting}
              onClick={() => setDraftRanks({})}
              className="inline-flex items-center gap-1 rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1 text-xs font-semibold text-secondary-pure hover:border-rose-500 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Descartar</span>
            </button>
            <button
              type="button"
              data-testid="skill-tree-confirm-draft"
              disabled={isCommitting}
              onClick={handleRequestCommit}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Check size={13} aria-hidden="true" />
              <span>
                {isCommitting
                  ? "Salvando..."
                  : `Confirmar Escolhas (${snapshot.draftDeltaPoints} pts)`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Grid Canvas + Painel Lateral de Inspeção do Nó */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_290px]">
        <SkillTreeCanvas
          nodes={tree.nodes}
          edges={tree.edges}
          layoutMode={tree.layoutMode}
          mode="player"
          nodeStates={snapshot.nodeStates}
          selectedNodeId={selectedNodeId}
          onSelectNode={(id) => setSelectedNodeId(id)}
          onNodeAction={handleToggleOrIncrementDraft}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
        />

        {/* Painel de Inspeção do Nó Selecionado */}
        <div
          data-testid="skill-tree-inspector"
          className="flex flex-col justify-between rounded-xl border border-dominant-border bg-secondary-card p-3 text-xs space-y-3"
        >
          {selectedNode && selectedNodeState ? (
            <>
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 bg-dominant-deep"
                    style={{ borderColor: selectedNode.branchColor }}
                  >
                    <SkillTreeIcon
                      name={selectedNode.icon}
                      size={20}
                      className="text-secondary-pure"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm text-secondary-pure leading-tight">
                      {selectedNode.name}
                    </h4>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-secondary-muted">
                      {selectedNode.branchName && <span>{selectedNode.branchName}</span>}
                      <span>· Nv {selectedNode.minLevel}+</span>
                      <span>· Custo {selectedNode.pointCost} pt</span>
                      {selectedNode.maxRank > 1 && (
                        <span className="font-semibold text-accent-hover tabular-nums">
                          · Rank {selectedNodeState.effectiveRank}/{selectedNode.maxRank}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {selectedNode.description && (
                  <p className="text-xs text-secondary-offwhite leading-relaxed">
                    {selectedNode.description}
                  </p>
                )}

                {/* Efeitos estruturados */}
                {selectedNode.effects.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-dominant-border bg-dominant-deep/70 p-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
                      Efeitos Mecânicos
                    </span>
                    <ul className="space-y-1">
                      {selectedNode.effects.map((ef, idx) => (
                        <li key={idx} className="flex items-start gap-1.5 text-[11px] text-emerald-300">
                          <Sparkles size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>
                            {formatSkillEffectLabel(
                              ef,
                              Math.max(1, selectedNodeState.effectiveRank),
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Aviso de Escolha Exclusiva */}
                {selectedNode.exclusiveGroup && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/35 p-2 text-[11px] text-amber-200">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
                    <div>
                      <p className="font-bold">Escolha Mutuamente Exclusiva</p>
                      <p className="text-[10px] text-amber-200/85">
                        Confirmar este caminho bloqueia permanentemente as rotas concorrentes.
                        Apenas o Mestre pode conceder Respec.
                      </p>
                    </div>
                  </div>
                )}

                {/* Razões de bloqueio */}
                {selectedNodeState.lockReasons.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-rose-800/40 bg-rose-950/30 p-2 text-[11px] text-rose-300">
                    {selectedNodeState.lockReasons.map((reason, idx) => (
                      <div key={idx} className="flex items-start gap-1.5">
                        <Lock size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{reason}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Botões de Ação no Nó Selecionado */}
              <div className="flex items-center gap-1.5 pt-2 border-t border-dominant-border">
                {(selectedNodeState.state === "available" ||
                  ((selectedNodeState.state === "unlocked" ||
                    selectedNodeState.state === "draft") &&
                    selectedNodeState.canUpgrade)) && (
                  <button
                    type="button"
                    data-testid="skill-inspector-add-draft"
                    onClick={() => handleToggleOrIncrementDraft(selectedNode.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>
                      {selectedNodeState.effectiveRank > 0
                        ? `Subir Rank (${selectedNodeState.effectiveRank + 1}/${selectedNode.maxRank})`
                        : `Selecionar (${selectedNode.pointCost} pt)`}
                    </span>
                  </button>
                )}

                {selectedNodeState.draftRank > selectedNodeState.committedRank && (
                  <button
                    type="button"
                    data-testid="skill-inspector-remove-draft"
                    onClick={() => handleDecrementDraft(selectedNode.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-rose-500 cursor-pointer"
                  >
                    <Minus size={13} aria-hidden="true" />
                    <span>Desfazer</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center text-secondary-muted">
              <GitBranch size={22} className="text-accent/60" aria-hidden="true" />
              <p className="font-semibold text-secondary-pure">Explore sua Constelação</p>
              <p className="text-[11px]">
                Clique em qualquer nó disponível para adicioná-lo ao rascunho ou inspecionar seus
                bônus e pré-requisitos.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Habilidades Ativas & Reações Desbloqueadas */}
      {committedEffects && committedEffects.activeAbilities.length > 0 && (
        <div
          data-testid="skill-tree-active-abilities"
          className="rounded-xl border border-dominant-border bg-secondary-card p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-secondary-muted">
              <Zap size={13} className="text-amber-400" aria-hidden="true" />
              <span>Habilidades Ativas &amp; Reações Desbloqueadas</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {committedEffects.activeAbilities.map((ability) => {
              const manaCost = ability.resourceConfig.manaCost ?? 0;
              return (
                <div
                  key={ability.nodeId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-dominant-border bg-dominant-deep/85 p-2.5 text-xs"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                      style={{ borderColor: ability.branchColor }}
                    >
                      <SkillTreeIcon name={ability.icon} size={15} className="text-secondary-pure" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-secondary-pure truncate">
                          {ability.name}
                        </span>
                        <span className="rounded bg-accent/20 px-1.5 py-0.2 text-[9px] font-semibold text-accent-hover">
                          {ability.activationType === "reaction" ? "Reação" : "Ativa"}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-secondary-muted">
                        {manaCost > 0 && <span className="text-sky-300">{manaCost} Mana</span>}
                        {ability.resourceConfig.rollExpression && (
                          <span className="text-amber-300">
                            {ability.resourceConfig.rollExpression}
                          </span>
                        )}
                        {ability.resourceConfig.usesPerRest && (
                          <span>{ability.resourceConfig.usesPerRest}x / descanso</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`skill-activate-${ability.nodeId}`}
                    disabled={activatingNodeId === ability.nodeId}
                    onClick={() => void handleActivateAbility(ability.nodeId)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <Flame size={12} aria-hidden="true" />
                    <span>{activatingNodeId === ability.nodeId ? "..." : "Ativar"}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Trava Permanente em Escolhas Exclusivas */}
      {showExclusiveModal && draftValidation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar escolha permanente"
          data-testid="skill-tree-exclusive-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-500/60 bg-secondary-card p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/50 bg-amber-950/60 text-amber-300">
                <ShieldAlert size={20} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-secondary-pure">
                  Confirmar Trava Permanente?
                </h4>
                <p className="text-xs text-secondary-muted">
                  Você está escolhendo uma especialização exclusiva. Esta decisão é permanente e só
                  poderá ser revertida se o Mestre conceder um Respec.
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="rounded-lg border border-emerald-700/50 bg-emerald-950/30 p-2.5">
                <p className="mb-1 text-[10px] font-bold uppercase text-emerald-300">
                  Será Desbloqueado ({draftValidation.totalCost} pts)
                </p>
                <ul className="space-y-0.5 text-emerald-100">
                  {draftAllocations.map((alloc) => (
                    <li key={alloc.nodeId}>
                      • {nodeMap.get(alloc.nodeId)?.name ?? alloc.nodeId}
                      {alloc.rank > 1 ? ` (Rank ${alloc.rank})` : ""}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-rose-700/50 bg-rose-950/30 p-2.5">
                <p className="mb-1 text-[10px] font-bold uppercase text-rose-300">
                  Será Selado Permanentemente ({draftValidation.newlyLockedExclusiveNodes.length})
                </p>
                <ul className="max-h-32 overflow-y-auto space-y-0.5 text-rose-200">
                  {draftValidation.newlyLockedExclusiveNodes.map((id) => (
                    <li key={id}>• {nodeMap.get(id)?.name ?? id}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-dominant-border">
              <button
                type="button"
                disabled={isCommitting}
                onClick={() => setShowExclusiveModal(false)}
                className="rounded-lg border border-secondary-border bg-dominant-deep px-3 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent cursor-pointer"
              >
                Voltar ao Rascunho
              </button>
              <button
                type="button"
                data-testid="skill-tree-confirm-permanent-btn"
                disabled={isCommitting}
                onClick={() => void executeCommit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
              >
                <Lock size={13} aria-hidden="true" />
                <span>{isCommitting ? "Confirmando..." : "Confirmar Escolha Permanente"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return content;
}
