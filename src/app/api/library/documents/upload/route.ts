// =============================================================================
// Libmork — API Route: Upload Direto (Single-Shot) de PDF da Biblioteca (<= 5MB)
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getStorageProvider } from "@/lib/storage";
import {
  generateLibraryPdfKey,
  validatePdfUploadMetadata,
} from "@/lib/storage/pdf-upload";
import { logger } from "@/lib/logger";

/**
 * POST /api/library/documents/upload
 * Upload direto de PDF via multipart/form-data (campo "file" ou "pdf").
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const formData = await request.formData();
    const rawFile = formData.get("file") || formData.get("pdf");

    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Arquivo PDF não enviado (campo 'file')" },
        { status: 400 },
      );
    }

    const validation = validatePdfUploadMetadata({
      filename: rawFile.name,
      contentType: rawFile.type,
      size: rawFile.size,
    });

    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const key = generateLibraryPdfKey();
    const buffer = Buffer.from(await rawFile.arrayBuffer());

    await getStorageProvider().putObject({
      key,
      body: buffer,
      contentType: "application/pdf",
      cacheControl: "private, max-age=3600",
    });

    return NextResponse.json({
      success: true,
      data: { key },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao fazer upload de PDF da biblioteca");
    return NextResponse.json(
      { success: false, error: "Erro interno ao enviar PDF" },
      { status: 500 },
    );
  }
}
