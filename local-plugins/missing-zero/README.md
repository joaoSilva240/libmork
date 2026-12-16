# MISSING — Edição ZERO

Standalone Libmork plugin for MISSING, published at [joaoSilva240/libmork-system-missing-zero](https://github.com/joaoSilva240/libmork-system-missing-zero).

O pacote contém manifesto e slots, ficha/criação/cartão, painéis A Voz, Teia de Investigação e Livro-razão, renderização de sessão, modal 2d6, editor de compêndio, tema escopado, compêndios e slot de manual.

## Desenvolvimento

Instale `@libmork/sdk`, `@libmork/plugin-kit`, React, Zod e dependências de desenvolvimento; depois execute `npm run typecheck`, `npm test`, `npm run validate` e `npm run build`. O host já carrega plugins habilitados e oferece recarga local. O SDK e o plugin-kit ainda não estão publicados no npm, então a instalação standalone aguarda a publicação desses pacotes.

## Migração de dados

`npm run migrate` exige `DATABASE_URL`, `MONGODB_URI` e `MONGODB_DATABASE`. Ela copia `missing_habitants`, `missing_campaign_states` e `missing_action_ledger` para `character_sheets`, `campaign_system_states` e `session_logs` com IDs estáveis e upserts insert-only. A migração não foi executada em bancos de produção.

## Integração pendente

Os componentes e rotas MISSING do host continuam como fallback até que os slots do plugin sejam exercitados no runtime instalado e a extração integral seja validada. Esta entrega é um checkpoint, então a issue #128 permanece aberta.
