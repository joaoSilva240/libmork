import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { isMongoConfigured } from "@/lib/db/mongo";
import { characterRegistry } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { CharacterSheetRepo, characterSummarySchema } from "@/lib/persistence";
import {
  isValidPluginId,
  isValidUuid,
  mongoUnavailableResponse,
  resolveCampaignAccess,
  serializeCharacterSheet,
  validatePayloadAgainstPluginCharacterSchema,
} from "@/lib/plugins/api-helpers";
import { generateUUID } from "@/lib/utils/uuid";

type RouteContext = { params: Promise<{ id: string }> };

const createPluginCharacterBodySchema = z.object({
  campaignId: z.string().uuid().nullable().optional(),
  schemaVersion: z.number().int().min(1).default(1),
  summary: characterSummarySchema,
  data: z.record(z.string(), z.unknown()),
});

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: systemId } = await params;
    if (!isValidPluginId(systemId)) {
      return NextResponse.json({ success: false, error: "ID de plugin inválido" }, { status: 400 });
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const campaignId = request.nextUrl.searchParams.get("campaignId");
    const sheetRepo = new CharacterSheetRepo();

    if (campaignId !== null && campaignId.trim() !== "") {
      if (!isValidUuid(campaignId)) {
        return NextResponse.json(
          { success: false, error: "campaignId inválido" },
          { status: 400 },
        );
      }

      const access = await resolveCampaignAccess(campaignId, session.user.id);
      if (!access.hasAccess) {
        return NextResponse.json(
          { success: false, error: "Sem permissão para acessar fichas desta campanha" },
          { status: 403 },
        );
      }

      const sheets = await sheetRepo.listByCampaign(campaignId, systemId);
      return NextResponse.json({
        success: true,
        data: sheets.map(serializeCharacterSheet),
      });
    }

    const sheets = await sheetRepo.listByOwner(session.user.id, systemId);
    return NextResponse.json({
      success: true,
      data: sheets.map(serializeCharacterSheet),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar fichas de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao listar fichas do plugin" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: systemId } = await params;
    if (!isValidPluginId(systemId)) {
      return NextResponse.json({ success: false, error: "ID de plugin inválido" }, { status: 400 });
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Corpo JSON inválido" },
        { status: 400 },
      );
    }

    const parsedBody = createPluginCharacterBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados de ficha inválidos",
          errors: parsedBody.error.issues,
        },
        { status: 400 },
      );
    }

    const { campaignId, schemaVersion, summary, data } = parsedBody.data;

    if (campaignId) {
      const access = await resolveCampaignAccess(campaignId, session.user.id);
      if (!access.hasAccess) {
        return NextResponse.json(
          { success: false, error: "Sem permissão para vincular ficha a esta campanha" },
          { status: 403 },
        );
      }
    }

    const schemaCheck = await validatePayloadAgainstPluginCharacterSchema(systemId, data);
    if (!schemaCheck.valid) {
      return NextResponse.json(
        {
          success: false,
          error: "Payload da ficha não atende ao JSON Schema do plugin",
          errors: schemaCheck.issues,
        },
        { status: 400 },
      );
    }

    const characterId = generateUUID();

    await db.insert(characterRegistry).values({
      id: characterId,
      ownerId: session.user.id,
      systemId,
    });

    try {
      const sheetRepo = new CharacterSheetRepo();
      const created = await sheetRepo.create({
        _id: characterId,
        systemId,
        schemaVersion,
        ownerId: session.user.id,
        campaignId: campaignId ?? null,
        summary,
        data,
      });

      return NextResponse.json(
        { success: true, data: serializeCharacterSheet(created) },
        { status: 201 },
      );
    } catch (mongoError) {
      try {
        await db.delete(characterRegistry).where(eq(characterRegistry.id, characterId));
      } catch (rollbackError) {
        logger.error(
          { err: rollbackError, characterId },
          "Falha no rollback de character_registry após erro no MongoDB",
        );
      }
      throw mongoError;
    }
  } catch (error) {
    logger.error({ err: error }, "Erro ao criar ficha de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao criar ficha do plugin" },
      { status: 500 },
    );
  }
}
