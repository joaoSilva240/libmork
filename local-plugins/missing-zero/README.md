# MISSING — Edição ZERO

Plugin Libmork isolado, implementado com `@libmork/sdk` e empacotado por `@libmork/plugin-kit`.

O bundle declara ficha/criação/cartão, painéis A Voz, Teia de Investigação e Livro-razão, renderização de sessão, modal 2d6, editor de compêndio, tema escopado, compêndios e slot do manual. Os arquivos do Core continuam como fallback até a instalação pelo runtime #123 estar integrada.

## Desenvolvimento

Instale `@libmork/sdk`, `@libmork/plugin-kit`, React, Zod e dependências de desenvolvimento e execute `npm run typecheck`, `npm test`, `npm run validate` e `npm run build`.

## Migração de dados

`npm run migrate` exige `DATABASE_URL`, `MONGODB_URI` e `MONGODB_DATABASE`. Ela migra `missing_habitants`, `missing_campaign_states` e `missing_action_ledger` para `character_sheets`, `campaign_system_states` e `session_logs`. Os IDs legados são mantidos e a migração usa `$setOnInsert`/upsert por identificador para poder ser repetida sem sobrescrever edições posteriores feitas no MongoDB. Faça backup dos dois bancos antes da primeira execução.

## Integração pendente

A limpeza dos módulos e rotas em `src/` foi deliberadamente adiada porque #123 ainda está em andamento; a instalação normal do plugin e o caminho de fallback precisam coexistir até essa integração ser concluída. O plugin ainda deve ser validado no runtime host antes de remover as rotas dedicadas.

## Repositório remoto

O repositório remoto ainda não foi criado nem publicado. Embora a conta GitHub autenticada tenha escopo `repo`, o repositório de template `joaoSilva240/libmork-plugin-template` não está disponível (`gh repo view` retorna “Could not resolve to a Repository”; a API também retorna 404). A criação a partir do template remoto não é possível neste estado; este código permanece preparado no branch local `t3/extract-missing-zero-plugin` e nenhum push foi feito.
