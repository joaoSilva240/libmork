// =============================================================================
// Libmork — Motor Puro da Árvore de Habilidades (DAG, Exclusividade, Efeitos, Layout)
// Compartilhado entre Cliente e Servidor (Zero dependências de DOM/DB).
// =============================================================================

import {
  SKILL_ATTRIBUTE_KEYS,
  SKILL_STAT_KEYS,
  type AggregatedSkillTreeEffects,
  type CharacterSkillAllocationDTO,
  type ComputedSkillNodeState,
  type DraftCommitValidationResult,
  type SkillAttributeKey,
  type SkillNodeType,
  type SkillNodeVisualState,
  type SkillStatKey,
  type SkillTreeEdgeDTO,
  type SkillTreeNodeDTO,
  type SkillTreePointsConfig,
  type SkillTreeStateSnapshot,
  type TreeIntegrityReport,
} from "./types";

export type EngineEdge = Pick<SkillTreeEdgeDTO, "sourceNodeId" | "targetNodeId"> & {
  id?: string;
};

export interface ComputeNodeStatesInput {
  nodes: SkillTreeNodeDTO[];
  edges: EngineEdge[];
  level: number;
  treeConfig?: SkillTreePointsConfig | null;
  bonusSkillPoints?: number;
  committedAllocations: CharacterSkillAllocationDTO[];
  draftAllocations?: CharacterSkillAllocationDTO[];
}

export interface ValidateDraftCommitInput extends ComputeNodeStatesInput {
  draftAllocations: CharacterSkillAllocationDTO[];
}

/**
 * Calcula o orçamento total de pontos de habilidade de um personagem.
 * Regra padrão: 1 ponto por nível (Nv 1 = 1 ponto + nó raiz grátis com pointCost 0)
 * somado a `bonusSkillPoints` concedidos pelo Mestre.
 */
export function calculateTotalSkillPoints(
  level: number,
  treeConfig?: SkillTreePointsConfig | null,
  bonusSkillPoints = 0,
): number {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const defaultPerLevel = Math.max(
    0,
    Math.floor(Number.isFinite(treeConfig?.pointsPerLevel) ? (treeConfig?.pointsPerLevel ?? 1) : 1),
  );
  const safeBonus = Math.floor(Number.isFinite(bonusSkillPoints) ? bonusSkillPoints : 0);

  const byLevel = treeConfig?.pointsByLevel;
  let fromLevels = 0;

  if (byLevel && typeof byLevel === "object" && Object.keys(byLevel).length > 0) {
    for (let lvl = 1; lvl <= safeLevel; lvl++) {
      const configured = byLevel[String(lvl)];
      const gain =
        typeof configured === "number" && Number.isFinite(configured)
          ? Math.max(0, Math.floor(configured))
          : defaultPerLevel;
      fromLevels += gain;
    }
  } else {
    fromLevels = safeLevel * defaultPerLevel;
  }

  return Math.max(0, fromLevels + safeBonus);
}

/**
 * Calcula quantos pontos de habilidade foram gastos em uma lista de alocações.
 * Nós raiz com `pointCost === 0` não consomem pontos.
 */
export function calculateSpentSkillPoints(
  nodes: Pick<SkillTreeNodeDTO, "id" | "nodeType" | "pointCost">[],
  allocations: Pick<CharacterSkillAllocationDTO, "nodeId" | "rank">[],
): number {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  let spent = 0;

  for (const alloc of allocations) {
    const rank = Math.max(0, Math.floor(Number.isFinite(alloc.rank) ? alloc.rank : 0));
    if (rank <= 0) continue;
    const node = nodeMap.get(alloc.nodeId);
    if (!node) continue;
    const cost = Math.max(0, Math.floor(node.pointCost));
    if (node.nodeType === "root" && cost === 0) continue;
    spent += cost * rank;
  }

  return spent;
}

/**
 * Detecta ciclos em um grafo dirigido (DAG) de habilidades.
 */
export function detectCycle(
  nodes: Pick<SkillTreeNodeDTO, "id">[],
  edges: EngineEdge[],
): { hasCycle: boolean; cycleNodeIds: string[] } {
  const validNodeIds = new Set(nodes.map((n) => n.id));
  const adjacency = new Map<string, string[]>();

  for (const id of validNodeIds) {
    adjacency.set(id, []);
  }
  for (const edge of edges) {
    if (validNodeIds.has(edge.sourceNodeId) && validNodeIds.has(edge.targetNodeId)) {
      adjacency.get(edge.sourceNodeId)!.push(edge.targetNodeId);
    }
  }

  // 0 = não visitado, 1 = na pilha atual, 2 = finalizado
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycleSet = new Set<string>();

  const dfs = (nodeId: string) => {
    state.set(nodeId, 1);
    stack.push(nodeId);

    for (const nextId of adjacency.get(nodeId) ?? []) {
      const nextState = state.get(nextId) ?? 0;
      if (nextState === 1) {
        const startIdx = stack.indexOf(nextId);
        if (startIdx >= 0) {
          for (let i = startIdx; i < stack.length; i++) {
            cycleSet.add(stack[i]);
          }
        } else {
          cycleSet.add(nextId);
        }
      } else if (nextState === 0) {
        dfs(nextId);
      }
    }

    stack.pop();
    state.set(nodeId, 2);
  };

  for (const id of validNodeIds) {
    if ((state.get(id) ?? 0) === 0) {
      dfs(id);
    }
  }

  const cycleNodeIds = Array.from(cycleSet);
  return {
    hasCycle: cycleNodeIds.length > 0,
    cycleNodeIds,
  };
}

/**
 * Valida a integridade estrutural de uma árvore de habilidades (ciclos, órfãos,
 * arestas quebradas, slugs duplicados e avisos de orçamento até Nv 20).
 */
export function validateTreeIntegrity(
  nodes: SkillTreeNodeDTO[],
  edges: EngineEdge[],
  treeConfig?: SkillTreePointsConfig | null,
): TreeIntegrityReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  // 1. Slugs duplicados
  const seenSlugs = new Set<string>();
  const duplicateSlugsSet = new Set<string>();
  for (const node of nodes) {
    if (seenSlugs.has(node.slug)) {
      duplicateSlugsSet.add(node.slug);
    }
    seenSlugs.add(node.slug);
  }
  const duplicateSlugs = Array.from(duplicateSlugsSet);
  if (duplicateSlugs.length > 0) {
    errors.push(`Slugs duplicados encontrados: ${duplicateSlugs.join(", ")}.`);
  }

  // 2. Arestas quebradas ou auto-laços
  const brokenEdgeIds: string[] = [];
  const outgoing = new Map<string, string[]>();
  for (const node of nodes) outgoing.set(node.id, []);

  edges.forEach((edge, idx) => {
    const edgeId = edge.id ?? `edge-${idx}`;
    const sourceExists = nodeMap.has(edge.sourceNodeId);
    const targetExists = nodeMap.has(edge.targetNodeId);
    if (!sourceExists || !targetExists || edge.sourceNodeId === edge.targetNodeId) {
      brokenEdgeIds.push(edgeId);
      return;
    }
    outgoing.get(edge.sourceNodeId)!.push(edge.targetNodeId);
  });

  if (brokenEdgeIds.length > 0) {
    errors.push(`${brokenEdgeIds.length} conexão(ões) inválida(s) ou com auto-referência.`);
  }

  // 3. Ciclos
  const { hasCycle, cycleNodeIds } = detectCycle(nodes, edges);
  if (hasCycle) {
    errors.push(`Ciclo detectado na árvore envolvendo ${cycleNodeIds.length} nó(s).`);
  }

  // 4. Raízes e nós órfãos/inatingíveis
  const rootNodes = nodes.filter((n) => n.nodeType === "root");
  if (nodes.length > 0 && rootNodes.length === 0) {
    errors.push("A árvore precisa de pelo menos 1 nó Raiz (nodeType = 'root').");
  }

  const visited = new Set<string>();
  const queue: string[] = rootNodes.map((r) => r.id);
  for (const id of queue) visited.add(id);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const childId of outgoing.get(curr) ?? []) {
      if (!visited.has(childId)) {
        visited.add(childId);
        queue.push(childId);
      }
    }
  }

  const orphanNodeIds = nodes
    .filter((n) => n.nodeType !== "root" && !visited.has(n.id))
    .map((n) => n.id);

  if (orphanNodeIds.length > 0) {
    warnings.push(
      `${orphanNodeIds.length} nó(s) não alcançável(is) a partir da raiz.`,
    );
  }

  // 5. Orçamento até nível 20
  const maxPointsAt20 = calculateTotalSkillPoints(20, treeConfig, 0);
  const expensiveNodes = nodes.filter((n) => n.pointCost > maxPointsAt20);
  if (expensiveNodes.length > 0) {
    warnings.push(
      `${expensiveNodes.length} nó(s) custam mais pontos do que o orçamento máximo até o Nv 20 (${maxPointsAt20} pts).`,
    );
  }

  return {
    valid: errors.length === 0,
    hasCycle,
    cycleNodeIds,
    orphanNodeIds,
    brokenEdgeIds,
    duplicateSlugs,
    warnings,
    errors,
  };
}

function buildAdjacency(nodes: Pick<SkillTreeNodeDTO, "id">[], edges: EngineEdge[]) {
  const validIds = new Set(nodes.map((n) => n.id));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();

  for (const id of validIds) {
    incoming.set(id, []);
    outgoing.set(id, []);
  }

  for (const edge of edges) {
    if (
      edge.sourceNodeId !== edge.targetNodeId &&
      validIds.has(edge.sourceNodeId) &&
      validIds.has(edge.targetNodeId)
    ) {
      outgoing.get(edge.sourceNodeId)!.push(edge.targetNodeId);
      incoming.get(edge.targetNodeId)!.push(edge.sourceNodeId);
    }
  }

  return { incoming, outgoing };
}

/**
 * Calcula o conjunto de nós permanentemente selados a partir de um conjunto de nós escolhidos:
 * 1) Todos os irmãos em um mesmo `exclusiveGroup` que não foram escolhidos.
 * 2) Todos os descendentes que ficam sem nenhum caminho válido (propagação por `all` / `any`).
 */
function computeSealedNodeSet(
  nodes: SkillTreeNodeDTO[],
  incoming: Map<string, string[]>,
  chosenIds: Set<string>,
): Set<string> {
  const activeExclusiveGroups = new Map<string, Set<string>>();

  for (const node of nodes) {
    if (chosenIds.has(node.id) && node.exclusiveGroup) {
      const key = node.exclusiveGroup.trim();
      if (!key) continue;
      if (!activeExclusiveGroups.has(key)) {
        activeExclusiveGroups.set(key, new Set());
      }
      activeExclusiveGroups.get(key)!.add(node.id);
    }
  }

  const sealed = new Set<string>();

  for (const node of nodes) {
    if (!node.exclusiveGroup) continue;
    const key = node.exclusiveGroup.trim();
    const chosenInGroup = activeExclusiveGroups.get(key);
    if (chosenInGroup && !chosenInGroup.has(node.id) && !chosenIds.has(node.id)) {
      sealed.add(node.id);
    }
  }

  // Propagação em ponto fixo para descendentes que dependem de nós selados
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.nodeType === "root" || chosenIds.has(node.id) || sealed.has(node.id)) {
        continue;
      }
      const parents = incoming.get(node.id) ?? [];
      if (parents.length === 0) continue;

      const blockedByParents =
        node.prerequisiteMode === "all"
          ? parents.some((parentId) => sealed.has(parentId))
          : parents.every((parentId) => sealed.has(parentId));

      if (blockedByParents) {
        sealed.add(node.id);
        changed = true;
      }
    }
  }

  return sealed;
}

function isFreeAutoRoot(node: SkillTreeNodeDTO, safeLevel: number): boolean {
  return node.nodeType === "root" && node.pointCost <= 0 && safeLevel >= node.minLevel;
}

/**
 * Calcula o estado visual e mecânico de todos os nós da árvore para um personagem,
 * combinando alocações já confirmadas e o rascunho em andamento.
 */
export function computeNodeStates({
  nodes,
  edges,
  level,
  treeConfig,
  bonusSkillPoints = 0,
  committedAllocations,
  draftAllocations = [],
}: ComputeNodeStatesInput): SkillTreeStateSnapshot {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const { incoming } = buildAdjacency(nodes, edges);

  const committedRankMap = new Map<string, number>();
  for (const alloc of committedAllocations) {
    const rank = Math.max(0, Math.floor(alloc.rank));
    if (rank > 0 && nodeMap.has(alloc.nodeId)) {
      committedRankMap.set(alloc.nodeId, Math.max(committedRankMap.get(alloc.nodeId) ?? 0, rank));
    }
  }

  const draftRankMap = new Map<string, number>();
  for (const alloc of draftAllocations) {
    const rank = Math.max(0, Math.floor(alloc.rank));
    if (rank > 0 && nodeMap.has(alloc.nodeId)) {
      draftRankMap.set(alloc.nodeId, Math.max(draftRankMap.get(alloc.nodeId) ?? 0, rank));
    }
  }

  const effectiveRankMap = new Map<string, number>();
  const committedChosenIds = new Set<string>();
  const effectiveChosenIds = new Set<string>();

  for (const node of nodes) {
    const committedRank = committedRankMap.get(node.id) ?? 0;
    const draftRank = draftRankMap.get(node.id) ?? 0;
    const freeRoot = isFreeAutoRoot(node, safeLevel);
    const effectiveCommitted = freeRoot ? Math.max(1, committedRank) : committedRank;
    const effectiveRank = Math.max(effectiveCommitted, draftRank);

    if (effectiveCommitted > 0) committedChosenIds.add(node.id);
    if (effectiveRank > 0) {
      effectiveChosenIds.add(node.id);
      effectiveRankMap.set(node.id, effectiveRank);
    }
  }

  const totalPoints = calculateTotalSkillPoints(safeLevel, treeConfig, bonusSkillPoints);

  const committedNormalized = Array.from(committedRankMap.entries()).map(([nodeId, rank]) => ({
    nodeId,
    rank,
  }));
  const effectiveNormalized = Array.from(effectiveRankMap.entries()).map(([nodeId, rank]) => ({
    nodeId,
    rank,
  }));

  const committedSpentPoints = calculateSpentSkillPoints(nodes, committedNormalized);
  const spentPoints = calculateSpentSkillPoints(nodes, effectiveNormalized);
  const draftDeltaPoints = Math.max(0, spentPoints - committedSpentPoints);
  const remainingPoints = Math.max(0, totalPoints - spentPoints);

  const committedSealed = computeSealedNodeSet(nodes, incoming, committedChosenIds);
  const effectiveSealed = computeSealedNodeSet(nodes, incoming, effectiveChosenIds);
  const newlySealedByDraft = Array.from(effectiveSealed).filter((id) => !committedSealed.has(id));

  const nodeStates: Record<string, ComputedSkillNodeState> = {};

  for (const node of nodes) {
    const committedRank = committedRankMap.get(node.id) ?? 0;
    const freeRoot = isFreeAutoRoot(node, safeLevel);
    const baseCommitted = freeRoot ? Math.max(1, committedRank) : committedRank;
    const draftRank = draftRankMap.get(node.id) ?? 0;
    const effectiveRank = effectiveRankMap.get(node.id) ?? 0;
    const parents = incoming.get(node.id) ?? [];

    const lockReasons: string[] = [];
    let state: SkillNodeVisualState;
    let canUpgrade = false;

    if (effectiveSealed.has(node.id)) {
      state = "sealed_permanent";
      lockReasons.push("Bloqueado permanentemente por escolha exclusiva.");
    } else if (draftRank > baseCommitted) {
      state = "draft";
      canUpgrade =
        effectiveRank < node.maxRank &&
        remainingPoints >= node.pointCost &&
        safeLevel >= node.minLevel;
    } else if (baseCommitted > 0) {
      state = "unlocked";
      canUpgrade =
        effectiveRank < node.maxRank &&
        remainingPoints >= node.pointCost &&
        safeLevel >= node.minLevel;
    } else {
      // Verifica pré-requisitos, nível mínimo e pontos
      if (safeLevel < node.minLevel) {
        lockReasons.push(`Requer nível ${node.minLevel}.`);
      }

      if (node.nodeType !== "root" && parents.length > 0) {
        const unlockedParents = parents.filter((parentId) => effectiveChosenIds.has(parentId));
        const prereqMet =
          node.prerequisiteMode === "all"
            ? unlockedParents.length === parents.length
            : unlockedParents.length > 0;

        if (!prereqMet) {
          const missingNames = parents
            .filter((parentId) => !effectiveChosenIds.has(parentId))
            .map((parentId) => nodeMap.get(parentId)?.name ?? parentId);
          lockReasons.push(
            node.prerequisiteMode === "all"
              ? `Requer todos os pré-requisitos: ${missingNames.join(", ")}.`
              : `Requer pré-requisito: ${missingNames.join(" ou ")}.`,
          );
        }
      }

      if (remainingPoints < node.pointCost) {
        lockReasons.push(
          `Pontos insuficientes (requer ${node.pointCost} ${node.pointCost === 1 ? "ponto" : "pontos"}).`,
        );
      }

      state = lockReasons.length === 0 ? "available" : "locked";
    }

    // Calcula quais nós serão permanentemente selados se este nó exclusivo for escolhido
    let willSealNodeIds: string[] = [];
    if (node.exclusiveGroup && !effectiveSealed.has(node.id) && baseCommitted === 0) {
      const hypotheticalChosen = new Set(effectiveChosenIds);
      hypotheticalChosen.add(node.id);
      const hypotheticalSealed = computeSealedNodeSet(nodes, incoming, hypotheticalChosen);
      willSealNodeIds = Array.from(hypotheticalSealed).filter((id) => !committedSealed.has(id));
    }

    nodeStates[node.id] = {
      nodeId: node.id,
      state,
      committedRank: baseCommitted,
      draftRank,
      effectiveRank,
      maxRank: node.maxRank,
      canUpgrade,
      isFreeRoot: freeRoot,
      lockReasons,
      willSealNodeIds,
    };
  }

  return {
    totalPoints,
    committedSpentPoints,
    draftDeltaPoints,
    spentPoints,
    remainingPoints,
    nodeStates,
    newlySealedByDraft,
  };
}

/**
 * Valida integralmente um commit de rascunho de pontos (executado no cliente
 * antes da confirmação e reexecutado autoritativamente no servidor).
 */
export function validateDraftCommit({
  nodes,
  edges,
  level,
  treeConfig,
  bonusSkillPoints = 0,
  committedAllocations,
  draftAllocations,
}: ValidateDraftCommitInput): DraftCommitValidationResult {
  const errors: string[] = [];
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const { incoming } = buildAdjacency(nodes, edges);

  const committedMap = new Map<string, CharacterSkillAllocationDTO>();
  for (const alloc of committedAllocations) {
    if (alloc.rank > 0) {
      committedMap.set(alloc.nodeId, alloc);
    }
  }

  // Constrói mapa alvo final combinando committed + draft
  const finalRankMap = new Map<string, number>();
  for (const [nodeId, alloc] of committedMap.entries()) {
    finalRankMap.set(nodeId, Math.floor(alloc.rank));
  }

  // Valida cada entrada do rascunho
  const seenDraftIds = new Set<string>();
  for (const draft of draftAllocations) {
    if (seenDraftIds.has(draft.nodeId)) {
      errors.push(`Nó duplicado no rascunho: ${draft.nodeId}.`);
      continue;
    }
    seenDraftIds.add(draft.nodeId);

    const node = nodeMap.get(draft.nodeId);
    if (!node) {
      errors.push(`Nó inexistente nesta árvore: ${draft.nodeId}.`);
      continue;
    }

    const rank = Math.floor(draft.rank);
    if (!Number.isFinite(draft.rank) || rank < 1) {
      errors.push(`Rank inválido para "${node.name}".`);
      continue;
    }

    if (rank > node.maxRank) {
      errors.push(`"${node.name}" excede o rank máximo (${node.maxRank}).`);
      continue;
    }

    const committed = committedMap.get(draft.nodeId);
    if (committed && committed.lockedPermanent !== false && rank < committed.rank) {
      errors.push(`Não é permitido reduzir o rank de "${node.name}" (trava permanente).`);
      continue;
    }

    const isIncreasing = !committed || rank > committed.rank;
    if (isIncreasing && safeLevel < node.minLevel) {
      errors.push(`"${node.name}" exige nível mínimo ${node.minLevel}.`);
    }

    finalRankMap.set(draft.nodeId, rank);
  }

  // Verifica se algum nó permanentemente travado foi removido inadvertidamente
  for (const [nodeId, committed] of committedMap.entries()) {
    const finalRank = finalRankMap.get(nodeId) ?? 0;
    if (committed.lockedPermanent !== false && finalRank < committed.rank) {
      const node = nodeMap.get(nodeId);
      errors.push(
        `Nó "${node?.name ?? nodeId}" possui trava permanente e não pode ser removido.`,
      );
    }
  }

  // Inclui raízes gratuitas válidas como desbloqueadas no conjunto de alcance
  const finalChosenIds = new Set<string>();
  const committedChosenIds = new Set<string>();

  for (const node of nodes) {
    const freeRoot = isFreeAutoRoot(node, safeLevel);
    if (freeRoot || committedMap.has(node.id)) {
      committedChosenIds.add(node.id);
    }
    if (freeRoot || (finalRankMap.get(node.id) ?? 0) > 0) {
      finalChosenIds.add(node.id);
    }
  }

  // Verifica violações de exclusividade mútua no conjunto final
  const groupChoices = new Map<string, SkillTreeNodeDTO[]>();
  for (const nodeId of finalChosenIds) {
    const node = nodeMap.get(nodeId);
    if (!node?.exclusiveGroup) continue;
    const key = node.exclusiveGroup.trim();
    if (!key) continue;
    if (!groupChoices.has(key)) groupChoices.set(key, []);
    groupChoices.get(key)!.push(node);
  }
  for (const [group, chosenList] of groupChoices.entries()) {
    if (chosenList.length > 1) {
      errors.push(
        `Conflito de escolha exclusiva no grupo "${group}": ${chosenList
          .map((n) => n.name)
          .join(" e ")} não podem ser escolhidos juntos.`,
      );
    }
  }

  // Verifica pré-requisitos em ordem topológica (impede destravar ilhas/ciclos desconexos)
  const verifiedUnlocked = new Set<string>();
  for (const node of nodes) {
    if (finalChosenIds.has(node.id) && node.nodeType === "root") {
      verifiedUnlocked.add(node.id);
    }
  }

  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const nodeId of finalChosenIds) {
      if (verifiedUnlocked.has(nodeId)) continue;
      const node = nodeMap.get(nodeId);
      if (!node) continue;

      const parents = incoming.get(nodeId) ?? [];
      const prereqSatisfied =
        parents.length === 0
          ? true
          : node.prerequisiteMode === "all"
            ? parents.every((parentId) => verifiedUnlocked.has(parentId))
            : parents.some((parentId) => verifiedUnlocked.has(parentId));

      if (prereqSatisfied) {
        verifiedUnlocked.add(nodeId);
        progressed = true;
      }
    }
  }

  for (const nodeId of finalChosenIds) {
    if (!verifiedUnlocked.has(nodeId)) {
      const node = nodeMap.get(nodeId);
      errors.push(`Pré-requisitos não atendidos para "${node?.name ?? nodeId}".`);
    }
  }

  // Valida orçamento de pontos
  const totalPoints = calculateTotalSkillPoints(safeLevel, treeConfig, bonusSkillPoints);
  const committedSpent = calculateSpentSkillPoints(nodes, committedAllocations);
  const finalAllocations = Array.from(finalRankMap.entries()).map(([nodeId, rank]) => ({
    nodeId,
    rank,
  }));
  const finalSpent = calculateSpentSkillPoints(nodes, finalAllocations);

  if (finalSpent > totalPoints) {
    errors.push(
      `Pontos de habilidade insuficientes: gasto total (${finalSpent}) excede o disponível (${totalPoints}).`,
    );
  }

  const committedSealed = computeSealedNodeSet(nodes, incoming, committedChosenIds);
  const finalSealed = computeSealedNodeSet(nodes, incoming, finalChosenIds);
  const newlyLockedExclusiveNodes = Array.from(finalSealed).filter(
    (id) => !committedSealed.has(id),
  );

  return {
    valid: errors.length === 0,
    errors,
    newlyLockedExclusiveNodes,
    totalCost: Math.max(0, finalSpent - committedSpent),
  };
}

/**
 * Agrega todos os efeitos mecânicos e habilidades ativas/reação dos nós desbloqueados,
 * escalando bônus numéricos pelo rank atual quando `perRank !== false`.
 */
export function computeSkillTreeEffects(
  nodes: SkillTreeNodeDTO[],
  allocations: Array<
    Pick<CharacterSkillAllocationDTO, "nodeId" | "rank"> & { usesRemaining?: number | null }
  >,
): AggregatedSkillTreeEffects {
  const attributeBonuses = Object.fromEntries(
    SKILL_ATTRIBUTE_KEYS.map((key) => [key, 0]),
  ) as Record<SkillAttributeKey, number>;

  const statBonuses = Object.fromEntries(
    SKILL_STAT_KEYS.map((key) => [key, 0]),
  ) as Record<SkillStatKey, number>;

  const grantedItems: AggregatedSkillTreeEffects["grantedItems"] = [];
  const grantedSkills: AggregatedSkillTreeEffects["grantedSkills"] = [];
  const grantedSpells: AggregatedSkillTreeEffects["grantedSpells"] = [];
  const conditionImmunities: AggregatedSkillTreeEffects["conditionImmunities"] = [];
  const rollModifiers: AggregatedSkillTreeEffects["rollModifiers"] = [];
  const narrativeEffects: AggregatedSkillTreeEffects["narrativeEffects"] = [];
  const activeAbilities: AggregatedSkillTreeEffects["activeAbilities"] = [];
  let maxSpellCircleUnlocked = 0;

  const seenItemKeys = new Set<string>();
  const seenSkillNames = new Set<string>();
  const seenSpellNames = new Set<string>();
  const seenImmunityNames = new Set<string>();

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  for (const alloc of allocations) {
    const rank = Math.max(0, Math.floor(alloc.rank));
    if (rank <= 0) continue;

    const node = nodeMap.get(alloc.nodeId);
    if (!node) continue;

    if (node.activationType === "active" || node.activationType === "reaction") {
      activeAbilities.push({
        nodeId: node.id,
        name: node.name,
        description: node.description,
        icon: node.icon,
        activationType: node.activationType,
        rank,
        maxRank: node.maxRank,
        usesRemaining: alloc.usesRemaining ?? null,
        branchName: node.branchName,
        branchColor: node.branchColor,
        resourceConfig: node.resourceConfig ?? {},
        effects: node.effects ?? [],
      });
    }

    for (const effect of node.effects ?? []) {
      switch (effect.type) {
        case "attribute_bonus": {
          const multiplier = effect.perRank === false ? 1 : rank;
          if (effect.attribute in attributeBonuses) {
            attributeBonuses[effect.attribute] += effect.value * multiplier;
          }
          break;
        }
        case "stat_bonus": {
          const multiplier = effect.perRank === false ? 1 : rank;
          if (effect.stat in statBonuses) {
            statBonuses[effect.stat] += effect.value * multiplier;
          }
          break;
        }
        case "grant_item": {
          const key = `${node.id}:${effect.itemName.trim().toLowerCase()}`;
          if (effect.itemName.trim() && !seenItemKeys.has(key)) {
            seenItemKeys.add(key);
            grantedItems.push({
              itemId: effect.itemId ?? null,
              itemName: effect.itemName.trim(),
              quantity: Math.max(1, Math.floor(effect.quantity ?? 1)),
              description: effect.description,
              hitRoll: effect.hitRoll ?? null,
              damageRoll: effect.damageRoll ?? null,
              sourceNodeId: node.id,
            });
          }
          break;
        }
        case "spell_circle_unlock": {
          const circle = Math.max(0, Math.floor(effect.maxCircle));
          if (circle > maxSpellCircleUnlocked) {
            maxSpellCircleUnlocked = circle;
          }
          break;
        }
        case "grant_skill": {
          const key = effect.skillName.trim().toLowerCase();
          if (key && !seenSkillNames.has(key)) {
            seenSkillNames.add(key);
            grantedSkills.push({
              skillId: effect.skillId ?? null,
              skillName: effect.skillName,
              sourceNodeId: node.id,
            });
          }
          break;
        }
        case "grant_spell": {
          const key = effect.spellName.trim().toLowerCase();
          if (key && !seenSpellNames.has(key)) {
            seenSpellNames.add(key);
            grantedSpells.push({
              spellId: effect.spellId ?? null,
              spellName: effect.spellName,
              sourceNodeId: node.id,
            });
          }
          break;
        }
        case "grant_condition_immunity": {
          const key = effect.conditionName.trim().toLowerCase();
          if (key && !seenImmunityNames.has(key)) {
            seenImmunityNames.add(key);
            conditionImmunities.push({
              conditionId: effect.conditionId ?? null,
              conditionName: effect.conditionName,
              sourceNodeId: node.id,
            });
          }
          break;
        }
        case "roll_modifier": {
          rollModifiers.push({
            scope: effect.scope,
            expression: effect.expression,
            label: effect.label,
            sourceNodeId: node.id,
            rank,
          });
          break;
        }
        case "narrative": {
          narrativeEffects.push({
            summary: effect.summary,
            sourceNodeId: node.id,
            sourceNodeName: node.name,
            rank,
          });
          break;
        }
      }
    }
  }

  return {
    attributeBonuses,
    statBonuses,
    grantedItems,
    grantedSkills,
    grantedSpells,
    conditionImmunities,
    maxSpellCircleUnlocked,
    rollModifiers,
    narrativeEffects,
    activeAbilities,
  };
}

export interface LayoutableNode {
  id: string;
  nodeType: SkillNodeType;
  branchName?: string | null;
  tier: number;
  x: number;
  y: number;
}

/**
 * Calcula posicionamento determinístico e livre de sobreposição em dois modos:
 * - `"radial"`: Constelação Radial (Albion / Path of Exile) — raiz no centro (0, 0),
 *   ramos distribuídos em setores angulares de 360° e camadas concêntricas por profundidade.
 * - `"vertical"`: Árvore hierárquica top-down por profundidade e ramo.
 */
export function applyLayout<T extends LayoutableNode>(
  nodes: T[],
  edges: EngineEdge[],
  mode: "radial" | "vertical",
): T[] {
  if (nodes.length === 0) return [];

  const { outgoing } = buildAdjacency(nodes, edges);
  const roots = nodes.filter((n) => n.nodeType === "root");

  // Profundidade via BFS a partir das raízes (fallback: Math.max(1, tier - 1))
  const depthMap = new Map<string, number>();
  const queue: string[] = [];

  for (const root of roots) {
    depthMap.set(root.id, 0);
    queue.push(root.id);
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currDepth = depthMap.get(curr) ?? 0;
    for (const childId of outgoing.get(curr) ?? []) {
      if (!depthMap.has(childId)) {
        depthMap.set(childId, currDepth + 1);
        queue.push(childId);
      }
    }
  }

  for (const node of nodes) {
    if (!depthMap.has(node.id)) {
      depthMap.set(node.id, node.nodeType === "root" ? 0 : Math.max(1, node.tier));
    }
  }

  // Agrupa nós não-raiz por ramo (ordem de aparição preservada)
  const branchOrder: string[] = [];
  const nodeBranch = new Map<string, string>();
  for (const node of nodes) {
    if (node.nodeType === "root") continue;
    const key = (node.branchName ?? "Geral").trim() || "Geral";
    nodeBranch.set(node.id, key);
    if (!branchOrder.includes(key)) {
      branchOrder.push(key);
    }
  }
  if (branchOrder.length === 0) {
    branchOrder.push("Geral");
  }

  const coords = new Map<string, { x: number; y: number }>();

  if (mode === "radial") {
    // Raízes no centro
    if (roots.length === 1) {
      coords.set(roots[0].id, { x: 0, y: 0 });
    } else {
      roots.forEach((root, idx) => {
        const angle = (2 * Math.PI * idx) / Math.max(1, roots.length) - Math.PI / 2;
        coords.set(root.id, {
          x: Math.round(Math.cos(angle) * 65),
          y: Math.round(Math.sin(angle) * 65),
        });
      });
    }

    const sectorSpan = (2 * Math.PI) / branchOrder.length;
    const ringStep = 175;

    branchOrder.forEach((branch, branchIdx) => {
      const centerAngle = -Math.PI / 2 + branchIdx * sectorSpan;
      const usableSpan = Math.min(sectorSpan * 0.78, Math.PI * 0.85);

      // Agrupa nós deste ramo por profundidade
      const byDepth = new Map<number, T[]>();
      for (const node of nodes) {
        if (node.nodeType === "root") continue;
        if (nodeBranch.get(node.id) !== branch) continue;
        const depth = Math.max(1, depthMap.get(node.id) ?? 1);
        if (!byDepth.has(depth)) byDepth.set(depth, []);
        byDepth.get(depth)!.push(node);
      }

      for (const [depth, ringNodes] of byDepth.entries()) {
        const radius = depth * ringStep;
        const count = ringNodes.length;
        ringNodes.forEach((node, idx) => {
          const offsetRatio = count === 1 ? 0 : idx / (count - 1) - 0.5;
          const angle = centerAngle + offsetRatio * usableSpan;
          coords.set(node.id, {
            x: Math.round(Math.cos(angle) * radius),
            y: Math.round(Math.sin(angle) * radius),
          });
        });
      }
    });
  } else {
    // Modo hierárquico vertical (top-down limpo por profundidade e ramo)
    const rowStep = 155;
    const branchSpacing = 260;
    const siblingSpacing = 130;

    roots.forEach((root, idx) => {
      const x = Math.round((idx - (roots.length - 1) / 2) * 180);
      coords.set(root.id, { x, y: 0 });
    });

    branchOrder.forEach((branch, branchIdx) => {
      const branchCenterX = (branchIdx - (branchOrder.length - 1) / 2) * branchSpacing;
      const byDepth = new Map<number, T[]>();

      for (const node of nodes) {
        if (node.nodeType === "root") continue;
        if (nodeBranch.get(node.id) !== branch) continue;
        const depth = Math.max(1, depthMap.get(node.id) ?? 1);
        if (!byDepth.has(depth)) byDepth.set(depth, []);
        byDepth.get(depth)!.push(node);
      }

      for (const [depth, levelNodes] of byDepth.entries()) {
        const count = levelNodes.length;
        levelNodes.forEach((node, idx) => {
          const localOffset = (idx - (count - 1) / 2) * siblingSpacing;
          coords.set(node.id, {
            x: Math.round(branchCenterX + localOffset),
            y: Math.round(depth * rowStep),
          });
        });
      }
    });
  }

  return nodes.map((node) => {
    const pos = coords.get(node.id) ?? { x: node.x || 0, y: node.y || 0 };
    return {
      ...node,
      x: Number.isFinite(pos.x) ? pos.x : 0,
      y: Number.isFinite(pos.y) ? pos.y : 0,
    };
  });
}
