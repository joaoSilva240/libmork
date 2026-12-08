// =============================================================================
// Libmork — API Route: Regenerar Árvore de Habilidades a partir de Template/Benefícios
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import {
  SkillTreeServiceError,
  regenerateClassSkillTree,
} from "@/lib/server/skill-tree-service";

type RouteContext = { params: Promise<{ id: string }> };

const regenerateSchema = z
  .object({
    mode: z.enum(["hybrid", "benefits_only", "template"]).optional(),
    preferTemplate: z.boolean().optional(),
    layoutMode: z.enum(["radial", "vertical"]).optional(),
    campaignId: z.string().uuid().optional().nullable(),
  })
  .default({});

/**
 * POST /api/classes/:id/skill-tree/generate-from-benefits
 * Regenera a árvore da classe (master-only) usando o catálogo rico ou os `class_level_benefits`.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }
    if (session.user.role !== "master") {
      return NextResponse.json(
        { success: false, error: "Apenas mestres podem gerar árvores de habilidades" },
        { status: 403 },
      );
    }

    const { id: classId } = await params;

    let rawBody: unknown = {};
    try {
      rawBody = await request.json();
    } catch {
      rawBody = {};
    }

    const parsed = regenerateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Opções de geração inválidas", errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const regenerated = await regenerateClassSkillTree(classId, parsed.data);

    return NextResponse.json({ success: true, data: regenerated });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json(
        { success: false, error: error.message, details: error.details },
        { status: error.status },
      );
    }
    logger.error({ err: error }, "Erro ao regenerar árvore de habilidades");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
