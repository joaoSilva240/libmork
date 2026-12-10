// =============================================================================
// Libmork — API Route: Iniciar Upload Multipart de PDF da Biblioteca
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getStorageProvider } from "@/lib/storage";
import {
  PDF_MULTIPART_CHUNK_SIZE,
  generateLibraryPdfKey,
  validatePdfUploadMetadata,
} from "@/lib/storage/pdf-upload";
import { logger } from "@/lib/logger";

/**
 * POST /api/library/documents/upload/init
 * Body JSON: { filename: string, contentType: string, size: number }
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const body = (await request.json().catch(() => null)) as {
      filename?: unknown;
      contentType?: unknown;
      size?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { success: false, error: "Corpo da requisição inválido" },
        { status: 400 },
      );
    }

    const validation = validatePdfUploadMetadata({
      filename: typeof body.filename === "string" ? body.filename : "",
      contentType: typeof body.contentType === "string" ? body.contentType : "",
      size: typeof body.size === "number" ? body.size : Number(body.size),
    });

    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const key = generateLibraryPdfKey();
    const { uploadId } = await getStorageProvider().createMultipartUpload({
      key,
      contentType: "application/pdf",
      cacheControl: "private, max-age=3600",
    });

    return NextResponse.json({
      success: true,
      data: {
        uploadId,
        key,
        chunkSize: PDF_MULTIPART_CHUNK_SIZE,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao iniciar upload multipart de PDF");
    return NextResponse.json(
      { success: false, error: "Erro interno ao iniciar upload do PDF" },
      { status: 500 },
    );
  }
}
