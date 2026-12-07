// =============================================================================
// Libmork — API Route: Tempo do Mundo (Manhã/Tarde/Noite) + Sincronização de Lojas
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { establishments, worlds } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { logger } from "@/lib/logger";
import {
  WORLD_TIME_PERIODS,
  resolveEstablishmentOpenState,
  sanitizeManualOverride,
  sanitizeOpenPeriods,
} from "@/lib/worlds/worldTime";

type RouteContext = { params: Promise<{ worldId: string }> };

const updateWorldTimeSchema = z.object({
  timeOfDay: z.enum(WORLD_TIME_PERIODS),
  dayNumber: z.number().int().min(1).optional(),
  resetOverrides: z.boolean().default(true),
});

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { worldId } = await params;
    const body = await request.json();
    const validation = updateWorldTimeSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: "Dados inválidos", errors: validation.error.issues },
        { status: 400 },
      );
    }

    const { timeOfDay, dayNumber, resetOverrides } = validation.data;

    const [existingWorld] = await db
      .select()
      .from(worlds)
      .where(eq(worlds.id, worldId))
      .limit(1);

    if (!existingWorld) {
      return NextResponse.json(
        { success: false, error: "Mundo não encontrado" },
        { status: 404 },
      );
    }

    const worldUpdate: Record<string, unknown> = { timeOfDay };
    if (dayNumber !== undefined) {
      worldUpdate.dayNumber = dayNumber;
    }

    const [updatedWorld] = await db
      .update(worlds)
      .set(worldUpdate)
      .where(eq(worlds.id, worldId))
      .returning();

    const worldEstablishments = await db
      .select()
      .from(establishments)
      .where(eq(establishments.worldId, worldId));

    const changedIds: string[] = [];
    const updatedEstablishments = [];

    for (const est of worldEstablishments) {
      const nextOverride = resetOverrides ? "auto" : sanitizeManualOverride(est.manualOverride);
      const openPeriods = sanitizeOpenPeriods(est.openPeriods);
      const nextIsOpen = resolveEstablishmentOpenState(
        { isOpen: est.isOpen, openPeriods, manualOverride: nextOverride },
        timeOfDay,
      );

      if (nextIsOpen !== est.isOpen || nextOverride !== est.manualOverride) {
        const [updatedEst] = await db
          .update(establishments)
          .set({
            isOpen: nextIsOpen,
            manualOverride: nextOverride,
            updatedAt: new Date(),
          })
          .where(eq(establishments.id, est.id))
          .returning();

        changedIds.push(est.id);
        updatedEstablishments.push(
          updatedEst ?? { ...est, isOpen: nextIsOpen, manualOverride: nextOverride },
        );
      } else {
        updatedEstablishments.push(est);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        world: updatedWorld ?? { ...existingWorld, ...worldUpdate },
        establishments: updatedEstablishments,
        changedIds,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao atualizar tempo do mundo");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
