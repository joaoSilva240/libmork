// =============================================================================
// Libmork — Reconciliador Único de Ficha & Árvore de Habilidades
// Elimina divergências entre Raça/Heranças, Level Up, Nó Raiz (Nv 1),
// Alocações na Árvore, Grants (item/skill/spell), Usos por Descanso e Respec.
// =============================================================================

import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  characterCampaigns,
  characterItems,
  characterSkillGrants,
  characterSkillNodes,
  characterSkills,
  characterSpells,
  characters,
  rpgRaces,
  skillTreeNodes,
} from "@/lib/db/schema";
import {
  getActiveHeritageBonuses,
  getDerivedStats,
  normalizeAttributeMap,
  type AttributeMap,
} from "@/lib/engine/attributes";
import { computeSkillTreeEffects } from "@/lib/skill-tree/engine";
import {
  resolveOrCreateItemForGrant,
  resolveSkillId,
  resolveSpellId,
} from "@/lib/skill-tree/catalog-resolver";
import type {
  AggregatedSkillTreeEffects,
  CharacterSkillAllocationDTO,
  ClassSkillTreeDTO,
  SkillActivationType,
  SkillNodeEffect,
  SkillNodeType,
  SkillPrerequisiteMode,
  SkillResourceConfig,
  SkillTreeNodeDTO,
} from "@/lib/skill-tree/types";

export type ReconcilerDbClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

import { pf2eStats, type Pf2eProfile } from "@/lib/engine/pf2e-character";

export interface ReconcileDerivedStatsParams {
  pf2e?: Pf2eProfile | null;
  attributes: AttributeMap;
  level: number;
  heritageHpBonus: number;
  skillTreeEffects: AggregatedSkillTreeEffects;
  currentHp: number;
  currentMana: number;
  currentHpMax: number;
  currentManaMax: number;
  deathStatus?: string | null;
}

/**
 * Fórmula pura única de derivação: Base(atributos, nível) + Heranças + Árvore de Habilidades.
 * Nunca ressuscita personagem morto e aplica ganhos positivos de máximo proporcionalmente ao atual.
 */
export function computeReconciledDerivedStats(params: ReconcileDerivedStatsParams) {
  const safeLevel = Math.max(1, Math.floor(params.level || 1));
  const normalizedAttrs = normalizeAttributeMap(params.attributes ?? {});
  const baseDerived = params.pf2e?.classKey
    ? pf2eStats(normalizedAttrs, safeLevel, params.pf2e)
    : getDerivedStats(normalizedAttrs, safeLevel);

  const treeHpBonus = params.skillTreeEffects.statBonuses.hp_max ?? 0;
  const treeManaBonus = params.skillTreeEffects.statBonuses.mana_max ?? 0;
  const treeBlockBonus = params.skillTreeEffects.statBonuses.block ?? 0;

  const hitPointsMax = Math.max(
    1,
    baseDerived.hitPointsMax + (params.heritageHpBonus || 0) + treeHpBonus,
  );
  const manaPointsMax = Math.max(0, baseDerived.manaPointsMax + treeManaBonus);
  const block = Math.max(0, baseDerived.block + treeBlockBonus);

  const hpMaxDelta = hitPointsMax - params.currentHpMax;
  let hitPointsCurrent = params.currentHp;
  if (hpMaxDelta > 0 && params.currentHp > 0 && params.deathStatus !== "dead") {
    hitPointsCurrent = Math.min(hitPointsMax, params.currentHp + hpMaxDelta);
  } else {
    hitPointsCurrent = Math.min(hitPointsMax, Math.max(0, params.currentHp));
  }

  const manaMaxDelta = manaPointsMax - params.currentManaMax;
  let manaPointsCurrent = params.currentMana;
  if (manaMaxDelta > 0) {
    manaPointsCurrent = Math.min(manaPointsMax, params.currentMana + manaMaxDelta);
  } else {
    manaPointsCurrent = Math.min(manaPointsMax, Math.max(0, params.currentMana));
  }

  return {
    attributes: normalizedAttrs,
    hitPointsMax,
    hitPointsCurrent,
    manaPointsMax,
    manaPointsCurrent,
    block,
  };
}

/**
 * Garante que todos os nós `root` gratuitos (`pointCost === 0 && minLevel <= level`)
 * estejam persistidos em `character_skill_nodes` para que seus efeitos passivos,
 * grants e imunidades sejam aplicados consistentemente desde o Nv 1.
 */
export async function ensureRootSkillNodeAllocated(
  tx: ReconcilerDbClient,
  characterId: string,
  tree: Pick<ClassSkillTreeDTO, "id" | "nodes">,
  level: number,
): Promise<string[]> {
  const safeLevel = Math.max(1, Math.floor(level || 1));
  const freeRoots = tree.nodes.filter(
    (n) => n.nodeType === "root" && n.pointCost <= 0 && safeLevel >= n.minLevel,
  );
  if (freeRoots.length === 0) return [];

  const existing = await tx
    .select({ nodeId: characterSkillNodes.nodeId })
    .from(characterSkillNodes)
    .where(
      and(
        eq(characterSkillNodes.characterId, characterId),
        inArray(
          characterSkillNodes.nodeId,
          freeRoots.map((r) => r.id),
        ),
      ),
    );

  const existingIds = new Set(existing.map((row) => row.nodeId));
  const toInsert = freeRoots.filter((r) => !existingIds.has(r.id));

  if (toInsert.length > 0) {
    await tx
      .insert(characterSkillNodes)
      .values(
        toInsert.map((root) => ({
          characterId,
          treeId: tree.id,
          nodeId: root.id,
          rank: 1,
          unlockedAtLevel: 1,
          lockedPermanent: true,
          usesRemaining: null,
        })),
      )
      .onConflictDoNothing();
  }

  return toInsert.map((r) => r.id);
}

/**
 * Sincroniza `grant_item`, `grant_skill` e `grant_spell` dos nós comprometidos
 * com as tabelas reais da ficha (`character_items`, `character_skills`, `character_spells`),
 * rastreando cada concessão em `character_skill_grants` para remoção segura no Respec.
 */
export async function syncCharacterSkillGrants(
  tx: ReconcilerDbClient,
  characterId: string,
  tree: Pick<ClassSkillTreeDTO, "nodes">,
  committedAllocations: Array<Pick<CharacterSkillAllocationDTO, "nodeId" | "rank">>,
): Promise<{ addedCount: number; removedCount: number }> {
  const effects = computeSkillTreeEffects(tree.nodes, committedAllocations);

  type DesiredGrant = {
    nodeId: string;
    grantType: "item" | "skill" | "spell";
    targetId: string;
    quantity: number;
    hitRoll?: string | null;
    damageRoll?: string | null;
  };

  const desiredMap = new Map<string, DesiredGrant>();

  for (const itemGrant of effects.grantedItems) {
    const itemId = await resolveOrCreateItemForGrant(tx, itemGrant);
    if (!itemId) continue;
    const key = `${itemGrant.sourceNodeId}:item:${itemId}`;
    desiredMap.set(key, {
      nodeId: itemGrant.sourceNodeId,
      grantType: "item",
      targetId: itemId,
      quantity: Math.max(1, itemGrant.quantity),
      hitRoll: itemGrant.hitRoll ?? null,
      damageRoll: itemGrant.damageRoll ?? null,
    });
  }

  for (const skillGrant of effects.grantedSkills) {
    const skillId = await resolveSkillId(tx, skillGrant);
    if (!skillId) continue;
    const key = `${skillGrant.sourceNodeId}:skill:${skillId}`;
    desiredMap.set(key, {
      nodeId: skillGrant.sourceNodeId,
      grantType: "skill",
      targetId: skillId,
      quantity: 1,
    });
  }

  for (const spellGrant of effects.grantedSpells) {
    const spellId = await resolveSpellId(tx, spellGrant);
    if (!spellId) continue;
    const key = `${spellGrant.sourceNodeId}:spell:${spellId}`;
    desiredMap.set(key, {
      nodeId: spellGrant.sourceNodeId,
      grantType: "spell",
      targetId: spellId,
      quantity: 1,
    });
  }

  const existingGrants = await tx
    .select()
    .from(characterSkillGrants)
    .where(eq(characterSkillGrants.characterId, characterId));

  const existingMap = new Map(
    existingGrants.map((g) => [`${g.nodeId}:${g.grantType}:${g.targetId}`, g]),
  );

  let addedCount = 0;
  let removedCount = 0;

  // 1. Aplicar novos grants
  for (const [key, desired] of desiredMap.entries()) {
    if (existingMap.has(key)) continue;

    if (desired.grantType === "item") {
      const [existingCharItem] = await tx
        .select()
        .from(characterItems)
        .where(
          and(
            eq(characterItems.characterId, characterId),
            eq(characterItems.itemId, desired.targetId),
          ),
        )
        .limit(1);

      if (existingCharItem) {
        await tx
          .update(characterItems)
          .set({ quantity: existingCharItem.quantity + desired.quantity })
          .where(eq(characterItems.id, existingCharItem.id));
      } else {
        await tx.insert(characterItems).values({
          characterId,
          itemId: desired.targetId,
          quantity: desired.quantity,
          hitRoll: desired.hitRoll ?? null,
          damageRoll: desired.damageRoll ?? null,
        });
      }
    } else if (desired.grantType === "skill") {
      await tx
        .insert(characterSkills)
        .values({ characterId, skillId: desired.targetId, trained: true })
        .onConflictDoNothing();
    } else if (desired.grantType === "spell") {
      await tx
        .insert(characterSpells)
        .values({ characterId, spellId: desired.targetId })
        .onConflictDoNothing();
    }

    await tx
      .insert(characterSkillGrants)
      .values({
        characterId,
        nodeId: desired.nodeId,
        grantType: desired.grantType,
        targetId: desired.targetId,
        quantity: desired.quantity,
      })
      .onConflictDoNothing();
    addedCount++;
  }

  // 2. Remover grants que deixaram de estar ativos (ex: Respec) sem afetar conteúdo manual
  const remainingTargetCounts = new Map<string, number>();
  for (const desired of desiredMap.values()) {
    const tKey = `${desired.grantType}:${desired.targetId}`;
    remainingTargetCounts.set(tKey, (remainingTargetCounts.get(tKey) ?? 0) + 1);
  }

  for (const [key, existing] of existingMap.entries()) {
    if (desiredMap.has(key)) continue;

    if (existing.grantType === "item") {
      const [charItem] = await tx
        .select()
        .from(characterItems)
        .where(
          and(
            eq(characterItems.characterId, characterId),
            eq(characterItems.itemId, existing.targetId),
          ),
        )
        .limit(1);

      if (charItem) {
        const nextQty = charItem.quantity - existing.quantity;
        if (nextQty <= 0) {
          await tx.delete(characterItems).where(eq(characterItems.id, charItem.id));
        } else {
          await tx
            .update(characterItems)
            .set({ quantity: nextQty })
            .where(eq(characterItems.id, charItem.id));
        }
      }
    } else if (existing.grantType === "skill") {
      const stillGranted = (remainingTargetCounts.get(`skill:${existing.targetId}`) ?? 0) > 0;
      if (!stillGranted) {
        await tx
          .delete(characterSkills)
          .where(
            and(
              eq(characterSkills.characterId, characterId),
              eq(characterSkills.skillId, existing.targetId),
            ),
          );
      }
    } else if (existing.grantType === "spell") {
      const stillGranted = (remainingTargetCounts.get(`spell:${existing.targetId}`) ?? 0) > 0;
      if (!stillGranted) {
        await tx
          .delete(characterSpells)
          .where(
            and(
              eq(characterSpells.characterId, characterId),
              eq(characterSpells.spellId, existing.targetId),
            ),
          );
      }
    }

    await tx.delete(characterSkillGrants).where(eq(characterSkillGrants.id, existing.id));
    removedCount++;
  }

  return { addedCount, removedCount };
}

/**
 * Carrega os nós desbloqueados de um personagem em `character_skill_nodes` e calcula seus efeitos.
 */
export async function loadCommittedSkillTreeEffects(
  tx: ReconcilerDbClient,
  characterId: string,
): Promise<AggregatedSkillTreeEffects> {
  const rows = await tx
    .select({
      allocation: characterSkillNodes,
      node: skillTreeNodes,
    })
    .from(characterSkillNodes)
    .innerJoin(skillTreeNodes, eq(characterSkillNodes.nodeId, skillTreeNodes.id))
    .where(eq(characterSkillNodes.characterId, characterId));

  const nodes: SkillTreeNodeDTO[] = rows.map(({ node: n }) => ({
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

  const allocs = rows.map(({ allocation: a }) => ({
    nodeId: a.nodeId,
    rank: a.rank,
    usesRemaining: a.usesRemaining,
  }));

  return computeSkillTreeEffects(nodes, allocs);
}

/**
 * Retorna apenas a lista de imunidades a condições ativas pela Árvore de Habilidades.
 */
export async function getCharacterConditionImmunities(tx: ReconcilerDbClient, characterId: string) {
  const effects = await loadCommittedSkillTreeEffects(tx, characterId);
  return effects.conditionImmunities;
}

/**
 * Reconcilia deterministicamente `hitPointsMax`, `manaPointsMax`, `block` e valores atuais
 * combinando Base(atributos, nível) + Heranças de Raça + Árvore de Habilidades.
 */
export async function reconcileCharacterDerivedStats(
  tx: ReconcilerDbClient,
  characterId: string,
  options?: {
    overrideAttributes?: AttributeMap;
    overrideLevel?: number;
    overrideRaceId?: string | null;
    overrideActiveHeritages?: string[];
    overrideHitPointsCurrent?: number;
    overrideManaPointsCurrent?: number;
  },
) {
  const [character] = await tx
    .select()
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) return null;

  const effectiveRaceId =
    options?.overrideRaceId !== undefined ? options.overrideRaceId : character.raceId;
  const effectiveHeritages =
    options?.overrideActiveHeritages !== undefined
      ? options.overrideActiveHeritages
      : (character.activeHeritages ?? []);

  let heritageHpBonus = 0;
  if (effectiveRaceId && effectiveHeritages.length > 0) {
    const [race] = await tx
      .select({ heritages: rpgRaces.heritages })
      .from(rpgRaces)
      .where(eq(rpgRaces.id, effectiveRaceId))
      .limit(1);

    if (race) {
      try {
        heritageHpBonus = getActiveHeritageBonuses(
          race.heritages,
          effectiveHeritages,
        ).hitPointsBonus;
      } catch {
        heritageHpBonus = 0;
      }
    }
  }

  const skillTreeEffects = await loadCommittedSkillTreeEffects(tx, characterId);

  const reconciled = computeReconciledDerivedStats({
    attributes: options?.overrideAttributes ?? (character.attributes as AttributeMap) ?? {},
    pf2e: character.pf2e,
    level: options?.overrideLevel ?? character.level,
    heritageHpBonus,
    skillTreeEffects,
    currentHp:
      options?.overrideHitPointsCurrent !== undefined
        ? options.overrideHitPointsCurrent
        : character.hitPointsCurrent,
    currentMana:
      options?.overrideManaPointsCurrent !== undefined
        ? options.overrideManaPointsCurrent
        : character.manaPointsCurrent,
    currentHpMax: character.hitPointsMax,
    currentManaMax: character.manaPointsMax,
    deathStatus: character.deathStatus,
  });

  const [updated] = await tx
    .update(characters)
    .set({
      attributes: reconciled.attributes,
      hitPointsMax: reconciled.hitPointsMax,
      hitPointsCurrent: reconciled.hitPointsCurrent,
      manaPointsMax: reconciled.manaPointsMax,
      manaPointsCurrent: reconciled.manaPointsCurrent,
      block: reconciled.block,
      updatedAt: new Date(),
    })
    .where(eq(characters.id, characterId))
    .returning();

  return updated;
}

/**
 * Reseta `uses_remaining = NULL` nos nós da árvore compatíveis com o tipo de descanso:
 * - Descanso curto / precário / medíocre / cena -> recarrega nós `scene` e `short`
 * - Descanso longo / confortável / luxuoso -> recarrega TODOS (`scene`, `short` e `long`)
 */
export async function resetSkillNodeUsesOnRest(
  tx: ReconcilerDbClient,
  characterId: string,
  restType: string,
): Promise<{ resetAbilitiesCount: number; resetNodeNames: string[] }> {
  const isFullRest = restType === "long" || restType === "comfortable" || restType === "luxurious";

  const rows = await tx
    .select({
      allocationId: characterSkillNodes.id,
      nodeName: skillTreeNodes.name,
      resourceConfig: skillTreeNodes.resourceConfig,
    })
    .from(characterSkillNodes)
    .innerJoin(skillTreeNodes, eq(characterSkillNodes.nodeId, skillTreeNodes.id))
    .where(
      and(
        eq(characterSkillNodes.characterId, characterId),
        isNotNull(characterSkillNodes.usesRemaining),
      ),
    );

  const eligible = rows.filter((row) => {
    if (isFullRest) return true;
    const cfg = (row.resourceConfig as SkillResourceConfig) ?? {};
    const nodeRest = cfg.restType ?? "short";
    return nodeRest === "scene" || nodeRest === "short";
  });

  if (eligible.length === 0) {
    return { resetAbilitiesCount: 0, resetNodeNames: [] };
  }

  await tx
    .update(characterSkillNodes)
    .set({ usesRemaining: null })
    .where(
      inArray(
        characterSkillNodes.id,
        eligible.map((e) => e.allocationId),
      ),
    );

  return {
    resetAbilitiesCount: eligible.length,
    resetNodeNames: eligible.map((e) => e.nodeName),
  };
}

export { characterCampaigns };
