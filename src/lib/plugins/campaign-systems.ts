import "server-only";
import { validatePluginManifest } from "@libmork/sdk";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { installedPlugins } from "@/lib/db/schema";
import { getMongoDb } from "@/lib/db/mongo";
import { PluginManifestRepo } from "@/lib/persistence";
import { RULES_ENGINES } from "@/lib/utils/constants";

/** Validate a campaign rules engine against legacy support or an enabled plugin install. */
export async function isCampaignRulesEngineAvailable(rulesEngine: string): Promise<boolean> {
  if ((RULES_ENGINES as readonly string[]).includes(rulesEngine)) return true;

  const [plugin] = await db
    .select({ id: installedPlugins.id, version: installedPlugins.version, enabled: installedPlugins.enabled })
    .from(installedPlugins)
    .where(eq(installedPlugins.id, rulesEngine))
    .limit(1);
  if (!plugin) return false;
  if (!plugin?.enabled) return false;

  const manifestDoc = await new PluginManifestRepo(await getMongoDb()).findByPluginAndVersion(
    plugin.id,
    plugin.version,
  );
  if (!manifestDoc?.rawManifest) return false;
  const manifest = validatePluginManifest(manifestDoc.rawManifest);
  return manifest.ok && manifest.data.id === plugin.id && manifest.data.version === plugin.version;
}
