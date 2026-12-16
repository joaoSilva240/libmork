import { pluginManifestSchema, type PluginManifest } from "@libmork/sdk";
import rawManifest from "../manifest.json";

export const missingManifest: PluginManifest = pluginManifestSchema.parse(rawManifest);
