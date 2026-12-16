import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { installedPlugins } from "@/lib/db/schema";
import { assertPluginInstallAllowed } from "@/lib/plugins/store";
import { getPluginsRootDir } from "@/lib/plugins/storage";
import { PluginManifestRepo } from "@/lib/persistence";
import { getMongoDb } from "@/lib/db/mongo";
import fs from "node:fs/promises";
import path from "node:path";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const denied = assertPluginInstallAllowed(session.user);
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });
  const { id } = await params;
  const { enabled } = await request.json();
  if (typeof enabled !== "boolean") return NextResponse.json({ error: "enabled precisa ser boolean." }, { status: 400 });
  const [plugin] = await db.select().from(installedPlugins).where(eq(installedPlugins.id, id)).limit(1);
  if (!plugin) return NextResponse.json({ error: "Plugin não encontrado." }, { status: 404 });
  if (plugin.isBuiltin && !enabled) return NextResponse.json({ error: "Plugin integrado não pode ser desativado." }, { status: 400 });
  await db.update(installedPlugins).set({ enabled, updatedAt: new Date() }).where(eq(installedPlugins.id, id));
  return NextResponse.json({ data: { id, enabled } });
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const denied = assertPluginInstallAllowed(session.user);
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });
  const { id } = await params;
  const [plugin] = await db.select().from(installedPlugins).where(eq(installedPlugins.id, id)).limit(1);
  if (!plugin) return NextResponse.json({ error: "Plugin não encontrado." }, { status: 404 });
  if (plugin.isBuiltin) return NextResponse.json({ error: "Plugin integrado não pode ser removido." }, { status: 400 });
  await db.delete(installedPlugins).where(eq(installedPlugins.id, id));
  const repo = new PluginManifestRepo(await getMongoDb());
  await repo.deleteByPluginId(id);
  await fs.rm(path.join(getPluginsRootDir(), id), { recursive: true, force: true });
  return NextResponse.json({ data: { id, removed: true, preservedCharacterAndCampaignData: true } });
}
