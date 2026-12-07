// =============================================================================
// Libmork — API Route: Edição/Exclusão de Template de Habilidade da Campanha
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { abilityTemplates } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import {
  SkillTreeServiceError,
  assertCampaignMaster,
} from "@/lib/server/skill-tree-service";
import { abilityTemplateSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ id: string; templateId: string }> };

const updateAbilityTemplateSchema = abilityTemplateSchema.partial();

/**
 * PATCH /api/campaigns/:id/content/ability-templates/:templateId
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId, templateId } = await params;
    await assertCampaignMaster(campaignId, session.user.id);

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
        campaignId,
        updatedAt: new Date(),
      })
      .where(
        and(eq(abilityTemplates.id, templateId), eq(abilityTemplates.campaignId, campaignId)),
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Template de habilidade não encontrado nesta campanha" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    logger.error({ err: error }, "Erro ao atualizar template de habilidade da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/campaigns/:id/content/ability-templates/:templateId
 */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId, templateId } = await params;
    await assertCampaignMaster(campaignId, session.user.id);

    const [deleted] = await db
      .delete(abilityTemplates)
      .where(
        and(eq(abilityTemplates.id, templateId), eq(abilityTemplates.campaignId, campaignId)),
      )
      .returning({ id: abilityTemplates.id });

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Template de habilidade não encontrado nesta campanha" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: { id: deleted.id } });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    logger.error({ err: error }, "Erro ao excluir template de habilidade da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
