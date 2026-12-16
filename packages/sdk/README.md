# `@libmork/sdk`

SDK oficial de contratos TypeScript, schemas Zod v4, tipos de slots React e ponte de runtime (`LibmorkHostBridge`) para desenvolvimento de plugins de sistemas do **Libmork**.

## Módulos e Subpaths

| Subpath                 | Conteúdo principal                                                                                                                                                                                                                                               |
| :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@libmork/sdk`          | Barrel com toda a API pública                                                                                                                                                                                                                                    |
| `@libmork/sdk/manifest` | `pluginManifestSchema`, `validatePluginManifest()`, `isSdkVersionCompatible()`, permissões, compêndios e PDFs (`bundled`, `external`, `user-slot`)                                                                                                               |
| `@libmork/sdk/rules`    | `RulesEngineAdapter`, `D20CombatAdapter`, `CharacterSummary`, `ResourceBadge`, `ConditionSummary`, `PluginSecurityLevel`                                                                                                                                         |
| `@libmork/sdk/theme`    | `PluginThemeTokens`, `PluginThemeTarget`, `PluginThemeDefinition`, schemas Zod e `buildPluginThemeId()`                                                                                                                                                          |
| `@libmork/sdk/slots`    | Props React dos slots (`CharacterCreatorProps`, `CharacterCardProps`, `CharacterSheetProps`, `PublicSheetProps`, `ActorOverlayProps`, `ShieldPanelDefinition`, `SessionLogItemProps`, `DiceRollerModalProps`, `CompendiumEditorProps`) e `defineLibmorkPlugin()` |
| `@libmork/sdk/host`     | `LibmorkHostBridge`, `Window.__LIBMORK_HOST__`, `HostBridgeContext`, `useLibmorkHost()`, `getLibmorkHost()`                                                                                                                                                      |

## Exemplo mínimo

```tsx
import { z } from "zod";
import {
  buildPluginThemeId,
  defineLibmorkPlugin,
  useLibmorkHost,
  type CharacterSheetProps,
  type PluginManifest,
} from "@libmork/sdk";

interface HeroData {
  name: string;
  hp: { current: number; max: number };
}

const heroSchema = z.object({
  name: z.string().min(1),
  hp: z.object({ current: z.number().int(), max: z.number().int().positive() }),
});

function HeroSheet({ character }: CharacterSheetProps<HeroData>) {
  const host = useLibmorkHost();

  return (
    <section>
      <h1>{character.data.name}</h1>
      <button type="button" onClick={() => host.pdf.openDocument("core-srd", { page: 12 })}>
        Abrir Regra
      </button>
    </section>
  );
}

const manifest: PluginManifest = {
  id: "my-system",
  name: "Meu Sistema",
  version: "1.0.0",
  sdkVersion: "^1.0.0",
  description: "Plugin de exemplo para o Libmork.",
  entries: {
    client: "./client.mjs",
    rules: "./rules.mjs",
  },
  permissions: ["characters:read", "characters:write", "pdf:open"],
};

export const plugin = defineLibmorkPlugin({
  manifest,
  rules: {
    systemId: "my-system",
    characterSchema: heroSchema,
    computeDerived: (data) => ({ isBloodied: data.hp.current <= data.hp.max / 2 }),
    roll: () => ({ total: 10, dice: [{ sides: 20, value: 10 }], details: "1d20 -> 10" }),
    resolveAction: (_action, _payload, ctx) => ({ success: true, data: ctx?.data }),
    projectSummary: (data) => ({
      name: data.name,
      resources: [
        { id: "hp", label: "PV", current: data.hp.current, max: data.hp.max, primary: true },
      ],
      conditions: [],
    }),
  },
  character: {
    sheet: HeroSheet,
  },
});

export const defaultThemeId = buildPluginThemeId("my-system", "obsidian");
```

## Scripts

- Typecheck do SDK: `npx tsc -p packages/sdk/tsconfig.json --noEmit`
- Build do SDK: `npm --prefix packages/sdk run build`
- Testes do SDK: `npx vitest run packages/sdk`
# Publishing

The SDK is a public npm package. Configure npm Trusted Publishing for this
GitHub repository and the `.github/workflows/npm-packages.yml` workflow before
the first release. No long-lived npm token is used by CI.

After merging and verifying the release commit, publish with a version tag such
as `sdk-v1.0.0`. The tag version must match this package's `package.json`.
The workflow builds the package, checks its tarball and publishes it with npm
provenance. Releases are immutable; increment the version for every release.

