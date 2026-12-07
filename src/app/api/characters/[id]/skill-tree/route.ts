// =============================================================================
// Libmork — API Route: Árvore de Habilidades do Personagem (GET)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import {
  SkillTreeServiceError,
  getCharacterSkillTreePayload,
} from "@/lib/server/skill-tree-service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/characters/:id/skill-tree
 * Retorna árvore da classe, alocações do personagem, estados computados e resumo de efeitos.
 * Autorizado para o dono do personagem OU para o mestre de campanha em que o personagem participa.
 */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id: characterId } = await params;
    const payload = await getCharacterSkillTreePayload(characterId, session.user.id);

    return NextResponse.json({ success: true, data: payload });
  } catch (error) {
    if (error instanceof SkillTreeServiceError) {
      return NextResponse.json(
        { success: false, error: error.message, details: error.details },
        { status: error.status },
      );
    }
    logger.error({ err: error }, "Erro ao carregar árvore de habilidades do personagem");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
