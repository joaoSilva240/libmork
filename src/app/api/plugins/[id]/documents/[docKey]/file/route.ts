import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import {
  PluginStorageError,
  resolvePluginBundledPdfFile,
} from "@/lib/library/plugin-documents";
import { logger } from "@/lib/logger";
import { isValidPluginId } from "@/lib/plugins/api-helpers";
import { slugifyPdfFilename } from "@/lib/storage/pdf-upload";
import { PLUGIN_DOC_KEY_REGEX } from "@/lib/validators/library-document";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string; docKey: string }> };

function containsPathTraversalPattern(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    value.includes("..") ||
    value.includes("/") ||
    value.includes("\\") ||
    value.includes("\0") ||
    lower.includes("%2e") ||
    lower.includes("%2f") ||
    lower.includes("%5c")
  );
}

function parseByteRange(
  rangeHeader: string,
  totalSize: number,
): { start: number; end: number } | null {
  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith("bytes=")) return null;

  const firstSpec = trimmed.slice(6).split(",")[0]?.trim();
  if (!firstSpec) return null;

  const dashIndex = firstSpec.indexOf("-");
  if (dashIndex === -1) return null;

  const startStr = firstSpec.slice(0, dashIndex).trim();
  const endStr = firstSpec.slice(dashIndex + 1).trim();

  if (totalSize <= 0) return null;

  let start: number;
  let end: number;

  if (!startStr && endStr) {
    if (!/^\d+$/.test(endStr)) return null;
    const suffix = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    if (!/^\d+$/.test(startStr)) return null;
    if (endStr && !/^\d+$/.test(endStr)) return null;
    start = Number.parseInt(startStr, 10);
    end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    end = Math.min(end, totalSize - 1);
  }

  if (start < 0 || start > end || start >= totalSize) return null;
  return { start, end };
}

/**
 * GET /api/plugins/[id]/documents/[docKey]/file
 * Faz streaming autenticado de PDF `bundled` empacotado no plugin, com proteção
 * estrita anti-path-traversal, suporte a HTTP `Range` (`206 Partial Content`) e `?download=1`.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id, docKey } = await params;

    if (containsPathTraversalPattern(id) || containsPathTraversalPattern(docKey)) {
      return NextResponse.json(
        {
          success: false,
          error: "Caminho bloqueado por segurança",
          code: "PATH_TRAVERSAL",
        },
        { status: 403 },
      );
    }

    if (!isValidPluginId(id)) {
      return NextResponse.json(
        { success: false, error: "ID de plugin inválido", code: "INVALID_PLUGIN_ID" },
        { status: 400 },
      );
    }

    if (!PLUGIN_DOC_KEY_REGEX.test(docKey)) {
      return NextResponse.json(
        { success: false, error: "docKey inválido", code: "INVALID_ASSET_PATH" },
        { status: 400 },
      );
    }

    const resolved = await resolvePluginBundledPdfFile(id, docKey);
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: "Documento PDF do plugin não encontrado" },
        { status: 404 },
      );
    }

    const isDownload =
      request.nextUrl.searchParams.get("download") === "1" ||
      request.nextUrl.searchParams.get("download") === "true";
    const safeSlug = slugifyPdfFilename(resolved.document.title || docKey);
    const totalSize = resolved.size;

    const baseHeaders: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeSlug}.pdf"`,
    };

    const rangeHeader = request.headers.get("range");
    if (rangeHeader !== null) {
      const parsedRange = parseByteRange(rangeHeader, totalSize);
      if (!parsedRange) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${totalSize}`,
          },
        });
      }

      const { start, end } = parsedRange;
      const chunkSize = end - start + 1;
      const nodeStream = createReadStream(/*turbopackIgnore: true*/ resolved.realFilePath, {
        start,
        end,
      });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Length": String(chunkSize),
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
        },
      });
    }

    const nodeStream = createReadStream(/*turbopackIgnore: true*/ resolved.realFilePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(totalSize),
      },
    });
  } catch (error) {
    if (error instanceof PluginStorageError) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          code: error.code,
        },
        { status: error.statusCode },
      );
    }

    logger.error({ err: error }, "Erro ao fazer streaming de PDF de plugin");
    return NextResponse.json(
      { success: false, error: "Erro interno ao carregar arquivo PDF do plugin" },
      { status: 500 },
    );
  }
}
