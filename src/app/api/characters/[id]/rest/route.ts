// =============================================================================
// Libmork — API Route: Descanso do Personagem (HP/Mana + Recarga da Árvore)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { characters } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { normalizeAttributeMap, type AttributeMap } from "@/lib/engine/attributes";
import { calculateRest } from "@/lib/engine/rest";
import { characterRestSchema } from "@/lib/validators/character";
import { resetSkillNodeUsesOnRest } from "@/lib/server/character-reconciler";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/characters/:id/rest
 * Aplica recuperação de descanso (precário, medíocre, confortável ou luxuoso)
 * e recarrega usos de habilidades da Árvore de Habilidades elegíveis.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;

    const [character] = await db
      .select()
      .from(characters)
      .where(and(eq(characters.id, id), eq(characters.ownerId, session.user.id)))
      .limit(1);

    if (!character) {
      return NextResponse.json(
        { success: false, error: "Personagem não encontrado" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const validation = characterRestSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: "Tipo de descanso inválido", errors: validation.error.issues },
        { status: 400 },
      );
    }

    const { restType } = validation.data;
    const normalizedAttrs = normalizeAttributeMap((character.attributes as AttributeMap) ?? {});

    const restCalc = calculateRest({
      currentHp: character.hitPointsCurrent,
      maxHp: character.hitPointsMax,
      currentMana: character.manaPointsCurrent,
      maxMana: character.manaPointsMax,
      vigor: normalizedAttrs.vigor ?? 8,
      restType,
    });

    const { updatedCharacter, resetAbilitiesCount, resetNodeNames } = await db.transaction(
      async (tx) => {
        const [updated] = await tx
          .update(characters)
          .set({
            hitPointsCurrent: restCalc.newHp,
            manaPointsCurrent: restCalc.newMana,
            updatedAt: new Date(),
          })
          .where(eq(characters.id, id))
          .returning();

        const resetResult = await resetSkillNodeUsesOnRest(tx, id, restType);

        return {
          updatedCharacter: updated,
          resetAbilitiesCount: resetResult.resetAbilitiesCount,
          resetNodeNames: resetResult.resetNodeNames,
        };
      },
    );

    return NextResponse.json({
      success: true,
      data: {
        character: updatedCharacter,
        restType,
        ...restCalc,
        resetAbilitiesCount,
        resetNodeNames,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao aplicar descanso do personagem");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
