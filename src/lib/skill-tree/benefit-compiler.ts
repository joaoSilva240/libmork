// =============================================================================
// Libmork — Compilador Semântico de `class_level_benefits` → Árvore de Habilidades
// Extrai efeitos mecânicos reais (PT-BR e EN) de benefícios estruturados e
// textuais, compilando árvores híbridas (preservando caminhos exclusivos OU)
// ou 100% derivadas dos benefícios de nível.
// =============================================================================

import type { ClassLevelBenefit } from "@/types";
import { CANONICAL_SKILL_ALIASES, normalizeLookupKey } from "./catalog-resolver";
import { applyLayout, detectCycle } from "./engine";
import {
  findMatchingArchetypeBlueprint,
  resolveDefaultSkillTreeBlueprint,
  type ClassBenefitRowInput,
} from "./templates";
import type {
  SkillActivationType,
  SkillAttributeKey,
  SkillNodeEffect,
  SkillResourceConfig,
  SkillTreeBlueprint,
  SkillTreeBlueprintEdge,
  SkillTreeBlueprintNode,
} from "./types";

export type SkillTreeCompileMode = "hybrid" | "benefits_only" | "template";

export interface CompiledFeatureExtraction {
  effects: SkillNodeEffect[];
  activationType?: SkillActivationType;
  resourceConfig?: SkillResourceConfig;
  icon?: string;
  categoryTag: "offensive" | "defensive" | "magic" | "utility";
}

export interface CompileSkillTreeOptions {
  mode?: SkillTreeCompileMode;
  customBranchNames?: string[];
  layoutMode?: "radial" | "vertical";
}

function toSlug(raw: string): string {
  return (
    raw
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "node"
  );
}

function inferKeyAttribute(
  className: string,
  benefits: ClassBenefitRowInput[],
): SkillAttributeKey {
  const counts: Record<SkillAttributeKey, number> = {
    forca: 0,
    destreza: 0,
    vigor: 0,
    inteligencia: 0,
    empatia: 0,
    sorte: 0,
  };

  for (const row of benefits) {
    const ab = row.benefits.attribute_bonuses;
    if (!ab) continue;
    for (const key of Object.keys(counts) as SkillAttributeKey[]) {
      const val = ab[key];
      if (typeof val === "number" && val > 0) {
        counts[key] += val;
      }
    }
  }

  let best: SkillAttributeKey | null = null;
  let bestScore = 0;
  for (const key of Object.keys(counts) as SkillAttributeKey[]) {
    if (counts[key] > bestScore) {
      bestScore = counts[key];
      best = key;
    }
  }
  if (best) return best;

  const norm = normalizeLookupKey(className);
  if (
    norm.includes("ladino") ||
    norm.includes("rogue") ||
    norm.includes("patrulheiro") ||
    norm.includes("ranger") ||
    norm.includes("monge") ||
    norm.includes("monk") ||
    norm.includes("pistoleiro") ||
    norm.includes("gunslinger") ||
    norm.includes("espadachim") ||
    norm.includes("swashbuckler")
  ) {
    return "destreza";
  }
  if (
    norm.includes("mago") ||
    norm.includes("wizard") ||
    norm.includes("bruxa") ||
    norm.includes("witch") ||
    norm.includes("alquimista") ||
    norm.includes("alchemist") ||
    norm.includes("inventor") ||
    norm.includes("investigador") ||
    norm.includes("psiquico") ||
    norm.includes("magus")
  ) {
    return "inteligencia";
  }
  if (
    norm.includes("bardo") ||
    norm.includes("bard") ||
    norm.includes("feiticeiro") ||
    norm.includes("sorcerer") ||
    norm.includes("clerigo") ||
    norm.includes("cleric") ||
    norm.includes("druida") ||
    norm.includes("druid") ||
    norm.includes("oraculo") ||
    norm.includes("bruxo") ||
    norm.includes("warlock")
  ) {
    return "empatia";
  }
  return "forca";
}

function effectDedupKey(effect: SkillNodeEffect): string {
  switch (effect.type) {
    case "attribute_bonus":
      return `attr:${effect.attribute}`;
    case "stat_bonus":
      return `stat:${effect.stat}`;
    case "grant_skill":
      return `skill:${normalizeLookupKey(effect.skillName)}`;
    case "grant_spell":
      return `spell:${normalizeLookupKey(effect.spellName)}`;
    case "grant_item":
      return `item:${normalizeLookupKey(effect.itemName)}`;
    case "grant_condition_immunity":
      return `imm:${normalizeLookupKey(effect.conditionName)}`;
    case "spell_circle_unlock":
      return `circle:${effect.maxCircle}`;
    case "roll_modifier":
      return `roll:${effect.scope}:${normalizeLookupKey(effect.label)}`;
    case "narrative":
      return `narr:${normalizeLookupKey(effect.summary)}`;
  }
}

function pushUniqueEffect(target: SkillNodeEffect[], effect: SkillNodeEffect): void {
  const key = effectDedupKey(effect);
  if (!target.some((existing) => effectDedupKey(existing) === key)) {
    target.push(effect);
  }
}

/**
 * Extrai efeitos mecânicos reais a partir de uma feature/vantagem textual e/ou
 * dos campos estruturados de uma linha de `class_level_benefits`.
 */
export function extractEffectsFromBenefitFeature(
  featureName: string,
  level: number,
  benefitRow?: ClassLevelBenefit | null,
  keyAttr: SkillAttributeKey = "forca",
  options?: { includeRowStats?: boolean },
): CompiledFeatureExtraction {
  const safeLevel = Math.max(1, Math.min(20, Math.floor(level || 1)));
  const effects: SkillNodeEffect[] = [];
  let activationType: SkillActivationType | undefined;
  let resourceConfig: SkillResourceConfig | undefined;
  let icon: string | undefined;
  let categoryTag: "offensive" | "defensive" | "magic" | "utility" = "utility";

  // 1. Campos estruturados explícitos da linha de benefício (quando solicitado)
  if (benefitRow && options?.includeRowStats !== false) {
    if (Array.isArray(benefitRow.structured_effects)) {
      for (const eff of benefitRow.structured_effects) {
        pushUniqueEffect(effects, eff);
      }
    }
    if (benefitRow.attribute_bonuses) {
      for (const [attr, rawVal] of Object.entries(benefitRow.attribute_bonuses)) {
        if (typeof rawVal === "number" && rawVal !== 0) {
          pushUniqueEffect(effects, {
            type: "attribute_bonus",
            attribute: attr as SkillAttributeKey,
            value: Math.max(-4, Math.min(4, Math.trunc(rawVal))),
            perRank: false,
          });
        }
      }
    }
    if (typeof benefitRow.hp_bonus === "number" && benefitRow.hp_bonus > 0) {
      pushUniqueEffect(effects, {
        type: "stat_bonus",
        stat: "hp_max",
        value: Math.min(12, Math.trunc(benefitRow.hp_bonus)),
        perRank: false,
      });
    }
    if (typeof benefitRow.mana_bonus === "number" && benefitRow.mana_bonus > 0) {
      pushUniqueEffect(effects, {
        type: "stat_bonus",
        stat: "mana_max",
        value: Math.min(10, Math.trunc(benefitRow.mana_bonus)),
        perRank: false,
      });
    }
    if (typeof benefitRow.armor_class_bonus === "number" && benefitRow.armor_class_bonus !== 0) {
      pushUniqueEffect(effects, {
        type: "stat_bonus",
        stat: "armor_class",
        value: Math.max(-4, Math.min(4, Math.trunc(benefitRow.armor_class_bonus))),
        perRank: false,
      });
      categoryTag = "defensive";
    }
    if (typeof benefitRow.block_bonus === "number" && benefitRow.block_bonus !== 0) {
      pushUniqueEffect(effects, {
        type: "stat_bonus",
        stat: "block",
        value: Math.max(-4, Math.min(4, Math.trunc(benefitRow.block_bonus))),
        perRank: false,
      });
      categoryTag = "defensive";
    }
    if (typeof benefitRow.speed_bonus === "number" && benefitRow.speed_bonus !== 0) {
      pushUniqueEffect(effects, {
        type: "stat_bonus",
        stat: "speed",
        value: Math.max(-6, Math.min(12, Math.trunc(benefitRow.speed_bonus))),
        perRank: false,
      });
    }
    if (
      typeof benefitRow.extra_trained_skills === "number" &&
      benefitRow.extra_trained_skills > 0
    ) {
      pushUniqueEffect(effects, {
        type: "stat_bonus",
        stat: "extra_trained_skills",
        value: Math.min(6, Math.trunc(benefitRow.extra_trained_skills)),
        perRank: false,
      });
    }
    for (const skillName of benefitRow.skills_granted ?? []) {
      if (skillName.trim()) {
        pushUniqueEffect(effects, { type: "grant_skill", skillName: skillName.trim() });
      }
    }
    for (const spellName of benefitRow.spells_granted ?? []) {
      if (spellName.trim()) {
        pushUniqueEffect(effects, { type: "grant_spell", spellName: spellName.trim() });
        categoryTag = "magic";
      }
    }
    for (const itemGrant of benefitRow.items_granted ?? []) {
      if (itemGrant.name?.trim()) {
        pushUniqueEffect(effects, {
          type: "grant_item",
          itemId: itemGrant.item_id ?? null,
          itemName: itemGrant.name.trim(),
          quantity: Math.max(1, Math.trunc(itemGrant.quantity ?? 1)),
          description: itemGrant.description,
          hitRoll: itemGrant.hitRoll ?? null,
          damageRoll: itemGrant.damageRoll ?? null,
        });
      }
    }
  }

  // 2. Parsing semântico bilíngue (PT-BR / EN) de `featureName`
  const norm = normalizeLookupKey(featureName);
  const fullNorm = benefitRow?.description
    ? `${norm} ${normalizeLookupKey(benefitRow.description)}`
    : norm;

  // 2a. Ataque Furtivo / Sneak Attack / Ataque Estratégico / Finalizador
  if (
    norm.includes("ataque furtivo") ||
    norm.includes("sneak attack") ||
    norm.includes("ataque estrategico") ||
    norm.includes("finalizador") ||
    norm.includes("golpe preciso") ||
    norm.includes("golpe furtivo")
  ) {
    const diceMatch = featureName.match(/(\+?\d+d\d+)/i);
    const diceExpr = diceMatch
      ? diceMatch[1].startsWith("+")
        ? diceMatch[1]
        : `+${diceMatch[1]}`
      : safeLevel >= 17
        ? "+4d6"
        : safeLevel >= 11
          ? "+3d6"
          : safeLevel >= 5
            ? "+2d6"
            : "+1d6";

    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "damage",
      expression: diceExpr,
      label: featureName.trim(),
    });
    if (safeLevel <= 2) {
      pushUniqueEffect(effects, { type: "grant_skill", skillName: "Stealth" });
    }
    icon = "Crosshair";
    categoryTag = "offensive";
  }

  // 2b. Movimento Místico / Sem Armadura / Velocidade
  if (
    norm.includes("movimento mistico") ||
    norm.includes("unarmored movement") ||
    norm.includes("movimento sem armadura") ||
    norm.includes("passo veloz") ||
    norm.includes("velocidade") ||
    norm.includes("fast movement")
  ) {
    const metersMatch = featureName.match(/\+?(\d+)\s*(m|ft)/i);
    const speedVal = metersMatch ? Math.min(9, Math.max(2, Number(metersMatch[1]))) : 3;
    pushUniqueEffect(effects, {
      type: "stat_bonus",
      stat: "speed",
      value: speedVal,
      perRank: false,
    });
    icon = "Wind";
    categoryTag = "utility";
  }

  // 2c. Armadura / Defesa sem Armadura
  if (
    norm.includes("armadura") ||
    norm.includes("defesa sem armadura") ||
    norm.includes("unarmored defense") ||
    norm.includes("armor mastery") ||
    norm.includes("armor expertise") ||
    norm.includes("escudo") ||
    norm.includes("couraca")
  ) {
    const bonus =
      norm.includes("lendari") || norm.includes("legendary") || norm.includes("mestre") || norm.includes("master")
        ? 2
        : 1;
    pushUniqueEffect(effects, {
      type: "stat_bonus",
      stat: "armor_class",
      value: bonus,
      perRank: false,
    });
    pushUniqueEffect(effects, {
      type: "stat_bonus",
      stat: "block",
      value: Math.max(1, Math.ceil(bonus / 2)),
      perRank: false,
    });
    icon = "Shield";
    categoryTag = "defensive";
  }

  // 2d. Testes de Resistência (Vontade / Fortitude / Reflexos / Evasão)
  if (
    norm.includes("vontade") ||
    norm.includes("fortitude") ||
    norm.includes("reflexo") ||
    norm.includes("evasao") ||
    norm.includes("evasion") ||
    norm.includes("determinacao") ||
    norm.includes("indomavel") ||
    norm.includes("iron will") ||
    norm.includes("juggernaut")
  ) {
    const saveBonus =
      norm.includes("lendari") || norm.includes("legendary") ? "+3" : "+2";
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "save",
      expression: saveBonus,
      label: featureName.trim(),
    });
    if (
      (norm.includes("vontade") || norm.includes("determinacao") || norm.includes("indomavel") || norm.includes("coragem")) &&
      (safeLevel >= 7 || norm.includes("lendari") || norm.includes("indomavel"))
    ) {
      pushUniqueEffect(effects, {
        type: "grant_condition_immunity",
        conditionName: "Amedrontado",
      });
    }
    if (
      (norm.includes("fortitude") || norm.includes("veneno") || norm.includes("pureza")) &&
      (safeLevel >= 7 || norm.includes("lendari") || norm.includes("imune"))
    ) {
      pushUniqueEffect(effects, {
        type: "grant_condition_immunity",
        conditionName: "Envenenado",
      });
    }
    icon = "ShieldCheck";
    categoryTag = "defensive";
  }

  // 2e. Fúria Primal / Aprimorada / Crítica / Lendária / Rage
  if (norm.includes("furia") || norm.includes("rage")) {
    const dmgBonus = safeLevel >= 11 ? "+6" : safeLevel >= 6 ? "+4" : "+2";
    const hpBonus = Math.min(8, 2 + Math.floor(safeLevel / 4) * 2);
    activationType = "active";
    resourceConfig = {
      actionCost: 1,
      usesPerRest: safeLevel >= 11 ? 3 : 2,
      restType: "short",
      damageExpression: `1d8${dmgBonus}`,
      damageType: "físico",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "damage",
      expression: dmgBonus,
      label: featureName.trim(),
    });
    pushUniqueEffect(effects, {
      type: "stat_bonus",
      stat: "hp_max",
      value: hpBonus,
      perRank: false,
    });
    icon = "Flame";
    categoryTag = "offensive";
  }

  // 2f. Reações de Combate (Ataque de Oportunidade, Reação do Campeão, Riposte)
  if (
    norm.includes("ataque de oportunidade") ||
    norm.includes("opportunity attack") ||
    norm.includes("reacao do campeao") ||
    norm.includes("riposte") ||
    norm.includes("contra-ataque") ||
    norm.includes("retaliacao") ||
    norm.includes("golpe reativo") ||
    norm.includes("reactive strike")
  ) {
    const attrToken = keyAttr === "destreza" ? "destreza" : "forca";
    activationType = "reaction";
    resourceConfig = {
      actionCost: 1,
      attackExpression: `1d20+@${attrToken}`,
      damageExpression: `1d8+@${attrToken}`,
      damageType: "cortante",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "attack",
      expression: "+2",
      label: featureName.trim(),
    });
    icon = "Swords";
    categoryTag = "offensive";
  }

  // 2g. Rajada de Golpes / Flurry of Blows
  if (norm.includes("rajada de golpes") || norm.includes("flurry of blows")) {
    activationType = "active";
    resourceConfig = {
      actionCost: 1,
      usesPerRest: 3,
      restType: "short",
      attackExpression: "1d20+@destreza",
      damageExpression: safeLevel >= 10 ? "2d8+@destreza" : "2d6+@destreza",
      damageType: "concussão",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "attack",
      expression: "+1",
      label: featureName.trim(),
    });
    icon = "Zap";
    categoryTag = "offensive";
  }

  // 2h. Golpe Mágico / Spellstrike
  if (norm.includes("golpe magico") || norm.includes("spellstrike")) {
    activationType = "active";
    resourceConfig = {
      manaCost: 2,
      actionCost: 2,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@inteligencia",
      damageExpression: safeLevel >= 9 ? "3d6+@inteligencia" : "2d6+@inteligencia",
      damageType: "arcano",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "damage",
      expression: "+1d6",
      label: featureName.trim(),
    });
    icon = "Wand2";
    categoryTag = "magic";
  }

  // 2i. Caçar Presa / Hunt Prey / Marca do Caçador
  if (
    norm.includes("cacar presa") ||
    norm.includes("hunt prey") ||
    norm.includes("marca do cacador") ||
    norm.includes("hunter")
  ) {
    activationType = "active";
    resourceConfig = {
      actionCost: 1,
      usesPerRest: 3,
      restType: "short",
      damageExpression: "1d6",
      damageType: "precisão",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "attack",
      expression: "+2",
      label: featureName.trim(),
    });
    pushUniqueEffect(effects, { type: "grant_skill", skillName: "Survival" });
    icon = "Target";
    categoryTag = "offensive";
  }

  // 2j. Composição Mágica / Inspiração Bárdica
  if (
    norm.includes("composicao magica") ||
    norm.includes("inspiracao bardica") ||
    norm.includes("bardic inspiration") ||
    norm.includes("canto de batalha")
  ) {
    activationType = "active";
    resourceConfig = {
      manaCost: 1,
      actionCost: 1,
      usesPerRest: 3,
      restType: "short",
      rollExpression: "1d6",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "skill",
      expression: "+1d6",
      label: featureName.trim(),
    });
    pushUniqueEffect(effects, { type: "grant_skill", skillName: "Performance" });
    icon = "Music";
    categoryTag = "magic";
  }

  // 2k. Hexes / Malefício / Bruxaria
  if (norm.includes("hex") || norm.includes("maleficio") || norm.includes("maldicao")) {
    activationType = "active";
    resourceConfig = {
      manaCost: 2,
      actionCost: 1,
      usesPerRest: 2,
      restType: "short",
      attackExpression: "1d20+@inteligencia",
      damageExpression: safeLevel >= 9 ? "3d6" : "2d6",
      damageType: "necrótico",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "attack",
      expression: "+1",
      label: featureName.trim(),
    });
    icon = "Moon";
    categoryTag = "magic";
  }

  // 2l. Dreno de Foco / Erupção Mágica / Canalizar Divindade / Destruição Divina / Surto Arcano
  if (
    norm.includes("dreno de foco") ||
    norm.includes("erupcao magica") ||
    norm.includes("canalizar divindade") ||
    norm.includes("channel divinity") ||
    norm.includes("destruicao divina") ||
    norm.includes("divine smite") ||
    norm.includes("rajada mistica") ||
    norm.includes("eldritch")
  ) {
    activationType = "active";
    resourceConfig = {
      manaCost: 2,
      actionCost: 2,
      usesPerRest: 2,
      restType: "short",
      attackExpression: `1d20+@${keyAttr}`,
      damageExpression: safeLevel >= 11 ? "3d8" : "2d8",
      damageType: norm.includes("divin") ? "radiante" : "arcano",
    };
    pushUniqueEffect(effects, {
      type: "stat_bonus",
      stat: "mana_max",
      value: 2,
      perRank: false,
    });
    icon = "Sparkles";
    categoryTag = "magic";
  }

  // 2m. Ataque Brutal / Golpe Supremo / Golpe Mortal / Surto de Ação / Ataque Extra
  if (
    norm.includes("ataque brutal") ||
    norm.includes("golpe supremo") ||
    norm.includes("golpe mortal") ||
    norm.includes("surto de acao") ||
    norm.includes("action surge") ||
    norm.includes("ataque extra") ||
    norm.includes("extra attack") ||
    norm.includes("brutal critical") ||
    norm.includes("mestre em armas")
  ) {
    const attrToken = keyAttr === "destreza" ? "destreza" : "forca";
    activationType = "active";
    resourceConfig = {
      actionCost: 2,
      usesPerRest: 2,
      restType: "short",
      attackExpression: `1d20+@${attrToken}`,
      damageExpression: safeLevel >= 11 ? `2d10+@${attrToken}` : `2d8+@${attrToken}`,
      damageType: "cortante",
    };
    pushUniqueEffect(effects, {
      type: "roll_modifier",
      scope: "damage",
      expression: safeLevel >= 11 ? "+1d8" : "+1d6",
      label: featureName.trim(),
    });
    icon = "Sword";
    categoryTag = "offensive";
  }

  // 2n. Magias de Xº Círculo / Spell Circle Unlock
  const circleMatch =
    featureName.match(/(\d+)\s*[º°o]?\s*c[ií]rculo/i) ||
    featureName.match(/(\d+)(?:st|nd|rd|th)[-\s]+level\s+spell/i) ||
    featureName.match(/c[ií]rculo\s*(\d+)/i);
  if (circleMatch) {
    const circle = Math.max(1, Math.min(9, Number(circleMatch[1])));
    pushUniqueEffect(effects, { type: "spell_circle_unlock", maxCircle: circle });
    pushUniqueEffect(effects, {
      type: "stat_bonus",
      stat: "mana_max",
      value: Math.min(6, Math.max(2, Math.ceil(circle / 2) + 1)),
      perRank: false,
    });
    icon = "BookOpen";
    categoryTag = "magic";
  }

  // 2o. Itens / Companheiros / Equipamentos de Classe (Familiar, Grimório, Inovação, Implemento, Kit)
  if (
    norm.includes("familiar") ||
    norm.includes("grimorio") ||
    norm.includes("spellbook") ||
    norm.includes("livro de magias") ||
    norm.includes("inovacao") ||
    norm.includes("implemento") ||
    norm.includes("alquimia avancada") ||
    norm.includes("formulas alquimicas")
  ) {
    pushUniqueEffect(effects, {
      type: "grant_item",
      itemName: featureName.trim(),
      quantity: 1,
      description:
        benefitRow?.description || `Recurso de classe concedido no nível ${safeLevel}.`,
    });
    icon = "Package";
    if (norm.includes("grimorio") || norm.includes("familiar") || norm.includes("magias")) {
      categoryTag = "magic";
    }
  }

  // 2p. Perícias reconhecidas no texto (Percepção, Gazúas, Rastreador, Ocultismo, etc.)
  for (const [alias, canonicalSkill] of Object.entries(CANONICAL_SKILL_ALIASES)) {
    if (alias.length < 5) continue;
    if (norm.includes(alias)) {
      pushUniqueEffect(effects, { type: "grant_skill", skillName: canonicalSkill });
      if (!icon) icon = "Eye";
    }
  }
  if (norm.includes("rastreador") || norm.includes("rastreamento")) {
    pushUniqueEffect(effects, { type: "grant_skill", skillName: "Survival" });
    if (!icon) icon = "Compass";
  }

  // 2q. Menção a imunidade na descrição da feature
  if (fullNorm.includes("imune a veneno") || fullNorm.includes("immune to poison")) {
    pushUniqueEffect(effects, { type: "grant_condition_immunity", conditionName: "Envenenado" });
  }
  if (fullNorm.includes("imune a medo") || fullNorm.includes("immune to fear")) {
    pushUniqueEffect(effects, { type: "grant_condition_immunity", conditionName: "Amedrontado" });
  }

  // Fallback seguro para nunca retornar lista vazia
  if (effects.length === 0) {
    effects.push({
      type: "narrative",
      summary: featureName.trim() || benefitRow?.description || `Habilidade de Nível ${safeLevel}`,
    });
  }

  return {
    effects,
    activationType,
    resourceConfig,
    icon,
    categoryTag,
  };
}

interface ExtractedMilestone {
  level: number;
  name: string;
  description: string;
  compiled: CompiledFeatureExtraction;
}

function collectClassMilestones(
  benefits: ClassBenefitRowInput[],
  keyAttr: SkillAttributeKey,
): { level1: ExtractedMilestone[]; progression: ExtractedMilestone[] } {
  const sorted = [...benefits].sort((a, b) => a.level - b.level);
  const level1: ExtractedMilestone[] = [];
  const progression: ExtractedMilestone[] = [];
  const seenNames = new Set<string>();

  for (const row of sorted) {
    const advantages = (row.benefits.advantages ?? []).filter((a) => a.trim().length > 0);

    // Primeiro extrai os grants/efeitos estruturados explícitos da linha
    const rowStructured = extractEffectsFromBenefitFeature(
      advantages[0] ?? `Marco Nível ${row.level}`,
      row.level,
      row.benefits,
      keyAttr,
      { includeRowStats: true },
    );

    if (advantages.length === 0) {
      const hasRealEffect = rowStructured.effects.some((e) => e.type !== "narrative");
      if (hasRealEffect) {
        const milestone: ExtractedMilestone = {
          level: row.level,
          name: `Domínio Nível ${row.level}`,
          description: row.benefits.description || `Progressão da classe no nível ${row.level}.`,
          compiled: rowStructured,
        };
        if (row.level === 1) level1.push(milestone);
        else progression.push(milestone);
      }
      continue;
    }

    advantages.forEach((adv, idx) => {
      const normKey = normalizeLookupKey(adv);
      if (seenNames.has(normKey)) return;
      seenNames.add(normKey);

      const compiled =
        idx === 0
          ? rowStructured
          : extractEffectsFromBenefitFeature(adv, row.level, row.benefits, keyAttr, {
              includeRowStats: false,
            });

      const milestone: ExtractedMilestone = {
        level: row.level,
        name: adv.trim(),
        description: row.benefits.description || `${adv.trim()} (Nível ${row.level}).`,
        compiled,
      };
      if (row.level === 1) level1.push(milestone);
      else progression.push(milestone);
    });
  }

  return { level1, progression };
}

function compileBenefitsOnlyTree(
  rpgClass: { name: string; description?: string | null },
  benefits: ClassBenefitRowInput[],
  customBranchNames?: string[],
  layoutMode: "radial" | "vertical" = "radial",
): SkillTreeBlueprint {
  const keyAttr = inferKeyAttribute(rpgClass.name, benefits);
  const { level1, progression } = collectClassMilestones(benefits, keyAttr);
  const classSlug = toSlug(rpgClass.name) || "classe";

  const nodes: SkillTreeBlueprintNode[] = [];
  const edges: SkillTreeBlueprintEdge[] = [];

  // Raiz (Nv 1)
  const rootSlug = `${classSlug}_root`;
  const rootEffects: SkillNodeEffect[] = [];
  const rootFeatures: string[] = [];

  for (const m of level1) {
    rootFeatures.push(m.name);
    for (const eff of m.compiled.effects) {
      // Evita inflar demais o HP/Mana da Raiz no Nv 1 (limita a 1 de cada)
      if (eff.type === "stat_bonus" && (eff.stat === "hp_max" || eff.stat === "mana_max")) {
        pushUniqueEffect(rootEffects, { ...eff, value: Math.min(4, eff.value) });
      } else {
        pushUniqueEffect(rootEffects, eff);
      }
    }
  }
  if (rootEffects.length === 0) {
    rootEffects.push({
      type: "narrative",
      summary: `Vocação inicial de ${rpgClass.name}.`,
    });
  }

  nodes.push({
    slug: rootSlug,
    name: rootFeatures[0] || `Essência de ${rpgClass.name}`,
    description:
      rootFeatures.length > 0
        ? `Fundamentos de ${rpgClass.name}: ${rootFeatures.join(" · ")}.`
        : rpgClass.description || `Fundamentos iniciais da classe ${rpgClass.name}.`,
    icon: level1[0]?.compiled.icon || "Sparkles",
    nodeType: "root",
    branchName: "Origem",
    branchColor: "#a855f7",
    x: 0,
    y: 0,
    tier: 1,
    minLevel: 1,
    pointCost: 0,
    maxRank: 1,
    exclusiveGroup: null,
    prerequisiteMode: "any",
    activationType: "passive",
    resourceConfig: {},
    effects: rootEffects.slice(0, 6),
  });

  // Define 2 (ou até 3) caminhos exclusivos
  const palette = ["#f97316", "#06b6d4", "#a855f7"];
  const defaultBranchIcons = ["Swords", "Compass", "Sparkles"];
  const branchNames =
    customBranchNames && customBranchNames.length >= 2
      ? customBranchNames.slice(0, 3)
      : ["Trilha de Combate", "Trilha de Maestria"];

  // Se não houver marcos de progressão além do Nv 1, cria 2 trilhas estruturadas com bônus reais
  if (progression.length === 0) {
    branchNames.forEach((bName, idx) => {
      const bSlug = toSlug(bName) || `ramo_${idx + 1}`;
      const kSlug = `${classSlug}_${bSlug}_path`;
      const mSlug = `${classSlug}_${bSlug}_minor`;
      const nSlug = `${classSlug}_${bSlug}_notable`;
      const color = palette[idx % palette.length];
      const icon = defaultBranchIcons[idx % defaultBranchIcons.length];

      nodes.push(
        {
          slug: kSlug,
          name: bName,
          description: `Especialização exclusiva de ${rpgClass.name} focada em ${bName}.`,
          icon,
          nodeType: "keystone",
          branchName: bName,
          branchColor: color,
          x: 0,
          y: 0,
          tier: 1,
          minLevel: 1,
          pointCost: 1,
          maxRank: 1,
          exclusiveGroup: "path_tier_1",
          prerequisiteMode: "any",
          activationType: "passive",
          resourceConfig: {},
          effects: [
            {
              type: "attribute_bonus",
              attribute: idx === 0 ? keyAttr : "vigor",
              value: 1,
              perRank: false,
            },
          ],
        },
        {
          slug: mSlug,
          name: `Aprimoramento de ${bName}`,
          description: `Evolução progressiva da trilha ${bName}.`,
          icon: "Sparkles",
          nodeType: "minor",
          branchName: bName,
          branchColor: color,
          x: 0,
          y: 0,
          tier: 2,
          minLevel: 2,
          pointCost: 1,
          maxRank: 2,
          exclusiveGroup: null,
          prerequisiteMode: "any",
          activationType: "passive",
          resourceConfig: {},
          effects: [
            {
              type: "stat_bonus",
              stat: idx === 0 ? "hp_max" : "mana_max",
              value: 3,
              perRank: true,
            },
          ],
        },
        {
          slug: nSlug,
          name: `Técnica Suprema de ${bName}`,
          description: `Habilidade assinatura da trilha ${bName}.`,
          icon: "Zap",
          nodeType: "notable",
          branchName: bName,
          branchColor: color,
          x: 0,
          y: 0,
          tier: 3,
          minLevel: 5,
          pointCost: 1,
          maxRank: 1,
          exclusiveGroup: null,
          prerequisiteMode: "any",
          activationType: "active",
          resourceConfig: {
            actionCost: 2,
            usesPerRest: 2,
            restType: "short",
            attackExpression: `1d20+@${keyAttr}`,
            damageExpression: `2d6+@${keyAttr}`,
          },
          effects: [{ type: "roll_modifier", scope: "attack", expression: "+2", label: bName }],
        },
      );

      edges.push(
        { sourceSlug: rootSlug, targetSlug: kSlug },
        { sourceSlug: kSlug, targetSlug: mSlug },
        { sourceSlug: mSlug, targetSlug: nSlug },
      );
    });
  } else {
    // Distribui todos os marcos reais entre os ramos exclusivos mantendo ordem de nível
    const branchCount = branchNames.length;
    const buckets: ExtractedMilestone[][] = Array.from({ length: branchCount }, () => []);

    progression.forEach((m, idx) => {
      // Direciona ofensivo -> ramo 0, defensivo/mágico/utilidade -> ramo 1 (ou balanceia)
      let targetIdx = idx % branchCount;
      if (branchCount === 2) {
        if (m.compiled.categoryTag === "offensive" && buckets[0].length <= buckets[1].length + 1) {
          targetIdx = 0;
        } else if (
          (m.compiled.categoryTag === "defensive" || m.compiled.categoryTag === "magic") &&
          buckets[1].length <= buckets[0].length + 1
        ) {
          targetIdx = 1;
        }
      }
      buckets[targetIdx].push(m);
    });

    // Garante que nenhum ramo fique vazio caso haja poucos marcos
    for (let i = 0; i < branchCount; i++) {
      if (buckets[i].length === 0) {
        buckets[i].push({
          level: 2,
          name: `Especialização ${branchNames[i]}`,
          description: `Caminho dedicado a ${branchNames[i]}.`,
          compiled: {
            effects: [{ type: "attribute_bonus", attribute: keyAttr, value: 1, perRank: false }],
            categoryTag: i === 0 ? "offensive" : "utility",
          },
        });
      }
    }

    buckets.forEach((bucket, branchIdx) => {
      const bName = branchNames[branchIdx];
      const color = palette[branchIdx % palette.length];
      let prevSlug = rootSlug;

      bucket.forEach((milestone, stepIdx) => {
        const isFirst = stepIdx === 0;
        const isLast = stepIdx === bucket.length - 1 && bucket.length >= 3;
        const slug = `${classSlug}_b${branchIdx + 1}_lvl_${milestone.level}_${stepIdx}_${toSlug(milestone.name).slice(0, 24)}`;
        const tier = Math.max(1, Math.min(4, isFirst ? 1 : Math.ceil(milestone.level / 4)));

        nodes.push({
          slug,
          name: milestone.name,
          description: milestone.description,
          icon:
            milestone.compiled.icon ||
            (isLast ? "Crown" : defaultBranchIcons[branchIdx % defaultBranchIcons.length]),
          nodeType: isFirst || isLast ? "keystone" : milestone.level >= 5 ? "notable" : "minor",
          branchName: bName,
          branchColor: color,
          x: 0,
          y: 0,
          tier,
          minLevel: isFirst ? 1 : Math.max(1, milestone.level),
          pointCost: isLast && milestone.level >= 10 ? 2 : 1,
          maxRank: 1,
          exclusiveGroup: isFirst ? "path_tier_1" : null,
          prerequisiteMode: "any",
          activationType: milestone.compiled.activationType ?? "passive",
          resourceConfig: milestone.compiled.resourceConfig ?? {},
          effects: milestone.compiled.effects,
        });

        edges.push({ sourceSlug: prevSlug, targetSlug: slug });
        prevSlug = slug;
      });
    });
  }

  return finalizeBlueprint(
    {
      name: `Árvore de ${rpgClass.name}`,
      description:
        rpgClass.description ||
        `Árvore de habilidades compilada a partir da progressão de ${rpgClass.name}.`,
      layoutMode,
      pointsPerLevel: 1,
      nodes,
      edges,
    },
    layoutMode,
  );
}

function finalizeBlueprint(
  blueprint: SkillTreeBlueprint,
  layoutMode: "radial" | "vertical",
): SkillTreeBlueprint {
  // Garante DAG acíclico (remove qualquer aresta que feche ciclo, caso ocorra)
  const check = detectCycle(
    blueprint.nodes.map((n) => ({ id: n.slug })),
    blueprint.edges.map((e) => ({ sourceNodeId: e.sourceSlug, targetNodeId: e.targetSlug })),
  );
  const safeEdges = check.hasCycle
    ? blueprint.edges.filter((e) => !check.cycleNodeIds.includes(e.targetSlug))
    : blueprint.edges;

  const layouted = applyLayout(
    blueprint.nodes.map((n) => ({ ...n, id: n.slug })),
    safeEdges.map((e) => ({ sourceNodeId: e.sourceSlug, targetNodeId: e.targetSlug })),
    layoutMode,
  );

  return {
    ...blueprint,
    layoutMode,
    nodes: layouted.map(({ id: _id, ...rest }) => rest),
    edges: safeEdges,
  };
}

/**
 * Compila a Árvore de Habilidades de uma classe combinando seus `class_level_benefits`
 * reais com a estrutura pré-ramificada de caminhos exclusivos (`OU`).
 *
 * - `"hybrid"` (padrão): preserva os slugs estáveis e caminhos exclusivos do arquétipo
 *   e enriquece Raiz + ramos com os efeitos reais compilados de `class_level_benefits`.
 *   Para classes 100% custom/homebrew sem arquétipo, compila diretamente dos benefícios.
 * - `"benefits_only"`: gera árvore 100% derivada de `class_level_benefits`.
 * - `"template"`: retorna o template pré-ramificado puro de `templates.ts`.
 */
export function compileClassSkillTreeFromBenefits(
  rpgClass: { name: string; description?: string | null },
  benefits: ClassBenefitRowInput[],
  options?: CompileSkillTreeOptions,
): SkillTreeBlueprint {
  const mode: SkillTreeCompileMode = options?.mode ?? "hybrid";
  const layoutMode: "radial" | "vertical" = options?.layoutMode ?? "radial";

  if (mode === "template") {
    const pure = resolveDefaultSkillTreeBlueprint(rpgClass.name, benefits);
    return finalizeBlueprint(pure, layoutMode);
  }

  if (mode === "benefits_only") {
    return compileBenefitsOnlyTree(rpgClass, benefits, options?.customBranchNames, layoutMode);
  }

  // Modo "hybrid"
  const archetype = findMatchingArchetypeBlueprint(rpgClass.name);
  if (!archetype) {
    return compileBenefitsOnlyTree(rpgClass, benefits, options?.customBranchNames, layoutMode);
  }

  // Clona profundamente preservando todos os slugs e exclusiveGroup originais
  const clonedNodes: SkillTreeBlueprintNode[] = archetype.nodes.map((n) => ({
    ...n,
    resourceConfig: { ...(n.resourceConfig ?? {}) },
    effects: [...(n.effects ?? [])],
  }));
  const clonedEdges: SkillTreeBlueprintEdge[] = archetype.edges.map((e) => ({ ...e }));

  // Se vieram nomes de subclasses customizadas (ex.: D&D 5e API), aplica aos ramos sem mudar slugs
  if (options?.customBranchNames && options.customBranchNames.length > 0) {
    const distinctBranches = Array.from(
      new Set(
        clonedNodes
          .filter((n) => n.nodeType !== "root" && n.branchName)
          .map((n) => n.branchName as string),
      ),
    );
    const branchRenameMap = new Map<string, string>();
    distinctBranches.forEach((origName, idx) => {
      const custom = options.customBranchNames?.[idx];
      if (custom && custom.trim()) {
        branchRenameMap.set(origName, custom.trim());
      }
    });
    for (const node of clonedNodes) {
      if (node.branchName && branchRenameMap.has(node.branchName)) {
        node.branchName = branchRenameMap.get(node.branchName)!;
      }
    }
  }

  if (benefits.length === 0) {
    return finalizeBlueprint(
      {
        ...archetype,
        name: `Árvore de ${rpgClass.name}`,
        nodes: clonedNodes,
        edges: clonedEdges,
      },
      layoutMode,
    );
  }

  const keyAttr = inferKeyAttribute(rpgClass.name, benefits);
  const { level1, progression } = collectClassMilestones(benefits, keyAttr);

  // 1. Enriquecer Raiz (Nv 1) com assinatura real do Nv 1 (balanceada, sem duplicar efeitos)
  const rootNode = clonedNodes.find((n) => n.nodeType === "root");
  if (rootNode && level1.length > 0) {
    const l1Names = level1.map((m) => m.name).slice(0, 3);
    for (const m of level1) {
      for (const eff of m.compiled.effects) {
        if (eff.type === "narrative") continue;
        // Evita inflar HP/Mana da Raiz no modo híbrido (mantém valores compactos)
        if (eff.type === "stat_bonus" && (eff.stat === "hp_max" || eff.stat === "mana_max")) {
          if (rootNode.effects.some((e) => e.type === "stat_bonus" && e.stat === eff.stat)) {
            continue;
          }
          pushUniqueEffect(rootNode.effects, { ...eff, value: Math.min(3, eff.value) });
          continue;
        }
        pushUniqueEffect(rootNode.effects, eff);
      }
    }
    const signatureNote = `Inclui fundamentos de Nv 1: ${l1Names.join(", ")}.`;
    if (!rootNode.description?.includes(l1Names[0])) {
      rootNode.description = rootNode.description
        ? `${rootNode.description} ${signatureNote}`
        : signatureNote;
    }
  }

  // 2. Enriquecer nós dos ramos com os marcos reais mais impactantes (efeitos não-narrativos)
  const impactfulMilestones = progression.filter((m) =>
    m.compiled.effects.some((e) => e.type !== "narrative"),
  );

  // Agrupa nós elegíveis por ramo (notable -> minor_b -> apex_a -> minor_a)
  const branchNames = Array.from(
    new Set(
      clonedNodes
        .filter((n) => n.nodeType !== "root" && n.branchName)
        .map((n) => n.branchName as string),
    ),
  );

  if (impactfulMilestones.length > 0 && branchNames.length > 0) {
    const notableNodes = clonedNodes.filter((n) => n.nodeType === "notable");
    const minorNodes = clonedNodes.filter((n) => n.nodeType === "minor");
    const apexNodes = clonedNodes.filter(
      (n) => n.nodeType === "keystone" && n.exclusiveGroup !== "path_tier_1",
    );

    const priorityTargets = [...notableNodes, ...apexNodes, ...minorNodes];
    const usedMilestones = new Set<string>();

    // Primeiro aloca habilidades ativas/reações e unlocks de círculo nos nós `notable` e `apex`
    const activeOrCircle = impactfulMilestones.filter(
      (m) =>
        m.compiled.activationType === "active" ||
        m.compiled.activationType === "reaction" ||
        m.compiled.effects.some(
          (e) => e.type === "spell_circle_unlock" || e.type === "grant_item",
        ),
    );
    const passiveMilestones = impactfulMilestones.filter((m) => !activeOrCircle.includes(m));
    const orderedMilestones = [...activeOrCircle, ...passiveMilestones];

    let targetCursor = 0;
    for (const milestone of orderedMilestones) {
      if (targetCursor >= priorityTargets.length) break;
      const key = normalizeLookupKey(milestone.name);
      if (usedMilestones.has(key)) continue;
      usedMilestones.add(key);

      const target = priorityTargets[targetCursor++];
      let addedReal = false;

      for (const eff of milestone.compiled.effects) {
        if (eff.type === "narrative") continue;
        // Evita sobrepor atributo/hp excessivo se já houver bônus no nó
        if (
          eff.type === "stat_bonus" &&
          (eff.stat === "hp_max" || eff.stat === "mana_max") &&
          target.effects.some((e) => e.type === "stat_bonus" && e.stat === eff.stat)
        ) {
          continue;
        }
        const beforeLen = target.effects.length;
        pushUniqueEffect(target.effects, eff);
        if (target.effects.length > beforeLen) addedReal = true;
      }

      // Promove nó passivo (notable/apex) se o marco trouxer fórmula real de habilidade ativa/reação
      if (
        (milestone.compiled.activationType === "active" ||
          milestone.compiled.activationType === "reaction") &&
        milestone.compiled.resourceConfig &&
        target.nodeType !== "minor"
      ) {
        if (target.activationType === "passive") {
          target.activationType = milestone.compiled.activationType;
        }
        target.resourceConfig = {
          ...milestone.compiled.resourceConfig,
          ...target.resourceConfig,
          attackExpression:
            target.resourceConfig.attackExpression ??
            milestone.compiled.resourceConfig.attackExpression,
          damageExpression:
            target.resourceConfig.damageExpression ??
            milestone.compiled.resourceConfig.damageExpression,
          damageType:
            target.resourceConfig.damageType ?? milestone.compiled.resourceConfig.damageType,
        };
        addedReal = true;
      }

      if (addedReal) {
        const tag = `Marco da classe (Nv ${milestone.level}): ${milestone.name}.`;
        if (!target.description?.includes(milestone.name)) {
          target.description = target.description ? `${target.description} ${tag}` : tag;
        }
      }
    }
  }

  return finalizeBlueprint(
    {
      ...archetype,
      name: `Árvore de ${rpgClass.name}`,
      description:
        rpgClass.description || archetype.description || `Árvore de habilidades de ${rpgClass.name}.`,
      nodes: clonedNodes,
      edges: clonedEdges,
    },
    layoutMode,
  );
}
