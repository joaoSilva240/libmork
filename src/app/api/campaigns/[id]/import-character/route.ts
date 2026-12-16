// =============================================================================
// Libmork — API Route: Importar Personagem para Campanha (Issue #4)
// Suporte à Importação e Exibição de Habitantes em MISSING — Edição ZERO
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  campaigns,
  characters,
  characterCampaigns,
  campaignInvites,
  missingHabitants,
  missingActionLedger,
  falloutCharacters,
  characterRegistry,
} from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { isMongoConfigured } from "@/lib/db/mongo";
import { CharacterSheetRepo } from "@/lib/persistence";
import { isValidPluginId } from "@/lib/plugins/api-helpers";

type RouteContext = { params: Promise<{ id: string }> };

const importCharacterSchema = z.object({
  characterId: z.string().uuid(),
  systemId: z.string().min(1).max(64).optional(),
});

/**
 * POST /api/campaigns/:id/import-character
 * Vincula uma ficha existente do jogador à campanha, respeitando o motor de regras:
 * d20 (characters + characterCampaigns), MISSING (habitante) ou Fallout 2d20 (sobrevivente).
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const body = await request.json();
    const validation = importCharacterSchema.safeParse(body);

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

    const { characterId, systemId } = validation.data;
    const { id: campaignId } = await params;

    // 1. Obter a campanha pelo campaignId e verificar se ela existe
    const [campaign] = await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, campaignId))
      .limit(1);

    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Campanha não encontrada" },
        { status: 404 },
      );
    }

    // 2. Verificar se o usuário autenticado tem convite ativo para a campanha ou permissão de acesso
    const isMaster = campaign.masterId === session.user.id;

    const [invite] = await db
      .select()
      .from(campaignInvites)
      .where(
        and(
          eq(campaignInvites.userId, session.user.id),
          eq(campaignInvites.campaignId, campaignId),
          eq(campaignInvites.revoked, false),
        ),
      )
      .limit(1);

    if (!invite && !isMaster) {
      return NextResponse.json(
        { success: false, error: "Você não tem convite ativo para esta campanha" },
        { status: 403 },
      );
    }

    // Fichas polimórficas são vinculadas apenas ao próprio dono e ao sistema
    // explicitamente configurado na campanha. Nenhum dado de regra é inferido.
    if (systemId !== undefined) {
      if (!isValidPluginId(systemId)) {
        return NextResponse.json({ success: false, error: "ID de plugin inválido" }, { status: 400 });
      }
      if (campaign.rulesEngine !== systemId) {
        return NextResponse.json(
          { success: false, error: "O sistema da ficha não é compatível com esta campanha" },
          { status: 409 },
        );
      }
      if (!isMongoConfigured()) {
        return NextResponse.json(
          { success: false, error: "Persistência de plugins indisponível" },
          { status: 503 },
        );
      }

      const [registryEntry] = await db
        .select({ ownerId: characterRegistry.ownerId, systemId: characterRegistry.systemId })
        .from(characterRegistry)
        .where(eq(characterRegistry.id, characterId))
        .limit(1);
      const sheet = await new CharacterSheetRepo().findById(characterId);
      if (
        !registryEntry ||
        registryEntry.ownerId !== session.user.id ||
        registryEntry.systemId !== systemId ||
        !sheet ||
        sheet.ownerId !== session.user.id ||
        sheet.systemId !== systemId
      ) {
        return NextResponse.json(
          { success: false, error: "Ficha de plugin não encontrada" },
          { status: 404 },
        );
      }
      if (sheet.campaignId === campaignId) {
        return NextResponse.json(
          { success: false, error: "Esta ficha já está nesta campanha" },
          { status: 409 },
        );
      }

      const updated = await new CharacterSheetRepo().update(characterId, { campaignId });
      if (!updated) {
        return NextResponse.json({ success: false, error: "Ficha não encontrada" }, { status: 404 });
      }
      return NextResponse.json(
        { success: true, data: { characterId, systemId, campaignId } },
        { status: 201 },
      );
    }

    // 3. Rota específica para MISSING — Edição ZERO
    if (campaign.rulesEngine === "missing_zero") {
      const [habitant] = await db
        .select()
        .from(missingHabitants)
        .where(
          and(eq(missingHabitants.id, characterId), eq(missingHabitants.ownerId, session.user.id)),
        )
        .limit(1);

      if (!habitant) {
        return NextResponse.json(
          { success: false, error: "Habitante não encontrado" },
          { status: 404 },
        );
      }

      if (habitant.campaignId === campaignId) {
        return NextResponse.json(
          { success: false, error: "Este habitante já está nesta campanha" },
          { status: 409 },
        );
      }

      // Atualizar o habitante vinculando-o à campanha
      await db
        .update(missingHabitants)
        .set({
          campaignId,
          updatedAt: new Date(),
        })
        .where(eq(missingHabitants.id, habitant.id));

      // Registrar evento no missingActionLedger
      await db.insert(missingActionLedger).values({
        campaignId,
        habitantId: habitant.id,
        actorRole: isMaster ? "voice" : "writer",
        actorId: session.user.id,
        eventType: "system",
        payload: {
          message: `Habitante ${habitant.name} chegou à campanha.`,
          habitantId: habitant.id,
          habitantName: habitant.name,
        },
      });

      return NextResponse.json(
        {
          success: true,
          data: {
            habitantId: habitant.id,
            campaignId,
          },
        },
        { status: 201 },
      );
    }

    // 4. Rota específica para Fallout 2d20 (vínculo via campaignId da ficha)
    if (campaign.rulesEngine === "fallout_2d20") {
      const [falloutCharacter] = await db
        .select()
        .from(falloutCharacters)
        .where(
          and(eq(falloutCharacters.id, characterId), eq(falloutCharacters.ownerId, session.user.id)),
        )
        .limit(1);

      if (!falloutCharacter) {
        return NextResponse.json(
          { success: false, error: "Sobrevivente não encontrado" },
          { status: 404 },
        );
      }

      if (falloutCharacter.campaignId === campaignId) {
        return NextResponse.json(
          { success: false, error: "Este sobrevivente já está nesta campanha" },
          { status: 409 },
        );
      }

      await db
        .update(falloutCharacters)
        .set({ campaignId, updatedAt: new Date() })
        .where(eq(falloutCharacters.id, falloutCharacter.id));

      return NextResponse.json(
        {
          success: true,
          data: {
            characterId: falloutCharacter.id,
            campaignId,
          },
        },
        { status: 201 },
      );
    }

    // 5. Fluxo existente para personagens d20 (characters + characterCampaigns)
    if (!["pf2e", "d20_mod", "dual_d20_sum"].includes(campaign.rulesEngine ?? "")) {
      return NextResponse.json(
        { success: false, error: "Esta campanha exige uma ficha do sistema configurado" },
        { status: 409 },
      );
    }

    const [character] = await db
      .select()
      .from(characters)
      .where(and(eq(characters.id, characterId), eq(characters.ownerId, session.user.id)))
      .limit(1);

    if (!character) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }

    const [existingLink] = await db
      .select()
      .from(characterCampaigns)
      .where(
        and(
          eq(characterCampaigns.characterId, characterId),
          eq(characterCampaigns.campaignId, campaignId),
        ),
      )
      .limit(1);

    if (existingLink) {
      return NextResponse.json(
        { success: false, error: "Este personagem já está vinculado a esta campanha" },
        { status: 409 },
      );
    }

    const [newLink] = await db
      .insert(characterCampaigns)
      .values({
        characterId,
        campaignId,
        origin: "imported",
        approvalStatus: "approved",
      })
      .returning();

    return NextResponse.json(
      {
        success: true,
        data: newLink,
      },
      { status: 201 },
    );
  } catch (error) {
    logger.error({ err: error }, "Erro ao importar personagem para campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
