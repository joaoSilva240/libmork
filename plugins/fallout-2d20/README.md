# Libmork Fallout 2d20 plugin

Standalone pilot plugin for the Libmork host, published at [joaoSilva240/libmork-system-fallout-2d20](https://github.com/joaoSilva240/libmork-system-fallout-2d20).

## Contents

- Manifest with Vault-Tec shield and Pip-Boy character themes, the Overseer font, compendium collections, and a user supplied Core Rulebook PDF slot.
- Fallout 2d20 rules, derived values, validators, origins, conditions, perk requirements, item catalog mapping, and Foundry pack import helpers migrated from Core.
- Initial character creation and sheet components, AP shield panel, combat-dice/session-log/skill-tree/catalog slots, and local Fallout art assets.

This is an extraction checkpoint. Some legacy controls still need their full behavior ported and verified before this plugin replaces the bundled Fallout fallback. The host currently retains those fallback modules.

## Development

Run `npx tsc -p plugins/fallout-2d20/tsconfig.json --noEmit` and `npx vitest run plugins/fallout-2d20/src/__tests__ src/lib/migrations/__tests__` from the host repository. The host supports plugin installation and local reload. `@libmork/sdk` and `@libmork/plugin-kit` are not published to npm yet, so standalone install/release CI remains blocked.

## Data and licensing

Commercial PDFs are user supplied and are not bundled. Image and font assets include upstream attribution notices. Compendium seed entries use stable `sourceKey` values. The PostgreSQL-to-MongoDB migration helper currently lives in the host repository and has not been run against production data.
