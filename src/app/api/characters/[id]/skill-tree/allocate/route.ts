// =============================================================================
// Libmork — API Route: Confirmar Alocação na Árvore de Habilidades (POST)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  campaignLogs,
  characterCampaigns,
  characterSkillNodes,
  characters,
} from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { computeSkillTreeEffects, validateDraftCommit } from "@/lib/skill-tree/engine";
import {
  SkillTreeServiceError,
  applySkillTreeAttributeDelta,
  getCharacterSkillTreePayload,
  getOrCreateClassSkillTree,
  loadCharacterAllocations,
} from "@/lib/server/skill-tree-service";
import {
  ensureRootSkillNodeAllocated,
  reconcileCharacterDerivedStats,
  syncCharacterSkillGrants,
} from "@/lib/server/character-reconciler";
import { allocateSkillNodesSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/characters/:id/skill-tree/allocate
 * Valida e persiste o rascunho de nós na árvore do personagem, aplica deltas
 * mecânicos reais em `characters` e registra no `campaign_logs`.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: characterId } = await params;

    const [character] = await db
      .select()
      .from(characters)
      .where(and(eq(characters.id, characterId), eq(characters.ownerId, session.user.id)))
      .limit(1);

    if (!character) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado ou sem permissão" },
        { status: 404 },
      );
    }

    if (!character.classId) {
      return NextResponse.json(
        { success: false, error: "Este personagem ainda não possui uma classe definida" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const parsed = allocateSkillNodesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Alocação inválida", errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const [membership] = await db
      .select({ campaignId: characterCampaigns.campaignId })
      .from(characterCampaigns)
      .where(eq(characterCampaigns.characterId, characterId))
      .limit(1);

    const activeCampaignId = membership?.campaignId ?? null;
    const tree = await getOrCreateClassSkillTree(character.classId, activeCampaignId);

    if (!tree || tree.id !== parsed.data.treeId) {
      return NextResponse.json(
        { success: false, error: "Árvore de habilidades não corresponde à classe do personagem" },
        { status: 400 },
      );
    }

    const result = await db.transaction(async (tx) => {
      const committedBeforeRoot = await loadCharacterAllocations(tx, characterId, tree.id);
      await ensureRootSkillNodeAllocated(tx, characterId, tree, character.level);
      const committed = await loadCharacterAllocations(tx, characterId, tree.id);

      const validation = validateDraftCommit({
        nodes: tree.nodes,
        edges: tree.edges,
        level: character.level,
        treeConfig: {
          pointsPerLevel: tree.pointsPerLevel,
          pointsByLevel: tree.pointsByLevel,
        },
        bonusSkillPoints: character.bonusSkillPoints ?? 0,
        committedAllocations: committed,
        draftAllocations: parsed.data.allocations,
      });

      if (!validation.valid) {
        throw new SkillTreeServiceError(
          validation.errors[0] || "Alocação inválida na árvore de habilidades",
          400,
          { errors: validation.errors },
        );
      }

      const previousEffects = computeSkillTreeEffects(tree.nodes, committedBeforeRoot);
      const committedByNode = new Map(committed.map((c) => [c.nodeId, c]));
      const unlockedNodeNames: string[] = [];
      const nodeById = new Map(tree.nodes.map((n) => [n.id, n]));

      for (const draft of parsed.data.allocations) {
        const existing = committedByNode.get(draft.nodeId);
        const node = nodeById.get(draft.nodeId);
        if (existing) {
          if (draft.rank > existing.rank) {
            await tx
              .update(characterSkillNodes)
              .set({
                rank: draft.rank,
                unlockedAt: new Date(),
              })
              .where(
                and(
                  eq(characterSkillNodes.characterId, characterId),
                  eq(characterSkillNodes.nodeId, draft.nodeId),
                ),
              );
            if (node) unlockedNodeNames.push(`${node.name} (Rank ${draft.rank})`);
          }
        } else {
          await tx.insert(characterSkillNodes).values({
            characterId,
            treeId: tree.id,
            nodeId: draft.nodeId,
            rank: draft.rank,
            unlockedAtLevel: character.level,
            lockedPermanent: true,
          });
          if (node) {
            unlockedNodeNames.push(
              draft.rank > 1 ? `${node.name} (Rank ${draft.rank})` : node.name,
            );
          }
        }
      }

      const nextCommitted = await loadCharacterAllocations(tx, characterId, tree.id);
      const nextEffects = computeSkillTreeEffects(tree.nodes, nextCommitted);

      await applySkillTreeAttributeDelta(tx, characterId, previousEffects, nextEffects);
      await syncCharacterSkillGrants(tx, characterId, tree, nextCommitted);
      const updatedCharacter = (await reconcileCharacterDerivedStats(tx, characterId)) ?? character;

      let createdLog: typeof campaignLogs.$inferSelect | null = null;
      if (activeCampaignId && unlockedNodeNames.length > 0) {
        const sealedNames = validation.newlyLockedExclusiveNodes
          .map((id) => nodeById.get(id)?.name)
          .filter((name): name is string => Boolean(name));

        const sealedSuffix =
          sealedNames.length > 0
            ? ` (e selou permanentemente: ${sealedNames.slice(0, 4).join(", ")}${
                sealedNames.length > 4 ? ` +${sealedNames.length - 4}` : ""
              })`
            : "";

        const [logRow] = await tx
          .insert(campaignLogs)
          .values({
            campaignId: activeCampaignId,
            createdById: session.user.id,
            actorType: "character",
            actorId: characterId,
            actorName: character.name,
            action: "skill_tree_unlock",
            description: `${character.name} desbloqueou ${unlockedNodeNames.join(", ")}${sealedSuffix}.`,
            payload: {
              actorImageUrl: character.imageUrl ?? null,
              treeId: tree.id,
              unlockedNodes: unlockedNodeNames,
              sealedNodes: sealedNames,
              pointsSpent: validation.totalCost,
            },
          })
          .returning();

        createdLog = logRow;
      }

      return { updatedCharacter, createdLog, totalCost: validation.totalCost };
    });

    const refreshedPayload = await getCharacterSkillTreePayload(characterId, session.user.id);

    return NextResponse.json({
      success: true,
      data: {
        ...refreshedPayload,
        character: result.updatedCharacter,
        log: result.createdLog,
        pointsSpent: result.totalCost,
      },
    });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json(
        { success: false, error: error.message, details: error.details },
        { status: error.status },
      );
    }
    logger.error({ err: error }, "Erro ao confirmar alocação na árvore de habilidades");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
