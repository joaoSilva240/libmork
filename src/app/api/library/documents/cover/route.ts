// =============================================================================
// Libmork — API Route: Upload de Capa de Livro da Biblioteca
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { saveImage } from "@/lib/utils/uploads";
import { logger } from "@/lib/logger";

/**
 * POST /api/library/documents/cover
 * FormData: image (File)
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("image");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Arquivo de imagem não enviado (campo 'image')" },
        { status: 400 },
      );
    }

    let filename: string;
    try {
      filename = await saveImage(file, "library/covers");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro ao salvar capa";
      return NextResponse.json({ success: false, error: message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      data: {
        url: `/api/uploads/library/covers/${filename}`,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao fazer upload da capa do documento");
    return NextResponse.json(
      { success: false, error: "Erro interno ao enviar capa" },
      { status: 500 },
    );
  }
}
