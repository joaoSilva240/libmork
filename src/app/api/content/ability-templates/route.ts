// =============================================================================
// Libmork — API Route: Catálogo Global de Habilidades & Efeitos (ability_templates)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { abilityTemplates } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { ABILITY_TEMPLATE_CATEGORIES } from "@/lib/skill-tree/types";
import { abilityTemplateSchema } from "@/lib/validators/skill-tree";

/**
 * GET /api/content/ability-templates
 * Lista templates reutilizáveis de habilidades e efeitos.
 * Suporta `?campaignId=...`, `?category=...` e `?search=...`.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const params = request.nextUrl.searchParams;
    const campaignId = params.get("campaignId");
    const category = params.get("category");
    const search = params.get("search")?.trim();

    const conditions = [];
    if (campaignId) {
      conditions.push(
        or(eq(abilityTemplates.campaignId, campaignId), isNull(abilityTemplates.campaignId)),
      );
    } else {
      conditions.push(isNull(abilityTemplates.campaignId));
    }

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
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(abilityTemplates.updatedAt));

    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar templates de habilidades");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/content/ability-templates
 * Cria um novo template de habilidade na Biblioteca do Mestre (master-only).
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }
    if (session.user.role !== "master") {
      return NextResponse.json(
        { success: false, error: "Apenas mestres podem criar templates de habilidades" },
        { status: 403 },
      );
    }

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
        campaignId: parsed.data.campaignId ?? null,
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
    logger.error({ err: error }, "Erro ao criar template de habilidade");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
