import { describe, it, expect } from "vitest";
import {
  computeCharacterStatsDelta,
  createEmptyAggregatedEffects,
  replaceClassSkillTree,
  SkillTreeServiceError,
} from "../skill-tree-service";
import { computeSkillTreeEffects, validateDraftCommit } from "@/lib/skill-tree/engine";
import type { SkillTreeEdgeDTO, SkillTreeNodeDTO } from "@/lib/skill-tree/types";

function makeNode(overrides: Partial<SkillTreeNodeDTO> & { id: string }): SkillTreeNodeDTO {
  return {
    treeId: "tree-1",
    slug: overrides.id,
    name: overrides.id,
    description: null,
    icon: "Sparkles",
    nodeType: "minor",
    branchName: "Vanguarda",
    branchColor: "#ef4444",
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

describe("skill-tree-service — Deltas Mecânicos, Respec e Validação de Ciclos", () => {
  it("aplica delta de efeitos em atributos/HP/Mana/Bloqueio e reverte exatamente ao original no respec", () => {
    const baseCharacter = {
      attributes: {
        forca: 12,
        destreza: 10,
        vigor: 11,
        inteligencia: 9,
        empatia: 8,
        sorte: 10,
      },
      hitPointsMax: 24,
      hitPointsCurrent: 20,
      manaPointsMax: 10,
      manaPointsCurrent: 8,
      block: 2,
      deathStatus: "alive",
    };

    const nodes: SkillTreeNodeDTO[] = [
      makeNode({ id: "root", nodeType: "root", pointCost: 0 }),
      makeNode({
        id: "k_vanguard",
        nodeType: "keystone",
        exclusiveGroup: "path_tier_1",
        effects: [
          { type: "attribute_bonus", attribute: "forca", value: 2, perRank: false },
          { type: "stat_bonus", stat: "block", value: 1, perRank: false },
        ],
      }),
      makeNode({
        id: "m_vital",
        maxRank: 3,
        minLevel: 2,
        effects: [
          { type: "stat_bonus", stat: "hp_max", value: 4, perRank: true },
          { type: "stat_bonus", stat: "mana_max", value: 2, perRank: true },
        ],
      }),
    ];

    const edges: SkillTreeEdgeDTO[] = [
      { id: "e1", treeId: "tree-1", sourceNodeId: "root", targetNodeId: "k_vanguard" },
      { id: "e2", treeId: "tree-1", sourceNodeId: "k_vanguard", targetNodeId: "m_vital" },
    ];

    // Passo 1: Alocação inicial (k_vanguard rank 1 + m_vital rank 1)
    const commit1 = validateDraftCommit({
      nodes,
      edges,
      level: 4,
      committedAllocations: [],
      draftAllocations: [
        { nodeId: "k_vanguard", rank: 1 },
        { nodeId: "m_vital", rank: 1 },
      ],
    });
    expect(commit1.valid).toBe(true);

    const emptyEffects = createEmptyAggregatedEffects();
    const effects1 = computeSkillTreeEffects(nodes, [
      { nodeId: "k_vanguard", rank: 1 },
      { nodeId: "m_vital", rank: 1 },
    ]);

    const afterStep1 = computeCharacterStatsDelta(baseCharacter, emptyEffects, effects1);
    expect(afterStep1.attributes.forca).toBe(14);
    expect(afterStep1.hitPointsMax).toBe(28);
    expect(afterStep1.hitPointsCurrent).toBe(24);
    expect(afterStep1.manaPointsMax).toBe(12);
    expect(afterStep1.manaPointsCurrent).toBe(10);
    expect(afterStep1.block).toBe(3);

    // Passo 2: Upgrade multi-rank m_vital (rank 1 -> rank 3) aplica apenas +8 HP e +4 Mana
    const effects2 = computeSkillTreeEffects(nodes, [
      { nodeId: "k_vanguard", rank: 1 },
      { nodeId: "m_vital", rank: 3 },
    ]);
    const afterStep2 = computeCharacterStatsDelta(
      { ...afterStep1, deathStatus: "alive" },
      effects1,
      effects2,
    );
    expect(afterStep2.attributes.forca).toBe(14); // não duplicou!
    expect(afterStep2.hitPointsMax).toBe(36); // 24 + 12
    expect(afterStep2.manaPointsMax).toBe(16); // 10 + 6
    expect(afterStep2.block).toBe(3);

    // Passo 3: Respec completo (effects2 -> emptyEffects) restaura valores base exatos
    const afterRespec = computeCharacterStatsDelta(
      { ...afterStep2, deathStatus: "alive" },
      effects2,
      emptyEffects,
    );
    expect(afterRespec.attributes).toEqual(baseCharacter.attributes);
    expect(afterRespec.hitPointsMax).toBe(baseCharacter.hitPointsMax);
    expect(afterRespec.hitPointsCurrent).toBeLessThanOrEqual(baseCharacter.hitPointsMax);
    expect(afterRespec.manaPointsMax).toBe(baseCharacter.manaPointsMax);
    expect(afterRespec.manaPointsCurrent).toBeLessThanOrEqual(baseCharacter.manaPointsMax);
    expect(afterRespec.block).toBe(baseCharacter.block);
  });

  it("não ressuscita personagem morto ao receber ganho de hp_max", () => {
    const deadChar = {
      attributes: { forca: 10, destreza: 10, vigor: 10, inteligencia: 10, empatia: 10, sorte: 10 },
      hitPointsMax: 20,
      hitPointsCurrent: 0,
      manaPointsMax: 5,
      manaPointsCurrent: 0,
      block: 0,
      deathStatus: "dead",
    };

    const nextEffects = createEmptyAggregatedEffects();
    nextEffects.statBonuses.hp_max = 6;

    const updated = computeCharacterStatsDelta(deadChar, createEmptyAggregatedEffects(), nextEffects);
    expect(updated.hitPointsMax).toBe(26);
    expect(updated.hitPointsCurrent).toBe(0);
  });

  it("rejeita ciclos e slugs duplicados em replaceClassSkillTree com SkillTreeServiceError 400", async () => {
    const classUuid = "11111111-1111-4111-8111-111111111111";

    await expect(
      replaceClassSkillTree(classUuid, {
        classId: classUuid,
        name: "Árvore Cíclica",
        layoutMode: "radial",
        pointsPerLevel: 1,
        isPublished: true,
        nodes: [
          {
            slug: "a",
            name: "Nó A",
            icon: "Sparkles",
            nodeType: "root",
            branchColor: "#8b5cf6",
            x: 0,
            y: 0,
            tier: 1,
            minLevel: 1,
            pointCost: 0,
            maxRank: 1,
            prerequisiteMode: "any",
            activationType: "passive",
            resourceConfig: {},
            effects: [],
          },
          {
            slug: "b",
            name: "Nó B",
            icon: "Sparkles",
            nodeType: "minor",
            branchColor: "#8b5cf6",
            x: 100,
            y: 0,
            tier: 2,
            minLevel: 1,
            pointCost: 1,
            maxRank: 1,
            prerequisiteMode: "any",
            activationType: "passive",
            resourceConfig: {},
            effects: [],
          },
        ],
        edges: [
          { sourceSlug: "a", targetSlug: "b" },
          { sourceSlug: "b", targetSlug: "a" },
        ],
      }),
    ).rejects.toMatchObject({
      name: "SkillTreeServiceError",
      status: 400,
    });

    await expect(
      replaceClassSkillTree(classUuid, {
        classId: classUuid,
        name: "Árvore Duplicada",
        layoutMode: "radial",
        pointsPerLevel: 1,
        isPublished: true,
        nodes: [
          {
            slug: "dup",
            name: "Nó 1",
            icon: "Sparkles",
            nodeType: "root",
            branchColor: "#8b5cf6",
            x: 0,
            y: 0,
            tier: 1,
            minLevel: 1,
            pointCost: 0,
            maxRank: 1,
            prerequisiteMode: "any",
            activationType: "passive",
            resourceConfig: {},
            effects: [],
          },
          {
            slug: "dup",
            name: "Nó 2",
            icon: "Sparkles",
            nodeType: "minor",
            branchColor: "#8b5cf6",
            x: 100,
            y: 0,
            tier: 2,
            minLevel: 1,
            pointCost: 1,
            maxRank: 1,
            prerequisiteMode: "any",
            activationType: "passive",
            resourceConfig: {},
            effects: [],
          },
        ],
        edges: [],
      }),
    ).rejects.toBeInstanceOf(SkillTreeServiceError);
  });
});
