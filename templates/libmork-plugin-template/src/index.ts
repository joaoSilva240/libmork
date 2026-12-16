import { Shield } from "lucide-react";
import {
  buildPluginThemeId,
  defineLibmorkPlugin,
  pluginManifestSchema,
  type PluginManifest,
  type PluginThemeDefinition,
} from "@libmork/sdk";
import rawManifest from "../manifest.json";
import { exampleRulesAdapter } from "./rules/index";
import { ExampleCreator } from "./sheet/ExampleCreator";
import { ExampleSheet } from "./sheet/ExampleSheet";
import { ExampleShieldPanel } from "./shield/ExampleShieldPanel";

const manifest: PluginManifest = pluginManifestSchema.parse(rawManifest);

const themes: PluginThemeDefinition[] = (manifest.themes ?? []).flatMap((theme) => {
  if (!theme.tokens) {
    return [];
  }
  return [
    {
      id: theme.id,
      themeId: buildPluginThemeId(manifest.id, theme.id),
      systemId: manifest.id,
      label: theme.label,
      description: theme.description,
      badge: theme.badge,
      target: theme.target,
      tokens: theme.tokens,
      scopeClass: theme.scopeClass,
      cssFile: theme.cssFile,
      origin: "plugin",
    },
  ];
});

export const plugin = defineLibmorkPlugin({
  manifest,
  rules: exampleRulesAdapter,
  themes,
  character: {
    sheet: ExampleSheet,
    creator: ExampleCreator,
  },
  shield: {
    panels: [
      {
        id: "scene-tension",
        label: "Tensão da Cena",
        shortLabel: "Tensão",
        icon: Shield,
        defaultVisible: true,
        component: ExampleShieldPanel,
      },
    ],
  },
});

export default plugin;
