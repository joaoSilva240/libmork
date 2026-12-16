import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { assertPluginInstallAllowed, installPluginPackage } from "@/lib/plugins/store";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const denied = assertPluginInstallAllowed(session.user);
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });
  try {
    let bytes: Buffer;
    let mime: string;
    let hash: string | undefined;
    let sourceUrl: string | undefined;
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("package");
      if (!(file instanceof File)) return NextResponse.json({ error: "Envie o arquivo no campo package." }, { status: 400 });
      bytes = Buffer.from(await file.arrayBuffer()); mime = file.type || "application/octet-stream";
      hash = typeof form.get("sha256") === "string" ? String(form.get("sha256")) : undefined;
    } else {
      const body = await request.json();
      const url = new URL(body.url);
      if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("URL de pacote deve usar HTTPS.");
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`Download do pacote falhou (${response.status}).`);
      if (Number(response.headers.get("content-length") ?? 0) > 100 * 1024 * 1024) throw new Error("Pacote maior que 100 MB.");
      bytes = Buffer.from(await response.arrayBuffer()); mime = response.headers.get("content-type") ?? "application/octet-stream";
      hash = body.sha256; sourceUrl = url.toString();
    }
    const result = await installPluginPackage(bytes, mime, session.user.id, hash, sourceUrl);
    return NextResponse.json({ data: result }, { status: 201 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Falha ao instalar." }, { status: 400 }); }
}
