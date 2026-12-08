// =============================================================================
// Libmork — Catálogo Inicial Curado de 24 Habilidades & Efeitos (ability_templates)
// Cobre as 5 categorias (offensive, defensive, utility, magic, social) e todos
// os tipos de efeito da taxonomia da Árvore de Habilidades em PT-BR.
// =============================================================================

import type {
  AbilityTemplateCategory,
  SkillActivationType,
  SkillNodeEffect,
  SkillResourceConfig,
} from "./types";

export interface InitialAbilityTemplateSeed {
  name: string;
  description: string;
  icon: string;
  category: AbilityTemplateCategory;
  activationType: SkillActivationType;
  resourceConfig: SkillResourceConfig;
  effects: SkillNodeEffect[];
}

export const INITIAL_ABILITY_TEMPLATES: InitialAbilityTemplateSeed[] = [
  // ─── OFFENSIVE (6) ────────────────────────────────────────────────────────
  {
    name: "Golpe Devastador",
    description: "Desfere um golpe pesado usando toda a força corporal para partir guardas inimigas.",
    icon: "Sword",
    category: "offensive",
    activationType: "active",
    resourceConfig: {
      actionCost: 2,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@forca",
      damageExpression: "2d8+@forca",
      damageType: "cortante",
    },
    effects: [{ type: "roll_modifier", scope: "damage", expression: "+1d6", label: "Golpe Devastador" }],
  },
  {
    name: "Ataque Furtivo",
    description: "Aproveita distrações ou flanqueamento para atingir pontos vitais com precisão letal.",
    icon: "Crosshair",
    category: "offensive",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "roll_modifier", scope: "damage", expression: "+2d6", label: "Ataque Furtivo" },
      { type: "grant_skill", skillName: "Stealth" },
    ],
  },
  {
    name: "Fúria Primal",
    description: "Entra em transe de fúria, ampliando vigor e poder destrutivo em combate corpo a corpo.",
    icon: "Flame",
    category: "offensive",
    activationType: "active",
    resourceConfig: {
      actionCost: 1,
      usesPerRest: 2,
      restType: "short",
      damageExpression: "1d8+4",
      damageType: "físico",
    },
    effects: [
      { type: "stat_bonus", stat: "hp_max", value: 4, perRank: false },
      { type: "roll_modifier", scope: "damage", expression: "+4", label: "Fúria Primal" },
    ],
  },
  {
    name: "Ataque de Oportunidade",
    description: "Reage instantaneamente quando um inimigo adjacente baixa a guarda ou tenta recuar.",
    icon: "Swords",
    category: "offensive",
    activationType: "reaction",
    resourceConfig: {
      actionCost: 1,
      attackExpression: "1d20+@forca",
      damageExpression: "1d8+@forca",
      damageType: "cortante",
    },
    effects: [{ type: "roll_modifier", scope: "attack", expression: "+2", label: "Ataque de Oportunidade" }],
  },
  {
    name: "Rajada de Golpes",
    description: "Desencadeia dois ataques marciais céleres em uma única janela de abertura.",
    icon: "Zap",
    category: "offensive",
    activationType: "active",
    resourceConfig: {
      actionCost: 1,
      usesPerRest: 3,
      restType: "short",
      attackExpression: "1d20+@destreza",
      damageExpression: "2d6+@destreza",
      damageType: "concussão",
    },
    effects: [{ type: "attribute_bonus", attribute: "destreza", value: 1, perRank: false }],
  },
  {
    name: "Caçar Presa",
    description: "Estuda os padrões de movimento de um alvo, garantindo precisão superior contra ele.",
    icon: "Target",
    category: "offensive",
    activationType: "active",
    resourceConfig: {
      actionCost: 1,
      usesPerRest: 3,
      restType: "short",
      damageExpression: "1d6",
      damageType: "precisão",
    },
    effects: [
      { type: "roll_modifier", scope: "attack", expression: "+2", label: "Caçar Presa" },
      { type: "grant_skill", skillName: "Survival" },
    ],
  },

  // ─── DEFENSIVE (5) ────────────────────────────────────────────────────────
  {
    name: "Postura do Baluarte",
    description: "Firma os pés e eleva o escudo para absorver impactos e proteger a linha de frente.",
    icon: "Shield",
    category: "defensive",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "stat_bonus", stat: "armor_class", value: 2, perRank: false },
      { type: "stat_bonus", stat: "block", value: 1, perRank: false },
    ],
  },
  {
    name: "Mente Indomável",
    description: "Disciplina férrea que torna o personagem imune ao pânico e melhora resistências mentais.",
    icon: "ShieldCheck",
    category: "defensive",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_condition_immunity", conditionName: "Amedrontado" },
      { type: "roll_modifier", scope: "save", expression: "+2", label: "Mente Indomável" },
    ],
  },
  {
    name: "Sangue Imune",
    description: "Metabolismo endurecido capaz de neutralizar toxinas e venenos mortais.",
    icon: "HeartPulse",
    category: "defensive",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_condition_immunity", conditionName: "Envenenado" },
      { type: "stat_bonus", stat: "hp_max", value: 4, perRank: true },
    ],
  },
  {
    name: "Reação do Campeão",
    description: "Intervém como reação para mitigar um golpe direcionado a um aliado próximo e contra-atacar.",
    icon: "ShieldAlert",
    category: "defensive",
    activationType: "reaction",
    resourceConfig: {
      actionCost: 1,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@forca",
      damageExpression: "1d8+@forca",
      damageType: "radiante",
    },
    effects: [{ type: "stat_bonus", stat: "block", value: 2, perRank: false }],
  },
  {
    name: "Evasão Ágil",
    description: "Esquiva-se de explosões e armadilhas com reflexos sobrenaturais.",
    icon: "Feather",
    category: "defensive",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "roll_modifier", scope: "save", expression: "+2", label: "Evasão Ágil" },
      { type: "stat_bonus", stat: "armor_class", value: 1, perRank: false },
    ],
  },

  // ─── MAGIC (5) ────────────────────────────────────────────────────────────
  {
    name: "Despertar do 2º Círculo",
    description: "Expande os canais arcanos para conjurar magias de 2º círculo e ampliar a reserva de mana.",
    icon: "BookOpen",
    category: "magic",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "spell_circle_unlock", maxCircle: 2 },
      { type: "stat_bonus", stat: "mana_max", value: 4, perRank: false },
    ],
  },
  {
    name: "Golpe Mágico",
    description: "Imbui a arma com energia arcana condensada para detonar no impacto.",
    icon: "Wand2",
    category: "magic",
    activationType: "active",
    resourceConfig: {
      manaCost: 2,
      actionCost: 2,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@inteligencia",
      damageExpression: "2d6+@inteligencia",
      damageType: "arcano",
    },
    effects: [{ type: "attribute_bonus", attribute: "inteligencia", value: 1, perRank: false }],
  },
  {
    name: "Malefício Sombrio",
    description: "Lança uma maldição drenante que enfraquece a guarda e corrói a vitalidade do inimigo.",
    icon: "Moon",
    category: "magic",
    activationType: "active",
    resourceConfig: {
      manaCost: 2,
      actionCost: 1,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@inteligencia",
      damageExpression: "2d6",
      damageType: "necrótico",
    },
    effects: [{ type: "roll_modifier", scope: "attack", expression: "+1", label: "Malefício Sombrio" }],
  },
  {
    name: "Grimório Arcano",
    description: "Recebe um grimório selado contendo anotações de conjuração e amplia a reserva mística.",
    icon: "BookMarked",
    category: "magic",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      {
        type: "grant_item",
        itemName: "Grimório Arcano",
        quantity: 1,
        description: "Tomo encantado de estudo arcano que amplia a capacidade de conjuração.",
      },
      { type: "stat_bonus", stat: "mana_max", value: 3, perRank: false },
    ],
  },
  {
    name: "Destruição Divina",
    description: "Canaliza luz sagrada através da arma para punir criaturas corrompidas.",
    icon: "Sun",
    category: "magic",
    activationType: "active",
    resourceConfig: {
      manaCost: 2,
      actionCost: 2,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@forca",
      damageExpression: "2d8+@empatia",
      damageType: "radiante",
    },
    effects: [{ type: "stat_bonus", stat: "mana_max", value: 2, perRank: false }],
  },

  // ─── UTILITY (4) ──────────────────────────────────────────────────────────
  {
    name: "Movimento Místico",
    description: "Aumenta drasticamente o deslocamento em combate e a agilidade em terrenos difíceis.",
    icon: "Wind",
    category: "utility",
    activationType: "passive",
    resourceConfig: {},
    effects: [{ type: "stat_bonus", stat: "speed", value: 3, perRank: true }],
  },
  {
    name: "Olhos de Águia",
    description: "Treina os sentidos para detectar emboscadas, armadilhas e detalhes ocultos.",
    icon: "Eye",
    category: "utility",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_skill", skillName: "Perception" },
      { type: "roll_modifier", scope: "skill", expression: "+2", label: "Olhos de Águia" },
    ],
  },
  {
    name: "Kit de Campo Alquímico",
    description: "Recebe um conjunto portátil de frascos e reagentes para preparos rápidos em missão.",
    icon: "Package",
    category: "utility",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      {
        type: "grant_item",
        itemName: "Kit de Alquimista",
        quantity: 1,
        description: "Ferramentas portáteis para criar elixires, bombas e antídotos.",
      },
      { type: "grant_skill", skillName: "Arcana" },
    ],
  },
  {
    name: "Mãos Hábeis",
    description: "Especialização em destrancar fechaduras, desarmar mecanismos e manobras furtivas.",
    icon: "Key",
    category: "utility",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_skill", skillName: "Sleight of Hand" },
      { type: "stat_bonus", stat: "extra_trained_skills", value: 1, perRank: false },
    ],
  },

  // ─── SOCIAL (4) ───────────────────────────────────────────────────────────
  {
    name: "Composição Inspiradora",
    description: "Entoa uma melodia ou discurso encorajador que eleva a moral e os testes dos aliados.",
    icon: "Music",
    category: "social",
    activationType: "active",
    resourceConfig: {
      manaCost: 1,
      actionCost: 1,
      usesPerRest: 3,
      restType: "short",
      rollExpression: "1d6",
    },
    effects: [
      { type: "grant_skill", skillName: "Performance" },
      { type: "roll_modifier", scope: "skill", expression: "+1d6", label: "Composição Inspiradora" },
    ],
  },
  {
    name: "Presença Intimidadora",
    description: "Impõe respeito e temor no campo de batalha ou em negociações tensas.",
    icon: "Crown",
    category: "social",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_skill", skillName: "Intimidation" },
      { type: "attribute_bonus", attribute: "empatia", value: 1, perRank: false },
    ],
  },
  {
    name: "Diplomata Nato",
    description: "Domina a arte da retórica, mediação de conflitos e persuasão refinada.",
    icon: "MessageSquare",
    category: "social",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_skill", skillName: "Persuasion" },
      { type: "roll_modifier", scope: "skill", expression: "+2", label: "Diplomata Nato" },
    ],
  },
  {
    name: "Leitura de Intenções",
    description: "Percebe mentiras, hesitações e segundas intenções mesmo dos negociadores mais frios.",
    icon: "Sparkles",
    category: "social",
    activationType: "passive",
    resourceConfig: {},
    effects: [
      { type: "grant_skill", skillName: "Insight" },
      { type: "attribute_bonus", attribute: "sorte", value: 1, perRank: false },
    ],
  },
];
