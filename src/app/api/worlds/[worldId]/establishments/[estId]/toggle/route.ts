import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { establishments, worlds } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import {
  ESTABLISHMENT_OVERRIDES,
  clampTrustLevel,
  resolveEstablishmentOpenState,
  sanitizeManualOverride,
  sanitizeOpenPeriods,
  sanitizeTimeOfDay,
  type EstablishmentOverride,
} from "@/lib/worlds/worldTime";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ worldId: string; estId: string }> },
) {
  try {
    const session = await getSession();
    const user = session?.user;
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

    const { worldId, estId } = await params;
    const body = await req.json();
    const { isOpen, trustLevel, openPeriods, manualOverride } = body;

    const updateData: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (trustLevel !== undefined) {
      const parsedTrust = Number(trustLevel);
      if (!Number.isFinite(parsedTrust)) {
        return NextResponse.json({ error: "Nível de confiança inválido" }, { status: 400 });
      }
      updateData.trustLevel = clampTrustLevel(parsedTrust);
    }

    let nextOpenPeriods: ReturnType<typeof sanitizeOpenPeriods> | undefined;
    if (openPeriods !== undefined) {
      nextOpenPeriods = sanitizeOpenPeriods(openPeriods);
      updateData.openPeriods = nextOpenPeriods;
    }

    let nextOverride: EstablishmentOverride | undefined;
    if (manualOverride !== undefined) {
      if (
        typeof manualOverride !== "string" ||
        !(ESTABLISHMENT_OVERRIDES as readonly string[]).includes(manualOverride)
      ) {
        return NextResponse.json({ error: "Override manual inválido" }, { status: 400 });
      }
      nextOverride = sanitizeManualOverride(manualOverride);
      updateData.manualOverride = nextOverride;
    }

    if (isOpen !== undefined) {
      updateData.isOpen = Boolean(isOpen);
    } else if (openPeriods !== undefined || manualOverride !== undefined) {
      const [world] = await db
        .select({ timeOfDay: worlds.timeOfDay })
        .from(worlds)
        .where(eq(worlds.id, worldId))
        .limit(1);

      const [existingEst] = await db
        .select()
        .from(establishments)
        .where(eq(establishments.id, estId))
        .limit(1);

      const currentTimeOfDay = sanitizeTimeOfDay(world?.timeOfDay);
      const effectivePeriods =
        nextOpenPeriods !== undefined
          ? nextOpenPeriods
          : sanitizeOpenPeriods(existingEst?.openPeriods);
      const effectiveOverride =
        nextOverride !== undefined
          ? nextOverride
          : sanitizeManualOverride(existingEst?.manualOverride);

      updateData.isOpen = resolveEstablishmentOpenState(
        {
          isOpen: existingEst?.isOpen ?? false,
          openPeriods: effectivePeriods,
          manualOverride: effectiveOverride,
        },
        currentTimeOfDay,
      );
    }

    const [updated] = await db
      .update(establishments)
      .set(updateData)
      .where(eq(establishments.id, estId))
      .returning();

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[Toggle Establishment Error]:", err);
    return NextResponse.json(
      { error: "Erro ao alternar status do estabelecimento" },
      { status: 500 },
    );
  }
}
