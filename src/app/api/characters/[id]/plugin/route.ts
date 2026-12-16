import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { isMongoConfigured } from "@/lib/db/mongo";
import { characterRegistry } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { CharacterSheetRepo } from "@/lib/persistence";
import { resolveCampaignAccess, serializeCharacterSheet } from "@/lib/plugins/api-helpers";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }
    if (!isMongoConfigured()) {
      return NextResponse.json({ success: false, error: "Ficha não encontrada" }, { status: 404 });
    }

    const { id } = await params;
    const [registryEntry] = await db
      .select({ ownerId: characterRegistry.ownerId })
      .from(characterRegistry)
      .where(eq(characterRegistry.id, id))
      .limit(1);
    const sheet = await new CharacterSheetRepo().findById(id).catch(() => null);
    if (!registryEntry || !sheet || registryEntry.ownerId !== sheet.ownerId) {
      return NextResponse.json({ success: false, error: "Ficha não encontrada" }, { status: 404 });
    }

    let canRead = sheet.ownerId === session.user.id;
    if (!canRead && sheet.campaignId) {
      canRead = (await resolveCampaignAccess(sheet.campaignId, session.user.id)).hasAccess;
    }
    if (!canRead) {
      return NextResponse.json({ success: false, error: "Ficha não encontrada" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: serializeCharacterSheet(sheet) });
  } catch (error) {
    logger.error({ err: error }, "Erro ao buscar ficha de plugin");
    return NextResponse.json({ success: false, error: "Erro ao buscar ficha" }, { status: 500 });
  }
}
