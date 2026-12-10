// =============================================================================
// Libmork — API Route: Backups / Snapshots de Ficha de Personagem
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { campaigns, characterCampaigns, characters } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { getStorageDriverName } from "@/lib/storage";
import {
  createCharacterBackup,
  getCharacterBackupStream,
  isValidBackupFilename,
  listCharacterBackups,
} from "@/lib/storage/backups";
import { logger } from "@/lib/logger";

type RouteContext = { params: Promise<{ id: string }> };

async function canAccessCharacterBackup(
  characterId: string,
  userId: string,
): Promise<"allowed" | "not_found" | "forbidden"> {
  const [character] = await db
    .select({ id: characters.id, ownerId: characters.ownerId })
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) return "not_found";
  if (character.ownerId === userId) return "allowed";

  // Verifica se o usuário é mestre de alguma campanha em que o personagem está vinculado
  const [masterLink] = await db
    .select({ id: campaigns.id })
    .from(characterCampaigns)
    .innerJoin(campaigns, eq(characterCampaigns.campaignId, campaigns.id))
    .where(and(eq(characterCampaigns.characterId, characterId), eq(campaigns.masterId, userId)))
    .limit(1);

  return masterLink ? "allowed" : "forbidden";
}

/**
 * GET /api/characters/:id/backup
 * Lista backups da ficha ou faz download se `?filename=...` for fornecido.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: characterId } = await params;
    const access = await canAccessCharacterBackup(characterId, session.user.id);
    if (access === "not_found") {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }
    if (access === "forbidden") {
      return NextResponse.json(
        { success: false, error: "Sem permissão para acessar backups desta ficha" },
        { status: 403 },
      );
    }

    const url = new URL(request.url);
    const filename = url.searchParams.get("filename");

    if (filename) {
      if (!isValidBackupFilename(filename)) {
        return NextResponse.json(
          { success: false, error: "Nome de arquivo de backup inválido" },
          { status: 400 },
        );
      }

      const result = await getCharacterBackupStream(characterId, filename);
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

      return new NextResponse(result.body, { status: 200, headers });
    }

    const backups = await listCharacterBackups(characterId);
    return NextResponse.json({
      success: true,
      data: backups,
      driver: getStorageDriverName(),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao consultar backups da ficha");
    return NextResponse.json(
      { success: false, error: "Erro interno ao consultar backups da ficha" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/characters/:id/backup
 * Gera um novo snapshot JSON da ficha do personagem.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: characterId } = await params;
    const access = await canAccessCharacterBackup(characterId, session.user.id);
    if (access === "not_found") {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }
    if (access === "forbidden") {
      return NextResponse.json(
        { success: false, error: "Sem permissão para criar backup desta ficha" },
        { status: 403 },
      );
    }

    const created = await createCharacterBackup(characterId);
    return NextResponse.json(
      {
        success: true,
        data: created,
        driver: getStorageDriverName(),
      },
      { status: 201 },
    );
  } catch (error) {
    logger.error({ err: error }, "Erro ao criar backup da ficha");
    return NextResponse.json(
      { success: false, error: "Erro interno ao gerar backup da ficha" },
      { status: 500 },
    );
  }
}
