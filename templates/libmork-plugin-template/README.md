# `libmork-plugin-template`

Template oficial para autoria de plugins de sistemas de RPG do **Libmork** usando `@libmork/sdk` e `@libmork/plugin-kit`.

## Estrutura do Projeto

```text
├── .github/workflows/release.yml   # CI: test, build, validate, pack e GitHub Release (.lmpkg)
├── compendiums/items.json          # Seed oficial de itens importada para o MongoDB na instalação
├── src/
│   ├── index.ts                    # Registro do plugin via defineLibmorkPlugin()
│   ├── rules/index.ts              # Adaptador isomórfico/node-safe (RulesEngineAdapter + Zod)
│   ├── sheet/ExampleSheet.tsx      # Ficha interativa do personagem (character.sheet)
│   ├── sheet/ExampleCreator.tsx    # Criador de personagem (character.creator)
│   ├── shield/ExampleShieldPanel.tsx # Aba customizada no Escudo do Mestre (shield.panels)
│   └── theme/styles.css            # Estilos escopados automaticamente sob [data-plugin-id]
├── manifest.json                   # Metadados, permissões, temas, compêndios e slots de PDF
├── package.json
└── tsconfig.json
```

## Primeiros Passos

1. Clique em **Use this template** no GitHub (ou copie este diretório).
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Personalize `manifest.json` (`id`, `name`, `description`, `themes`, `compendiums`, `documents`) e os arquivos em `src/`.
4. Execute typecheck, testes e build:
   ```bash
   npm run typecheck
   npm test
   npm run build
   npm run validate
   ```

## Desenvolvimento Local com o Libmork

Para testar o plugin em tempo real no servidor local do Libmork sem gerar `.lmpkg` a cada alteração:

```bash
LIBMORK_LOCAL_PLUGINS_DIR=/caminho/para/libmork/.local-plugins npm run dev
```

Cada salvamento em `src/`, `manifest.json`, `src/theme/styles.css` ou `compendiums/` recompila o bundle e sincroniza automaticamente para `${LIBMORK_LOCAL_PLUGINS_DIR}/<id>/`.

## Empacotamento e Publicação (`.lmpkg`)

Para gerar o pacote distribuível manualmente:

```bash
npm run build
npm run pack
```

Os artefatos são gerados em `release/`:

- `<id>-<version>.lmpkg` (bundle ZIP padrão com `manifest.json`, `client.mjs`, `rules.mjs`, `styles.css` e seeds)
- `<id>-<version>.lmpkg.sha256` (checksum SHA-256)
- `release-manifest.json` (metadados prontos para publicação no `registry.json` oficial)

Ao criar uma tag `v*` (`git tag v1.0.0 && git push --tags`), o workflow `.github/workflows/release.yml` executa `test`, `build`, `validate`, `pack` e publica os artefatos automaticamente na Release do GitHub.

## Regras Importantes de Autoria

- **Sem React embutido**: `client.mjs` consome React 19, `lucide-react`, `zod` e `@libmork/sdk` do host (`window.__LIBMORK_HOST__.deps`). O comando `validate` bloqueia bundles que embutam React acidentalmente.
- **Regras isomórficas**: `src/rules/index.ts` não deve importar `react`, `window` ou `@libmork/sdk/host`, pois `rules.mjs` também pode ser executado em Node.js (`worker_threads`).
- **Direitos autorais em PDFs**: livros comerciais protegidos devem ser declarados com `source.type = "user-slot"` (sem distribuir o arquivo no repositório) para que o Mestre vincule seu próprio PDF localmente.
