// =============================================================================
// Libmork — API Route: Detalhe, Atualização e Exclusão de Tema (#120)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import {
  deleteUserTheme,
  getThemeByIdForUser,
  serializeThemeServiceError,
  updateUserTheme,
} from "@/lib/server/theme-service";

type RouteContext = { params: Promise<{ themeId: string }> };

async function resolveThemeIdParam(
  paramsPromise: Promise<{ themeId: string }>,
): Promise<string | null> {
  const { themeId } = await paramsPromise;
  try {
    const decoded = decodeURIComponent(themeId).trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * GET /api/themes/:themeId
 * Obtém um tema pelo seu `themeId` (built-in, plugin ou próprio do usuário).
 */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const themeId = await resolveThemeIdParam(params);
    if (!themeId) {
      return NextResponse.json(
        { success: false, error: "Identificador de tema inválido", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }

    const session = await requireAuth().catch(() => null);
    const theme = await getThemeByIdForUser(themeId, session?.user.id ?? null);
    if (!theme) {
      return NextResponse.json(
        { success: false, error: "Tema não encontrado", code: "NOT_FOUND" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: theme });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(error, "Erro ao buscar tema");
    return NextResponse.json(body, { status });
  }
}

/**
 * PATCH /api/themes/:themeId
 * Atualiza um tema customizado pertencente ao usuário autenticado.
 * Bloqueia edição de temas `core`, `plugin` ou de outros usuários.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const themeId = await resolveThemeIdParam(params);
    if (!themeId) {
      return NextResponse.json(
        { success: false, error: "Identificador de tema inválido", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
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

    const updated = await updateUserTheme(themeId, session.user.id, payload);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(
      error,
      "Erro ao atualizar tema personalizado",
    );
    return NextResponse.json(body, { status });
  }
}

/**
 * DELETE /api/themes/:themeId
 * Remove um tema customizado pertencente ao usuário autenticado.
 * Bloqueia remoção de temas `core`, `plugin` ou de outros usuários.
 */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const themeId = await resolveThemeIdParam(params);
    if (!themeId) {
      return NextResponse.json(
        { success: false, error: "Identificador de tema inválido", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }

    const result = await deleteUserTheme(themeId, session.user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(
      error,
      "Erro ao remover tema personalizado",
    );
    return NextResponse.json(body, { status });
  }
}
