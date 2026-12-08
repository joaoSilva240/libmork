// =============================================================================
// Libmork — API Route: Ações do Mestre na Árvore do Personagem (Respec / Pontos Bônus)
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
import { computeSkillTreeEffects } from "@/lib/skill-tree/engine";
import {
  SkillTreeServiceError,
  applySkillTreeAttributeDelta,
  assertCampaignMaster,
  getCharacterSkillTreePayload,
  getOrCreateClassSkillTree,
  loadCharacterAllocations,
} from "@/lib/server/skill-tree-service";
import {
  ensureRootSkillNodeAllocated,
  reconcileCharacterDerivedStats,
  syncCharacterSkillGrants,
} from "@/lib/server/character-reconciler";
import { masterSkillTreeActionSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ id: string; characterId: string }> };

/**
 * POST /api/campaigns/:id/roster/characters/:characterId/skill-tree
 * Permite ao Mestre da campanha:
 * - `respec` / `reset_tree`: limpar alocações e reverter exatamente os bônus numéricos nos stats
 * - `grant_points` / `grant_bonus_points`: conceder/ajustar `bonusSkillPoints`
 * - `unlock_node_override`: remover trava permanente de um nó específico
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId, characterId } = await params;
    await assertCampaignMaster(campaignId, session.user.id);

    const [membership] = await db
      .select({ characterId: characterCampaigns.characterId })
      .from(characterCampaigns)
      .where(
        and(
          eq(characterCampaigns.campaignId, campaignId),
          eq(characterCampaigns.characterId, characterId),
        ),
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json(
        { success: false, error: "Personagem não pertence a esta campanha" },
        { status: 404 },
      );
    }

    const [character] = await db
      .select()
      .from(characters)
      .where(eq(characters.id, characterId))
      .limit(1);

    if (!character) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }

    const parsed = masterSkillTreeActionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Ação inválida", errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const input = parsed.data;

    if (input.action === "grant_points" || input.action === "grant_bonus_points") {
      const prevPoints = character.bonusSkillPoints ?? 0;
      const nextPoints = Math.max(0, prevPoints + input.delta);

      const { updatedCharacter, log } = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(characters)
          .set({ bonusSkillPoints: nextPoints, updatedAt: new Date() })
          .where(eq(characters.id, characterId))
          .returning();

        const sign = input.delta > 0 ? "+" : "";
        const reasonPart = input.reason ? ` — ${input.reason}` : "";
        const [logRow] = await tx
          .insert(campaignLogs)
          .values({
            campaignId,
            createdById: session.user.id,
            actorType: "character",
            actorId: characterId,
            actorName: character.name,
            action: "skill_tree_points",
            description: `Mestre ajustou pontos extras da Árvore de ${character.name}: ${sign}${input.delta} (total extra: ${nextPoints})${reasonPart}.`,
            payload: {
              actorImageUrl: character.imageUrl ?? null,
              delta: input.delta,
              bonusSkillPoints: nextPoints,
              reason: input.reason ?? null,
            },
          })
          .returning();

        return { updatedCharacter: updated, log: logRow };
      });

      const payload = await getCharacterSkillTreePayload(characterId, session.user.id, true);
      return NextResponse.json({
        success: true,
        data: {
          ...payload,
          character: updatedCharacter,
          log,
        },
      });
    }

    if (input.action === "respec" || input.action === "reset_tree") {
      if (!character.classId) {
        return NextResponse.json(
          { success: false, error: "Personagem não possui classe para resetar árvore" },
          { status: 400 },
        );
      }

      const tree = await getOrCreateClassSkillTree(character.classId, campaignId);
      if (!tree) {
        return NextResponse.json(
          { success: false, error: "Árvore de habilidades não encontrada" },
          { status: 404 },
        );
      }

      const { updatedCharacter, log } = await db.transaction(async (tx) => {
        const prevAllocations = await loadCharacterAllocations(tx, characterId, tree.id);
        const prevEffects = computeSkillTreeEffects(tree.nodes, prevAllocations);

        await tx
          .delete(characterSkillNodes)
          .where(
            and(
              eq(characterSkillNodes.characterId, characterId),
              eq(characterSkillNodes.treeId, tree.id),
            ),
          );

        // Garante que o nó Raiz gratuito (Nv 1) permaneça ativo após o Respec
        await ensureRootSkillNodeAllocated(tx, characterId, tree, character.level);
        const nextAllocations = await loadCharacterAllocations(tx, characterId, tree.id);
        const nextEffects = computeSkillTreeEffects(tree.nodes, nextAllocations);

        await applySkillTreeAttributeDelta(tx, characterId, prevEffects, nextEffects);
        const grantSync = await syncCharacterSkillGrants(tx, characterId, tree, nextAllocations);
        const updated = (await reconcileCharacterDerivedStats(tx, characterId)) ?? character;

        const reasonPart = input.reason ? ` — ${input.reason}` : "";
        const [logRow] = await tx
          .insert(campaignLogs)
          .values({
            campaignId,
            createdById: session.user.id,
            actorType: "character",
            actorId: characterId,
            actorName: character.name,
            action: "skill_tree_respec",
            description: `Mestre concedeu Respec completo na Árvore de Habilidades de ${character.name}${reasonPart}.`,
            payload: {
              actorImageUrl: character.imageUrl ?? null,
              treeId: tree.id,
              clearedCount: prevAllocations.length,
              removedGrantsCount: grantSync.removedCount,
              reason: input.reason ?? null,
            },
          })
          .returning();

        return { updatedCharacter: updated, log: logRow };
      });

      const payload = await getCharacterSkillTreePayload(characterId, session.user.id, true);
      return NextResponse.json({
        success: true,
        data: {
          ...payload,
          character: updatedCharacter,
          log,
        },
      });
    }

    // unlock_node_override: remove trava permanente de um nó específico
    await db
      .update(characterSkillNodes)
      .set({ lockedPermanent: false })
      .where(
        and(
          eq(characterSkillNodes.characterId, characterId),
          eq(characterSkillNodes.nodeId, input.nodeId),
        ),
      );

    const payload = await getCharacterSkillTreePayload(characterId, session.user.id, true);
    return NextResponse.json({
      success: true,
      data: {
        ...payload,
        log: null,
      },
    });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json(
        { success: false, error: error.message, details: error.details },
        { status: error.status },
      );
    }
    logger.error({ err: error }, "Erro ao executar ação do mestre na árvore de habilidades");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
