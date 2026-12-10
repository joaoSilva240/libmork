// =============================================================================
// Libmork — API Route: Servir Arquivos de Upload (D-33, StorageProvider)
// =============================================================================
// Serve imagens públicas via StorageProvider (local ou Hugging Face S3).
// Prefixos privados (library/pdfs/, backups/, .multipart/) retornam 403.
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { getStorageProvider, normalizeStorageKey } from "@/lib/storage";
import { isPrivateStorageKey } from "@/lib/utils/uploads";

type RouteContext = { params: Promise<{ path: string[] }> };

/**
 * GET /api/uploads/[...path]
 * Serve arquivos públicos do storage configurado com suporte a Range requests.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { path: segments } = await params;

    if (!Array.isArray(segments) || segments.length === 0) {
      return NextResponse.json(
        { success: false, error: "Arquivo não especificado" },
        { status: 400 },
      );
    }

    const decodedSegments: string[] = [];
    for (const rawSegment of segments) {
      let decoded: string;
      try {
        decoded = decodeURIComponent(rawSegment);
      } catch {
        return NextResponse.json(
          { success: false, error: "Caminho de arquivo inválido" },
          { status: 400 },
        );
      }

      if (
        !decoded ||
        decoded === "." ||
        decoded === ".." ||
        decoded.includes("/") ||
        decoded.includes("\\") ||
        decoded.includes("\0")
      ) {
        return NextResponse.json(
          { success: false, error: "Caminho de arquivo inválido" },
          { status: 400 },
        );
      }
      decodedSegments.push(decoded);
    }

    let key: string;
    try {
      key = normalizeStorageKey(decodedSegments.join("/"));
    } catch {
      return NextResponse.json(
        { success: false, error: "Caminho de arquivo inválido" },
        { status: 400 },
      );
    }

    // Bloqueio estrito de áreas privadas (PDFs autenticados, backups e temporários)
    if (isPrivateStorageKey(key)) {
      return NextResponse.json(
        { success: false, error: "Acesso negado ao recurso solicitado" },
        { status: 403 },
      );
    }

    const range = request.headers.get("range");
    const result = await getStorageProvider().getObject(key, { range });

    if (!result) {
      return NextResponse.json(
        { success: false, error: "Imagem não encontrada" },
        { status: 404 },
      );
    }

    const headers: Record<string, string> = {
      "Content-Type": result.contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
    };

    if (Number.isFinite(result.contentLength) && result.contentLength >= 0) {
      headers["Content-Length"] = String(result.contentLength);
    }
    if (result.contentRange) {
      headers["Content-Range"] = result.contentRange;
    }
    if (result.etag) {
      headers["ETag"] = result.etag;
    }

    return new NextResponse(result.body, {
      status: result.statusCode,
      headers,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Imagem não encontrada" },
      { status: 404 },
    );
  }
}
