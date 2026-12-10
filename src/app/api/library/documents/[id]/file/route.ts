// =============================================================================
// Libmork — API Route: Streaming Autenticado de PDF do Storage (Local / S3)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  campaignInvites,
  campaigns,
  characterCampaigns,
  characters,
  libraryDocuments,
} from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { getStorageProvider } from "@/lib/storage";
import { isValidLibraryPdfKey, slugifyPdfFilename } from "@/lib/storage/pdf-upload";
import { logger } from "@/lib/logger";

type RouteContext = { params: Promise<{ id: string }> };

async function canReadPrivateCampaignDocument(campaignId: string, userId: string): Promise<boolean> {
  // 1. Mestre da campanha
  const [campaign] = await db
    .select({ masterId: campaigns.masterId })
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);

  if (!campaign) return false;
  if (campaign.masterId === userId) return true;

  // 2. Jogador com personagem vinculado na campanha
  const [charLink] = await db
    .select({ id: characterCampaigns.id })
    .from(characterCampaigns)
    .innerJoin(characters, eq(characterCampaigns.characterId, characters.id))
    .where(and(eq(characterCampaigns.campaignId, campaignId), eq(characters.ownerId, userId)))
    .limit(1);

  if (charLink) return true;

  // 3. Convidado ativo na campanha
  const [invite] = await db
    .select({ id: campaignInvites.id })
    .from(campaignInvites)
    .where(
      and(
        eq(campaignInvites.campaignId, campaignId),
        eq(campaignInvites.userId, userId),
        eq(campaignInvites.revoked, false),
      ),
    )
    .limit(1);

  return Boolean(invite);
}

/**
 * GET /api/library/documents/[id]/file
 * Faz streaming autenticado do PDF (com suporte a HTTP Range 206 e ?download=1).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    const [doc] = await db
      .select()
      .from(libraryDocuments)
      .where(eq(libraryDocuments.id, id))
      .limit(1);

    if (!doc || doc.provider !== "s3") {
      return NextResponse.json(
        { success: false, error: "Documento PDF não encontrado" },
        { status: 404 },
      );
    }

    // Controle de acesso para documentos privados vinculados a uma campanha
    if (doc.campaignId && !doc.isPublic) {
      const allowed = await canReadPrivateCampaignDocument(doc.campaignId, session.user.id);
      if (!allowed) {
        return NextResponse.json(
          { success: false, error: "Sem permissão para acessar este documento" },
          { status: 403 },
        );
      }
    }

    if (!isValidLibraryPdfKey(doc.externalUrl)) {
      return NextResponse.json(
        { success: false, error: "Chave de arquivo PDF inválida" },
        { status: 400 },
      );
    }

    const range = request.headers.get("range");
    const result = await getStorageProvider().getObject(doc.externalUrl, { range });

    if (!result) {
      return NextResponse.json(
        { success: false, error: "Arquivo PDF não encontrado no armazenamento" },
        { status: 404 },
      );
    }

    const url = new URL(request.url);
    const isDownload =
      url.searchParams.get("download") === "1" || url.searchParams.get("download") === "true";
    const safeSlug = slugifyPdfFilename(doc.title);

    const headers: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeSlug}.pdf"`,
    };

    if (Number.isFinite(result.contentLength) && result.contentLength >= 0) {
      headers["Content-Length"] = String(result.contentLength);
    }
    if (result.contentRange) {
      headers["Content-Range"] = result.contentRange;
    }
    if (result.etag) {
      headers["ETag"] = result.etag;
    }

    return new NextResponse(result.body, {
      status: result.statusCode,
      headers,
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao fazer streaming do PDF da biblioteca");
    return NextResponse.json(
      { success: false, error: "Erro interno ao carregar arquivo PDF" },
      { status: 500 },
    );
  }
}
