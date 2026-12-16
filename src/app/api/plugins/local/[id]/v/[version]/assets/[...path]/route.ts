import fs from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { getLocalPluginsRootDir, listLocalPluginBuilds } from "@/lib/plugins/store";
import {
  PluginStorageError,
  resolveSafeLocalPluginAssetPath,
  verifyRealPluginAssetPath,
} from "@/lib/plugins/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string; version: string; path: string[] }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.user.role !== "master") return NextResponse.json({ error: "Apenas Mestres." }, { status: 403 });

  try {
    const { id, version, path: segments } = await params;
    const root = getLocalPluginsRootDir();
    if (!root) return NextResponse.json({ error: "Build local não configurada." }, { status: 404 });
    const build = (await listLocalPluginBuilds()).find((item) => item.id === id);
    if (!build || build.assetVersion !== version) {
      return NextResponse.json({ error: "Build local desatualizada." }, { status: 404 });
    }
    const resolved = resolveSafeLocalPluginAssetPath(id, version, segments, root);
    const { realFilePath } = await verifyRealPluginAssetPath(resolved);
    const buffer = await fs.readFile(realFilePath);
    const headers = new Headers({
      "Content-Type": resolved.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(buffer.byteLength),
    });
    if (resolved.extension === ".svg") headers.set("Content-Security-Policy", "sandbox");
    return new NextResponse(new Uint8Array(buffer), { status: 200, headers });
  } catch (error) {
    if (error instanceof PluginStorageError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "Erro ao servir asset local." }, { status: 500 });
  }
}
