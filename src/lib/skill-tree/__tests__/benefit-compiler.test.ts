import { describe, it, expect } from "vitest";
import { PF2E_CLASSES } from "@/lib/content/pf2e-classes";
import {
  compileClassSkillTreeFromBenefits,
  extractEffectsFromBenefitFeature,
} from "../benefit-compiler";
import { detectCycle } from "../engine";
import { INITIAL_ABILITY_TEMPLATES } from "../initial-ability-templates";
import { findMatchingArchetypeBlueprint } from "../templates";
import type { ClassLevelBenefit } from "@/types";

describe("benefit-compiler — Extração Semântica (PT-BR / EN)", () => {
  it("extrai efeitos reais para todas as assinaturas clássicas de RPG", () => {
    const sneak1 = extractEffectsFromBenefitFeature("Ataque Furtivo (+1d6)", 1, null, "destreza");
    expect(sneak1.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "roll_modifier", scope: "damage", expression: "+1d6" }),
        expect.objectContaining({ type: "grant_skill", skillName: "Stealth" }),
      ]),
    );

    const movement = extractEffectsFromBenefitFeature("Movimento Místico (+3m)", 3, null, "destreza");
    expect(movement.effects).toContainEqual(
      expect.objectContaining({ type: "stat_bonus", stat: "speed", value: 3 }),
    );

    const armor = extractEffectsFromBenefitFeature("Mestre em Armaduras", 11, null, "forca");
    expect(armor.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "stat_bonus", stat: "armor_class", value: 2 }),
        expect.objectContaining({ type: "stat_bonus", stat: "block", value: 1 }),
      ]),
    );

    const will = extractEffectsFromBenefitFeature("Mestre em Vontade", 9, null, "empatia");
    expect(will.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "roll_modifier", scope: "save", expression: "+2" }),
        expect.objectContaining({ type: "grant_condition_immunity", conditionName: "Amedrontado" }),
      ]),
    );

    const rage = extractEffectsFromBenefitFeature("Fúria Primal", 1, null, "forca");
    expect(rage.activationType).toBe("active");
    expect(rage.resourceConfig?.usesPerRest).toBeGreaterThan(0);
    expect(rage.resourceConfig?.damageExpression).toBeTruthy();

    const opp = extractEffectsFromBenefitFeature("Ataque de Oportunidade", 1, null, "forca");
    expect(opp.activationType).toBe("reaction");
    expect(opp.resourceConfig?.attackExpression).toBe("1d20+@forca");

    const flurry = extractEffectsFromBenefitFeature("Rajada de Golpes", 1, null, "destreza");
    expect(flurry.activationType).toBe("active");
    expect(flurry.resourceConfig?.damageExpression).toContain("@destreza");

    const spellstrike = extractEffectsFromBenefitFeature("Golpe Mágico", 1, null, "inteligencia");
    expect(spellstrike.activationType).toBe("active");
    expect(spellstrike.resourceConfig?.manaCost).toBeGreaterThan(0);

    const hunt = extractEffectsFromBenefitFeature("Caçar Presa", 1, null, "destreza");
    expect(hunt.activationType).toBe("active");
    expect(hunt.effects).toContainEqual(
      expect.objectContaining({ type: "grant_skill", skillName: "Survival" }),
    );

    const circle3 = extractEffectsFromBenefitFeature("Magias de 3º Círculo", 5, null, "inteligencia");
    expect(circle3.effects).toContainEqual(
      expect.objectContaining({ type: "spell_circle_unlock", maxCircle: 3 }),
    );

    const familiar = extractEffectsFromBenefitFeature("Familiar Mágico", 1, null, "inteligencia");
    expect(familiar.effects).toContainEqual(
      expect.objectContaining({ type: "grant_item", itemName: "Familiar Mágico", quantity: 1 }),
    );

    const perception = extractEffectsFromBenefitFeature("Mestre em Percepção", 7, null, "destreza");
    expect(perception.effects).toContainEqual(
      expect.objectContaining({ type: "grant_skill", skillName: "Perception" }),
    );

    const lockpick = extractEffectsFromBenefitFeature("Especialista em Gazúas", 3, null, "destreza");
    expect(lockpick.effects).toContainEqual(
      expect.objectContaining({ type: "grant_skill", skillName: "Sleight of Hand" }),
    );
  });

  it("extrai campos estruturados explícitos de ClassLevelBenefit (items_granted, armor_class_bonus, structured_effects)", () => {
    const benefit: ClassLevelBenefit = {
      armor_class_bonus: 2,
      block_bonus: 1,
      speed_bonus: 3,
      items_granted: [
        {
          name: "Amuleto do Guardião",
          quantity: 1,
          description: "Relíquia de classe",
        },
      ],
      structured_effects: [{ type: "spell_circle_unlock", maxCircle: 2 }],
    };

    const res = extractEffectsFromBenefitFeature("Bênção da Relíquia", 3, benefit, "empatia");
    expect(res.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "stat_bonus", stat: "armor_class", value: 2 }),
        expect.objectContaining({ type: "stat_bonus", stat: "block", value: 1 }),
        expect.objectContaining({ type: "stat_bonus", stat: "speed", value: 3 }),
        expect.objectContaining({ type: "grant_item", itemName: "Amuleto do Guardião", quantity: 1 }),
        expect.objectContaining({ type: "spell_circle_unlock", maxCircle: 2 }),
      ]),
    );
  });
});

describe("benefit-compiler — Compilação Híbrida (PF2e, D&D 5e e Homebrew)", () => {
  it("compila todas as 23 classes PF2e em modo híbrido com 0 ciclos, caminhos exclusivos OU e slugs estáveis", () => {
    expect(PF2E_CLASSES.length).toBeGreaterThanOrEqual(20);

    for (const def of PF2E_CLASSES) {
      const benefits = def.levels.map((lvl) => ({
        level: lvl.level,
        benefits: {
          hp_bonus: lvl.hpBonus,
          mana_bonus: lvl.manaBonus,
          attribute_bonuses: lvl.attributeBonuses,
          extra_trained_skills: lvl.extraTrainedSkills,
          advantages: lvl.advantages,
          skills_granted: lvl.skillsGranted,
          spells_granted: lvl.spellsGranted,
          description: lvl.description,
        } as ClassLevelBenefit,
      }));

      const compiled = compileClassSkillTreeFromBenefits(
        { name: def.name, description: def.description },
        benefits,
        { mode: "hybrid" },
      );

      // 0 ciclos
      const cycleCheck = detectCycle(
        compiled.nodes.map((n) => ({ id: n.slug })),
        compiled.edges.map((e) => ({ sourceNodeId: e.sourceSlug, targetNodeId: e.targetSlug })),
      );
      expect(cycleCheck.hasCycle).toBe(false);

      // 1 nó root gratuito
      const roots = compiled.nodes.filter((n) => n.nodeType === "root");
      expect(roots).toHaveLength(1);
      expect(roots[0].pointCost).toBe(0);

      // Caminhos exclusivos OU preservados
      const tier1Exclusive = compiled.nodes.filter((n) => n.exclusiveGroup === "path_tier_1");
      expect(tier1Exclusive.length).toBeGreaterThanOrEqual(2);

      // Slugs compatíveis com o arquétipo base (para não quebrar alocações existentes)
      const baseArchetype = findMatchingArchetypeBlueprint(def.name);
      if (baseArchetype) {
        const compiledSlugs = new Set(compiled.nodes.map((n) => n.slug));
        for (const baseNode of baseArchetype.nodes) {
          expect(compiledSlugs.has(baseNode.slug)).toBe(true);
        }
      }
    }
  });

  it("aplica nomes de subclasses D&D 5e via customBranchNames sem alterar slugs", () => {
    const basePaladin = findMatchingArchetypeBlueprint("Paladino");
    expect(basePaladin).not.toBeNull();

    const compiled = compileClassSkillTreeFromBenefits(
      { name: "Paladino", description: "Campeão sagrado" },
      [
        {
          level: 1,
          benefits: { advantages: ["Destruição Divina", "Mestre em Armaduras"] },
        },
        {
          level: 5,
          benefits: { advantages: ["Ataque Extra", "Magias de 2º Círculo"] },
        },
      ],
      {
        mode: "hybrid",
        customBranchNames: ["Juramento da Devoção", "Juramento da Vingança"],
      },
    );

    const branchNames = new Set(compiled.nodes.map((n) => n.branchName));
    expect(branchNames.has("Juramento da Devoção")).toBe(true);
    expect(branchNames.has("Juramento da Vingança")).toBe(true);

    // Slugs originais mantidos
    const compiledSlugs = new Set(compiled.nodes.map((n) => n.slug));
    for (const node of basePaladin!.nodes) {
      expect(compiledSlugs.has(node.slug)).toBe(true);
    }
  });

  it("compila classe 100% customizada/homebrew gerando 2 caminhos exclusivos e efeitos reais", () => {
    const compiled = compileClassSkillTreeFromBenefits(
      {
        name: "Cronomante do Abismo",
        description: "Manipulador do fluxo temporal.",
      },
      [
        {
          level: 1,
          benefits: {
            advantages: ["Grimório do Tempo", "Mestre em Percepção"],
            mana_bonus: 4,
          },
        },
        {
          level: 3,
          benefits: {
            advantages: ["Magias de 2º Círculo", "Ataque de Oportunidade Temporal"],
          },
        },
        {
          level: 5,
          benefits: {
            advantages: ["Evasão Temporal", "Golpe Mágico"],
          },
        },
        {
          level: 9,
          benefits: {
            advantages: ["Mestre em Vontade", "Magias de 5º Círculo"],
          },
        },
      ],
      { mode: "hybrid" },
    );

    const cycleCheck = detectCycle(
      compiled.nodes.map((n) => ({ id: n.slug })),
      compiled.edges.map((e) => ({ sourceNodeId: e.sourceSlug, targetNodeId: e.targetSlug })),
    );
    expect(cycleCheck.hasCycle).toBe(false);

    const roots = compiled.nodes.filter((n) => n.nodeType === "root");
    expect(roots).toHaveLength(1);
    expect(roots[0].effects).toContainEqual(
      expect.objectContaining({ type: "grant_item", itemName: "Grimório do Tempo" }),
    );

    const tier1Exclusive = compiled.nodes.filter((n) => n.exclusiveGroup === "path_tier_1");
    expect(tier1Exclusive.length).toBe(2);

    const allEffects = compiled.nodes.flatMap((n) => n.effects);
    expect(allEffects).toContainEqual(
      expect.objectContaining({ type: "spell_circle_unlock", maxCircle: 5 }),
    );
    expect(allEffects).toContainEqual(
      expect.objectContaining({ type: "grant_condition_immunity", conditionName: "Amedrontado" }),
    );
    expect(compiled.nodes.some((n) => n.activationType === "reaction")).toBe(true);
  });

  it("fornece exatamente 24 ability_templates únicos cobrindo todas as 5 categorias", () => {
    expect(INITIAL_ABILITY_TEMPLATES).toHaveLength(24);
    const categories = new Set(INITIAL_ABILITY_TEMPLATES.map((t) => t.category));
    expect(categories).toEqual(new Set(["offensive", "defensive", "utility", "magic", "social"]));

    const names = new Set(INITIAL_ABILITY_TEMPLATES.map((t) => t.name.toLowerCase()));
    expect(names.size).toBe(24);
  });
});
