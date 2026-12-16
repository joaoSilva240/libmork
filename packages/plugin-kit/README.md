# `@libmork/plugin-kit`

## Publicação

O pacote é público no npm e consome uma versão publicada de `@libmork/sdk`.
Configure o Trusted Publishing do npm para este repositório GitHub e o workflow
`.github/workflows/npm-packages.yml` antes do primeiro release. A CI usa OIDC,
sem token npm persistente.

Publique primeiro o SDK (tag `sdk-vX.Y.Z`) e aguarde o workflow concluir. Em
seguida, publique o plugin-kit com a tag `plugin-kit-vX.Y.Z`. A versão da tag
deve coincidir com `package.json`; publique nova versão em vez de tentar
substituir uma versão já existente.

Toolchain oficial (CLI + API programática) para compilar, desenvolver em modo watch, validar e empacotar plugins de sistemas do **Libmork** no formato `.lmpkg`.

## Instalação

```bash
npm install --save-dev @libmork/plugin-kit @libmork/sdk
```

## Comandos da CLI (`libmork-plugin`)

| Comando    | Descrição                                                                                                                                                                     |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build`    | Compila `client.mjs` (browser ESM com externalização de React/SDK), `rules.mjs` (isomórfico/node-safe), escopa `styles.css` e copia assets/compêndios/manifesto para `dist/`. |
| `dev`      | Executa `esbuild.context()` em watch mode e sincroniza automaticamente o build para `${LIBMORK_LOCAL_PLUGINS_DIR}/<id>/`.                                                     |
| `validate` | Valida `manifest.json` via `validatePluginManifest()` (`@libmork/sdk`), verifica arquivos referenciados e garante que `client.mjs` não embutiu React/ReactDOM.                |
| `pack`     | Executa `validate` e gera `<id>-<version>.lmpkg` (ZIP padrão com CRC-32), `<id>-<version>.lmpkg.sha256` e `release-manifest.json`.                                            |

### Exemplos de uso

```bash
# Compilar o plugin no diretório atual
npx libmork-plugin build

# Desenvolvimento local sincronizando com o servidor Libmork
LIBMORK_LOCAL_PLUGINS_DIR=../libmork/.local-plugins npx libmork-plugin dev

# Validar dist/
npx libmork-plugin validate

# Gerar pacote .lmpkg + .sha256 + release-manifest.json em release/
npx libmork-plugin pack --download-base-url https://github.com/org/plugin/releases/download/v1.0.0
```

## Externalização de Dependências do Host (`hostExternalsPlugin`)

Para evitar múltiplas instâncias de React 19 (_Invalid Hook Call_) nos bundles ESM carregados em runtime, o plugin `esbuild` reescreve automaticamente os seguintes módulos para ler de `window.__LIBMORK_HOST__.deps`:

- `react`
- `react-dom` e `react-dom/client`
- `react/jsx-runtime` e `react/jsx-dev-runtime`
- `lucide-react`
- `zod`
- `@libmork/sdk` (e subpaths `@libmork/sdk/*`)

## Escopo Automático de CSS (`scopePluginCss`)

O CSS do plugin é automaticamente processado e envolvido sob `[data-plugin-id="<id>"]`, mapeando `:root`/`html`/`body` para o container do plugin, preservando `@font-face` e `@keyframes`, escopando regras internas de `@media`/`@supports` e mantendo regras já escopadas sob `[data-plugin-id]` ou `[data-plugin-theme]`.

## Formato `.lmpkg`

Cada pacote `.lmpkg` é um arquivo ZIP padrão sem dependências externas, gerado em Node.js puro (`node:zlib` + CRC-32 + SHA-256) e verificado contra ataques _Zip-Slip_, contendo:

- `manifest.json`
- `client.mjs`
- `rules.mjs`
- `styles.css` (opcional)
- `assets/`, `compendiums/` e `docs/` (opcionais)

## Scripts de desenvolvimento no monorepo

- Typecheck: `npx tsc -p packages/plugin-kit/tsconfig.json --noEmit`
- Build: `npm --prefix packages/plugin-kit run build`
- Testes: `npx vitest run packages/plugin-kit`
- Lint: `npx eslint packages/plugin-kit/src`
