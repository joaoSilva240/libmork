# Libmork — Identidade Visual "Monochrome Grimdark": ícones, marca e tema

Data: 2026-12-06
Branch: `feature/visual-assets-icons`
Origem dos assets: `C:\Users\kyone\Documents\libmork-assets` (pasta externa ao repo, 104 arquivos)

## 1. Objetivo

Adotar o conjunto de ícones, a marca e os tokens da prancha "Monochrome Grimdark" no Libmork, substituindo o `lucide-react` e os glifos de fonte dingbat onde houver símbolo equivalente, e expondo o tema como opção no seletor existente — sem alterar os temas atuais, a tipografia global ou o comportamento de qualquer tela.

## 2. Escopo

### 2.1. Dentro do escopo

- Cópia integral de `icons/`, `brand/`, `banner/`, `design/` para `public/assets/libmork/`.
- Gerador de componentes React a partir dos 21 SVGs, com wrapper comum acessível.
- Galeria de revisão em `/dev/icons` (somente desenvolvimento).
- Tema `grimdark` novo em `src/lib/theme.ts` + utilitários `lm-*` em CSS.
- Substituição de ícones em navegação, abas e ações nomeadas (ficha, escudo, biblioteca, modais).
- Marca essencial: favicon, `manifest.json`, metadata de ícones e emblema na sidebar/login.

### 2.2. Fora do escopo

- `reference.png` (prancha conceitual raster, 2,6 MB) não entra no repo.
- Redesign global de telas, novos componentes `lm-*` além dos utilitários, alteração dos temas existentes.
- Nova fonte (Source Serif 4 não é instalada; Cinzel já existe no projeto).
- `DD-Logo.png`, `Frame 17.png` e wallpapers permanecem como estão (placeholder de conteúdo e moldura, não marca).
- Migração de `lucide-react` para zero: micro-ações sem símbolo equivalente continuam na biblioteca.

## 3. Decisões

| Tema | Decisão | Motivo |
| --- | --- | --- |
| Escopo visual | Ícones + marca; tema como opção | Evita impor identidade global e risco de regressão de contraste |
| Qualidade dos ícones | Híbrido por superfície | SVG traçado funciona ≥20px; micro-usos de 16px só são redesenhados se ficarem ilegíveis, decidido olhando cada um |
| Pipeline | Codegen one-time para componentes React | Sem loader no `next.config.ts`, sem dependência nova, `currentColor` acompanha o tema |
| Abrangência | Navegação + abas + ações nomeadas | Coerência visual; micro-ações permanecem em lucide |
| Dingbats | Substituir onde há símbolo; manter o resto | Evita três sistemas de ícone na mesma tela sem ampliar o design |
| Tema | Um `ThemeName` dark `grimdark` | `parchment-light` já cobre a variante clara; ícones usam `currentColor` |
| Marca | Essencial + manifest | Sem tocar em superfícies de conteúdo |
| Entrega | Uma branch, commits fatiados | Revisão commit a commit |

## 4. Arquitetura dos ícones

### 4.1. Assets

```
public/assets/libmork/
├── icons/    21 símbolos: .svg (currentColor) + .png 128px (white/black/parchment)
├── brand/    app-icons 512 (light/dark/primary/minimal), logos, favicon.ico/png, emblem.svg
├── banner/   banner.jpg 1536×270
└── design/   components.svg, tokens.json, theme.css
```

Os PNGs por variante de cor ficam disponíveis para contextos onde `currentColor` não existe (imagem social, e-mail, documento exportado). A UI usa SVG.

### 4.2. Gerador

`scripts/generate-lm-icons.mjs`, exposto como `npm run icons:generate`:

1. Lê `public/assets/libmork/icons/*.svg`.
2. Extrai `viewBox` e os elementos `path` (`d`, `fill-rule`), descartando metadados e atributos redundantes.
3. Escreve `src/components/icons/Lm<PascalCase>Icon.tsx` e `src/components/icons/index.ts` (registry `LM_ICONS` + tipo `LmIconName`).

Sem `svgo`: os paths já são inteiros e sem metadados, então a redução de precisão não muda nada e evita uma dependência nova no build. O gerador é determinístico (ordenado por nome de arquivo) e idempotente.

### 4.3. Componente

`src/components/icons/LmIconBase.tsx`:

```tsx
type LmIconProps = {
  size?: number;              // default 24
  className?: string;
  title?: string;             // quando presente: role="img" + <title>
  "aria-hidden"?: boolean;    // default true quando não há title
};
```

Renderiza `<svg viewBox="0 0 128 128" width={size} height={size} fill="currentColor" focusable="false">` com os paths do símbolo. O contrato é compatível com o ícone das abas (`ComponentType<{ size?, className?, "aria-hidden"? }>`), então `ShieldTabContainer` não muda de tipagem.

### 4.4. Anti-drift

`src/components/icons/__tests__/generate-lm-icons.test.ts` executa o gerador em memória e compara o resultado com os arquivos commitados. Divergência entre `public/assets/libmork/icons/*.svg` e `src/components/icons/*.tsx` quebra a suíte.

### 4.5. Galeria de revisão

`src/app/dev/icons/page.tsx`: os 21 símbolos em 16/20/24/32/48px, sobre o fundo de cada tema (`data-theme`) e nas três variantes de cor; `notFound()` quando `NODE_ENV === "production"`.

## 5. Mapeamento símbolo → superfície

| Símbolo | Superfícies |
| --- | --- |
| `home` | nav do jogador (início), links de retorno |
| `players` | abas "Jogadores Conectados" (`MasterActorsPanel`), roster |
| `characters` | abas de personagens/NPCs, `CharacterDetail` (substitui `CharactersFilledIcon`) |
| `inventory` | abas de inventário (`CharacterContent`), `InventoryFilledIcon` |
| `settings` | sidebar do mestre, aba de configurações do jogador, `SettingsFilledIcon` |
| `actions` | abas de ações da ficha |
| `conditions` | abas de condições |
| `scenes` | cenas/mundos (`MasterWorldsPanel`, `MasterAssetsPanel`) |
| `maps` | mapas e canvas (`MapEditor`, `InfiniteCanvas`) |
| `table` | mesa/escudo |
| `initiative` | ordem de iniciativa |
| `dice` | rolagens (sidebar do mestre, `Dices` do lucide) |
| `notes` | notas de sessão/log |
| `rules` | consulta de regras |
| `effects` | efeitos/condições de área |
| `extensions` | extensões/integrações |
| `import` / `export` | botões de importação e exportação (ficha, biblioteca) |
| `about` / `help` | telas e links de sobre/ajuda |
| `logout` | sair |

**Permanecem em `lucide-react`:** `X`, `Plus`, `Pencil`, `Trash2`, `Check`, `Loader2`, `ChevronLeft/Right`, `CalendarDays`, `MessageSquare`, `Music`, `Heart`, `Zap`, `Shield` e demais micro-ações ou estados sem símbolo no set.

**Dingbats:** em `CharacterDetail`, `PlayerDashboard` e `CharacterContent`, os glifos com equivalente no set são trocados pelo ícone Lm; `StatusFilledIcon`, `TreasuryIcon` e `SkillsFilledIcon` permanecem em `src/components/ui/Icons.tsx` (sem equivalente). Exports que ficarem sem consumidor são removidos no commit da fase 3.

## 6. Tema `grimdark`

### 6.1. Integração

Novo membro da união `ThemeName` e nova entrada em `themes` (`src/lib/theme.ts`), no mesmo formato de `vault-tec`: `mode: "dark"`, `label: "Monochrome Grimdark"`, `fonts: { headingId: "cinzel", bodyId: "serif" }`, `ui: { borderRadius: "sm" }`.

`applyTheme` escreve 16 variáveis (`--dominant-*`, `--secondary-*`, `--accent-*`). O `tokens.json` traz 10 cores, então o tema deriva as faltantes a partir da paleta (tons intermediários entre `background` e `surface`, `accent.glow` como rgba do `accent`), mantendo o shape fixo de `ThemeColors`.

### 6.2. Paleta

| Token `tokens.json` | Hex | Variável do tema |
| --- | --- | --- |
| `background` | `#0B0B0B` | `--dominant-pure` / `--dominant-deep` |
| `surface` | `#1A1A1A` | `--dominant-container` / `--secondary-card` |
| `surface-raised` | `#2E2E2E` | `--dominant-dark` |
| `border` | `#6B6B6B` | `--dominant-border` / `--secondary-border` |
| `muted` | `#A8A8A8` | `--secondary-muted` |
| `primary` | `#D9C8A6` | `--accent-primary` / `--accent-vibrant` |
| `accent` | `#B08A5A` | `--accent-hover` / `--accent-dark` |
| `danger` | `#7A2E2E` | uso em estados de erro (utilitário `lm-*`) |
| `text` | `#F5F0E6` | `--secondary-pure` / `--secondary-offwhite` |

Contraste medido: texto sobre `background` 17,33:1 e sobre `surface` 15,32:1; `muted` sobre `surface` 7,32:1 — os quatro pares que `evaluateThemeContrast` cobra passam sem ajuste. `accent #B08A5A` sobre `background` fica em 6,21:1 (AA) e `border #6B6B6B` em 3,69:1, então nenhum dos dois é usado para texto corrido.

### 6.3. Utilitários

`design/theme.css` vira `src/styles/grimdark.css`, importado no `globals.css`, com os `--lm-*` declarados em `[data-theme="grimdark"]` e as classes `lm-surface`, `lm-button`, `lm-input`, `lm-tab` disponíveis como utilitários. Nenhuma tela existente passa a depender delas nesta branch.

## 7. Marca

- `src/app/favicon.ico` ← `brand/favicon.ico`.
- `public/manifest.json` novo: `name`, `short_name`, `start_url`, `display: "standalone"`, `theme_color: "#0B0B0B"`, `background_color` e os quatro app-icons 512 (`light`, `dark`, `primary`, `minimal`).
- `src/app/layout.tsx`: `metadata.icons` (svg/png/ico) e `appleTouchIcon` — hoje não há nada declarado.
- `brand/emblem.svg` inline no topo da `MasterSidebar` e na tela de login.

## 8. Testes

| Alvo | Teste |
| --- | --- |
| Registry | 21 componentes exportados em `LM_ICONS`; cada um aceita `size`/`className` |
| Acessibilidade | `aria-hidden` por padrão; com `title`, `role="img"` + `<title>` |
| Drift | gerador em memória × arquivos commitados |
| Tema | `applyTheme(themes["grimdark"])` escreve as 16 variáveis e os pares texto/fundo atingem o limiar do projeto |
| Manifest | JSON válido e cada `src` de ícone existe em `public/` |
| Metadata | `layout.tsx` declara `icons` e `appleTouchIcon` |
| Regressão | testes existentes de navegação continuam verdes; asserts que citam componentes lucide específicos são atualizados junto da superfície |

Verificação manual: galeria `/dev/icons` em 16/20/24/32/48px nos temas existentes, com atenção aos símbolos que perdem detalhe em 16px.

## 9. Fases de entrega

1. **Base** — assets em `public/assets/libmork/`, gerador, `LmIconBase`, 21 componentes, registry, teste de drift, galeria `/dev/icons`, tema `grimdark` + `grimdark.css` + testes.
2. **Navegação e abas** — `MasterSidebar`, nav do jogador (`PlayerDashboard`), abas do escudo (`MasterActorsPanel`, `MasterMediaPanel`, `MasterWorldsPanel`, `MasterAssetsPanel`, `MasterScreenConfigPanel`, `MasterScreenPreview`).
3. **Ações nomeadas e dingbats** — `CharacterContent`, `CharacterDetail`, botões de import/export/settings/help/logout em campanha, ficha e biblioteca; remoção dos exports dingbat sem consumidor.
4. **Marca** — favicon, `manifest.json`, metadata do layout, emblema na sidebar e no login.

Cada fase é um commit independente e a suíte precisa estar verde ao final de cada uma. Push e PR apenas quando solicitado.

## 10. Riscos

| Risco | Mitigação |
| --- | --- |
| Traçado de 1px serrilha em 16px | Galeria antes da varredura; micro-usos ficam em lucide ou são redesenhados |
| Contraste do `muted` abaixo do AAA | Valor ajustado e coberto por teste |
| Ícone sem `title` em ação icon-only | `aria-hidden` por padrão; ações icon-only existentes mantêm `aria-label` no botão |
| Deriva entre SVG e componente | Teste de drift |
| Galeria acessível em produção | `notFound()` fora de desenvolvimento |
