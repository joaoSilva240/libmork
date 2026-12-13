# Arquitetura de Suporte ao Sistema Pathfinder 2e (PF2e)

## 1. Visão Geral

Este documento técnico especifica o projeto arquitetural e o plano de implementação para adicionar o **Pathfinder 2e (PF2e)** como um sistema de regras selecionável e nativo no Libmork, coexistindo de forma modular e isolada com o sistema próprio (**Libmork**) e o sistema de horror analógico (**MISSING — Edição ZERO**).

---

## 2. Diagnóstico e Alinhamento com a Arquitetura Atual

O Libmork foi estruturado para suportar regras modulares por meio de abstrações que facilitam a introdução do PF2e:

1. **Contrato de Sistema de Jogo (`GameSystem`):**
   - Localização: `src/lib/engine/types.ts` e `src/lib/engine/registry.ts`.
   - Permite que qualquer subsistema registre funções puras de cálculo de modificador, derivação de atributos, resolução de ataques e testes.
   - `getGameSystemForRulesEngine(rulesEngine)` traduz `campaigns.rules_engine` no sistema registrado; motores sem sistema próprio caem no Libmork.
2. **Isolamento por Campanha (`rulesEngine`):**
   - A tabela `campaigns` possui o campo `rules_engine varchar(50)`.
   - Motores aceitos hoje: `"d20_mod" | "dual_d20_sum" | "missing_zero" | "fallout_2d20" | "pf2e"`.
   - A adição de `"pf2e"` não altera o comportamento de campanhas criadas nos outros motores.
3. **Catálogo de Conteúdo Pré-Existente:**
   - O repositório já conta com definições estruturadas para PF2e em `src/lib/content/`:
     - 12 Classes básicas em `pf2e-classes.ts` (Guerreiro, Ladino, Mago, Clérigo, Bárbaro, Bardo, Campeão, Druida, Monge, Patrulheiro, Feiticeiro, Alquimista).
     - Ancestralidades e heranças em `pf2e-races.ts`.
     - Stat blocks de monstros e tipos de dano em `pf2e-monsters.ts` e `pf2e-item-formatter.ts`.
4. **Economia de 3 Ações por Turno:**
   - O combate em tempo real do Libmork já implementa nativamente o ciclo de 3 ações por turno (`ACTIONS_PER_TURN = 3`), perfeitamente compatível com a mecânica oficial do PF2e.

---

## 3. Modelo de Dados e Alterações no Banco

### 3.1. Extensão de `RULES_ENGINES`

- Em `src/lib/utils/constants.ts`:
  ```typescript
  export const RULES_ENGINES = ["d20_mod", "dual_d20_sum", "missing_zero", "pf2e"] as const;
  export type RulesEngine = (typeof RULES_ENGINES)[number];
  ```

### 3.2. Ficha do Personagem (`characters`)

Para preservar compatibilidade retroativa sem quebrar fichas existentes do Libmork:

- O campo `attributes jsonb` no Drizzle armazena as chaves de PF2e quando a ficha pertencer ao sistema:
  ```json
  {
    "strength": 14,
    "dexterity": 16,
    "constitution": 12,
    "intelligence": 10,
    "wisdom": 12,
    "charisma": 8
  }
  ```
- **Compatibilidade de Nomes:** No Drizzle e na API, helpers de acesso leem de forma agnóstica (`forca/strength`, `destreza/dexterity`, `vigor/constitution`, `inteligencia/intelligence`, `empatia/wisdom`, `sorte/charisma`). `normalizeAttributeMap` (`src/lib/engine/attributes.ts`) já aceita as duas formas de chave, com precedência das chaves do Libmork.
- **Persistência:** `POST /api/characters` normaliza o payload com `normalizeAttributeMap` antes de gravar, portanto as chaves canônicas do PF2e são aceitas na entrada mas **os atributos são persistidos nas chaves do Libmork** (`forca`…`sorte`). Não há coluna de sistema em `characters`: o sistema vem da campanha.
- **Proficiências TEML:** Campo dedicado ou extensão no JSONB com os rankings de proficiência do personagem:
  ```typescript
  export type ProficiencyRank = "untrained" | "trained" | "expert" | "master" | "legendary";
  // Untrained: +0 | Trained: Lv + 2 | Expert: Lv + 4 | Master: Lv + 6 | Legendary: Lv + 8
  ```

---

## 4. Motor de Regras: `Pf2eSystem`

Novo módulo em `src/lib/engine/systems/pf2eSystem.ts` implementando a interface `GameSystem`:

### 4.1. Quatro Graus de Sucesso (Four Degrees of Success)

O resultado de qualquer teste ou rolagem contra uma CD (Classe de Dificuldade) é determinado por:

1. **Sucesso Crítico:** Total $\ge \text{CD} + 10$.
2. **Sucesso:** Total $\ge \text{CD}$ e $< \text{CD} + 10$.
3. **Falha:** Total $< \text{CD}$ e $> \text{CD} - 10$.
4. **Falha Crítica:** Total $\le \text{CD} - 10$.

Em seguida aplica-se o ajuste por resultado natural: **Natural 20 sobe um degrau** e **Natural 1 desce um degrau** (um sucesso vira sucesso crítico, uma falha vira falha crítica, e assim por diante).

```typescript
export type DegreeOfSuccess = "critical_success" | "success" | "failure" | "critical_failure";

export function resolvePf2eDegree(
  roll: number,
  modifier: number,
  dc: number,
): {
  total: number;
  degree: DegreeOfSuccess;
  isNatural20: boolean;
  isNatural1: boolean;
};
```

### 4.2. Penalidade de Ataques Múltiplos (MAP)

- **1º Ataque:** Sem penalidade (+0).
- **2º Ataque:** -5 (-4 para armas com traço _Ágil/Agile_).
- **3º+ Ataque:** -10 (-8 para armas com traço _Ágil/Agile_).

### 4.3. Classe de Armadura (CA) e Salvaguardas

- $\text{CA} = 10 + \text{Modificador de Destreza (limitado pela armadura)} + \text{Bônus de Proficiência (TEML)} + \text{Bônus de Item}$.
- **Salvaguardas:**
  - **Fortitude:** Modificador de Constituição + Proficiência TEML.
  - **Reflexos:** Modificador de Destreza + Proficiência TEML.
  - **Vontade:** Modificador de Sabedoria + Proficiência TEML.

---

## 5. Experiência de Usuário e Telas

### 5.1. Seletor de Sistema na Criação de Personagem (`/player/characters/new`)

A tela de seleção de sistema oferece hoje 4 opções (`src/app/player/characters/new/page.tsx`):

1. **Libmork:** Sistema nativo com atributos base 8 e 10 pontos livres.
2. **MISSING — Edição ZERO:** Ficha investigativa minimalista de horror analógico.
3. **Fallout 2d20:** Sobreviventes do Wasteland.
4. **Pathfinder 2e:** card próprio (`?system=pf2e`) que abre o `Pf2eCharacterWizard` (Fase 3).

### 5.2. Criação Guiada de Personagem PF2e (`Pf2eCharacterWizard`)

Fluxo clássico de 4 passos do PF2e:

1. **Ancestralidade & Herança:** Seleção de povo (Anão, Elfo, Humano, etc.) com PVs iniciais e bônus/penalidades de atributo.
2. **Antecedente (Background):** Escolha de histórico (Gladiador, Nômade, Erudito) com 2 boosts de atributo e perícia treinada.
3. **Classe:** Escolha entre as 12 classes pré-configuradas com atributo-chave e PV por nível.
4. **4 Aumentos Livres (Free Boosts):** Distribuição final dos 4 aumentos para personalizar os atributos de nível 1.

### 5.3. Ficha de Personagem PF2e (`CharacterDetail`)

- Visualização de CA, Percepção e Salvaguardas em destaque no topo da ficha.
- Seletor de visualização de perícias agrupadas com badges visuais de proficiência:
  - `[D]` Cinza (Destreinado: +0)
  - `[T]` Azul (Treinado: Nível + 2)
  - `[E]` Roxo (Especialista: Nível + 4)
  - `[M]` Dourado (Mestre: Nível + 6)
  - `[L]` Laranja/Fogo (Lendário: Nível + 8)
- Lista de armas com botões de rolagem automática calculando os 3 ataques com MAP (ex.: `Espada Longa: +7 / +2 / -3`).

### 5.4. Escudo do Mestre e Combate (`MasterRoster` & `ActorOverlay`)

- O log da sessão (`SessionLog`) exibe o grau de sucesso alcançado nas rolagens contra a CA ou DC do alvo.
- Apenas `resolvePf2eAttack` dobra o dano total em um sucesso crítico, antes de aplicar o bloqueio. Sem CA de alvo, a rolagem livre mantém o dano base.
- NPCs do Bestiário PF2e exibem CA estática e reações ativas (ex.: _Ataque de Oportunidade / Escudo Reativo_) — stat blocks ainda não consumidos.

---

## 6. Plano de Entrega e Fases

| Fase       | Escopo                          | Entregáveis                                                               | Estado                                                          |
| ---------- | ------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Fase 1** | Motor e Regras Matemáticas      | `Pf2eSystem`, graus de sucesso, MAP, cálculo TEML e testes unitários      | Entregue                                                        |
| **Fase 2** | Schemas, Validadores e Campanha | `rulesEngine: "pf2e"` nas campanhas, seeds de backgrounds e schemas       | Entregue (schema aceita chaves PF2e; backgrounds em `content/`) |
| **Fase 3** | Criação de Personagem           | Card no seletor de sistema e Wizard de criação PF2e                       | Entregue (`Pf2eCharacterWizard`)                                |
| **Fase 4** | Ficha Especializada do Jogador  | Interface com CA, Salvaguardas, badges TEML e armas com MAP               | Entregue com ranks persistidos                                  |
| **Fase 5** | Combate & Escudo do Mestre      | Integração dos graus de sucesso no `SessionLog` e stat blocks de monstros | Entregue com CA importada e ações de monstros                   |

---

## 7. Estado Atual da Implementação

### 7.1. Entregue e em uso

- `Pf2eSystem` registrado em `src/lib/engine/registry.ts` e selecionável por `getGameSystemForRulesEngine`.
- Modais de combate do jogador (`DeathSaveModal`, `DefenseReactionModal`) recebem `rulesEngine` de `CharacterDetail`, que lê o campo da rota `/api/player/campaigns/[id]/details`.
- `TestResolutionResult.degree` expõe o grau de sucesso estruturado.
- `normalizeAttributeMap` aceita as chaves canônicas do PF2e além das do Libmork.
- **Schema de personagem:** `attributesSchema` (`src/lib/validators/character.ts`) aceita o formato Libmork (soma 58) ou o canônico do PF2e (aumentos de nível 1), com `isLibmorkAttributes`/`isPf2eAttributes`.
- **Criação de personagem:** card "Pathfinder 2e" em `/player/characters/new` e `Pf2eCharacterWizard` (ancestralidade/herança, antecedente, classe, 4 aumentos livres) com `src/lib/content/pf2e-backgrounds.ts`.
- **Ficha do jogador:** `Pf2eSheetDefense`, `Pf2eSheetSkills` e `Pf2eSheetWeapons` montados por `CharacterDetail` quando a campanha é `pf2e` — CA, salvaguardas, badges TEML e os 3 ataques com MAP.
- **Custo de magias:** `CharacterContent` resolve o custo por `system.getSpellActionCost` (2 ações no PF2e) e repassa `rulesEngine` para `spendSpell`/`applyResolvedDamage`.
- **Escudo do mestre:** `ActorOverlay` deriva defesa e bloqueio por `gameSystem.getDefenseValue`/`getBlockValue` considerando o nível do NPC, e `src/lib/engine/combat-actions.ts` resolve ataque/custo pelo sistema da campanha.
- **Log da sessão:** `SessionLog` exibe o grau de sucesso (`DegreeBadge`) quando o payload traz `degree`.
- **Ataque com dado natural:** `resolvePf2eAttack` usa `naturalRoll` para aplicar Natural 20/1; `PendingDefenseReaction.naturalRoll` viaja no pedido de reação e `DefenseReactionModal` o repassa ao sistema. Os emissores (`ActorOverlay`, `CharacterContent`) extraem o d20 de `attack.rolledDice`.

- **Combate:** `applyResolvedDamage` recebe o dado natural contra NPCs. O log recebe `AttackResolutionResult.degree` pelo evento de rolagem do atacante contra NPCs ou pela confirmação da defesa contra personagens.

### 7.2. Dados persistidos e compatibilidade

Aplique [0036_pf2e.sql](../drizzle/0036_pf2e.sql) antes de atualizar o servidor. As duas colunas JSONB são opcionais. A migração é idempotente e mantém os registros anteriores.

- O assistente usa a opção de dois aumentos livres da ancestralidade, com uma sugestão inicial do catálogo. O servidor valida a herança, antecedente, classe e os quatro aumentos finais e recalcula os seis atributos. `characters.pf2e` guarda essas escolhas e os graus por perícia. Os PV usam a ancestralidade uma vez e a classe mais Constituição por nível.
- Nas fichas antigas, os graus usam a indicação de treinamento existente até serem editados. A ficha oferece testes contra CD com modificador de atributo e TEML. Não se inferem escolhas a partir do texto livre da descrição.
- Ataques com alvo consomem ações e contam ataques separadamente para aplicar MAP. O contador reinicia no início do próximo turno da criatura.
- Novas importações guardam CA, nível original, percepção, salvaguardas, deslocamento e ataques ágeis em `npcs.pf2e_stats`. O mestre vê esses dados no escudo. NPCs antigos sem bloco usam defesa calculada até nova importação.

### 7.3. Limites fora do escopo da issue #100

- O fluxo de recuperação ainda usa os contadores compartilhados de morte, sem uma trilha própria de Morrendo.
- A ficha não automatiza todos os efeitos de equipamento, como limite de Destreza ou erguer o escudo.
- A criação usa as opções iniciais sugeridas por classe e antecedente. Os graus de perícia podem ser editados na ficha.

## 8. Verificação

Execute `npx tsc --noEmit` e `npm run test`. Os testes de PF2e cobrem criação, bônus de proficiência, ataques, CA, MAP, reações defensivas e exibição de graus no log.
