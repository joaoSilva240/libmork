import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { validatePluginManifest } from "@libmork/sdk";

let cached: { until: number; data: unknown[] } | undefined;

export async function GET(request: NextRequest) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.user.role !== "master") return NextResponse.json({ error: "Apenas Mestres." }, { status: 403 });
  const query = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const category = request.nextUrl.searchParams.get("category") ?? "";
  try {
    if (!cached || cached.until < Date.now()) {
      const url = process.env.PLUGIN_REGISTRY_URL;
      if (!url) return NextResponse.json({ data: [] });
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "https:" && parsedUrl.hostname !== "localhost") throw new Error("PLUGIN_REGISTRY_URL deve usar HTTPS.");
      const response = await fetch(parsedUrl, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
      if (!response.ok) throw new Error(`Registry respondeu ${response.status}.`);
      const payload = await response.json();
      const entries = Array.isArray(payload) ? payload : payload.plugins;
      if (!Array.isArray(entries)) throw new Error("registry.json inválido.");
      cached = { until: Date.now() + 5 * 60_000, data: entries.filter((entry) => validatePluginManifest(entry.manifest ?? entry).ok) };
    }
    const data = cached.data.filter((item: any) => {
      const manifest = item.manifest ?? item;
      return (!query || `${manifest.name} ${manifest.description} ${(manifest.tags ?? []).join(" ")}`.toLowerCase().includes(query)) && (!category || (manifest.categories ?? []).includes(category));
    });
    return NextResponse.json({ data, cachedUntil: cached.until });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Falha no catálogo." }, { status: 502 }); }
}
