// =============================================================================
// Libmork — Pathfinder 2e Backgrounds Catalog & Data
// =============================================================================
// Os antecedentes (backgrounds) seguem a mesma convenção dos catálogos
// `pf2e-classes.ts` (keyAttribute) e `pf2e-races.ts` (attributeBonuses):
// os atributos são referenciados pelas chaves do Libmork
// (forca, destreza, vigor, inteligencia, empatia, sorte).
// =============================================================================

export interface Pf2eBackgroundDefinition {
  key: string;
  name: string;
  description: string;
  /** Os 2 boosts de atributo concedidos pelo antecedente (chaves do Libmork). */
  attributeBoosts: [string, string];
  /** Perícia treinada concedida pelo antecedente. */
  trainedSkill: string;
  /** Saber (Lore) opcional concedido pelo antecedente. */
  lore?: string;
}

export const PF2E_BACKGROUNDS: Pf2eBackgroundDefinition[] = [
  {
    key: "gladiator",
    name: "Gladiador",
    description:
      "Você sobreviveu à arena, onde multidões rugiam pelo seu sangue. Aprendeu a ler o adversário, a suportar a dor e a transformar o medo em fúria controlada diante de plateias hostis.",
    attributeBoosts: ["forca", "vigor"],
    trainedSkill: "Atletismo",
    lore: "Saber de Arena",
  },
  {
    key: "nomad",
    name: "Nômade",
    description:
      "Você cresceu em constante movimento, cruzando desertos, estepes e fronteiras sem lar fixo. Conhece rotas esquecidas, sabe ler o clima e nunca depende de um único lugar para sobreviver.",
    attributeBoosts: ["vigor", "destreza"],
    trainedSkill: "Sobrevivência",
    lore: "Saber de Viagens",
  },
  {
    key: "scholar",
    name: "Erudito",
    description:
      "Você dedicou anos ao estudo formal em bibliotecas, academias ou mosteiros. Seu domínio do método de pesquisa e da argumentação torna qualquer registro antigo uma fonte de poder.",
    attributeBoosts: ["inteligencia", "empatia"],
    trainedSkill: "Conhecimento",
    lore: "Saber Acadêmico",
  },
];
