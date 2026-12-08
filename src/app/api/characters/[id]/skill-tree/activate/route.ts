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
import {
  getModifier,
  normalizeAttributeMap,
  type AttributeMap,
} from "@/lib/engine/attributes";
import { rollExpression } from "@/lib/engine/dice";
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
    const usesPerRest = Math.max(0, Math.floor(resourceConfig.usesPerRest ?? 0));

    if (usesPerRest > 0) {
      const currentUses =
        allocation?.usesRemaining !== null && allocation?.usesRemaining !== undefined
          ? allocation.usesRemaining
          : usesPerRest;
      if (currentUses <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: `Sem usos restantes para "${node.name}" — faça um descanso para recarregar.`,
          },
          { status: 400 },
        );
      }
    }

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
    const nextUsesRemaining =
      usesPerRest > 0
        ? Math.max(
            0,
            (allocation?.usesRemaining !== null && allocation?.usesRemaining !== undefined
              ? allocation.usesRemaining
              : usesPerRest) - 1,
          )
        : null;

    // Executa rolagens de ataque/dano/expressão com modificadores do personagem
    const normalizedAttrs = normalizeAttributeMap((character.attributes as AttributeMap) ?? {});
    const modifiers: Record<string, number> = {
      forca: getModifier(normalizedAttrs.forca),
      destreza: getModifier(normalizedAttrs.destreza),
      vigor: getModifier(normalizedAttrs.vigor),
      inteligencia: getModifier(normalizedAttrs.inteligencia),
      empatia: getModifier(normalizedAttrs.empatia),
      sorte: getModifier(normalizedAttrs.sorte),
    };
    const luckModifier = modifiers.sorte ?? 0;

    const attackRoll = resourceConfig.attackExpression
      ? rollExpression(resourceConfig.attackExpression, 0, { modifiers, luckModifier })
      : null;
    const damageRoll = resourceConfig.damageExpression
      ? rollExpression(resourceConfig.damageExpression, 0, { modifiers, luckModifier })
      : null;
    const genericRoll =
      !attackRoll && !damageRoll && resourceConfig.rollExpression
        ? rollExpression(resourceConfig.rollExpression, 0, { modifiers, luckModifier })
        : null;

    const rollResult =
      attackRoll || damageRoll || genericRoll
        ? {
            attack: attackRoll,
            damage: damageRoll,
            roll: genericRoll,
            damageType: resourceConfig.damageType ?? null,
          }
        : null;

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

      if (usesPerRest > 0) {
        if (allocation) {
          await tx
            .update(characterSkillNodes)
            .set({ usesRemaining: nextUsesRemaining })
            .where(eq(characterSkillNodes.id, allocation.id));
        } else if (isFreeRoot) {
          await tx
            .insert(characterSkillNodes)
            .values({
              characterId,
              treeId: node.treeId,
              nodeId: node.id,
              rank: 1,
              unlockedAtLevel: 1,
              lockedPermanent: true,
              usesRemaining: nextUsesRemaining,
            })
            .onConflictDoUpdate({
              target: [characterSkillNodes.characterId, characterSkillNodes.nodeId],
              set: { usesRemaining: nextUsesRemaining },
            });
        }
      }

      let logRow: typeof campaignLogs.$inferSelect | null = null;
      if (campaignId) {
        const activationLabel = node.activationType === "reaction" ? "reagiu com" : "ativou";
        const targetPart = parsed.data.targetName ? ` em ${parsed.data.targetName}` : "";
        const manaPart = manaCost > 0 ? ` (-${manaCost} Mana)` : "";
        const usesPart =
          usesPerRest > 0 && nextUsesRemaining !== null
            ? ` (${nextUsesRemaining}/${usesPerRest} usos)`
            : "";

        const rollSummaries: string[] = [];
        if (attackRoll?.valid) rollSummaries.push(`Ataque: ${attackRoll.total} [${attackRoll.formula}]`);
        if (damageRoll?.valid) {
          const dmgSuffix = resourceConfig.damageType ? ` ${resourceConfig.damageType}` : "";
          rollSummaries.push(`Dano: ${damageRoll.total}${dmgSuffix} [${damageRoll.formula}]`);
        }
        if (genericRoll?.valid) {
          rollSummaries.push(`Rolagem: ${genericRoll.total} [${genericRoll.formula}]`);
        }
        const rollPart =
          rollSummaries.length > 0
            ? ` | ${rollSummaries.join(" · ")}`
            : resourceConfig.rollExpression
              ? ` [${resourceConfig.rollExpression}]`
              : "";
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
            description: `${character.name} ${activationLabel} [${node.name}]${targetPart}${manaPart}${usesPart}${rollPart}${notesPart}`,
            payload: {
              actorImageUrl: character.imageUrl ?? null,
              nodeId: node.id,
              nodeName: node.name,
              activationType: node.activationType,
              manaCost,
              manaPointsCurrent: nextMana,
              usesRemaining: nextUsesRemaining,
              usesPerRest: usesPerRest > 0 ? usesPerRest : null,
              attackExpression: resourceConfig.attackExpression ?? null,
              damageExpression: resourceConfig.damageExpression ?? null,
              damageType: resourceConfig.damageType ?? null,
              rollExpression: resourceConfig.rollExpression ?? null,
              rollResult,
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
        usesRemaining: nextUsesRemaining,
        usesPerRest: usesPerRest > 0 ? usesPerRest : null,
        restType: resourceConfig.restType ?? null,
        attackExpression: resourceConfig.attackExpression ?? null,
        damageExpression: resourceConfig.damageExpression ?? null,
        damageType: resourceConfig.damageType ?? null,
        rollExpression: resourceConfig.rollExpression ?? null,
        rollResult,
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
