// =============================================================================
// Libmork — Serviço de Servidor: Árvore de Habilidades de Classe
// Persistência transacional, auto-geração por template/benefícios,
// aplicação segura de deltas mecânicos e snapshots de Comunidade.
// =============================================================================

import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  campaigns,
  characterCampaigns,
  characterSkillNodes,
  characterSkills,
  characterSpells,
  characters,
  classLevelBenefits,
  classSkillTrees,
  items,
  rpgClasses,
  skillTreeEdges,
  skillTreeNodes,
} from "@/lib/db/schema";
import { normalizeAttributeMap, type AttributeMap } from "@/lib/engine/attributes";
import {
  compileClassSkillTreeFromBenefits,
  type CompileSkillTreeOptions,
  type SkillTreeCompileMode,
} from "@/lib/skill-tree/benefit-compiler";
import {
  resolveOrCreateItemForGrant,
  resolveSkillId,
  resolveSpellId,
} from "@/lib/skill-tree/catalog-resolver";
import {
  computeNodeStates,
  computeSkillTreeEffects,
  detectCycle,
} from "@/lib/skill-tree/engine";
import type { ClassBenefitRowInput } from "@/lib/skill-tree/templates";
import {
  SKILL_ATTRIBUTE_KEYS,
  SKILL_STAT_KEYS,
  type AggregatedSkillTreeEffects,
  type CharacterSkillAllocationDTO,
  type ClassSkillTreeDTO,
  type SkillActivationType,
  type SkillAttributeKey,
  type SkillNodeEffect,
  type SkillNodeType,
  type SkillPrerequisiteMode,
  type SkillResourceConfig,
  type SkillStatKey,
  type SkillTreeBlueprint,
  type SkillTreeEdgeDTO,
  type SkillTreeLayoutMode,
  type SkillTreeNodeDTO,
  type SkillTreeStateSnapshot,
} from "@/lib/skill-tree/types";
import type { SaveSkillTreeInput } from "@/lib/validators/skill-tree";
import type { ClassLevelBenefit, InitialItem } from "@/types";

export class SkillTreeServiceError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status = 400, details?: unknown) {
    super(message);
    this.name = "SkillTreeServiceError";
    this.status = status;
    this.details = details;
  }
}

export type DbClientOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function createEmptyAggregatedEffects(): AggregatedSkillTreeEffects {
  return {
    attributeBonuses: Object.fromEntries(
      SKILL_ATTRIBUTE_KEYS.map((key) => [key, 0]),
    ) as Record<SkillAttributeKey, number>,
    statBonuses: Object.fromEntries(
      SKILL_STAT_KEYS.map((key) => [key, 0]),
    ) as Record<SkillStatKey, number>,
    grantedItems: [],
    grantedSkills: [],
    grantedSpells: [],
    maxSpellCircleUnlocked: 0,
    conditionImmunities: [],
    rollModifiers: [],
    narrativeEffects: [],
    activeAbilities: [],
  };
}

export interface CharacterStatsForDelta {
  attributes: AttributeMap;
  hitPointsMax: number;
  hitPointsCurrent: number;
  manaPointsMax: number;
  manaPointsCurrent: number;
  block: number;
  deathStatus?: string | null;
}

/**
 * Calcula novos atributos e stats persistidos aplicando exatamente o delta
 * `(nextEffects - previousEffects)` sem alterar heranças ou valores base.
 * Reverter de `nextEffects` para `createEmptyAggregatedEffects()` restaura
 * os valores originais de atributos, HP máximo, Mana máxima e Bloqueio.
 */
export function computeCharacterStatsDelta(
  current: CharacterStatsForDelta,
  previousEffects: AggregatedSkillTreeEffects,
  nextEffects: AggregatedSkillTreeEffects,
): {
  attributes: Record<SkillAttributeKey, number>;
  hitPointsMax: number;
  hitPointsCurrent: number;
  manaPointsMax: number;
  manaPointsCurrent: number;
  block: number;
} {
  const normalizedAttrs = normalizeAttributeMap(current.attributes ?? {});
  const nextAttributes = { ...normalizedAttrs };

  for (const attr of SKILL_ATTRIBUTE_KEYS) {
    const delta = (nextEffects.attributeBonuses[attr] ?? 0) - (previousEffects.attributeBonuses[attr] ?? 0);
    if (delta !== 0) {
      nextAttributes[attr] = Math.max(1, (nextAttributes[attr] ?? 8) + delta);
    }
  }

  const hpMaxDelta = (nextEffects.statBonuses.hp_max ?? 0) - (previousEffects.statBonuses.hp_max ?? 0);
  const nextHitPointsMax = Math.max(1, current.hitPointsMax + hpMaxDelta);
  let nextHitPointsCurrent = current.hitPointsCurrent;
  if (hpMaxDelta > 0 && current.hitPointsCurrent > 0 && current.deathStatus !== "dead") {
    nextHitPointsCurrent = Math.min(nextHitPointsMax, current.hitPointsCurrent + hpMaxDelta);
  } else {
    nextHitPointsCurrent = Math.min(nextHitPointsMax, Math.max(0, current.hitPointsCurrent));
  }

  const manaMaxDelta =
    (nextEffects.statBonuses.mana_max ?? 0) - (previousEffects.statBonuses.mana_max ?? 0);
  const nextManaPointsMax = Math.max(0, current.manaPointsMax + manaMaxDelta);
  let nextManaPointsCurrent = current.manaPointsCurrent;
  if (manaMaxDelta > 0) {
    nextManaPointsCurrent = Math.min(nextManaPointsMax, current.manaPointsCurrent + manaMaxDelta);
  } else {
    nextManaPointsCurrent = Math.min(nextManaPointsMax, Math.max(0, current.manaPointsCurrent));
  }

  const blockDelta = (nextEffects.statBonuses.block ?? 0) - (previousEffects.statBonuses.block ?? 0);
  const nextBlock = Math.max(0, current.block + blockDelta);

  return {
    attributes: nextAttributes,
    hitPointsMax: nextHitPointsMax,
    hitPointsCurrent: nextHitPointsCurrent,
    manaPointsMax: nextManaPointsMax,
    manaPointsCurrent: nextManaPointsCurrent,
    block: nextBlock,
  };
}

function mapTreeRowsToDTO(
  tree: typeof classSkillTrees.$inferSelect,
  nodes: Array<typeof skillTreeNodes.$inferSelect>,
  edges: Array<typeof skillTreeEdges.$inferSelect>,
): ClassSkillTreeDTO {
  const mappedNodes: SkillTreeNodeDTO[] = nodes.map((n) => ({
    id: n.id,
    treeId: n.treeId,
    templateId: n.templateId,
    slug: n.slug,
    name: n.name,
    description: n.description,
    icon: n.icon,
    nodeType: (n.nodeType as SkillNodeType) || "minor",
    branchName: n.branchName,
    branchColor: n.branchColor,
    x: Number(n.x) || 0,
    y: Number(n.y) || 0,
    tier: n.tier,
    minLevel: n.minLevel,
    pointCost: n.pointCost,
    maxRank: n.maxRank,
    exclusiveGroup: n.exclusiveGroup,
    prerequisiteMode: (n.prerequisiteMode as SkillPrerequisiteMode) || "any",
    activationType: (n.activationType as SkillActivationType) || "passive",
    resourceConfig: (n.resourceConfig as SkillResourceConfig) ?? {},
    effects: Array.isArray(n.effects) ? (n.effects as SkillNodeEffect[]) : [],
  }));

  const mappedEdges: SkillTreeEdgeDTO[] = edges.map((e) => ({
    id: e.id,
    treeId: e.treeId,
    sourceNodeId: e.sourceNodeId,
    targetNodeId: e.targetNodeId,
  }));

  return {
    id: tree.id,
    classId: tree.classId,
    campaignId: tree.campaignId,
    name: tree.name,
    description: tree.description,
    layoutMode: (tree.layoutMode as SkillTreeLayoutMode) || "radial",
    pointsPerLevel: tree.pointsPerLevel,
    pointsByLevel: (tree.pointsByLevel as Record<string, number> | null) ?? null,
    isPublished: tree.isPublished,
    nodes: mappedNodes,
    edges: mappedEdges,
    createdAt: tree.createdAt,
    updatedAt: tree.updatedAt,
  };
}

async function loadTreeGraphById(
  client: DbClientOrTx,
  treeRow: typeof classSkillTrees.$inferSelect,
): Promise<ClassSkillTreeDTO> {
  const [nodes, edges] = await Promise.all([
    client
      .select()
      .from(skillTreeNodes)
      .where(eq(skillTreeNodes.treeId, treeRow.id))
      .orderBy(asc(skillTreeNodes.tier), asc(skillTreeNodes.createdAt)),
    client
      .select()
      .from(skillTreeEdges)
      .where(eq(skillTreeEdges.treeId, treeRow.id))
      .orderBy(asc(skillTreeEdges.createdAt)),
  ]);

  return mapTreeRowsToDTO(treeRow, nodes, edges);
}

/**
 * Busca árvore existente para a classe (override da campanha com fallback para árvore global).
 */
export async function findExistingClassSkillTree(
  classId: string,
  campaignId?: string | null,
): Promise<ClassSkillTreeDTO | null> {
  if (campaignId) {
    const [campaignTree] = await db
      .select()
      .from(classSkillTrees)
      .where(
        and(eq(classSkillTrees.classId, classId), eq(classSkillTrees.campaignId, campaignId)),
      )
      .limit(1);

    if (campaignTree) {
      return loadTreeGraphById(db, campaignTree);
    }
  }

  const [globalTree] = await db
    .select()
    .from(classSkillTrees)
    .where(and(eq(classSkillTrees.classId, classId), isNull(classSkillTrees.campaignId)))
    .limit(1);

  if (!globalTree) return null;
  return loadTreeGraphById(db, globalTree);
}

async function persistBlueprintAsNewTree(
  tx: DbClientOrTx,
  classId: string,
  blueprint: SkillTreeBlueprint,
  campaignId: string | null,
): Promise<ClassSkillTreeDTO> {
  const [createdTree] = await tx
    .insert(classSkillTrees)
    .values({
      classId,
      campaignId,
      name: blueprint.name,
      description: blueprint.description,
      layoutMode: blueprint.layoutMode,
      pointsPerLevel: blueprint.pointsPerLevel,
      pointsByLevel: null,
      isPublished: true,
    })
    .returning();

  const insertedNodes =
    blueprint.nodes.length > 0
      ? await tx
          .insert(skillTreeNodes)
          .values(
            blueprint.nodes.map((node) => ({
              treeId: createdTree.id,
              templateId: null,
              slug: node.slug,
              name: node.name,
              description: node.description ?? null,
              icon: node.icon || "Sparkles",
              nodeType: node.nodeType,
              branchName: node.branchName ?? null,
              branchColor: node.branchColor || "#8b5cf6",
              x: node.x,
              y: node.y,
              tier: node.tier,
              minLevel: node.minLevel,
              pointCost: node.pointCost,
              maxRank: node.maxRank,
              exclusiveGroup: node.exclusiveGroup ?? null,
              prerequisiteMode: node.prerequisiteMode || "any",
              activationType: node.activationType || "passive",
              resourceConfig: node.resourceConfig ?? {},
              effects: node.effects ?? [],
            })),
          )
          .returning()
      : [];

  const slugToId = new Map(insertedNodes.map((n) => [n.slug, n.id]));
  const validEdges = blueprint.edges
    .map((e) => ({
      treeId: createdTree.id,
      sourceNodeId: slugToId.get(e.sourceSlug),
      targetNodeId: slugToId.get(e.targetSlug),
    }))
    .filter(
      (e): e is { treeId: string; sourceNodeId: string; targetNodeId: string } =>
        Boolean(e.sourceNodeId && e.targetNodeId && e.sourceNodeId !== e.targetNodeId),
    );

  const insertedEdges =
    validEdges.length > 0
      ? await tx.insert(skillTreeEdges).values(validEdges).returning()
      : [];

  return mapTreeRowsToDTO(createdTree, insertedNodes, insertedEdges);
}

/**
 * Garante que todos os `initialItems` de uma classe existam na tabela global `items`
 * (busca case-insensitive; cria registro se ausente) e retorna a lista com `item_id` preenchido.
 */
export async function ensureClassInitialItemsInLibrary(
  tx: DbClientOrTx,
  initialItems: Array<{
    item_id?: string | null;
    name: string;
    quantity?: number;
    description?: string;
    hitRoll?: string | null;
    damageRoll?: string | null;
  }>,
): Promise<InitialItem[]> {
  if (!Array.isArray(initialItems) || initialItems.length === 0) return [];

  const resolved: InitialItem[] = [];
  for (const raw of initialItems) {
    const trimmedName = raw?.name?.trim();
    if (!trimmedName) continue;

    let itemId: string | null = raw.item_id ?? null;

    if (itemId) {
      const [exists] = await tx
        .select({ id: items.id })
        .from(items)
        .where(eq(items.id, itemId))
        .limit(1);
      if (!exists) itemId = null;
    }

    if (!itemId) {
      const [found] = await tx
        .select({ id: items.id })
        .from(items)
        .where(sql`LOWER(${items.name}) = LOWER(${trimmedName})`)
        .limit(1);

      if (found) {
        itemId = found.id;
      } else {
        const [created] = await tx
          .insert(items)
          .values({
            name: trimmedName,
            description: raw.description?.trim() || null,
            campaignId: null,
          })
          .returning({ id: items.id });
        itemId = created.id;
      }
    }

    resolved.push({
      item_id: itemId,
      name: trimmedName,
      quantity: Math.max(1, Math.trunc(raw.quantity ?? 1)),
      description: raw.description,
      hitRoll: raw.hitRoll ?? null,
      damageRoll: raw.damageRoll ?? null,
    });
  }

  return resolved;
}

/**
 * Compila e persiste uma nova Árvore de Habilidades global dentro da transação ativa
 * (usado na criação e importação de classes para garantir que toda classe nasça com árvore).
 */
export async function persistCompiledSkillTreeInTx(
  tx: DbClientOrTx,
  classId: string,
  rpgClass: { name: string; description?: string | null },
  benefits: ClassBenefitRowInput[],
  options?: CompileSkillTreeOptions,
): Promise<ClassSkillTreeDTO> {
  const blueprint = compileClassSkillTreeFromBenefits(rpgClass, benefits, {
    mode: "hybrid",
    ...options,
  });
  return persistBlueprintAsNewTree(tx, classId, blueprint, null);
}

/**
 * Clona a Árvore de Habilidades global de `sourceClassId` para `targetClassId` na mesma transação.
 * Se a classe de origem não tiver árvore persistida ainda, compila uma nova a partir dos benefícios.
 */
export async function cloneClassSkillTreeInTx(
  tx: DbClientOrTx,
  sourceClassId: string,
  targetClassId: string,
  targetClassInfo: { name: string; description?: string | null },
  targetBenefits: ClassBenefitRowInput[],
): Promise<ClassSkillTreeDTO> {
  const [sourceTreeRow] = await tx
    .select()
    .from(classSkillTrees)
    .where(and(eq(classSkillTrees.classId, sourceClassId), isNull(classSkillTrees.campaignId)))
    .limit(1);

  if (!sourceTreeRow) {
    return persistCompiledSkillTreeInTx(tx, targetClassId, targetClassInfo, targetBenefits, {
      mode: "hybrid",
    });
  }

  const sourceGraph = await loadTreeGraphById(tx, sourceTreeRow);
  const idToSlug = new Map(sourceGraph.nodes.map((n) => [n.id, n.slug]));

  const clonedBlueprint: SkillTreeBlueprint = {
    name: `Árvore de ${targetClassInfo.name}`,
    description: sourceGraph.description ?? "",
    layoutMode: sourceGraph.layoutMode,
    pointsPerLevel: sourceGraph.pointsPerLevel,
    nodes: sourceGraph.nodes.map((n) => ({
      slug: n.slug,
      name: n.name,
      description: n.description ?? null,
      icon: n.icon,
      nodeType: n.nodeType,
      branchName: n.branchName ?? null,
      branchColor: n.branchColor,
      x: n.x,
      y: n.y,
      tier: n.tier,
      minLevel: n.minLevel,
      pointCost: n.pointCost,
      maxRank: n.maxRank,
      exclusiveGroup: n.exclusiveGroup ?? null,
      prerequisiteMode: n.prerequisiteMode,
      activationType: n.activationType,
      resourceConfig: n.resourceConfig ?? {},
      effects: n.effects ?? [],
    })),
    edges: sourceGraph.edges
      .map((e) => ({
        sourceSlug: idToSlug.get(e.sourceNodeId),
        targetSlug: idToSlug.get(e.targetNodeId),
      }))
      .filter((e): e is { sourceSlug: string; targetSlug: string } =>
        Boolean(e.sourceSlug && e.targetSlug),
      ),
  };

  return persistBlueprintAsNewTree(tx, targetClassId, clonedBlueprint, null);
}

/**
 * Obtém a árvore de habilidades de uma classe (com fallback global).
 * Se a classe ainda não possuir árvore persistida, compila automaticamente no modo híbrido
 * (combinando templates pré-ramificados + `class_level_benefits`) e salva em transação.
 */
export async function getOrCreateClassSkillTree(
  classId: string,
  campaignId?: string | null,
): Promise<ClassSkillTreeDTO | null> {
  const existing = await findExistingClassSkillTree(classId, campaignId);
  if (existing) return existing;

  const [rpgClass] = await db
    .select()
    .from(rpgClasses)
    .where(eq(rpgClasses.id, classId))
    .limit(1);

  if (!rpgClass) return null;

  const benefits = await db
    .select()
    .from(classLevelBenefits)
    .where(eq(classLevelBenefits.classId, classId))
    .orderBy(asc(classLevelBenefits.level));

  const blueprint = compileClassSkillTreeFromBenefits(
    { name: rpgClass.name, description: rpgClass.description },
    benefits.map((b) => ({
      level: b.level,
      benefits: (b.benefits as ClassLevelBenefit) ?? {},
    })),
    { mode: "hybrid" },
  );

  return db.transaction(async (tx) => {
    // Re-checa dentro da transação para evitar corrida de criação duplicada
    const [raceCheck] = await tx
      .select()
      .from(classSkillTrees)
      .where(and(eq(classSkillTrees.classId, classId), isNull(classSkillTrees.campaignId)))
      .limit(1);

    if (raceCheck) {
      return loadTreeGraphById(tx, raceCheck);
    }

    return persistBlueprintAsNewTree(tx, classId, blueprint, null);
  });
}

/**
 * Regenera a árvore de uma classe usando o compilador semântico (`hybrid`, `benefits_only` ou `template`).
 */
export async function regenerateClassSkillTree(
  classId: string,
  options?: {
    mode?: SkillTreeCompileMode;
    preferTemplate?: boolean;
    layoutMode?: "radial" | "vertical";
    campaignId?: string | null;
    customBranchNames?: string[];
  },
): Promise<ClassSkillTreeDTO> {
  const [rpgClass] = await db
    .select()
    .from(rpgClasses)
    .where(eq(rpgClasses.id, classId))
    .limit(1);

  if (!rpgClass) {
    throw new SkillTreeServiceError("Classe não encontrada", 404);
  }

  const benefits = await db
    .select()
    .from(classLevelBenefits)
    .where(eq(classLevelBenefits.classId, classId))
    .orderBy(asc(classLevelBenefits.level));

  const mappedBenefits = benefits.map((b) => ({
    level: b.level,
    benefits: (b.benefits as ClassLevelBenefit) ?? {},
  }));

  const effectiveMode: SkillTreeCompileMode =
    options?.mode ?? (options?.preferTemplate === false ? "benefits_only" : "hybrid");

  const blueprint = compileClassSkillTreeFromBenefits(
    { name: rpgClass.name, description: rpgClass.description },
    mappedBenefits,
    {
      mode: effectiveMode,
      layoutMode: options?.layoutMode,
      customBranchNames: options?.customBranchNames,
    },
  );

  const targetLayout = options?.layoutMode ?? blueprint.layoutMode;

  return replaceClassSkillTree(
    classId,
    {
      classId,
      campaignId: options?.campaignId ?? null,
      name: blueprint.name,
      description: blueprint.description,
      layoutMode: targetLayout,
      pointsPerLevel: blueprint.pointsPerLevel,
      pointsByLevel: null,
      isPublished: true,
      nodes: blueprint.nodes.map((n) => ({
        slug: n.slug,
        name: n.name,
        description: n.description ?? null,
        icon: n.icon,
        nodeType: n.nodeType,
        branchName: n.branchName ?? null,
        branchColor: n.branchColor,
        x: n.x,
        y: n.y,
        tier: n.tier,
        minLevel: n.minLevel,
        pointCost: n.pointCost,
        maxRank: n.maxRank,
        exclusiveGroup: n.exclusiveGroup ?? null,
        prerequisiteMode: n.prerequisiteMode,
        activationType: n.activationType,
        resourceConfig: n.resourceConfig,
        effects: n.effects,
      })),
      edges: blueprint.edges,
    },
    options?.campaignId ?? null,
  );
}

/**
 * Substitui/atualiza a definição completa de uma Árvore de Habilidades em transação atômica.
 * - Valida DAG (rejeita ciclos e slugs duplicados com erro 400).
 * - Preserva UUIDs dos nós existentes casados por `slug` (não quebra alocações de personagens).
 * - Remove nós órfãos removidos e recria arestas.
 */
export async function replaceClassSkillTree(
  classId: string,
  payload: SaveSkillTreeInput,
  campaignId?: string | null,
): Promise<ClassSkillTreeDTO> {
  const effectiveCampaignId = campaignId !== undefined ? campaignId : (payload.campaignId ?? null);

  // Valida slugs duplicados
  const seenSlugs = new Set<string>();
  for (const node of payload.nodes) {
    if (seenSlugs.has(node.slug)) {
      throw new SkillTreeServiceError(`Slug duplicado na árvore: "${node.slug}".`, 400);
    }
    seenSlugs.add(node.slug);
  }

  // Valida ciclos antes de tocar no banco
  const cycleCheck = detectCycle(
    payload.nodes.map((n) => ({ id: n.slug })),
    payload.edges.map((e) => ({ sourceNodeId: e.sourceSlug, targetNodeId: e.targetSlug })),
  );
  if (cycleCheck.hasCycle) {
    throw new SkillTreeServiceError(
      `Ciclo detectado na árvore de habilidades envolvendo: ${cycleCheck.cycleNodeIds.join(", ")}.`,
      400,
      { cycleNodeIds: cycleCheck.cycleNodeIds },
    );
  }

  return db.transaction(async (tx) => {
    const [rpgClass] = await tx
      .select({ id: rpgClasses.id })
      .from(rpgClasses)
      .where(eq(rpgClasses.id, classId))
      .limit(1);

    if (!rpgClass) {
      throw new SkillTreeServiceError("Classe não encontrada", 404);
    }

    const scopeCondition = effectiveCampaignId
      ? and(eq(classSkillTrees.classId, classId), eq(classSkillTrees.campaignId, effectiveCampaignId))
      : and(eq(classSkillTrees.classId, classId), isNull(classSkillTrees.campaignId));

    const [existingTree] = await tx
      .select()
      .from(classSkillTrees)
      .where(scopeCondition)
      .limit(1);

    let treeRow: typeof classSkillTrees.$inferSelect;
    if (existingTree) {
      const [updated] = await tx
        .update(classSkillTrees)
        .set({
          name: payload.name,
          description: payload.description ?? null,
          layoutMode: payload.layoutMode,
          pointsPerLevel: payload.pointsPerLevel,
          pointsByLevel: payload.pointsByLevel ?? null,
          isPublished: payload.isPublished,
          updatedAt: new Date(),
        })
        .where(eq(classSkillTrees.id, existingTree.id))
        .returning();
      treeRow = updated;
    } else {
      const [created] = await tx
        .insert(classSkillTrees)
        .values({
          classId,
          campaignId: effectiveCampaignId,
          name: payload.name,
          description: payload.description ?? null,
          layoutMode: payload.layoutMode,
          pointsPerLevel: payload.pointsPerLevel,
          pointsByLevel: payload.pointsByLevel ?? null,
          isPublished: payload.isPublished,
        })
        .returning();
      treeRow = created;
    }

    // Carrega nós existentes indexados por slug para preservar UUIDs
    const existingNodes = await tx
      .select()
      .from(skillTreeNodes)
      .where(eq(skillTreeNodes.treeId, treeRow.id));

    const existingBySlug = new Map(existingNodes.map((n) => [n.slug, n]));
    const incomingSlugs = payload.nodes.map((n) => n.slug);

    // Remove nós que não existem mais no payload
    if (existingNodes.length > 0) {
      if (incomingSlugs.length > 0) {
        await tx
          .delete(skillTreeNodes)
          .where(
            and(
              eq(skillTreeNodes.treeId, treeRow.id),
              notInArray(skillTreeNodes.slug, incomingSlugs),
            ),
          );
      } else {
        await tx.delete(skillTreeNodes).where(eq(skillTreeNodes.treeId, treeRow.id));
      }
    }

    const slugToId = new Map<string, string>();
    const now = new Date();

    for (const node of payload.nodes) {
      const existingNode = existingBySlug.get(node.slug);
      if (existingNode) {
        await tx
          .update(skillTreeNodes)
          .set({
            templateId: node.templateId ?? null,
            name: node.name,
            description: node.description ?? null,
            icon: node.icon || "Sparkles",
            nodeType: node.nodeType,
            branchName: node.branchName ?? null,
            branchColor: node.branchColor || "#8b5cf6",
            x: node.x,
            y: node.y,
            tier: node.tier,
            minLevel: node.minLevel,
            pointCost: node.pointCost,
            maxRank: node.maxRank,
            exclusiveGroup: node.exclusiveGroup ?? null,
            prerequisiteMode: node.prerequisiteMode,
            activationType: node.activationType,
            resourceConfig: node.resourceConfig ?? {},
            effects: node.effects ?? [],
            updatedAt: now,
          })
          .where(eq(skillTreeNodes.id, existingNode.id));
        slugToId.set(node.slug, existingNode.id);
      } else {
        const [inserted] = await tx
          .insert(skillTreeNodes)
          .values({
            treeId: treeRow.id,
            templateId: node.templateId ?? null,
            slug: node.slug,
            name: node.name,
            description: node.description ?? null,
            icon: node.icon || "Sparkles",
            nodeType: node.nodeType,
            branchName: node.branchName ?? null,
            branchColor: node.branchColor || "#8b5cf6",
            x: node.x,
            y: node.y,
            tier: node.tier,
            minLevel: node.minLevel,
            pointCost: node.pointCost,
            maxRank: node.maxRank,
            exclusiveGroup: node.exclusiveGroup ?? null,
            prerequisiteMode: node.prerequisiteMode,
            activationType: node.activationType,
            resourceConfig: node.resourceConfig ?? {},
            effects: node.effects ?? [],
          })
          .returning({ id: skillTreeNodes.id });
        slugToId.set(node.slug, inserted.id);
      }
    }

    // Substitui arestas (deduplicadas)
    await tx.delete(skillTreeEdges).where(eq(skillTreeEdges.treeId, treeRow.id));

    const seenEdgePairs = new Set<string>();
    const edgeRowsToInsert: Array<{ treeId: string; sourceNodeId: string; targetNodeId: string }> =
      [];

    for (const edge of payload.edges) {
      const sourceNodeId = slugToId.get(edge.sourceSlug);
      const targetNodeId = slugToId.get(edge.targetSlug);
      if (!sourceNodeId || !targetNodeId || sourceNodeId === targetNodeId) continue;
      const pairKey = `${sourceNodeId}->${targetNodeId}`;
      if (seenEdgePairs.has(pairKey)) continue;
      seenEdgePairs.add(pairKey);
      edgeRowsToInsert.push({ treeId: treeRow.id, sourceNodeId, targetNodeId });
    }

    if (edgeRowsToInsert.length > 0) {
      await tx.insert(skillTreeEdges).values(edgeRowsToInsert);
    }

    return loadTreeGraphById(tx, treeRow);
  });
}

/**
 * Aplica a diferença exata de efeitos mecânicos da Árvore de Habilidades no personagem
 * dentro da transação ativa, incluindo concessão automática de perícias e magias.
 */
export async function applySkillTreeEffectDeltaToCharacter(
  tx: DbClientOrTx,
  characterId: string,
  previousEffects: AggregatedSkillTreeEffects,
  nextEffects: AggregatedSkillTreeEffects,
) {
  const [character] = await tx
    .select()
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) {
    throw new SkillTreeServiceError("Personagem não encontrado", 404);
  }

  const nextStats = computeCharacterStatsDelta(
    {
      attributes: (character.attributes as AttributeMap) ?? {},
      hitPointsMax: character.hitPointsMax,
      hitPointsCurrent: character.hitPointsCurrent,
      manaPointsMax: character.manaPointsMax,
      manaPointsCurrent: character.manaPointsCurrent,
      block: character.block,
      deathStatus: character.deathStatus,
    },
    previousEffects,
    nextEffects,
  );

  const [updatedCharacter] = await tx
    .update(characters)
    .set({
      attributes: nextStats.attributes,
      hitPointsMax: nextStats.hitPointsMax,
      hitPointsCurrent: nextStats.hitPointsCurrent,
      manaPointsMax: nextStats.manaPointsMax,
      manaPointsCurrent: nextStats.manaPointsCurrent,
      block: nextStats.block,
      updatedAt: new Date(),
    })
    .where(eq(characters.id, characterId))
    .returning();

  // Concede perícias recém-desbloqueadas (resolvedor bilíngue PT-BR ↔ EN)
  const prevSkillNames = new Set(
    previousEffects.grantedSkills.map((s) => s.skillName.trim().toLowerCase()),
  );
  for (const granted of nextEffects.grantedSkills) {
    const key = granted.skillName.trim().toLowerCase();
    if (!key || prevSkillNames.has(key)) continue;

    const skillId = await resolveSkillId(tx, granted);
    if (skillId) {
      await tx
        .insert(characterSkills)
        .values({ characterId, skillId, trained: true })
        .onConflictDoNothing();
    }
  }

  // Concede magias recém-desbloqueadas (resolvedor bilíngue PT-BR ↔ EN)
  const prevSpellNames = new Set(
    previousEffects.grantedSpells.map((s) => s.spellName.trim().toLowerCase()),
  );
  for (const granted of nextEffects.grantedSpells) {
    const key = granted.spellName.trim().toLowerCase();
    if (!key || prevSpellNames.has(key)) continue;

    const spellId = await resolveSpellId(tx, granted);
    if (spellId) {
      await tx
        .insert(characterSpells)
        .values({ characterId, spellId })
        .onConflictDoNothing();
    }
  }

  // Garante resolução de itens concedidos caso o caller use diretamente este helper
  const prevItemNames = new Set(
    previousEffects.grantedItems.map((i) => i.itemName.trim().toLowerCase()),
  );
  for (const granted of nextEffects.grantedItems) {
    const key = granted.itemName.trim().toLowerCase();
    if (!key || prevItemNames.has(key)) continue;
    await resolveOrCreateItemForGrant(tx, granted);
  }

  return updatedCharacter;
}

/**
 * Aplica exclusivamente o delta de `attributeBonuses` `(nextEffects - previousEffects)`
 * nos atributos persistidos do personagem (os stats derivados são reconciliados pelo
 * `reconcileCharacterDerivedStats`).
 */
export async function applySkillTreeAttributeDelta(
  tx: DbClientOrTx,
  characterId: string,
  previousEffects: AggregatedSkillTreeEffects,
  nextEffects: AggregatedSkillTreeEffects,
): Promise<Record<SkillAttributeKey, number>> {
  const [character] = await tx
    .select({ attributes: characters.attributes })
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) {
    throw new SkillTreeServiceError("Personagem não encontrado", 404);
  }

  const normalizedAttrs = normalizeAttributeMap((character.attributes as AttributeMap) ?? {});
  const nextAttributes = { ...normalizedAttrs };
  let changed = false;

  for (const attr of SKILL_ATTRIBUTE_KEYS) {
    const delta =
      (nextEffects.attributeBonuses[attr] ?? 0) - (previousEffects.attributeBonuses[attr] ?? 0);
    if (delta !== 0) {
      nextAttributes[attr] = Math.max(1, (nextAttributes[attr] ?? 8) + delta);
      changed = true;
    }
  }

  if (changed) {
    await tx
      .update(characters)
      .set({ attributes: nextAttributes, updatedAt: new Date() })
      .where(eq(characters.id, characterId));
  }

  return nextAttributes;
}

export interface CharacterSkillTreePayload {
  tree: ClassSkillTreeDTO | null;
  allocations: CharacterSkillAllocationDTO[];
  state: SkillTreeStateSnapshot | null;
  effectsSummary: AggregatedSkillTreeEffects | null;
  character: {
    id: string;
    name: string;
    level: number;
    classId: string | null;
    className: string | null;
    campaignId: string | null;
    bonusSkillPoints: number;
    hitPointsCurrent: number;
    hitPointsMax: number;
    manaPointsCurrent: number;
    manaPointsMax: number;
    block: number;
    attributes: AttributeMap;
  };
}

/**
 * Monta o payload completo da Árvore de Habilidades para a ficha do jogador
 * ou inspeção/edição do Mestre da campanha.
 */
export async function getCharacterSkillTreePayload(
  characterId: string,
  userId: string,
  isMasterOverride = false,
): Promise<CharacterSkillTreePayload> {
  const [character] = await db
    .select()
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) {
    throw new SkillTreeServiceError("Personagem não encontrado", 404);
  }

  const memberships = await db
    .select({
      campaignId: characterCampaigns.campaignId,
      masterId: campaigns.masterId,
    })
    .from(characterCampaigns)
    .innerJoin(campaigns, eq(campaigns.id, characterCampaigns.campaignId))
    .where(eq(characterCampaigns.characterId, characterId));

  const isOwner = character.ownerId === userId;
  const isCampaignMaster = memberships.some((m) => m.masterId === userId);

  if (!isOwner && !isCampaignMaster && !isMasterOverride) {
    throw new SkillTreeServiceError(
      "Sem permissão para visualizar a árvore de habilidades deste personagem",
      403,
    );
  }

  const activeCampaignId = memberships[0]?.campaignId ?? null;

  let className: string | null = null;
  if (character.classId) {
    const [cls] = await db
      .select({ name: rpgClasses.name })
      .from(rpgClasses)
      .where(eq(rpgClasses.id, character.classId))
      .limit(1);
    className = cls?.name ?? null;
  }

  const characterSummary = {
    id: character.id,
    name: character.name,
    level: character.level,
    classId: character.classId,
    className,
    campaignId: activeCampaignId,
    bonusSkillPoints: character.bonusSkillPoints ?? 0,
    hitPointsCurrent: character.hitPointsCurrent,
    hitPointsMax: character.hitPointsMax,
    manaPointsCurrent: character.manaPointsCurrent,
    manaPointsMax: character.manaPointsMax,
    block: character.block,
    attributes: (character.attributes as AttributeMap) ?? {},
  };

  if (!character.classId) {
    return {
      tree: null,
      allocations: [],
      state: null,
      effectsSummary: null,
      character: characterSummary,
    };
  }

  const tree = await getOrCreateClassSkillTree(character.classId, activeCampaignId);
  if (!tree) {
    return {
      tree: null,
      allocations: [],
      state: null,
      effectsSummary: null,
      character: characterSummary,
    };
  }

  const rawAllocations = await db
    .select()
    .from(characterSkillNodes)
    .where(
      and(
        eq(characterSkillNodes.characterId, characterId),
        eq(characterSkillNodes.treeId, tree.id),
      ),
    );

  const allocations: CharacterSkillAllocationDTO[] = rawAllocations.map((a) => ({
    id: a.id,
    characterId: a.characterId,
    treeId: a.treeId,
    nodeId: a.nodeId,
    rank: a.rank,
    unlockedAtLevel: a.unlockedAtLevel,
    lockedPermanent: a.lockedPermanent,
    usesRemaining: a.usesRemaining ?? null,
    unlockedAt: a.unlockedAt,
  }));

  const state = computeNodeStates({
    nodes: tree.nodes,
    edges: tree.edges,
    level: character.level,
    treeConfig: {
      pointsPerLevel: tree.pointsPerLevel,
      pointsByLevel: tree.pointsByLevel,
    },
    bonusSkillPoints: character.bonusSkillPoints ?? 0,
    committedAllocations: allocations,
  });

  // Inclui raízes gratuitas efetivamente desbloqueadas no resumo de efeitos exibido
  const allocByNodeId = new Map(allocations.map((a) => [a.nodeId, a]));
  const effectiveAllocationsForEffects = tree.nodes
    .map((n) => ({
      nodeId: n.id,
      rank: state.nodeStates[n.id]?.committedRank ?? 0,
      usesRemaining: allocByNodeId.get(n.id)?.usesRemaining ?? null,
    }))
    .filter((entry) => entry.rank > 0);

  const effectsSummary = computeSkillTreeEffects(tree.nodes, effectiveAllocationsForEffects);

  return {
    tree,
    allocations,
    state,
    effectsSummary,
    character: characterSummary,
  };
}

/**
 * Serializa uma árvore de classe em snapshot portável (para publicação/clonagem na Comunidade).
 */
export async function exportClassSkillTreeSnapshot(classId: string) {
  const tree = await findExistingClassSkillTree(classId, null);
  if (!tree) return null;

  const idToSlug = new Map(tree.nodes.map((n) => [n.id, n.slug]));

  return {
    name: tree.name,
    description: tree.description ?? null,
    layoutMode: tree.layoutMode,
    pointsPerLevel: tree.pointsPerLevel,
    pointsByLevel: tree.pointsByLevel ?? null,
    nodes: tree.nodes.map((n) => ({
      slug: n.slug,
      name: n.name,
      description: n.description ?? null,
      icon: n.icon,
      nodeType: n.nodeType,
      branchName: n.branchName ?? null,
      branchColor: n.branchColor,
      x: n.x,
      y: n.y,
      tier: n.tier,
      minLevel: n.minLevel,
      pointCost: n.pointCost,
      maxRank: n.maxRank,
      exclusiveGroup: n.exclusiveGroup ?? null,
      prerequisiteMode: n.prerequisiteMode,
      activationType: n.activationType,
      resourceConfig: n.resourceConfig ?? {},
      effects: n.effects ?? [],
    })),
    edges: tree.edges
      .map((e) => ({
        sourceSlug: idToSlug.get(e.sourceNodeId),
        targetSlug: idToSlug.get(e.targetNodeId),
      }))
      .filter((e): e is { sourceSlug: string; targetSlug: string } =>
        Boolean(e.sourceSlug && e.targetSlug),
      ),
  };
}

/**
 * Clona um snapshot de árvore de habilidades de Comunidade vinculando-o à nova classe clonada.
 */
export async function cloneSkillTreeSnapshotToClass(
  newClassId: string,
  snapshot: unknown,
): Promise<ClassSkillTreeDTO | null> {
  if (!snapshot || typeof snapshot !== "object") return null;
  const raw = snapshot as Record<string, unknown>;
  if (!Array.isArray(raw.nodes) || raw.nodes.length === 0) return null;

  const blueprint: SkillTreeBlueprint = {
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name : "Árvore de Classe",
    description: typeof raw.description === "string" ? raw.description : "",
    layoutMode:
      raw.layoutMode === "vertical" || raw.layoutMode === "free" ? raw.layoutMode : "radial",
    pointsPerLevel:
      typeof raw.pointsPerLevel === "number" && Number.isFinite(raw.pointsPerLevel)
        ? Math.max(0, Math.floor(raw.pointsPerLevel))
        : 1,
    nodes: raw.nodes
      .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === "object"))
      .map((n, idx) => ({
        slug: typeof n.slug === "string" && n.slug.trim() ? n.slug.trim() : `node_${idx}`,
        name: typeof n.name === "string" && n.name.trim() ? n.name.trim() : `Habilidade ${idx + 1}`,
        description: typeof n.description === "string" ? n.description : null,
        icon: typeof n.icon === "string" && n.icon.trim() ? n.icon : "Sparkles",
        nodeType:
          n.nodeType === "root" ||
          n.nodeType === "minor" ||
          n.nodeType === "notable" ||
          n.nodeType === "keystone"
            ? n.nodeType
            : "minor",
        branchName: typeof n.branchName === "string" ? n.branchName : null,
        branchColor: typeof n.branchColor === "string" ? n.branchColor : "#8b5cf6",
        x: typeof n.x === "number" && Number.isFinite(n.x) ? n.x : 0,
        y: typeof n.y === "number" && Number.isFinite(n.y) ? n.y : 0,
        tier: typeof n.tier === "number" ? Math.max(1, Math.floor(n.tier)) : 1,
        minLevel: typeof n.minLevel === "number" ? Math.max(1, Math.floor(n.minLevel)) : 1,
        pointCost: typeof n.pointCost === "number" ? Math.max(0, Math.floor(n.pointCost)) : 1,
        maxRank: typeof n.maxRank === "number" ? Math.max(1, Math.floor(n.maxRank)) : 1,
        exclusiveGroup: typeof n.exclusiveGroup === "string" ? n.exclusiveGroup : null,
        prerequisiteMode: n.prerequisiteMode === "all" ? "all" : "any",
        activationType:
          n.activationType === "active" || n.activationType === "reaction"
            ? n.activationType
            : "passive",
        resourceConfig:
          n.resourceConfig && typeof n.resourceConfig === "object"
            ? (n.resourceConfig as SkillResourceConfig)
            : {},
        effects: Array.isArray(n.effects) ? (n.effects as SkillNodeEffect[]) : [],
      })),
    edges: Array.isArray(raw.edges)
      ? raw.edges
          .filter(
            (e): e is { sourceSlug: string; targetSlug: string } =>
              Boolean(
                e &&
                  typeof e === "object" &&
                  typeof (e as Record<string, unknown>).sourceSlug === "string" &&
                  typeof (e as Record<string, unknown>).targetSlug === "string",
              ),
          )
      : [],
  };

  return db.transaction((tx) => persistBlueprintAsNewTree(tx, newClassId, blueprint, null));
}

/** Helper utilitário para checar se o usuário é mestre de uma campanha. */
export async function assertCampaignMaster(campaignId: string, userId: string) {
  const [campaign] = await db
    .select({ id: campaigns.id, masterId: campaigns.masterId })
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);

  if (!campaign) {
    throw new SkillTreeServiceError("Campanha não encontrada", 404);
  }
  if (campaign.masterId !== userId) {
    throw new SkillTreeServiceError("Apenas o mestre da campanha pode executar esta ação", 403);
  }
  return campaign;
}

/** Helper para carregar alocações comprometidas de um personagem em uma árvore. */
export async function loadCharacterAllocations(
  tx: DbClientOrTx,
  characterId: string,
  treeId: string,
): Promise<CharacterSkillAllocationDTO[]> {
  const rows = await tx
    .select()
    .from(characterSkillNodes)
    .where(
      and(
        eq(characterSkillNodes.characterId, characterId),
        eq(characterSkillNodes.treeId, treeId),
      ),
    );

  return rows.map((r) => ({
    id: r.id,
    characterId: r.characterId,
    treeId: r.treeId,
    nodeId: r.nodeId,
    rank: r.rank,
    unlockedAtLevel: r.unlockedAtLevel,
    lockedPermanent: r.lockedPermanent,
    usesRemaining: r.usesRemaining ?? null,
    unlockedAt: r.unlockedAt,
  }));
}

export { inArray };
