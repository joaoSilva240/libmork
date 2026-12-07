// =============================================================================
// Libmork — API Route: Edição e Exclusão de Template de Habilidade (Global)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { abilityTemplates } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { abilityTemplateSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ templateId: string }> };

const updateAbilityTemplateSchema = abilityTemplateSchema.partial();

/**
 * PATCH /api/content/ability-templates/:templateId
 * Atualiza um template de habilidade (master-only).
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }
    if (session.user.role !== "master") {
      return NextResponse.json(
        { success: false, error: "Apenas mestres podem editar templates de habilidades" },
        { status: 403 },
      );
    }

    const { templateId } = await params;
    const parsed = updateAbilityTemplateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Dados inválidos", errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const [updated] = await db
      .update(abilityTemplates)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(eq(abilityTemplates.id, templateId))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Template de habilidade não encontrado" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    logger.error({ err: error }, "Erro ao atualizar template de habilidade");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/content/ability-templates/:templateId
 * Exclui um template de habilidade (master-only).
 */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }
    if (session.user.role !== "master") {
      return NextResponse.json(
        { success: false, error: "Apenas mestres podem remover templates de habilidades" },
        { status: 403 },
      );
    }

    const { templateId } = await params;
    const [deleted] = await db
      .delete(abilityTemplates)
      .where(eq(abilityTemplates.id, templateId))
      .returning({ id: abilityTemplates.id });

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Template de habilidade não encontrado" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: { id: deleted.id } });
  } catch (error) {
    logger.error({ err: error }, "Erro ao excluir template de habilidade");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
