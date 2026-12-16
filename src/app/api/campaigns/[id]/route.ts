// =============================================================================
// Libmork — API Route: Operações em Campanha Específica (RF-012)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { campaigns, campaignAssets } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { updateCampaignSchema } from "@/lib/validators/campaign";
import { deleteStoredFileByUrl } from "@/lib/utils/uploads";
import { eq, and } from "drizzle-orm";
import { logger } from "@/lib/logger";
import { isCampaignRulesEngineAvailable } from "@/lib/plugins/campaign-systems";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/campaigns/:id
 * Obtém uma campanha específica (apenas o mestre).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    const [campaign] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, id), eq(campaigns.masterId, session.user.id)))
      .limit(1);

    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Campanha não encontrada" },
        { status: 404 },
      );
    }

    let activeAsset: typeof campaignAssets.$inferSelect | null = null;
    if (campaign.activeAssetId) {
      const [asset] = await db
        .select()
        .from(campaignAssets)
        .where(eq(campaignAssets.id, campaign.activeAssetId))
        .limit(1);
      activeAsset = asset ?? null;
    }

    return NextResponse.json({
      success: true,
      data: {
        ...campaign,
        activeAsset,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao obter campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/campaigns/:id
 * Atualiza uma campanha (apenas o mestre).
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    const [existingCampaign] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, id), eq(campaigns.masterId, session.user.id)))
      .limit(1);

    if (!existingCampaign) {
      return NextResponse.json(
        { success: false, error: "Campanha não encontrada" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const validation = updateCampaignSchema.safeParse(body);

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

    if (
      validation.data.rulesEngine !== undefined &&
      !(await isCampaignRulesEngineAvailable(validation.data.rulesEngine))
    ) {
      return NextResponse.json(
        { success: false, error: "Sistema inválido ou plugin não instalado/habilitado." },
        { status: 400 },
      );
    }

    const [updatedCampaign] = await db
      .update(campaigns)
      .set({
        ...validation.data,
        updatedAt: new Date(),
      })
      .where(eq(campaigns.id, id))
      .returning();

    if (
      validation.data.coverImageUrl !== undefined &&
      existingCampaign.coverImageUrl &&
      existingCampaign.coverImageUrl !== updatedCampaign?.coverImageUrl
    ) {
      await deleteStoredFileByUrl(existingCampaign.coverImageUrl);
    }

    if (
      validation.data.worldMapUrl !== undefined &&
      existingCampaign.worldMapUrl &&
      existingCampaign.worldMapUrl !== updatedCampaign?.worldMapUrl
    ) {
      await deleteStoredFileByUrl(existingCampaign.worldMapUrl);
    }

    return NextResponse.json({
      success: true,
      data: updatedCampaign,
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao atualizar campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/campaigns/:id
 * Exclui uma campanha (apenas o mestre).
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    const [existingCampaign] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.id, id), eq(campaigns.masterId, session.user.id)))
      .limit(1);

    if (!existingCampaign) {
      return NextResponse.json(
        { success: false, error: "Campanha não encontrada" },
        { status: 404 },
      );
    }

    await db.delete(campaigns).where(eq(campaigns.id, id));

    if (existingCampaign.coverImageUrl) {
      await deleteStoredFileByUrl(existingCampaign.coverImageUrl);
    }
    if (existingCampaign.worldMapUrl) {
      await deleteStoredFileByUrl(existingCampaign.worldMapUrl);
    }

    return NextResponse.json({
      success: true,
      message: "Campanha excluída com sucesso",
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao excluir campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
