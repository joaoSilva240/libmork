# Arquitetura de Plugins de Sistemas, Persistência Poliglota (PostgreSQL + MongoDB) e Loja de Sistemas

> **Objetivo:** Transformar o repositório `libmork` no núcleo hospedeiro (host) da plataforma, desacoplando cada sistema de RPG em um repositório/plugin independente instalável em runtime — composto por **ficha de personagem**, **tema do escudo/ficha**, **componentes próprios**, **regras do sistema**, **compêndios da biblioteca** e **PDFs do sistema** — apoiado por persistência poliglota (PostgreSQL + MongoDB), nova aba **Sistemas (Loja)** e limpeza progressiva do código legado no núcleo.

---

## 1. Visão Geral e Diagnóstico do Acoplamento Atual

Hoje o `libmork` já suporta quatro sistemas (`libmork`, `pf2e`, `fallout_2d20`, `missing_zero`), porém todos coexistem acoplados dentro do repositório principal em seis camadas distintas:

1. **Enums fechados e ramificações de UI/domínio**:
   - `src/lib/utils/constants.ts` declara `RULES_ENGINES` como tupla estática (`"d20_mod" | "dual_d20_sum" | "missing_zero" | "fallout_2d20" | "pf2e"`).
   - `src/lib/systems/rules-engine.ts` resolve rótulos, substantivos e fluxos de criação por `switch/if` sobre `CreationSystem`.
   - Telas do Jogador e do Mestre importam diretamente componentes específicos e fazem ramificações manuais:
     - `src/app/player/characters/new/page.tsx`
     - `src/components/player/PlayerDashboard.tsx`
     - `src/components/campaigns/CampaignForm.tsx`
     - `src/components/campaigns/CampaignDetail.tsx`
     - `src/components/campaigns/MasterRoster.tsx`
     - `src/components/campaigns/shield/MasterMediaPanel.tsx`
     - `src/components/campaigns/SessionLog.tsx`
     - `src/components/campaigns/ActorOverlay.tsx`
     - `src/components/content/ContentManager.tsx`
2. **Contrato de regras acoplado ao modelo d20**:
   - `src/lib/engine/types.ts` (`GameSystem`) exige métodos próprios do d20 Libmork (`calculatePhoenixRebirth`, `getTrainedSkillSlots`, `resolveTest("d20_mod" | "dual_d20_sum")`).
   - Como consequência, apenas `libmork` e `pf2e` participam de `src/lib/engine/registry.ts`, enquanto `fallout` e `missing` mantêm serviços e rotas paralelas em `src/lib/systems/*` e `src/app/api/systems/*`.
3. **Persistência fragmentada no PostgreSQL (`src/lib/db/schema.ts`)**:
   - `pf2e` adicionou colunas `jsonb` (`characters.pf2e`, `npcs.pf2e_stats`).
   - `missing_zero` criou 3 tabelas dedicadas (`missing_campaign_states`, `missing_habitants`, `missing_action_ledger`).
   - `fallout_2d20` criou 2 tabelas dedicadas (`fallout_campaign_states`, `fallout_characters`).
   - Cada novo sistema exige novas tabelas/colunas e migrations no core.
4. **Temas e tipografias estáticos**:
   - `src/lib/theme.ts` fecha `ThemeName` como union literal e armazena todas as paletas em código TypeScript.
   - `src/context/ThemeContext.tsx` só aceita override de tema de campanha se o nome existir em `themes`.
   - `src/app/globals.css` e `src/styles/grimdark.css` definem seletores estáticos (ex.: `[data-theme="vault-tec"]`), e `src/app/layout.tsx` pré-carrega fontes globais específicas de sistemas.
   - Preferências de usuário ficam restritas ao `localStorage` do navegador (`libmork:theme-config`).
5. **WebSockets específicos no servidor Node**:
   - `server.js` registra manualmente eventos específicos de sistema (`fallout:ap-update`, `fallout:roll-dice`, `fallout:radiation-update`).
6. **Restrição operacional de empacotamento (`next.config.ts` + `Dockerfile`)**:
   - O projeto gera build Next.js com `output: "standalone"` empacotada no `Dockerfile` para execução via Docker/ZimaOS e cliente desktop Electron.
   - Não é viável exigir `npm install` de pacotes `.tsx` e rebuild do Next.js a cada instalação de sistema pelo usuário em produção. Por isso, plugins precisam ser empacotados como **Runtime Bundles (`.lmpkg` ESM + CSS escopado)**.

---

## 2. Estudo Técnico — Persistência Poliglota (PostgreSQL vs. MongoDB)

### 2.1. Por que Persistência Poliglota e não "tudo MongoDB" ou "tudo PostgreSQL"

A decisão arquitetural recomendada é adotar **persistência poliglota** — mantendo o **PostgreSQL** como núcleo relacional de identidade, acesso e vínculos de campanha, e introduzindo o **MongoDB** para documentos polimórficos, mutáveis e orientados a plugins.

**Onde o MongoDB entrega ganhos concretos sobre tabelas SQL e `jsonb` do PostgreSQL:**

1. **Zero DDL/Migrations para plugins externos em runtime**: um plugin instalado pela Loja cria ou atualiza schemas de ficha, coleções de compêndio e temas sem executar `ALTER TABLE` nem alterar `src/lib/db/schema.ts`.
2. **Mutações granulares em documentos profundos**: fichas de RPG sofrem edições parciais frequentes (ex.: gastar munição de uma arma modificada em Fallout, marcar ou apagar uma linha de memória em MISSING, alterar um rank TEML em PF2e). No PostgreSQL, atualizar uma chave em `jsonb` reescreve toda a linha (MVCC + possível registro TOAST). No MongoDB, operadores atômicos (`$set`, `$inc`, `$push`, `arrayFilters`) atualizam campos internos com precisão.
3. **Compêndios heterogêneos e busca facetada**: itens de PF2e (traços, Bulk, nível, raridade), armas de Fallout (mods, dano CD, taxa de fogo, munição), ameaças de MISSING e magias do Libmork têm formatos incompatíveis entre si. Uma única coleção indexada por `(systemId, collectionType)` evita dezenas de colunas esparsas (`ruleSystem`, `sourceData`, `qualityDescription`) e suporta filtros dinâmicos por plugin.
4. **Temas JSON dinâmicos e sincronização de preferências**: temas passam a ser documentos JSON completos (paleta WCAG AAA, tipografia, tokens de UI, escopo de escudo/ficha) versionáveis e editáveis sem redeploy; preferências de usuário deixam de depender só de `localStorage` e passam a sincronizar entre desktop, mobile e Electron.
5. **Streams heterogêneos de eventos/logs de sessão**: `campaign_logs` e `missing_action_ledger` registram payloads ricos que variam por sistema (graus de sucesso PF2e, faces de Combat Dice Fallout, epifanias MISSING).

**Onde o PostgreSQL continua superior e deve permanecer:**

1. **Autenticação, sessões e autorização (ACID e integridade referencial)**: usuários, senhas/OAuth, cookies de sessão, Web Push, participação em campanhas e aprovações.
2. **Operações transacionais concorrentes**: agendamento de sessões (`reminder_claimed_at`), candidaturas únicas, enquetes/votos compostos, transferências/compras em estabelecimentos.
3. **Relacionamentos altamente normalizados agnósticos de sistema**: chat de campanha/DMs, mundos, pinos geográficos, encontros, duelos, convites, tags NFC, assets e faixas de áudio.
4. **Catálogo transacional de plugins instalados e vinculação de PDFs**: registro de versão ativa, checksum SHA-256 e vínculo entre `plugin_document_bindings` e `library_documents`.

---

### 2.2. Matriz Completa de Classificação das Entidades

#### A. Dados que migram para o MongoDB

| Coleção MongoDB                               | Substitui hoje (PG / código / browser)                                                                                                                                                                                                                | Estrutura de Documento e Benefício                                                                                                                                                                              | Índices Recomendados                                                                                                                       |
| :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `themes`                                      | `src/lib/theme.ts` (hardcoded), `[data-theme]` em `src/app/globals.css`                                                                                                                                                                               | JSON com `themeId`, `systemId`, `target` (`"shield" \| "sheet" \| "both"`), `mode`, `colors` (WCAG AAA), `fonts`, `ui`, `scopeClass`, `origin` (`"core" \| "plugin" \| "user"`), `ownerId`                      | `{ themeId: 1 }` (unique), `{ systemId: 1, target: 1 }`, `{ ownerId: 1 }`                                                                  |
| `user_preferences`                            | `localStorage` (`libmork:theme-config`, `libmork:shield-tab:*`, layout de colunas)                                                                                                                                                                    | Preferências sincronizadas por usuário: tema selecionado, fontes, UI details, configuração do escudo por campanha                                                                                               | `{ userId: 1 }` (unique)                                                                                                                   |
| `character_sheets`                            | `characters` (dados específicos, `attributes`, `pf2e`, `coins`), `character_skills`, `character_spells`, `character_items`, `character_conditions`, `fallout_characters`, `missing_habitants`                                                         | Envelope polimórfico: `{ _id (UUID), systemId, schemaVersion, ownerId, campaignId, summary, data, createdAt, updatedAt }`                                                                                       | `{ ownerId: 1, systemId: 1 }`, `{ campaignId: 1, systemId: 1 }`, `{ systemId: 1, "summary.name": "text" }`                                 |
| `compendium_entries`                          | `skills`, `spells`, `items`, `conditions`, `attacks`, `rpg_classes`, `class_level_benefits`, `rpg_races`, `ability_templates`, `class_skill_trees`, `skill_tree_nodes`, `skill_tree_edges`, templates de `npcs` e catálogos TS em `src/lib/content/*` | Catálogo unificado por sistema: `{ _id (UUID), systemId, collectionType, origin ("plugin_seed" \| "master_global" \| "campaign_local"), campaignId, slug, name, tags, imageUrl, data, translation, updatedAt }` | `{ systemId: 1, collectionType: 1, campaignId: 1 }`, `{ systemId: 1, origin: 1, slug: 1 }` (unique parcial), índice text em `(name, tags)` |
| `campaign_system_states`                      | `fallout_campaign_states`, `missing_campaign_states`                                                                                                                                                                                                  | Estado compartilhado livre por campanha e sistema (AP Pool, Overseer AP, quadro investigativo, trilhas/clocks)                                                                                                  | `{ campaignId: 1, systemId: 1 }` (unique)                                                                                                  |
| `session_logs`                                | `campaign_logs`, `missing_action_ledger`                                                                                                                                                                                                              | Eventos de sessão heterogêneos por sistema com `payload` flexível para renderização via slot do plugin                                                                                                          | `{ campaignId: 1, createdAt: -1 }`, `{ campaignId: 1, systemId: 1, action: 1 }`                                                            |
| `plugin_manifests`                            | — _(novo)_                                                                                                                                                                                                                                            | Cache estruturado do `manifest.json` instalado (JSON Schemas, definições de coleções, bookmarks de PDF e metadados da Loja)                                                                                     | `{ pluginId: 1, version: 1 }` (unique)                                                                                                     |
| `community_post_snapshots` _(fase posterior)_ | `community_posts.payload`                                                                                                                                                                                                                             | Descarrega snapshots JSON pesados de fichas/itens/campanhas mantendo o feed social enxuto no PG                                                                                                                 | `{ postId: 1 }` (unique), `{ systemId: 1, contentType: 1 }`                                                                                |

#### B. Dados que permanecem no PostgreSQL (Core Relacional)

| Grupo                               | Tabelas em `src/lib/db/schema.ts`                                                                                                                                                                     | Motivo / Ajustes Necessários                                                                                                                                                                                                                                                                                                                      |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Autenticação & Notificações**     | `users`, `sessions`, `oauth_accounts`, `push_subscriptions`, `player_notifications`                                                                                                                   | Segurança, tokens únicos, cascata de exclusão de usuário e push notifications.                                                                                                                                                                                                                                                                    |
| **Campanhas & Controle de Acesso**  | `campaigns`, `campaign_invites`, `character_campaigns`, `public_share_links`, `nfc_tags`, _(novo)_ `character_registry`                                                                               | Ampliar `campaigns.rules_engine` de `varchar(20)` para `varchar(64)` e `campaigns.theme` para `varchar(120)`. Criar `character_registry (id, owner_id, system_id, created_at)` no PG ou ajustar `character_campaigns`/`public_share_links`/`nfc_tags` para referenciar o UUID compartilhado da ficha no MongoDB com checagem de ownership em SQL. |
| **Mundos, Cenas & Mídia Agnóstica** | `worlds`, `map_pins`, `establishments`, `establishment_inventory`, `campaign_assets`, `campaign_audio_tracks`, `encounters`, `encounter_participants`, `duels`, `duel_participants`                   | Relacionamentos geográficos/temporais agnósticos; `establishment_inventory` passa a referenciar `compendiumEntryId` (UUID do MongoDB) em vez de `contentId` acoplado às 5 tabelas antigas.                                                                                                                                                        |
| **Chat, Enquetes & Sessões**        | `campaign_chat_groups`, `campaign_chat_members`, `campaign_chat_messages`, `campaign_chat_polls`, `campaign_chat_poll_options`, `campaign_chat_poll_votes`, `campaign_sessions`, `session_candidates` | Unicidade composta de votos, permissões `can_read/can_write/can_share` e claim atômico de lembretes.                                                                                                                                                                                                                                              |
| **Comunidade (Grafo Social)**       | `community_posts`, `community_likes`, `community_comments`, `community_clones`, `community_post_votes`                                                                                                | Chaves compostas de like/voto e contagem transacional de clones.                                                                                                                                                                                                                                                                                  |
| **Plugins & Biblioteca de PDFs**    | _(novo)_ `installed_plugins`, `library_documents`, _(novo)_ `plugin_document_bindings`                                                                                                                | Registro de plugins instalados (`id`, `version`, `enabled`, `source_type`, `source_url`, `checksum_sha256`), `system_id` e `plugin_doc_key` em `library_documents`, e vínculo de slots comerciais em `plugin_document_bindings`.                                                                                                                  |

---

### 2.3. Diretrizes de Engenharia da Persistência Poliglota

1. **Driver oficial `mongodb` + validação `zod` (sem Mongoose)**:
   - Evita camada pesada de ODM e reaproveita os validadores Zod já usados no projeto (`src/lib/validators/*`).
   - Singleton com cache em `globalThis` (espelhando o padrão de `src/lib/db/index.ts`) em `src/lib/db/mongo.ts`.
2. **Repository Pattern em `src/lib/persistence/`**:
   - Toda leitura/escrita no MongoDB fica encapsulada em repositórios tipados (`ThemeRepo`, `UserPreferencesRepo`, `CharacterSheetRepo`, `CompendiumRepo`, `CampaignSystemStateRepo`, `SessionLogRepo`, `PluginManifestRepo`).
   - Nenhuma API Route acessa `collection.find()` diretamente; facilita testes unitários com mocks e validação de permissões.
3. **Consistência Cross-Database sem 2PC distribuído**:
   - **Chave única compartilhada**: UUID v4 gerado pela aplicação (`generateUUID()`) serve como `_id` no MongoDB e chave de referência no PostgreSQL.
   - **Fonte de verdade de autorização no PostgreSQL**: antes de gravar em `character_sheets` ou `campaign_system_states`, o serviço valida sessão, papel do mestre ou vínculo aprovado na campanha no PG.
   - **Exclusões coordenadas**: ao deletar campanha ou usuário, um serviço de domínio remove primeiro os registros no PG e dispara limpeza assíncrona/idempotente das coleções correspondentes no MongoDB (com suporte a tarefa de reconciliação para eventuais órfãos).
4. **Impacto Operacional (Docker / ZimaOS / CasaOS)**:
   - Adicionar serviço `mongodb` (`mongo:7`, `--wiredTigerCacheSizeGB 0.25`) com volume `libmork-mongo-data` em `docker-compose.yml` e `docker-compose.local.yml`.
   - Adicionar `MONGODB_URI` no `.env.example` e verificação de saúde em `GET /api/health`.
   - Atualizar guia de deploy (`docs/deploy-zimaos.md`) incluindo `mongodump` junto ao backup de `pg_dump` e `/app/plugins`.

---

## 3. Arquitetura de Plugins & Topologia Multi-Repositório

### 3.1. Modelo Híbrido: Built-in + Runtime Bundles (`.lmpkg`)

| Aspecto                           | Decisão                                                                                                                                                                                                                                                                             |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Empacotamento**                 | Cada plugin compila via CLI `@libmork/plugin-kit` para um pacote `.lmpkg` (arquivo `.zip`) contendo `manifest.json`, `client.mjs` (ESM), `rules.mjs` (ESM puro sem DOM), `styles.css` (CSS/Tailwind pré-compilado e escopado), `compendiums/*.json`, `assets/` e `docs/` opcionais. |
| **Carregamento em runtime**       | O servidor extrai o pacote em `${PLUGINS_DIR}/${id}/${version}/` e serve via rotas versionadas. O browser importa `client.mjs` dinamicamente e injeta `styles.css` sem precisar rebuildar a imagem Docker `.next/standalone`.                                                       |
| **Instância única de React**      | O Core expõe `window.__LIBMORK_HOST__` (React 19, ReactDOM, JSX runtime, Lucide e SDK Bridge). O `@libmork/plugin-kit` externaliza essas dependências para evitar _Invalid Hook Call_.                                                                                              |
| **Dogfooding do sistema próprio** | O sistema **Libmork** permanece embutido como plugin _built-in_ utilizando o mesmo contrato `@libmork/sdk` (e garantindo que o SDK cubra todas as necessidades reais da plataforma).                                                                                                |

### 3.2. Topologia Multi-Repositório

```text
GitHub (joaoSilva240 / Org)
├── libmork                         # Core Host (Next.js + Socket.IO + PG + MongoDB + Plugin Runtime)
│   └── packages/
│       ├── sdk/                    # @libmork/sdk (contratos TS, Zod, tipos de slots e Host Bridge)
│       └── plugin-kit/             # @libmork/plugin-kit (CLI: build, dev, validate, pack)
├── libmork-plugin-template         # Template oficial ("Use this template") com CI de release .lmpkg
├── libmork-system-fallout-2d20     # 1º plugin extraído (piloto completo dos 5 pilares)
├── libmork-system-missing-zero     # 2º plugin extraído (valida sistemas não-d20 / investigativos)
├── libmork-system-pf2e             # 3º plugin extraído (valida D20CombatAdapter / 3 ações)
└── libmork-plugin-registry         # Catálogo público oficial (registry.json) consumido pela Loja
```

### 3.3. Os 5 Pilares de um Plugin

#### Pilar 1: Ficha do Personagem

- O plugin registra componentes para:
  - `CharacterCreator` (`/player/characters/new?system=<id>`)
  - `CharacterCard` (Dashboard do jogador e listas)
  - `CharacterSheet` (Ficha interativa completa)
  - `PublicSheet` (opcional; fallback para `CharacterSheet` com `readOnly={true}`)
  - `ActorOverlay` (inspeção/edição rápida no Escudo do Mestre)
- **Projeção `summary`**: função pura `projectSummary(data)` que devolve `{ name, subtitle, avatarUrl, bannerUrl, level, resources[], conditions[], status }` para o Core renderizar Roster, Carrossel, Convites e Dashboard sem conhecer o schema interno da ficha.

#### Pilar 2: Tema do Escudo e da Ficha

- Temas definidos como documentos JSON no MongoDB (coleção `themes`) com IDs `plugin:<systemId>:<themeId>`.
- Campo `target: "shield" | "sheet" | "both"` permite que o **Escudo do Mestre** use um tema (ex.: `vault-tec`) e a **Ficha do Jogador** use um tema próprio (ex.: `pipboy-green` ou papel pautado do MISSING) sem conflito.
- Validação automática WCAG AAA (`evaluateThemeContrast`), registro dinâmico de fontes `@font-face` e CSS escopado sob `[data-plugin-id="<id>"]` / `[data-plugin-theme="<id>:<themeId>"]`.

#### Pilar 3: Componentes Próprios e Slots do Escudo

- Slots oficiais disponíveis no Core:
  - `shield.panels[]`: abas injetadas no `MasterMediaPanel` / `ShieldTabContainer` (ex.: `MasterFalloutPanel`, painel de investigação).
  - `shield.mainView` (opcional): área central alternativa ao canvas/mapa padrão.
  - `shield.sessionLogItem` / `SessionLogRenderer`: renderização de eventos customizados no `SessionLog`.
  - `components.diceRoller`: modal de dados customizados (2d20 + CD, 2d6, etc.), podendo acionar o `Dice3DLayer` do core.
  - `components.skillTree` / `components.catalogPicker`: árvores de perks e seletores próprios.
- Todos os slots montam dentro de `<PluginErrorBoundary>` e consomem `useLibmorkHost()` (`api`, `realtime`, `dice3d`, `pdf`, `theme`, `toast`, `ui`).

#### Pilar 4: Regras do Sistema

- Contrato modular baseado em capacidades (substituindo `GameSystem` acoplado ao d20):
  - **Obrigatório**: `characterSchema`, `computeDerived(data, ctx)`, `roll(input)`, `resolveAction(action, payload)`, `projectSummary(data)`.
  - **Opcional (`D20CombatAdapter`)**: implementado apenas por sistemas que compartilham o motor de combate tático de 3 ações do Libmork (`libmork`, `pf2e`).
- **Segurança de execução**:
  - **Nível 1 (padrão)**: `rules.mjs` executa no cliente para cálculo/UX imediata, e o servidor valida payloads contra o JSON Schema do manifesto + ownership/membership no PG antes de persistir no MongoDB (nenhum código JS de terceiros roda no processo principal com acesso a `DATABASE_URL`/`AUTH_SECRET`).
  - **Nível 2 (opcional / futuro)**: ações críticas server-authoritative rodam em `node:worker_threads` isolado, sem env vars, com timeout rígido e opt-in explícito de administrador.

#### Pilar 5: PDFs do Sistema e Acesso Contextual

- Dois modos complementares respeitando direitos autorais:
  1. **`source.type = "bundled"` ou `"external"`**: livros abertos (SRD, ORC, Creative Commons, homebrew) empacotados em `docs/*.pdf` no `.lmpkg` e servidos por `GET /api/plugins/[id]/documents/[docKey]/file` com streaming HTTP Range 206, autenticação e bloqueio estrito de path traversal.
  2. **`source.type = "user-slot"`**: o plugin apenas declara os livros comerciais esperados (ex.: `core-rulebook`) e seus **bookmarks de páginas/tópicos**; o Mestre vincula seu próprio PDF via Upload S3/Local, SMB (`LIBRARY_SMB_PATH`), Kavita OPDS ou Google Drive na tabela `plugin_document_bindings`.
- Deep-link contextual: `host.pdf.openDocument(docKey, { page, bookmark })` abre o `PdfViewerModal` diretamente na página configurada (`#page=N`) a partir de qualquer perk, condição ou painel do escudo.

---

## 4. Nova Aba "Sistemas" (Loja de Plugins)

Nova rota `/master/systems` adicionada ao menu lateral do Mestre (`src/components/master/MasterSidebar.tsx`), estruturada em 3 sub-abas:

1. **Explorar (Loja)**:
   - Consome `PLUGIN_REGISTRY_URL` (`registry.json`, cacheado em Redis/MongoDB).
   - Busca, filtros por categoria/gênero, badges de compatibilidade (`sdkVersion`), preview de screenshots/tema/ficha e modal de detalhes (permissões solicitadas, coleções de biblioteca incluídas, slots de PDF, changelog).
   - Botão **Instalar** / **Atualizar** com progresso e feedback claro.
2. **Instalados**:
   - Lista plugins instalados + built-in (`libmork`), com switches para ativar/desativar, verificar atualizações, configurar **slots de PDF** (`user-slot`), atalho direto para os compêndios do sistema na Biblioteca e contador de campanhas/fichas que dependem daquele sistema.
   - **Desinstalação segura**: desativar ou remover arquivos do plugin **nunca apaga fichas nem campanhas** no MongoDB/PG; campanhas vinculadas a um plugin ausente exibem banner orientando reinstalação ou exportação JSON.
3. **Manual & Dev Local**:
   - Instalação por URL de Release GitHub / `manifest.json`.
   - Upload de pacote `.lmpkg` / `.zip` (ideal para LAN, ZimaOS offline ou sistemas homebrew privados).
   - Listagem e recarga rápida de pastas em `LIBMORK_LOCAL_PLUGINS_DIR` para desenvolvimento em tempo real com `libmork-plugin dev`.

**Pipeline backend de instalação (`POST /api/plugins/install`)**:

1. Verifica autenticação e permissão (Mestre/Admin + flag `ALLOW_PLUGIN_INSTALL`).
2. Valida tamanho, MIME, proteção anti-_Zip Slip_ e verifica `checksumSha256` quando informado.
3. Valida `manifest.json` com Zod e compatibilidade SemVer com o `sdkVersion` do Core.
4. Extrai atomicamente para `${PLUGINS_DIR}/${id}/${version}/` (persistido em volume Docker `/app/plugins`, com espelhamento S3 opcional).
5. Grava metadados no PostgreSQL (`installed_plugins`), registra manifesto/temas/seeds oficiais no MongoDB (`plugin_manifests`, `themes`, `compendium_entries`) e cria placeholders em `plugin_document_bindings`.

---

## 5. Separação dos Itens da Biblioteca para Plugins

Hoje `src/components/content/ContentManager.tsx` mistura em uma única tela fixa (`CONTENT_TYPE_ORDER`) entidades agnósticas e conteúdos amarrados a sistemas específicos (`items`, `spells`, `skills`, `conditions`, `attacks`, `classes`, `races`, `npcs`, `sf2e-items`, importadores `import-dnd` e `import-pf2e`).

Com a modularização:

1. **Biblioteca Core (Agnóstica de Sistema)**:
   - Mantém apenas **Mundos / Mapas / Estabelecimentos** (`LibraryWorlds`) e **Acervo de Documentos / PDFs** (`LibraryDocuments`, agora com filtro dinâmico por `systemId`).
2. **Compêndios de Plugins (MongoDB `compendium_entries`)**:
   - Cada plugin declara no `manifest.json` a propriedade `compendiums[]` (ex.: PF2e declara `ancestries`, `backgrounds`, `classes`, `spells`, `items`, `bestiary`; Fallout declara `origins`, `weapons`, `armor`, `consumables`, `perks`, `conditions`; MISSING declara `equipments`, `threats`).
   - A UI da Biblioteca exibe abas dinâmicas agrupadas por sistema instalado, gerando formulários a partir do JSON Schema da coleção ou montando um editor/importador customizado fornecido pelo próprio plugin.
3. **Três Escopos Claros de Conteúdo (`origin`)**:
   - `plugin_seed`: catálogo oficial empacotado com o plugin (atualizado quando o plugin sobe de versão; pode ser clonado/customizado pelo Mestre).
   - `master_global`: criações homebrew globais do Mestre associadas a um `systemId`.
   - `campaign_local`: cópias ou criações exclusivas de uma campanha específica (`campaignId`).
4. **Integração com Estabelecimentos e Loot**:
   - `establishment_inventory` passa a consumir itens de `compendium_entries` filtrados pelo `systemId` da campanha, preservando lojas e preços configurados pelo Mestre.

---

## 6. Mapa Consolidado de Issues e Ordem de Execução

Todas as etapas deste planejamento estão consolidadas no GitHub (`joaoSilva240/libmork`) a partir do Epic [#117](https://github.com/joaoSilva240/libmork/issues/117):

| Ordem | Tipo       | Issue                                                      | Título Resumido                                                                                      | Dependências                           |
| :---: | :--------- | :--------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :------------------------------------- |
|   0   | Epic       | [#117](https://github.com/joaoSilva240/libmork/issues/117) | Arquitetura modular de plugins, persistência poliglota (MongoDB), loja de sistemas e limpeza do core | —                                      |
|   1   | Fundação   | [#118](https://github.com/joaoSilva240/libmork/issues/118) | Persistência poliglota com MongoDB e novas tabelas/colunas base no PostgreSQL                        | —                                      |
|   2   | Fundação   | [#119](https://github.com/joaoSilva240/libmork/issues/119) | Pacote `@libmork/sdk` (contratos de ficha, tema, slots, regras, compêndio e PDFs)                    | —                                      |
|   3   | Temas      | [#120](https://github.com/joaoSilva240/libmork/issues/120) | Migração de temas para JSON no MongoDB (escudo e ficha) e CSS/fontes dinâmicos                       | `#118`, `#119`                         |
|   4   | Runtime    | [#121](https://github.com/joaoSilva240/libmork/issues/121) | Runtime Loader ESM, Host Bridge, APIs genéricas e canal Socket.IO namespaced                         | `#118`, `#119`                         |
|   5   | Biblioteca | [#122](https://github.com/joaoSilva240/libmork/issues/122) | PDFs de plugins (`bundled` e `user-slot` para copyright) + deep-link por página                      | `#118`, `#119`, `#121`                 |
|   6   | Loja       | [#123](https://github.com/joaoSilva240/libmork/issues/123) | Nova aba "Sistemas" (Loja de Plugins, instalação, atualização e modo dev)                            | `#118`, `#119`, `#120`, `#121`, `#122` |
|   7   | Biblioteca | [#124](https://github.com/joaoSilva240/libmork/issues/124) | Separação dos itens e compêndios da Biblioteca para plugins no MongoDB                               | `#118`, `#119`, `#123`                 |
|   8   | Tooling    | [#125](https://github.com/joaoSilva240/libmork/issues/125) | CLI `@libmork/plugin-kit` e repositório template `libmork-plugin-template`                           | `#119`, `#121`                         |
|   9   | Core UI    | [#126](https://github.com/joaoSilva240/libmork/issues/126) | Refatoração de telas/APIs do Core para Slots dinâmicos + Libmork built-in                            | `#120`, `#121`, `#123`, `#124`         |
|  10   | Extração   | [#127](https://github.com/joaoSilva240/libmork/issues/127) | Extração piloto: Fallout 2d20 (`libmork-system-fallout-2d20`) + migração                             | `#123`, `#124`, `#125`, `#126`         |
|  11   | Extração   | [#128](https://github.com/joaoSilva240/libmork/issues/128) | Extração: MISSING — Edição ZERO (`libmork-system-missing-zero`) + migração                           | `#123`, `#124`, `#125`, `#126`         |
|  12   | Extração   | [#129](https://github.com/joaoSilva240/libmork/issues/129) | Extração: Pathfinder 2e (`libmork-system-pf2e`) + migração                                           | `#123`, `#124`, `#125`, `#126`         |
|  13   | Limpeza    | [#130](https://github.com/joaoSilva240/libmork/issues/130) | Limpeza final do projeto raiz e catálogo oficial (`libmork-plugin-registry`)                         | `#127`, `#128`, `#129`                 |

```mermaid
flowchart TD
    S1["#118 Persistência Poliglota (MongoDB + PG)"]
    S2["#119 SDK (@libmork/sdk)"]
    S3["#120 Temas JSON (Escudo & Ficha)"]
    S4["#121 Runtime Loader + Host Bridge + Socket"]
    S5["#122 PDFs de Plugins (Bundled & User-Slots)"]
    S6["#123 Aba Sistemas (Loja de Plugins)"]
    S7["#124 Compêndios da Biblioteca em Plugins"]
    S8["#125 Plugin Kit CLI & Repo Template"]
    S9["#126 Refatoração Core p/ Slots + Libmork Built-in"]
    S10["#127 Extração Fallout 2d20"]
    S11["#128 Extração MISSING ZERO"]
    S12["#129 Extração Pathfinder 2e"]
    S13["#130 Limpeza do Core & Registry Oficial"]

    S1 --> S3
    S2 --> S3
    S1 --> S4
    S2 --> S4
    S4 --> S5
    S3 --> S6
    S4 --> S6
    S5 --> S6
    S6 --> S7
    S2 --> S8
    S4 --> S8
    S3 --> S9
    S4 --> S9
    S6 --> S9
    S7 --> S9
    S8 --> S10
    S9 --> S10
    S8 --> S11
    S9 --> S11
    S8 --> S12
    S9 --> S12
    S10 --> S13
    S11 --> S13
    S12 --> S13
```
