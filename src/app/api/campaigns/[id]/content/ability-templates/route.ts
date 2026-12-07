// =============================================================================
// Libmork — API Route: Templates de Habilidades por Campanha (GET / POST)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { abilityTemplates } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import {
  SkillTreeServiceError,
  assertCampaignMaster,
} from "@/lib/server/skill-tree-service";
import { ABILITY_TEMPLATE_CATEGORIES } from "@/lib/skill-tree/types";
import { abilityTemplateSchema } from "@/lib/validators/skill-tree";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/campaigns/:id/content/ability-templates
 * Lista templates da campanha (e opcionalmente os globais quando `?includeGlobal=true`).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId } = await params;
    const searchParams = request.nextUrl.searchParams;
    const includeGlobal = searchParams.get("includeGlobal") === "true";
    const category = searchParams.get("category");
    const search = searchParams.get("search")?.trim();

    const conditions = [
      includeGlobal
        ? or(eq(abilityTemplates.campaignId, campaignId), isNull(abilityTemplates.campaignId))
        : eq(abilityTemplates.campaignId, campaignId),
    ];

    if (
      category &&
      (ABILITY_TEMPLATE_CATEGORIES as readonly string[]).includes(category)
    ) {
      conditions.push(eq(abilityTemplates.category, category));
    }

    if (search) {
      conditions.push(
        or(
          ilike(abilityTemplates.name, `%${search}%`),
          ilike(abilityTemplates.description, `%${search}%`),
        ),
      );
    }

    const rows = await db
      .select()
      .from(abilityTemplates)
      .where(and(...conditions))
      .orderBy(desc(abilityTemplates.updatedAt));

    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar templates de habilidades da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/campaigns/:id/content/ability-templates
 * Cria um template de habilidade vinculado à campanha (apenas mestre da campanha).
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: campaignId } = await params;
    await assertCampaignMaster(campaignId, session.user.id);

    const parsed = abilityTemplateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Dados inválidos", errors: parsed.error.issues },
        { status: 400 },
      );
    }

    const [created] = await db
      .insert(abilityTemplates)
      .values({
        campaignId,
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        icon: parsed.data.icon,
        category: parsed.data.category,
        activationType: parsed.data.activationType,
        resourceConfig: parsed.data.resourceConfig ?? {},
        effects: parsed.data.effects ?? [],
        tags: parsed.data.tags ?? [],
      })
      .returning();

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    logger.error({ err: error }, "Erro ao criar template de habilidade da campanha");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
