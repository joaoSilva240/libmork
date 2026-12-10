// =============================================================================
// Libmork — API Route: Listar e Criar Backups de Campanha
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getCampaignAsMaster } from "@/lib/auth/campaign-access";
import { getStorageDriverName } from "@/lib/storage";
import { createCampaignBackup, listCampaignBackups } from "@/lib/storage/backups";
import { logger } from "@/lib/logger";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/campaigns/:id/backups
 * Lista os snapshots de backup da campanha (apenas o mestre).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId } = await params;
    const campaign = await getCampaignAsMaster(campaignId, session.user.id);
    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Apenas o mestre pode gerenciar backups desta campanha" },
        { status: 403 },
      );
    }

    const backups = await listCampaignBackups(campaignId);
    return NextResponse.json({
      success: true,
      data: backups,
      driver: getStorageDriverName(),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar backups da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno ao listar backups" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/campaigns/:id/backups
 * Gera e salva um novo snapshot JSON completo da campanha (apenas o mestre).
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId } = await params;
    const campaign = await getCampaignAsMaster(campaignId, session.user.id);
    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Apenas o mestre pode criar backups desta campanha" },
        { status: 403 },
      );
    }

    const created = await createCampaignBackup(campaignId);
    return NextResponse.json(
      {
        success: true,
        data: created,
        driver: getStorageDriverName(),
      },
      { status: 201 },
    );
  } catch (error) {
    logger.error({ err: error }, "Erro ao criar backup da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno ao gerar backup da campanha" },
      { status: 500 },
    );
  }
}
