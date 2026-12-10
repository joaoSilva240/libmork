// =============================================================================
// Libmork — API Route: Concluir Upload Multipart de PDF da Biblioteca
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getStorageProvider } from "@/lib/storage";
import { isValidLibraryPdfKey } from "@/lib/storage/pdf-upload";
import { logger } from "@/lib/logger";

/**
 * POST /api/library/documents/upload/complete
 * Body JSON: { key: string, uploadId: string, parts: Array<{ partNumber: number; etag: string }> }
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const body = (await request.json().catch(() => null)) as {
      key?: unknown;
      uploadId?: unknown;
      parts?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { success: false, error: "Corpo da requisição inválido" },
        { status: 400 },
      );
    }

    if (typeof body.key !== "string" || !isValidLibraryPdfKey(body.key)) {
      return NextResponse.json(
        { success: false, error: "Chave de destino do PDF inválida" },
        { status: 400 },
      );
    }

    if (typeof body.uploadId !== "string" || !body.uploadId.trim()) {
      return NextResponse.json(
        { success: false, error: "uploadId inválido" },
        { status: 400 },
      );
    }

    if (!Array.isArray(body.parts) || body.parts.length === 0) {
      return NextResponse.json(
        { success: false, error: "Lista de partes vazia ou inválida" },
        { status: 400 },
      );
    }

    const parts: Array<{ partNumber: number; etag: string }> = [];
    for (const rawPart of body.parts) {
      if (
        !rawPart ||
        typeof rawPart !== "object" ||
        typeof (rawPart as { partNumber?: unknown }).partNumber !== "number" ||
        !Number.isInteger((rawPart as { partNumber: number }).partNumber) ||
        (rawPart as { partNumber: number }).partNumber < 1 ||
        typeof (rawPart as { etag?: unknown }).etag !== "string" ||
        !(rawPart as { etag: string }).etag.trim()
      ) {
        return NextResponse.json(
          { success: false, error: "Parte inválida na lista de conclusão" },
          { status: 400 },
        );
      }
      parts.push({
        partNumber: (rawPart as { partNumber: number }).partNumber,
        etag: (rawPart as { etag: string }).etag.trim(),
      });
    }

    await getStorageProvider().completeMultipartUpload({
      key: body.key,
      uploadId: body.uploadId.trim(),
      parts,
    });

    return NextResponse.json({
      success: true,
      data: { key: body.key },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao concluir upload multipart de PDF");
    return NextResponse.json(
      { success: false, error: "Erro interno ao concluir upload do PDF" },
      { status: 500 },
    );
  }
}
