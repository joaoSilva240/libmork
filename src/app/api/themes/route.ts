// =============================================================================
// Libmork — API Route: Catálogo e Criação de Temas JSON (#120)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { themeTargetSchema } from "@/lib/persistence/types";
import {
  createUserTheme,
  listAvailableThemes,
  serializeThemeServiceError,
} from "@/lib/server/theme-service";

/**
 * GET /api/themes
 * Lista temas built-in, de plugins e temas personalizados do usuário autenticado.
 * Aceita filtros opcionais `?target=shield|sheet|both` e `?systemId=...`.
 */
export async function GET(request: NextRequest) {
  try {
    const targetParam = request.nextUrl.searchParams.get("target");
    const systemIdParam = request.nextUrl.searchParams.get("systemId");

    let target: "shield" | "sheet" | "both" | undefined;
    if (targetParam !== null && targetParam.trim() !== "") {
      const parsedTarget = themeTargetSchema.safeParse(targetParam.trim());
      if (!parsedTarget.success) {
        return NextResponse.json(
          {
            success: false,
            error: "Parâmetro target inválido. Use shield, sheet ou both.",
            code: "VALIDATION_ERROR",
          },
          { status: 400 },
        );
      }
      target = parsedTarget.data;
    }

    const systemId =
      systemIdParam !== null && systemIdParam.trim() !== "" ? systemIdParam.trim() : undefined;

    const session = await requireAuth().catch(() => null);
    const result = await listAvailableThemes({
      target,
      systemId,
      userId: session?.user.id ?? null,
    });

    return NextResponse.json({
      success: true,
      data: result.themes,
      meta: {
        source: result.source,
        count: result.themes.length,
      },
    });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(error, "Erro ao listar temas");
    return NextResponse.json(body, { status });
  }
}

/**
 * POST /api/themes
 * Cria um tema personalizado para o usuário autenticado após validação Zod e WCAG AAA.
 */
export async function POST(request: NextRequest) {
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

    const created = await createUserTheme(session.user.id, payload);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    const { status, body } = serializeThemeServiceError(error, "Erro ao criar tema personalizado");
    return NextResponse.json(body, { status });
  }
}
