// =============================================================================
// Libmork — API Route: Operações em Personagem Específico (RF-008, RF-009, RF-010)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { campaigns, characters, characterCampaigns, rpgRaces, worlds } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { updateCharacterSchema } from "@/lib/validators/character";
import { eq, and, asc, inArray } from "drizzle-orm";
import { logger } from "@/lib/logger";
import {
  AttributeMap,
  getActiveHeritageBonuses,
  transitionRaceHeritageAttributes,
} from "@/lib/engine/attributes";
import {
  reconcileCharacterDerivedStats,
  resetSkillNodeUsesOnRest,
} from "@/lib/server/character-reconciler";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/characters/:id
 * Obtém um personagem específico (RF-008).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    const [character] = await db
      .select()
      .from(characters)
      .where(and(eq(characters.id, id), eq(characters.ownerId, session.user.id)))
      .limit(1);

    if (!character) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }

    const campaignLinks = await db
      .select({
        campaignId: characterCampaigns.campaignId,
        approvalStatus: characterCampaigns.approvalStatus,
        campaignName: campaigns.name,
      })
      .from(characterCampaigns)
      .innerJoin(campaigns, eq(characterCampaigns.campaignId, campaigns.id))
      .where(eq(characterCampaigns.characterId, id));

    const campaignIds = campaignLinks.map((l) => l.campaignId);
    const campaignWorldRows =
      campaignIds.length > 0
        ? await db
            .select({
              id: worlds.id,
              campaignId: worlds.campaignId,
              name: worlds.name,
              coverUrl: worlds.coverUrl,
            })
            .from(worlds)
            .where(inArray(worlds.campaignId, campaignIds))
            .orderBy(asc(worlds.createdAt))
        : [];

    const worldsByCampaign = new Map<
      string,
      Array<{ id: string; name: string; coverUrl: string | null }>
    >();
    for (const w of campaignWorldRows) {
      if (!w.campaignId) continue;
      const list = worldsByCampaign.get(w.campaignId) ?? [];
      list.push({ id: w.id, name: w.name, coverUrl: w.coverUrl ?? null });
      worldsByCampaign.set(w.campaignId, list);
    }

    const sortedLinks = [...campaignLinks].sort((a, b) => {
      const aApproved = a.approvalStatus === "approved" ? 0 : 1;
      const bApproved = b.approvalStatus === "approved" ? 0 : 1;
      return aApproved - bApproved;
    });

    const campaignContexts = sortedLinks.map((link) => ({
      campaignId: link.campaignId,
      campaignName: link.campaignName,
      approvalStatus: link.approvalStatus,
      worlds: worldsByCampaign.get(link.campaignId) ?? [],
    }));

    return NextResponse.json({
      success: true,
      data: {
        ...character,
        campaignId: campaignContexts[0]?.campaignId ?? null,
        campaignContexts,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao obter personagem");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/characters/:id
 * Atualiza um personagem específico (RF-009).
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    // Verificar se o personagem existe e pertence ao usuário
    const [existingCharacter] = await db
      .select()
      .from(characters)
      .where(and(eq(characters.id, id), eq(characters.ownerId, session.user.id)))
      .limit(1);

    if (!existingCharacter) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const validation = updateCharacterSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados inválidos",
          errors: validation.error.issues,
        },
        { status: 400 },
      );
    }

    const { restType, pf2eRanks, ...characterFields } = validation.data;

    // Montar campos para atualização (excluindo campos virtuais como restType)
    const updateData: Record<string, unknown> = {
      ...characterFields,
      updatedAt: new Date(),
    };

    if (pf2eRanks) {
      if (!existingCharacter.pf2e) {
        const [link] = await db
          .select({ id: campaigns.id })
          .from(characterCampaigns)
          .innerJoin(campaigns, eq(characterCampaigns.campaignId, campaigns.id))
          .where(and(eq(characterCampaigns.characterId, id), eq(campaigns.rulesEngine, "pf2e")))
          .limit(1);
        if (!link)
          return NextResponse.json(
            { success: false, error: "Ficha sem perfil PF2e" },
            { status: 400 },
          );
      }
      updateData.pf2e = { ...existingCharacter.pf2e, ranks: pf2eRanks };
    }
    let shouldReconcileDerived = false;
    let reconcileOverrideAttrs: AttributeMap | undefined;
    let reconcileOverrideRaceId: string | null | undefined;
    let reconcileOverrideHeritages: string[] | undefined;

    // Recalcula bônus cumulativos sempre que as heranças ou a raça mudam,
    // preservando bônus da Árvore de Habilidades via Reconciliador Único.
    if (characterFields.activeHeritages !== undefined || characterFields.raceId !== undefined) {
      const activeHeritages =
        characterFields.activeHeritages ?? existingCharacter.activeHeritages ?? [];
      const effectiveRaceId =
        characterFields.raceId !== undefined ? characterFields.raceId : existingCharacter.raceId;
      const previousHeritages = existingCharacter.activeHeritages ?? [];

      if (activeHeritages.length > 0 && !effectiveRaceId) {
        return NextResponse.json(
          { success: false, error: "Heranças ativas exigem uma raça selecionada" },
          { status: 400 },
        );
      }

      const raceIds = [existingCharacter.raceId, effectiveRaceId].filter(
        (raceId): raceId is string => Boolean(raceId),
      );
      const races =
        raceIds.length > 0
          ? await db
              .select({ id: rpgRaces.id, heritages: rpgRaces.heritages })
              .from(rpgRaces)
              .where(inArray(rpgRaces.id, raceIds))
          : [];
      const racesById = new Map(races.map((race) => [race.id, race]));

      let previousBonuses = { hitPointsBonus: 0, attributeBonuses: {} };
      let nextBonuses = { hitPointsBonus: 0, attributeBonuses: {} };
      try {
        if (previousHeritages.length > 0) {
          const previousRace = existingCharacter.raceId
            ? racesById.get(existingCharacter.raceId)
            : undefined;
          if (!previousRace) throw new Error("Raça atual do personagem não encontrada");
          previousBonuses = getActiveHeritageBonuses(previousRace.heritages, previousHeritages);
        }
        if (activeHeritages.length > 0) {
          const nextRace = effectiveRaceId ? racesById.get(effectiveRaceId) : undefined;
          if (!nextRace) throw new Error("Raça selecionada não encontrada");
          nextBonuses = getActiveHeritageBonuses(nextRace.heritages, activeHeritages);
        }
      } catch (error) {
        return NextResponse.json(
          { success: false, error: error instanceof Error ? error.message : "Heranças inválidas" },
          { status: 400 },
        );
      }

      const effectiveAttributes = transitionRaceHeritageAttributes(
        (characterFields.attributes ?? existingCharacter.attributes) as AttributeMap,
        previousBonuses.attributeBonuses,
        nextBonuses.attributeBonuses,
      );

      updateData.attributes = effectiveAttributes;
      shouldReconcileDerived = true;
      reconcileOverrideAttrs = effectiveAttributes;
      reconcileOverrideRaceId = effectiveRaceId;
      reconcileOverrideHeritages = activeHeritages;
    }

    const { updatedCharacter, resetResult } = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(characters)
        .set(updateData)
        .where(eq(characters.id, id))
        .returning();

      let finalCharacter = updated;
      if (shouldReconcileDerived) {
        const reconciled = await reconcileCharacterDerivedStats(tx, id, {
          overrideAttributes: reconcileOverrideAttrs,
          overrideRaceId: reconcileOverrideRaceId,
          overrideActiveHeritages: reconcileOverrideHeritages,
          overrideHitPointsCurrent: characterFields.hitPointsCurrent,
          overrideManaPointsCurrent: characterFields.manaPointsCurrent,
        });
        if (reconciled) {
          finalCharacter = reconciled;
        }
      }

      const restReset = restType ? await resetSkillNodeUsesOnRest(tx, id, restType) : null;
      return { updatedCharacter: finalCharacter, resetResult: restReset };
    });

    return NextResponse.json({
      success: true,
      data: updatedCharacter,
      ...(resetResult
        ? {
            resetAbilitiesCount: resetResult.resetAbilitiesCount,
            resetNodeNames: resetResult.resetNodeNames,
          }
        : {}),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao atualizar personagem");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/characters/:id
 * Remove um personagem específico (RF-010).
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    // Verificar se o personagem existe e pertence ao usuário
    const [existingCharacter] = await db
      .select()
      .from(characters)
      .where(and(eq(characters.id, id), eq(characters.ownerId, session.user.id)))
      .limit(1);

    if (!existingCharacter) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }

    // Excluir personagem
    await db.delete(characters).where(eq(characters.id, id));

    return NextResponse.json({
      success: true,
      message: "Personagem excluído com sucesso",
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao excluir personagem");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
