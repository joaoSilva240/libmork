import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getCampaignAsMaster } from "@/lib/auth/campaign-access";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { isMongoConfigured } from "@/lib/db/mongo";
import { characterRegistry } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { CharacterSheetRepo, characterSummarySchema } from "@/lib/persistence";
import {
  applySafeDataPatch,
  isValidPluginId,
  isValidUuid,
  mongoUnavailableResponse,
  resolveCampaignAccess,
  serializeCharacterSheet,
  validatePayloadAgainstPluginCharacterSchema,
} from "@/lib/plugins/api-helpers";

type RouteContext = { params: Promise<{ id: string; characterId: string }> };

const patchPluginCharacterBodySchema = z.object({
  campaignId: z.string().uuid().nullable().optional(),
  schemaVersion: z.number().int().min(1).optional(),
  summary: characterSummarySchema.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  dataPatch: z.record(z.string(), z.unknown()).optional(),
});

async function resolveSheetOwnerId(
  characterId: string,
  fallbackOwnerId: string,
): Promise<string> {
  const [registryEntry] = await db
    .select({ ownerId: characterRegistry.ownerId })
    .from(characterRegistry)
    .where(eq(characterRegistry.id, characterId))
    .limit(1);

  return registryEntry?.ownerId ?? fallbackOwnerId;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: systemId, characterId } = await params;
    if (!isValidPluginId(systemId) || !isValidUuid(characterId)) {
      return NextResponse.json(
        { success: false, error: "Parâmetros de plugin ou personagem inválidos" },
        { status: 400 },
      );
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const sheetRepo = new CharacterSheetRepo();
    const sheet = await sheetRepo.findById(characterId);
    if (!sheet || sheet.systemId !== systemId) {
      return NextResponse.json(
        { success: false, error: "Ficha não encontrada" },
        { status: 404 },
      );
    }

    const ownerId = await resolveSheetOwnerId(characterId, sheet.ownerId);
    let canRead = ownerId === session.user.id;
    if (!canRead && sheet.campaignId) {
      const access = await resolveCampaignAccess(sheet.campaignId, session.user.id);
      canRead = access.hasAccess;
    }

    if (!canRead) {
      return NextResponse.json(
        { success: false, error: "Sem permissão para visualizar esta ficha" },
        { status: 403 },
      );
    }

    return NextResponse.json({
      success: true,
      data: serializeCharacterSheet(sheet),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao buscar ficha de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao buscar ficha do plugin" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: systemId, characterId } = await params;
    if (!isValidPluginId(systemId) || !isValidUuid(characterId)) {
      return NextResponse.json(
        { success: false, error: "Parâmetros de plugin ou personagem inválidos" },
        { status: 400 },
      );
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const sheetRepo = new CharacterSheetRepo();
    const sheet = await sheetRepo.findById(characterId);
    if (!sheet || sheet.systemId !== systemId) {
      return NextResponse.json(
        { success: false, error: "Ficha não encontrada" },
        { status: 404 },
      );
    }

    const ownerId = await resolveSheetOwnerId(characterId, sheet.ownerId);
    let canWrite = ownerId === session.user.id;
    if (!canWrite && sheet.campaignId) {
      const masterCampaign = await getCampaignAsMaster(sheet.campaignId, session.user.id);
      canWrite = Boolean(masterCampaign);
    }

    if (!canWrite) {
      return NextResponse.json(
        { success: false, error: "Sem permissão para editar esta ficha" },
        { status: 403 },
      );
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Corpo JSON inválido" },
        { status: 400 },
      );
    }

    const parsedBody = patchPluginCharacterBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados de atualização inválidos",
          errors: parsedBody.error.issues,
        },
        { status: 400 },
      );
    }

    const { campaignId, schemaVersion, summary, data, dataPatch } = parsedBody.data;
    if (data !== undefined && dataPatch !== undefined) {
      return NextResponse.json(
        { success: false, error: "Envie apenas `data` ou `dataPatch`, não ambos" },
        { status: 400 },
      );
    }

    if (
      campaignId === undefined &&
      schemaVersion === undefined &&
      summary === undefined &&
      data === undefined &&
      dataPatch === undefined
    ) {
      return NextResponse.json(
        { success: false, error: "Nenhum campo para atualização foi informado" },
        { status: 400 },
      );
    }

    if (campaignId !== undefined && campaignId !== null && campaignId !== sheet.campaignId) {
      const access = await resolveCampaignAccess(campaignId, session.user.id);
      if (!access.hasAccess) {
        return NextResponse.json(
          { success: false, error: "Sem permissão para vincular ficha a esta campanha" },
          { status: 403 },
        );
      }
    }

    let mergedPatchedData: Record<string, unknown> | undefined;
    if (dataPatch !== undefined) {
      if (Object.keys(dataPatch).length === 0) {
        return NextResponse.json(
          { success: false, error: "`dataPatch` não pode ser vazio" },
          { status: 400 },
        );
      }
      try {
        mergedPatchedData = applySafeDataPatch(sheet.data, dataPatch);
      } catch (patchError) {
        const message =
          patchError instanceof Error ? patchError.message : "Caminho de campo inválido";
        return NextResponse.json({ success: false, error: message }, { status: 400 });
      }
    }

    const candidateData = data ?? mergedPatchedData;
    if (candidateData !== undefined) {
      const schemaCheck = await validatePayloadAgainstPluginCharacterSchema(systemId, candidateData);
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
    }

    const updated =
      dataPatch !== undefined && campaignId === undefined && schemaVersion === undefined
        ? await sheetRepo.patchDataFields(characterId, dataPatch, summary)
        : await sheetRepo.update(characterId, {
            campaignId,
            schemaVersion,
            summary,
            data: candidateData,
          });

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Ficha não encontrada" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: serializeCharacterSheet(updated),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao atualizar ficha de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao atualizar ficha do plugin" },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: systemId, characterId } = await params;
    if (!isValidPluginId(systemId) || !isValidUuid(characterId)) {
      return NextResponse.json(
        { success: false, error: "Parâmetros de plugin ou personagem inválidos" },
        { status: 400 },
      );
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const sheetRepo = new CharacterSheetRepo();
    const sheet = await sheetRepo.findById(characterId);
    if (!sheet || sheet.systemId !== systemId) {
      return NextResponse.json(
        { success: false, error: "Ficha não encontrada" },
        { status: 404 },
      );
    }

    const ownerId = await resolveSheetOwnerId(characterId, sheet.ownerId);
    let canDelete = ownerId === session.user.id;
    if (!canDelete && sheet.campaignId) {
      const masterCampaign = await getCampaignAsMaster(sheet.campaignId, session.user.id);
      canDelete = Boolean(masterCampaign);
    }

    if (!canDelete) {
      return NextResponse.json(
        { success: false, error: "Sem permissão para excluir esta ficha" },
        { status: 403 },
      );
    }

    await db.delete(characterRegistry).where(eq(characterRegistry.id, characterId));
    await sheetRepo.deleteById(characterId);

    return NextResponse.json({
      success: true,
      data: { id: characterId, deleted: true },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao excluir ficha de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao excluir ficha do plugin" },
      { status: 500 },
    );
  }
}
