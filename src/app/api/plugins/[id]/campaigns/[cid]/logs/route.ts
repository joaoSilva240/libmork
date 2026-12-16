import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { isMongoConfigured } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";
import { SessionLogRepo, sessionLogActorTypeSchema } from "@/lib/persistence";
import {
  isValidPluginId,
  isValidUuid,
  mongoUnavailableResponse,
  resolveCampaignAccess,
  serializeSessionLog,
} from "@/lib/plugins/api-helpers";

type RouteContext = { params: Promise<{ id: string; cid: string }> };

const createSessionLogBodySchema = z.object({
  actorType: sessionLogActorTypeSchema.optional(),
  actorId: z.string().uuid().nullable().optional(),
  actorName: z.string().trim().min(1).max(150).nullable().optional(),
  action: z.string().trim().min(1).max(80),
  description: z.string().max(4000).nullable().optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export async function GET(request: NextRequest, { params }: RouteContext) {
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
        { success: false, error: "Sem permissão para acessar logs desta campanha" },
        { status: 403 },
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const action = searchParams.get("action")?.trim() || undefined;

    const rawLimit = searchParams.get("limit");
    let limit = 50;
    if (rawLimit !== null && rawLimit.trim() !== "") {
      const parsedLimit = Number(rawLimit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 200) {
        return NextResponse.json(
          { success: false, error: "Parâmetro `limit` deve ser um inteiro entre 1 e 200" },
          { status: 400 },
        );
      }
      limit = parsedLimit;
    }

    const rawBefore = searchParams.get("before");
    let before: Date | undefined;
    if (rawBefore !== null && rawBefore.trim() !== "") {
      const parsedDate = new Date(rawBefore);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { success: false, error: "Parâmetro `before` deve ser uma data ISO válida" },
          { status: 400 },
        );
      }
      before = parsedDate;
    }

    const logRepo = new SessionLogRepo();
    const logs = await logRepo.listByCampaign(campaignId, {
      systemId,
      action,
      limit,
      before,
    });

    return NextResponse.json({
      success: true,
      data: logs.map(serializeSessionLog),
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar logs de sessão do plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao listar logs de sessão do plugin" },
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
        { success: false, error: "Sem permissão para registrar logs nesta campanha" },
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

    const parsedBody = createSessionLogBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados de log de sessão inválidos",
          errors: parsedBody.error.issues,
        },
        { status: 400 },
      );
    }

    const logRepo = new SessionLogRepo();
    const created = await logRepo.append({
      campaignId,
      systemId,
      actorType: parsedBody.data.actorType ?? (access.isMaster ? "master" : "player"),
      actorId: parsedBody.data.actorId ?? null,
      actorName: parsedBody.data.actorName ?? session.user.displayName ?? null,
      action: parsedBody.data.action,
      description: parsedBody.data.description ?? null,
      payload: parsedBody.data.payload,
      createdById: session.user.id,
    });

    return NextResponse.json(
      { success: true, data: serializeSessionLog(created) },
      { status: 201 },
    );
  } catch (error) {
    logger.error({ err: error }, "Erro ao registrar log de sessão do plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao registrar log de sessão do plugin" },
      { status: 500 },
    );
  }
}
