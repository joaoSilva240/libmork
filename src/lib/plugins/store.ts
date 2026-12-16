import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { LIBMORK_SDK_VERSION, isSdkVersionCompatible, validatePluginManifest } from "@libmork/sdk";
import { extractZipSafe } from "../../../packages/plugin-kit/src/zip";
import { db } from "@/lib/db";
import { getMongoDb } from "@/lib/db/mongo";
import { installedPlugins, pluginDocumentBindings, campaigns, characterRegistry } from "@/lib/db/schema";
import { CompendiumRepo, PluginManifestRepo, ThemeRepo } from "@/lib/persistence";
import { getPluginsRootDir } from "./storage";

const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/zip", "application/x-zip-compressed", "application/octet-stream", "application/vnd.libmork.plugin"]);

export function assertPluginInstallAllowed(user: { role?: string } | undefined) {
  if (!user || user.role !== "master") return { status: 403, error: "Apenas Mestres podem gerenciar Sistemas." };
  if (process.env.ALLOW_PLUGIN_INSTALL !== "true") return { status: 403, error: "Instalação de plugins está desativada neste servidor." };
  return null;
}

export async function installPluginPackage(buffer: Buffer, contentType: string, actorId: string, expectedHash?: string, sourceUrl?: string) {
  if (!ALLOWED_TYPES.has(contentType.toLowerCase().split(";")[0].trim())) throw new Error("Tipo MIME de pacote não permitido.");
  if (!buffer.length || buffer.length > MAX_PACKAGE_BYTES) throw new Error("Pacote vazio ou maior que o limite de 100 MB.");
  const checksum = crypto.createHash("sha256").update(buffer).digest("hex");
  if (expectedHash && (!/^[a-f\d]{64}$/i.test(expectedHash) || checksum !== expectedHash.toLowerCase())) throw new Error("Hash SHA-256 não confere.");

  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-plugin-"));
  const root = getPluginsRootDir();
  let publishedPath: string | null = null;
  try {
    await extractZipSafe(buffer, tempRoot, { maxTotalBytes: MAX_PACKAGE_BYTES, maxEntryBytes: MAX_PACKAGE_BYTES });
    const raw = JSON.parse(await fs.readFile(path.join(tempRoot, "manifest.json"), "utf8"));
    const checked = validatePluginManifest(raw);
    if (!checked.ok) throw new Error(`Manifesto inválido: ${checked.issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
    const manifest = checked.data;
    if (!isSdkVersionCompatible(manifest.sdkVersion, LIBMORK_SDK_VERSION)) throw new Error(`Plugin requer SDK ${manifest.sdkVersion}; este servidor usa ${LIBMORK_SDK_VERSION}.`);
    const versionDir = path.join(root, manifest.id, manifest.version);
    await fs.mkdir(path.dirname(versionDir), { recursive: true });
    const staging = `${versionDir}.staging-${crypto.randomUUID()}`;
    try {
      await fs.cp(tempRoot, staging, { recursive: true, errorOnExist: true, force: false });
      await fs.rename(staging, versionDir);
    } catch (error) { await fs.rm(staging, { recursive: true, force: true }); throw error; }
    publishedPath = versionDir;

    const mongo = await getMongoDb();
    const manifestRepo = new PluginManifestRepo(mongo);
    await manifestRepo.upsert({
      pluginId: manifest.id, version: manifest.version, sdkVersion: manifest.sdkVersion,
      name: manifest.name, description: manifest.description,
      author: typeof manifest.author === "string" ? manifest.author : manifest.author?.name,
      license: manifest.license, categories: manifest.categories ?? [], permissions: manifest.permissions,
      characterSchema: manifest.characterJsonSchema, compendiums: (manifest.compendiums ?? []).map((c) => ({ collectionType: c.collectionType, label: c.label, icon: c.icon, jsonSchema: c.itemSchema })),
      documents: (manifest.documents ?? []).map((d) => ({ docKey: d.docKey, title: d.title, sourceType: d.source.type, pathOrUrl: d.source.type === "bundled" ? d.source.path : d.source.type === "external" ? d.source.url : undefined, bookmarks: (d.bookmarks ?? []).map(({ key, label, page }) => ({ key, label, page })) })),
      themes: (manifest.themes ?? []).map((t) => t.id), rawManifest: manifest as unknown as Record<string, unknown>,
    });
    const themeRepo = new ThemeRepo(mongo);
    for (const theme of manifest.themes ?? []) {
      const tokens = theme.tokens ?? (theme.tokensFile ? JSON.parse(await fs.readFile(path.join(versionDir, theme.tokensFile), "utf8")) : null);
      if (tokens) await themeRepo.upsert({
        _id: `plugin:${manifest.id}:${theme.id}`, themeId: `plugin:${manifest.id}:${theme.id}`, name: theme.label,
        description: theme.description, badge: theme.badge, systemId: manifest.id, target: theme.target,
        mode: tokens.mode, colors: tokens.colors,
        fonts: tokens.fonts ?? { heading: "Inter", body: "Inter" }, ui: tokens.ui,
        scopeClass: theme.scopeClass ?? `plugin-${manifest.id}-${theme.id}`, origin: "plugin", ownerId: null,
        customCss: theme.cssFile ? await fs.readFile(path.join(versionDir, theme.cssFile), "utf8") : undefined, version: 1,
      });
    }
    const compendiumRepo = new CompendiumRepo(mongo);
    for (const compendium of manifest.compendiums ?? []) {
      if (!compendium.seedFile) continue;
      const seedData: unknown = JSON.parse(await fs.readFile(path.join(versionDir, compendium.seedFile), "utf8"));
      const entries: unknown[] = Array.isArray(seedData) ? seedData : (seedData && typeof seedData === "object" && Array.isArray((seedData as any).entries) ? (seedData as any).entries : []);
      for (const rawEntry of entries) {
        if (!rawEntry || typeof rawEntry !== "object") continue;
        const entry = rawEntry as Record<string, any>;
        const slug = String(entry.slug ?? entry.id ?? "").trim();
        const name = String(entry.name ?? "").trim();
        if (!slug || !name) continue;
        await compendiumRepo.upsertSeed({ _id: crypto.randomUUID(), systemId: manifest.id, collectionType: compendium.collectionType, origin: "plugin_seed", campaignId: null, ownerId: null, slug, name, tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [], imageUrl: typeof entry.imageUrl === "string" ? entry.imageUrl : null, data: entry.data && typeof entry.data === "object" ? entry.data : entry, translation: entry.translation && typeof entry.translation === "object" ? entry.translation : null });
      }
    }
    const now = new Date();
    await db.insert(installedPlugins).values({ id: manifest.id, version: manifest.version, sdkVersion: manifest.sdkVersion, enabled: true, isBuiltin: false, sourceType: sourceUrl ? "registry" : "upload", sourceUrl: sourceUrl ?? null, checksumSha256: checksum, installedById: actorId, updatedAt: now }).onConflictDoUpdate({ target: installedPlugins.id, set: { version: manifest.version, sdkVersion: manifest.sdkVersion, enabled: true, sourceType: sourceUrl ? "registry" : "upload", sourceUrl: sourceUrl ?? null, checksumSha256: checksum, updatedAt: now } });
    for (const doc of manifest.documents ?? []) if (doc.source.type === "user-slot") await db.insert(pluginDocumentBindings).values({ pluginId: manifest.id, docKey: doc.docKey, libraryDocumentId: null, campaignId: null, boundById: actorId }).onConflictDoNothing();
    return { manifest, checksum };
  } catch (error) {
    if (publishedPath) await fs.rm(publishedPath, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  } finally { await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => undefined); }
}

export async function listInstalledPlugins() {
  const installed = await db.select().from(installedPlugins).orderBy(installedPlugins.id);
  const enriched = await Promise.all(installed.map(async (item) => {
    const [sheets, campaignsCount, bindings] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(characterRegistry).where(eq(characterRegistry.systemId, item.id)),
      db.select({ count: sql<number>`count(*)::int` }).from(campaigns).where(eq(campaigns.rulesEngine, item.id)),
      db.select().from(pluginDocumentBindings).where(eq(pluginDocumentBindings.pluginId, item.id)),
    ]);
    const manifestDoc = await new PluginManifestRepo(await getMongoDb()).findByPluginAndVersion(item.id, item.version);
    return { ...item, manifest: manifestDoc?.rawManifest ?? null, dependentSheets: Number(sheets[0]?.count ?? 0), dependentCampaigns: Number(campaignsCount[0]?.count ?? 0), documentBindings: bindings };
  }));
  if (!enriched.some((plugin) => plugin.id === "libmork")) enriched.unshift({
    id: "libmork", version: "core", sdkVersion: LIBMORK_SDK_VERSION, enabled: true, isBuiltin: true,
    sourceType: "builtin", sourceUrl: null, checksumSha256: null, installedById: null,
    installedAt: new Date(0), updatedAt: new Date(0), manifest: null, dependentSheets: 0,
    dependentCampaigns: 0, documentBindings: [],
  } as (typeof enriched)[number]);
  return enriched;
}

export async function listLocalPluginBuilds() {
  const configured = process.env.LIBMORK_LOCAL_PLUGINS_DIR?.trim();
  if (!configured) return [];
  const root = path.resolve(configured);
  const items = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const found = [];
  for (const item of items) {
    if (!item.isDirectory() || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(item.name)) continue;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(root, item.name, "manifest.json"), "utf8"));
      const validated = validatePluginManifest(raw);
      if (validated.ok && validated.data.id === item.name && isSdkVersionCompatible(validated.data.sdkVersion)) {
        const fingerprint = await fingerprintLocalBuild(path.join(root, item.name));
        found.push({ ...validated.data, assetVersion: `0.0.0-local.${fingerprint}` });
      }
    } catch { /* Build local incompleta ou inválida não entra na lista. */ }
  }
  return found;
}

async function fingerprintLocalBuild(buildDir: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  async function visit(dir: string, relative = "") {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const absolute = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await visit(absolute, rel);
      else if (entry.isFile()) {
        hash.update(rel);
        hash.update(await fs.readFile(absolute));
      }
    }
  }
  await visit(buildDir);
  return hash.digest("hex").slice(0, 24);
}

export function getLocalPluginsRootDir(): string | null {
  const configured = process.env.LIBMORK_LOCAL_PLUGINS_DIR?.trim();
  return configured ? path.resolve(configured) : null;
}
