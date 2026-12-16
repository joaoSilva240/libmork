# Libmork Fallout 2d20

Standalone pilot system plugin for Libmork, authored against `@libmork/sdk` and built with `@libmork/plugin-kit`.

## Contents

- Plugin manifest with separate Vault-Tec shield and Pip-Boy character themes, Overseer font, compendium collections, and Core Rulebook user PDF slot.
- Fallout 2d20 rules, derived values, validators, origins, conditions, perk requirements, item catalog mapping, and Foundry pack import helpers migrated from Core.
- Character creator/sheet, AP shield panel, combat-dice/session-log/skill-tree/catalog slots, and local Fallout art assets. These slots are the first extraction adapters; several legacy controls still need their full Core behavior ported before this plugin replaces the bundled fallback.
- `scripts/migrate-fallout-plugin.ts` copies legacy PostgreSQL Fallout rows to MongoDB plugin collections. It uses stable `_id`s and `$setOnInsert`, so re-running is safe. It leaves PostgreSQL records untouched.

The app's legacy Fallout modules remain in Core until the normal plugin installation path has been integrated and verified. Existing campaigns therefore retain their fallback during this extraction.

## Development

From this monorepo, run `npx tsc -p plugins/fallout-2d20/tsconfig.json --noEmit`, `npx vitest run plugins/fallout-2d20/src/__tests__ src/lib/migrations/__tests__`, and use the plugin-kit build/validate/pack commands with this directory as the project root. The `@libmork/sdk` and `@libmork/plugin-kit` packages are not published to npm yet (npm currently returns 404), so standalone install/release CI and a lockfile remain blocked until those package versions are released.

## Data and licensing

Commercial PDFs are user supplied and are not bundled. Existing local image/font assets are copied with their upstream attribution notices. Compendium seed entries use stable `sourceKey`s so imported catalog rows can retain their identity.
