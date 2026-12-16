import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { listInstalledPlugins } from "@/lib/plugins/store";

export const runtime = "nodejs";

/** Returns only the versioned client metadata needed by the authenticated runtime loader. */
export async function GET() {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  try {
    const plugins = await listInstalledPlugins();
    return NextResponse.json({
      data: plugins
        .filter((plugin) => plugin.enabled && !plugin.isBuiltin && plugin.manifest)
        .map(({ id, version, manifest }) => ({ id, version, manifest })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar os plugins ativos." }, { status: 503 });
  }
}
