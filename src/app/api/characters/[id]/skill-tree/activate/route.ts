// =============================================================================
// Libmork — API Route: Acionar Habilidade Ativa/Reação da Árvore (POST)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  campaignLogs,
  characterCampaigns,
  characterSkillNodes,
  characters,
  skillTreeNodes,
} from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import type { SkillResourceConfig } from "@/lib/skill-tree/types";
import { activateSkillNodeSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/characters/:id/skill-tree/activate
 * Aciona uma habilidade ativa ou de reação desbloqueada pelo personagem,
 * consumindo mana (se houver `manaCost`) e registrando no `campaign_logs`.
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

    const parsed = activateSkillNodeSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Dados inválidos", errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const [node] = await db
      .select()
      .from(skillTreeNodes)
      .where(eq(skillTreeNodes.id, parsed.data.nodeId))
      .limit(1);

    if (!node) {
      return NextResponse.json(
        { success: false, error: "Habilidade não encontrada na árvore" },
        { status: 404 },
      );
    }

    if (node.activationType !== "active" && node.activationType !== "reaction") {
      return NextResponse.json(
        { success: false, error: "Esta habilidade é passiva e não requer acionamento manual" },
        { status: 400 },
      );
    }

    const [allocation] = await db
      .select()
      .from(characterSkillNodes)
      .where(
        and(
          eq(characterSkillNodes.characterId, characterId),
          eq(characterSkillNodes.nodeId, node.id),
        ),
      )
      .limit(1);

    const isFreeRoot = node.nodeType === "root" && node.pointCost <= 0 && character.level >= node.minLevel;
    if (!allocation && !isFreeRoot) {
      return NextResponse.json(
        { success: false, error: "Você ainda não desbloqueou esta habilidade" },
        { status: 403 },
      );
    }

    const resourceConfig = (node.resourceConfig as SkillResourceConfig) ?? {};
    const manaCost = Math.max(0, Math.floor(resourceConfig.manaCost ?? 0));

    if (manaCost > 0 && character.manaPointsCurrent < manaCost) {
      return NextResponse.json(
        {
          success: false,
          error: `Mana insuficiente para usar "${node.name}" (requer ${manaCost}, disponível ${character.manaPointsCurrent}).`,
        },
        { status: 400 },
      );
    }

    const nextMana = Math.max(0, character.manaPointsCurrent - manaCost);

    const [membership] = await db
      .select({ campaignId: characterCampaigns.campaignId })
      .from(characterCampaigns)
      .where(eq(characterCampaigns.characterId, characterId))
      .limit(1);

    const campaignId = parsed.data.campaignId ?? membership?.campaignId ?? null;

    const { log } = await db.transaction(async (tx) => {
      if (manaCost > 0) {
        await tx
          .update(characters)
          .set({ manaPointsCurrent: nextMana, updatedAt: new Date() })
          .where(eq(characters.id, characterId));
      }

      let logRow: typeof campaignLogs.$inferSelect | null = null;
      if (campaignId) {
        const activationLabel = node.activationType === "reaction" ? "reagiu com" : "ativou";
        const targetPart = parsed.data.targetName ? ` em ${parsed.data.targetName}` : "";
        const manaPart = manaCost > 0 ? ` (-${manaCost} Mana)` : "";
        const rollPart = resourceConfig.rollExpression ? ` [${resourceConfig.rollExpression}]` : "";
        const notesPart = parsed.data.notes ? ` — ${parsed.data.notes}` : "";

        const [inserted] = await tx
          .insert(campaignLogs)
          .values({
            campaignId,
            createdById: session.user.id,
            actorType: "character",
            actorId: characterId,
            actorName: character.name,
            action: "skill_tree_activate",
            description: `${character.name} ${activationLabel} [${node.name}]${targetPart}${manaPart}${rollPart}${notesPart}`,
            payload: {
              actorImageUrl: character.imageUrl ?? null,
              nodeId: node.id,
              nodeName: node.name,
              activationType: node.activationType,
              manaCost,
              manaPointsCurrent: nextMana,
              rollExpression: resourceConfig.rollExpression ?? null,
              targetName: parsed.data.targetName ?? null,
            },
          })
          .returning();
        logRow = inserted;
      }

      return { log: logRow };
    });

    return NextResponse.json({
      success: true,
      data: {
        manaPointsCurrent: nextMana,
        manaCost,
        nodeName: node.name,
        rollExpression: resourceConfig.rollExpression ?? null,
        log,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao acionar habilidade da árvore");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
