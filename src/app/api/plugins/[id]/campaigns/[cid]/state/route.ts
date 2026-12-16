import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { isMongoConfigured } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";
import { CampaignSystemStateRepo, assertSafeFieldPath } from "@/lib/persistence";
import {
  applySafeDataPatch,
  isValidPluginId,
  isValidUuid,
  mongoUnavailableResponse,
  resolveCampaignAccess,
  serializeCampaignSystemState,
} from "@/lib/plugins/api-helpers";

type RouteContext = { params: Promise<{ id: string; cid: string }> };

const patchCampaignStateBodySchema = z
  .object({
    schemaVersion: z.number().int().min(1).optional(),
    state: z.record(z.string(), z.unknown()).optional(),
    patch: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((value) => value.state !== undefined || value.patch !== undefined, {
    message: "Informe `state` ou `patch` para atualizar o estado da campanha.",
  });

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: systemId, cid: campaignId } = await params;
    if (!isValidPluginId(systemId) || !isValidUuid(campaignId)) {
      return NextResponse.json(
        { success: false, error: "Parâmetros de plugin ou campanha inválidos" },
        { status: 400 },
      );
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const access = await resolveCampaignAccess(campaignId, session.user.id);
    if (!access.hasAccess) {
      return NextResponse.json(
        { success: false, error: "Sem permissão para acessar esta campanha" },
        { status: 403 },
      );
    }

    const stateRepo = new CampaignSystemStateRepo();
    const doc = await stateRepo.findByCampaignAndSystem(campaignId, systemId);

    if (!doc) {
      return NextResponse.json({
        success: true,
        data: {
          id: null,
          campaignId,
          systemId,
          schemaVersion: 1,
          state: {},
          createdAt: null,
          updatedAt: null,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: serializeCampaignSystemState(doc),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao carregar estado de sistema da campanha");
    return NextResponse.json(
      { success: false, error: "Erro ao carregar estado da campanha" },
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

    const { id: systemId, cid: campaignId } = await params;
    if (!isValidPluginId(systemId) || !isValidUuid(campaignId)) {
      return NextResponse.json(
        { success: false, error: "Parâmetros de plugin ou campanha inválidos" },
        { status: 400 },
      );
    }

    if (!isMongoConfigured()) {
      return mongoUnavailableResponse();
    }

    const access = await resolveCampaignAccess(campaignId, session.user.id);
    if (!access.hasAccess) {
      return NextResponse.json(
        { success: false, error: "Sem permissão para atualizar estado desta campanha" },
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

    const parsedBody = patchCampaignStateBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Payload de estado inválido",
          errors: parsedBody.error.issues,
        },
        { status: 400 },
      );
    }

    const { schemaVersion, state, patch } = parsedBody.data;
    if (state !== undefined && patch !== undefined) {
      return NextResponse.json(
        { success: false, error: "Envie apenas `state` ou `patch`, não ambos" },
        { status: 400 },
      );
    }

    const stateRepo = new CampaignSystemStateRepo();

    if (state !== undefined) {
      const updated = await stateRepo.upsert({
        campaignId,
        systemId,
        schemaVersion: schemaVersion ?? 1,
        state,
      });

      return NextResponse.json({
        success: true,
        data: serializeCampaignSystemState(updated),
      });
    }

    if (!patch || Object.keys(patch).length === 0) {
      return NextResponse.json(
        { success: false, error: "`patch` não pode ser vazio" },
        { status: 400 },
      );
    }

    try {
      for (const fieldPath of Object.keys(patch)) {
        assertSafeFieldPath(fieldPath);
      }
    } catch (pathError) {
      const message =
        pathError instanceof Error ? pathError.message : "Caminho de campo inválido";
      return NextResponse.json({ success: false, error: message }, { status: 400 });
    }

    let updated = await stateRepo.patchStateFields(campaignId, systemId, patch);
    if (!updated) {
      const initialState = applySafeDataPatch({}, patch);
      updated = await stateRepo.upsert({
        campaignId,
        systemId,
        schemaVersion: schemaVersion ?? 1,
        state: initialState,
      });
    }

    return NextResponse.json({
      success: true,
      data: serializeCampaignSystemState(updated),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao atualizar estado de sistema da campanha");
    return NextResponse.json(
      { success: false, error: "Erro ao atualizar estado da campanha" },
      { status: 500 },
    );
  }
}
