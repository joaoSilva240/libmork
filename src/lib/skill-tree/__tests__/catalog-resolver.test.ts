import { describe, it, expect } from "vitest";
import {
  CANONICAL_CONDITION_ALIASES,
  CANONICAL_SKILL_ALIASES,
  isConditionImmune,
  normalizeLookupKey,
  resolveConditionCanonicalName,
  resolveSkillNameCandidates,
} from "../catalog-resolver";
import { computeSkillTreeEffects } from "../engine";
import type { SkillTreeNodeDTO } from "../types";

function makeNode(overrides: Partial<SkillTreeNodeDTO> & { id: string }): SkillTreeNodeDTO {
  return {
    treeId: "tree-1",
    slug: overrides.id,
    name: overrides.id,
    description: null,
    icon: "Sparkles",
    nodeType: "minor",
    branchName: "Geral",
    branchColor: "#8b5cf6",
    x: 0,
    y: 0,
    tier: 1,
    minLevel: 1,
    pointCost: 1,
    maxRank: 1,
    exclusiveGroup: null,
    prerequisiteMode: "any",
    activationType: "passive",
    resourceConfig: {},
    effects: [],
    ...overrides,
  };
}

describe("catalog-resolver — Mapeamento Bilíngue PT-BR ↔ EN", () => {
  it("normaliza acentos, caixa alta e espaços extras", () => {
    expect(normalizeLookupKey("  Percepção  ")).toBe("percepcao");
    expect(normalizeLookupKey("MÃOS   LEVES")).toBe("maos leves");
  });

  it("resolve todas as perícias PT-BR comuns para os nomes canônicos em inglês do banco", () => {
    const cases: Array<[string, string]> = [
      ["Furtividade", "Stealth"],
      ["Percepção", "Perception"],
      ["Ladinagem", "Sleight of Hand"],
      ["Gazúas", "Sleight of Hand"],
      ["Arcanismo", "Arcana"],
      ["Ocultismo", "Arcana"],
      ["Atletismo", "Athletics"],
      ["Sobrevivência", "Survival"],
      ["Atuação", "Performance"],
      ["Diplomacia", "Persuasion"],
      ["Intimidação", "Intimidation"],
      ["Medicina", "Medicine"],
      ["Natureza", "Nature"],
      ["Religião", "Religion"],
      ["Acrobacia", "Acrobatics"],
      ["Enganação", "Deception"],
      ["Intuição", "Insight"],
      ["Investigação", "Investigation"],
      ["História", "History"],
      ["Adestrar Animais", "Animal Handling"],
    ];

    for (const [ptName, expectedEn] of cases) {
      const candidates = resolveSkillNameCandidates(ptName);
      expect(candidates).toContain(ptName);
      expect(candidates).toContain(expectedEn);
    }

    // Garante cobertura das 18 perícias canônicas distintas
    const uniqueSkills = new Set(Object.values(CANONICAL_SKILL_ALIASES));
    expect(uniqueSkills.size).toBe(18);
  });

  it("não duplica candidato quando o nome já está em inglês canônico", () => {
    expect(resolveSkillNameCandidates("Stealth")).toEqual(["Stealth"]);
  });

  it("resolve condições PT-BR ↔ EN e valida imunidades sem falsos positivos", () => {
    expect(resolveConditionCanonicalName("Envenenado")).toBe("Poisoned");
    expect(resolveConditionCanonicalName("Amedrontado")).toBe("Frightened");
    expect(resolveConditionCanonicalName("Paralisado")).toBe("Paralyzed");
    expect(resolveConditionCanonicalName("Queimando")).toBe("queimando");

    const uniqueConditions = new Set(Object.values(CANONICAL_CONDITION_ALIASES));
    expect(uniqueConditions.size).toBe(15);

    const immunities = [
      { conditionName: "Envenenado" },
      { conditionName: "Amedrontado" },
      { conditionName: "Queimando" },
    ];

    expect(isConditionImmune("Poisoned", immunities)).toBe(true);
    expect(isConditionImmune("envenenado", immunities)).toBe(true);
    expect(isConditionImmune("Frightened", immunities)).toBe(true);
    expect(isConditionImmune("QUEIMANDO", immunities)).toBe(true);
    expect(isConditionImmune("Paralyzed", immunities)).toBe(false);
    expect(isConditionImmune("Blinded", immunities)).toBe(false);
  });
});

describe("computeSkillTreeEffects — Taxonomia Expandida (Fase 1)", () => {
  it("agrega grant_item, armor_class, spell_circle_unlock e usesRemaining corretamente", () => {
    const nodes: SkillTreeNodeDTO[] = [
      makeNode({
        id: "n_root",
        name: "Treinamento Marcial",
        nodeType: "root",
        pointCost: 0,
        effects: [
          {
            type: "grant_item",
            itemName: "Kit de Alquimista",
            quantity: 1,
            description: "Ferramentas de bancada para poções",
          },
          {
            type: "stat_bonus",
            stat: "armor_class",
            value: 2,
            perRank: false,
          },
        ],
      }),
      makeNode({
        id: "n_spell",
        name: "Grimório Superior",
        maxRank: 2,
        effects: [
          { type: "spell_circle_unlock", maxCircle: 2 },
          { type: "spell_circle_unlock", maxCircle: 4 },
          {
            type: "grant_item",
            itemName: "Frasco de Fogo Alquímico",
            quantity: 2,
            hitRoll: "1d20 + @destreza",
            damageRoll: "2d6",
          },
        ],
      }),
      makeNode({
        id: "n_active",
        name: "Golpe Devastador",
        activationType: "active",
        resourceConfig: {
          manaCost: 3,
          usesPerRest: 2,
          restType: "short",
          attackExpression: "1d20 + @forca",
          damageExpression: "2d8 + @forca",
          damageType: "cortante",
        },
        effects: [],
      }),
    ];

    const summary = computeSkillTreeEffects(nodes, [
      { nodeId: "n_root", rank: 1 },
      { nodeId: "n_spell", rank: 1 },
      { nodeId: "n_active", rank: 1, usesRemaining: 1 },
    ]);

    expect(summary.statBonuses.armor_class).toBe(2);
    expect(summary.maxSpellCircleUnlocked).toBe(4);
    expect(summary.grantedItems).toHaveLength(2);
    expect(summary.grantedItems[0]).toMatchObject({
      itemName: "Kit de Alquimista",
      quantity: 1,
      sourceNodeId: "n_root",
    });
    expect(summary.grantedItems[1]).toMatchObject({
      itemName: "Frasco de Fogo Alquímico",
      quantity: 2,
      hitRoll: "1d20 + @destreza",
      damageRoll: "2d6",
    });
    expect(summary.activeAbilities).toHaveLength(1);
    expect(summary.activeAbilities[0]).toMatchObject({
      nodeId: "n_active",
      usesRemaining: 1,
      resourceConfig: {
        manaCost: 3,
        usesPerRest: 2,
        restType: "short",
        attackExpression: "1d20 + @forca",
        damageExpression: "2d8 + @forca",
        damageType: "cortante",
      },
    });
  });
});
