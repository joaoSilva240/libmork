// =============================================================================
// Libmork — API Route: Download e Exclusão de Backup Específico de Campanha
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getCampaignAsMaster } from "@/lib/auth/campaign-access";
import {
  deleteCampaignBackup,
  getCampaignBackupStream,
  isValidBackupFilename,
} from "@/lib/storage/backups";
import { logger } from "@/lib/logger";

type RouteContext = { params: Promise<{ id: string; filename: string }> };

/**
 * GET /api/campaigns/:id/backups/:filename
 * Faz download do snapshot JSON especificado (apenas o mestre).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId, filename } = await params;
    const campaign = await getCampaignAsMaster(campaignId, session.user.id);
    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Apenas o mestre pode baixar backups desta campanha" },
        { status: 403 },
      );
    }

    if (!isValidBackupFilename(filename)) {
      return NextResponse.json(
        { success: false, error: "Nome de arquivo de backup inválido" },
        { status: 400 },
      );
    }

    const result = await getCampaignBackupStream(campaignId, filename);
    if (!result) {
      return NextResponse.json(
        { success: false, error: "Arquivo de backup não encontrado" },
        { status: 404 },
      );
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    };
    if (Number.isFinite(result.contentLength) && result.contentLength >= 0) {
      headers["Content-Length"] = String(result.contentLength);
    }

    return new NextResponse(result.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao baixar backup da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno ao baixar backup" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/campaigns/:id/backups/:filename
 * Remove o snapshot JSON especificado do storage (apenas o mestre).
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId, filename } = await params;
    const campaign = await getCampaignAsMaster(campaignId, session.user.id);
    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Apenas o mestre pode excluir backups desta campanha" },
        { status: 403 },
      );
    }

    if (!isValidBackupFilename(filename)) {
      return NextResponse.json(
        { success: false, error: "Nome de arquivo de backup inválido" },
        { status: 400 },
      );
    }

    await deleteCampaignBackup(campaignId, filename);
    return NextResponse.json({
      success: true,
      message: "Backup excluído com sucesso",
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao excluir backup da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno ao excluir backup" },
      { status: 500 },
    );
  }
}
