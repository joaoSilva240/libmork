// =============================================================================
// Libmork — API Route: Enviar Parte (Chunk) de Upload Multipart de PDF
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getStorageProvider } from "@/lib/storage";
import { isValidLibraryPdfKey } from "@/lib/storage/pdf-upload";
import { logger } from "@/lib/logger";

/**
 * POST /api/library/documents/upload/part
 * FormData: key, uploadId, partNumber, chunk (Blob/File)
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const formData = await request.formData();
    const key = formData.get("key");
    const uploadId = formData.get("uploadId");
    const rawPartNumber = formData.get("partNumber");
    const chunk = formData.get("chunk");

    if (typeof key !== "string" || !isValidLibraryPdfKey(key)) {
      return NextResponse.json(
        { success: false, error: "Chave de destino do PDF inválida" },
        { status: 400 },
      );
    }

    if (typeof uploadId !== "string" || !uploadId.trim()) {
      return NextResponse.json(
        { success: false, error: "uploadId inválido" },
        { status: 400 },
      );
    }

    const partNumber = Number.parseInt(String(rawPartNumber ?? ""), 10);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
      return NextResponse.json(
        { success: false, error: "Número da parte inválido" },
        { status: 400 },
      );
    }

    if (!(chunk instanceof Blob) || chunk.size <= 0) {
      return NextResponse.json(
        { success: false, error: "Bloco de dados (chunk) ausente ou vazio" },
        { status: 400 },
      );
    }

    const body = Buffer.from(await chunk.arrayBuffer());
    const result = await getStorageProvider().uploadPart({
      key,
      uploadId: uploadId.trim(),
      partNumber,
      body,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao enviar parte do upload multipart de PDF");
    return NextResponse.json(
      { success: false, error: "Erro interno ao enviar parte do PDF" },
      { status: 500 },
    );
  }
}
