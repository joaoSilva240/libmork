// =============================================================================
// Libmork — API Route: Abortar Upload Multipart de PDF da Biblioteca
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getStorageProvider } from "@/lib/storage";
import { isValidLibraryPdfKey } from "@/lib/storage/pdf-upload";
import { logger } from "@/lib/logger";

/**
 * POST /api/library/documents/upload/abort
 * Body JSON: { key: string, uploadId: string }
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
    } | null;

    if (!body || typeof body.key !== "string" || !isValidLibraryPdfKey(body.key)) {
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

    await getStorageProvider().abortMultipartUpload({
      key: body.key,
      uploadId: body.uploadId.trim(),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ err: error }, "Erro ao abortar upload multipart de PDF");
    return NextResponse.json(
      { success: false, error: "Erro interno ao cancelar upload do PDF" },
      { status: 500 },
    );
  }
}
