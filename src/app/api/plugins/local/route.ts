import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { listLocalPluginBuilds } from "@/lib/plugins/store";

export async function GET() {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.user.role !== "master") return NextResponse.json({ error: "Apenas Mestres." }, { status: 403 });
  return NextResponse.json({ data: await listLocalPluginBuilds() });
}
