import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { listInstalledPlugins } from "@/lib/plugins/store";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

export async function GET() {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.user.role !== "master") return NextResponse.json({ error: "Apenas Mestres podem acessar Sistemas." }, { status: 403 });
  try { return NextResponse.json({ data: await listInstalledPlugins() }); }
  catch (error) { logger.error({ error }, "Falha ao listar plugins instalados"); return NextResponse.json({ error: "Não foi possível carregar os plugins." }, { status: 503 }); }
}
