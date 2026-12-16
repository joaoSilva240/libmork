import fs from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import {
  PluginStorageError,
  resolveSafePluginAssetPath,
  verifyRealPluginAssetPath,
} from "@/lib/plugins/storage";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string; version: string; path: string[] }>;
};

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id, version, path: pathSegments } = await params;

    const resolved = resolveSafePluginAssetPath(id, version, pathSegments);
    const { realFilePath } = await verifyRealPluginAssetPath(resolved);
    const buffer = await fs.readFile(realFilePath);

    const headers = new Headers({
      "Content-Type": resolved.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(buffer.byteLength),
    });

    if (resolved.extension === ".svg") {
      headers.set("Content-Security-Policy", "sandbox");
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers,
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

    logger.error({ err: error }, "Erro ao servir asset de plugin");
    return NextResponse.json(
      { success: false, error: "Erro interno ao servir asset do plugin." },
      { status: 500 },
    );
  }
}
