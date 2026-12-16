import { buildPluginThemeId, type PluginThemeDefinition } from "@libmork/sdk";
import { missingManifest } from "./manifest";

export const missingTheme: PluginThemeDefinition[] = (missingManifest.themes ?? []).flatMap((theme) => theme.tokens ? [{
  id: theme.id,
  themeId: buildPluginThemeId(missingManifest.id, theme.id),
  systemId: missingManifest.id,
  label: theme.label,
  description: theme.description,
  badge: theme.badge,
  target: theme.target,
  tokens: theme.tokens,
  scopeClass: theme.scopeClass,
  cssFile: theme.cssFile,
  origin: "plugin" as const,
}] : []);
