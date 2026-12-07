// =============================================================================
// Libmork — API Route: Árvore de Habilidades de uma Classe (GET / PUT)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import {
  SkillTreeServiceError,
  getOrCreateClassSkillTree,
  replaceClassSkillTree,
} from "@/lib/server/skill-tree-service";
import { saveSkillTreeSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/classes/:id/skill-tree
 * Retorna a árvore de habilidades da classe (auto-gerada se ainda não existir).
 * Aceita `?campaignId=...` para buscar override de campanha com fallback global.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: classId } = await params;
    const campaignId = request.nextUrl.searchParams.get("campaignId") || null;

    const tree = await getOrCreateClassSkillTree(classId, campaignId);
    if (!tree) {
      return NextResponse.json(
        { success: false, error: "Classe não encontrada" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: tree });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json(
        { success: false, error: error.message, details: error.details },
        { status: error.status },
      );
    }
    logger.error({ err: error }, "Erro ao obter árvore de habilidades da classe");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * PUT /api/classes/:id/skill-tree
 * Salva/atualiza a árvore completa da classe (master-only).
 */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }
    if (session.user.role !== "master") {
      return NextResponse.json(
        { success: false, error: "Apenas mestres podem editar árvores de habilidades" },
        { status: 403 },
      );
    }

    const { id: classId } = await params;
    const rawBody = await request.json();
    const parsed = saveSkillTreeSchema.safeParse({
      ...rawBody,
      classId,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados inválidos para a árvore de habilidades",
          errors: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const saved = await replaceClassSkillTree(
      classId,
      parsed.data,
      parsed.data.campaignId ?? null,
    );

    return NextResponse.json({ success: true, data: saved });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json(
        { success: false, error: error.message, details: error.details },
        { status: error.status },
      );
    }
    logger.error({ err: error }, "Erro ao salvar árvore de habilidades da classe");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
