// =============================================================================
// Libmork — API Route: Preferências de Tema Sincronizadas (`user_preferences`) (#120)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import {
  getUserThemePreferences,
  saveUserThemePreferences,
  serializeThemeServiceError,
} from "@/lib/server/theme-service";

/**
 * GET /api/themes/preferences
 * Lê as preferências de tema/fontes/UI do usuário autenticado na coleção `user_preferences`.
 */
export async function GET() {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const result = await getUserThemePreferences(session.user.id);
    return NextResponse.json({
      success: true,
      data: result.preferences,
      meta: { persisted: result.persisted },
    });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(
      error,
      "Erro ao carregar preferências de tema",
    );
    return NextResponse.json(body, { status });
  }
}

/**
 * PUT /api/themes/preferences
 * Atualiza/sincroniza `themeId`, `sheetThemeId`, `shieldThemeId`, `fonts` e `ui` em `user_preferences`.
 */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Corpo JSON inválido", code: "INVALID_JSON" },
        { status: 400 },
      );
    }

    const result = await saveUserThemePreferences(session.user.id, payload);
    return NextResponse.json({
      success: true,
      data: result.preferences,
      meta: { persisted: result.persisted },
    });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(
      error,
      "Erro ao salvar preferências de tema",
    );
    return NextResponse.json(body, { status });
  }
}
