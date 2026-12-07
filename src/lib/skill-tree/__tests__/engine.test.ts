import { describe, it, expect } from "vitest";
import { PF2E_CLASSES } from "@/lib/content/pf2e-classes";
import {
  applyLayout,
  calculateSpentSkillPoints,
  calculateTotalSkillPoints,
  computeNodeStates,
  computeSkillTreeEffects,
  detectCycle,
  validateDraftCommit,
  validateTreeIntegrity,
} from "../engine";
import {
  AVAILABLE_SKILL_TREE_TEMPLATE_KEYS,
  buildSkillTreeFromClassBenefits,
  resolveDefaultSkillTreeBlueprint,
} from "../templates";
import type { SkillTreeEdgeDTO, SkillTreeNodeDTO } from "../types";
import {
  abilityTemplateSchema,
  activateSkillNodeSchema,
  allocateSkillNodesSchema,
  masterSkillTreeActionSchema,
  saveSkillTreeSchema,
} from "@/lib/validators/skill-tree";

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

function makeEdge(sourceNodeId: string, targetNodeId: string, idx = 0): SkillTreeEdgeDTO {
  return {
    id: `edge-${sourceNodeId}-${targetNodeId}-${idx}`,
    treeId: "tree-1",
    sourceNodeId,
    targetNodeId,
  };
}

describe("Skill Tree Engine — Pontos, Integridade e DAG", () => {
  it("calcula 1 ponto por nível + bônus do mestre e respeita tabela pointsByLevel", () => {
    expect(calculateTotalSkillPoints(1, { pointsPerLevel: 1 }, 0)).toBe(1);
    expect(calculateTotalSkillPoints(5, { pointsPerLevel: 1 }, 2)).toBe(7);
    expect(calculateTotalSkillPoints(3, { pointsPerLevel: 2 }, 0)).toBe(6);

    // Tabela customizada: Nv1=1, Nv2=2, Nv3=1 (fallback pointsPerLevel=1)
    expect(
      calculateTotalSkillPoints(3, { pointsPerLevel: 1, pointsByLevel: { "1": 1, "2": 2 } }, 1),
    ).toBe(5);
  });

  it("não cobra pontos do nó raiz gratuito e multiplica custo pelo rank", () => {
    const nodes = [
      makeNode({ id: "root", nodeType: "root", pointCost: 0 }),
      makeNode({ id: "m1", pointCost: 1, maxRank: 3 }),
      makeNode({ id: "k1", nodeType: "keystone", pointCost: 2 }),
    ];

    expect(
      calculateSpentSkillPoints(nodes, [
        { nodeId: "root", rank: 1 },
        { nodeId: "m1", rank: 3 },
        { nodeId: "k1", rank: 1 },
      ]),
    ).toBe(5);
  });

  it("detecta ciclos em DAG e reporta nós órfãos/arestas quebradas em validateTreeIntegrity", () => {
    const nodes = [
      makeNode({ id: "root", nodeType: "root", pointCost: 0 }),
      makeNode({ id: "a" }),
      makeNode({ id: "b" }),
      makeNode({ id: "orphan" }),
    ];
    const cyclicEdges = [
      makeEdge("root", "a", 1),
      makeEdge("a", "b", 2),
      makeEdge("b", "a", 3),
      makeEdge("a", "inexistente", 4),
    ];

    const cycle = detectCycle(nodes, cyclicEdges);
    expect(cycle.hasCycle).toBe(true);
    expect(cycle.cycleNodeIds).toContain("a");
    expect(cycle.cycleNodeIds).toContain("b");

    const integrity = validateTreeIntegrity(nodes, cyclicEdges, { pointsPerLevel: 1 });
    expect(integrity.valid).toBe(false);
    expect(integrity.hasCycle).toBe(true);
    expect(integrity.orphanNodeIds).toEqual(["orphan"]);
    expect(integrity.brokenEdgeIds).toHaveLength(1);
  });
});

describe("Skill Tree Engine — Exclusividade Permanente, Pré-requisitos e Multi-Rank", () => {
  const sampleNodes: SkillTreeNodeDTO[] = [
    makeNode({ id: "root", name: "Origem", nodeType: "root", pointCost: 0, tier: 1 }),
    makeNode({
      id: "path_fire",
      name: "Caminho do Fogo",
      nodeType: "keystone",
      branchName: "Fogo",
      exclusiveGroup: "path_tier_1",
      pointCost: 1,
      tier: 1,
    }),
    makeNode({
      id: "path_ice",
      name: "Caminho do Gelo",
      nodeType: "keystone",
      branchName: "Gelo",
      exclusiveGroup: "path_tier_1",
      pointCost: 1,
      tier: 1,
    }),
    makeNode({
      id: "fire_minor",
      name: "Brasa",
      branchName: "Fogo",
      pointCost: 1,
      maxRank: 3,
      minLevel: 2,
      tier: 2,
    }),
    makeNode({
      id: "ice_child",
      name: "Lança Glacial",
      branchName: "Gelo",
      pointCost: 1,
      minLevel: 2,
      tier: 2,
    }),
    makeNode({
      id: "hybrid_any",
      name: "Eco Elemental",
      branchName: "Centro",
      prerequisiteMode: "any",
      minLevel: 3,
      tier: 3,
    }),
    makeNode({
      id: "hybrid_all",
      name: "Fusão Proibida",
      branchName: "Centro",
      prerequisiteMode: "all",
      minLevel: 3,
      tier: 3,
    }),
  ];

  const sampleEdges: SkillTreeEdgeDTO[] = [
    makeEdge("root", "path_fire"),
    makeEdge("root", "path_ice"),
    makeEdge("path_fire", "fire_minor"),
    makeEdge("path_ice", "ice_child"),
    makeEdge("fire_minor", "hybrid_any"),
    makeEdge("ice_child", "hybrid_any"),
    makeEdge("fire_minor", "hybrid_all"),
    makeEdge("ice_child", "hybrid_all"),
  ];

  it("libera raiz grátis no Nv 1, mostra willSealNodeIds e propaga sealed_permanent para descendentes", () => {
    // Nv 1 sem escolhas ainda: raiz auto-desbloqueada, ambos caminhos disponíveis
    const lvl1 = computeNodeStates({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 1,
      committedAllocations: [],
    });

    expect(lvl1.totalPoints).toBe(1);
    expect(lvl1.remainingPoints).toBe(1);
    expect(lvl1.nodeStates["root"].state).toBe("unlocked");
    expect(lvl1.nodeStates["path_fire"].state).toBe("available");
    expect(lvl1.nodeStates["path_ice"].state).toBe("available");
    // Escolher Fogo selará Gelo, Lança Glacial e Fusão Proibida (all), mas NÃO Eco Elemental (any)
    expect(lvl1.nodeStates["path_fire"].willSealNodeIds).toEqual(
      expect.arrayContaining(["path_ice", "ice_child", "hybrid_all"]),
    );
    expect(lvl1.nodeStates["path_fire"].willSealNodeIds).not.toContain("hybrid_any");

    // Com Fogo comprometido e personagem no Nv 3:
    const lvl3 = computeNodeStates({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 3,
      committedAllocations: [{ nodeId: "path_fire", rank: 1, lockedPermanent: true }],
    });

    expect(lvl3.nodeStates["path_fire"].state).toBe("unlocked");
    expect(lvl3.nodeStates["path_ice"].state).toBe("sealed_permanent");
    expect(lvl3.nodeStates["ice_child"].state).toBe("sealed_permanent");
    expect(lvl3.nodeStates["hybrid_all"].state).toBe("sealed_permanent");
    expect(lvl3.nodeStates["hybrid_any"].state).toBe("locked"); // ainda aguarda fire_minor
    expect(lvl3.nodeStates["fire_minor"].state).toBe("available");
  });

  it("suporta progressão multi-rank (1 → 2 → 3) e valida commits com segurança", () => {
    // Rank 1 comprometido em fire_minor -> pode subir para rank 2 no rascunho
    const snap = computeNodeStates({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 5,
      committedAllocations: [
        { nodeId: "path_fire", rank: 1, lockedPermanent: true },
        { nodeId: "fire_minor", rank: 1, lockedPermanent: true },
      ],
      draftAllocations: [{ nodeId: "fire_minor", rank: 2 }],
    });

    expect(snap.nodeStates["fire_minor"].state).toBe("draft");
    expect(snap.nodeStates["fire_minor"].effectiveRank).toBe(2);
    expect(snap.nodeStates["fire_minor"].canUpgrade).toBe(true);
    expect(snap.draftDeltaPoints).toBe(1);
    expect(snap.remainingPoints).toBe(2); // 5 total - 1 path_fire - 2 fire_minor

    // Commit válido
    const validCommit = validateDraftCommit({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 5,
      committedAllocations: [{ nodeId: "path_fire", rank: 1, lockedPermanent: true }],
      draftAllocations: [
        { nodeId: "fire_minor", rank: 3 },
        { nodeId: "hybrid_any", rank: 1 },
      ],
    });
    expect(validCommit.valid).toBe(true);
    expect(validCommit.totalCost).toBe(4);

    // Rejeições de segurança: conflito exclusivo, excesso de pontos, downgrade permanente e nível mínimo
    const exclusiveConflict = validateDraftCommit({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 5,
      committedAllocations: [{ nodeId: "path_fire", rank: 1, lockedPermanent: true }],
      draftAllocations: [{ nodeId: "path_ice", rank: 1 }],
    });
    expect(exclusiveConflict.valid).toBe(false);
    expect(exclusiveConflict.errors.some((e) => e.includes("exclusiva"))).toBe(true);

    const downgradeAttempt = validateDraftCommit({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 5,
      committedAllocations: [
        { nodeId: "path_fire", rank: 1, lockedPermanent: true },
        { nodeId: "fire_minor", rank: 2, lockedPermanent: true },
      ],
      draftAllocations: [{ nodeId: "fire_minor", rank: 1 }],
    });
    expect(downgradeAttempt.valid).toBe(false);
    expect(downgradeAttempt.errors.some((e) => e.includes("trava permanente"))).toBe(true);

    const lowLevelAttempt = validateDraftCommit({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 1,
      bonusSkillPoints: 5,
      committedAllocations: [{ nodeId: "path_fire", rank: 1, lockedPermanent: true }],
      draftAllocations: [{ nodeId: "fire_minor", rank: 1 }],
    });
    expect(lowLevelAttempt.valid).toBe(false);
    expect(lowLevelAttempt.errors.some((e) => e.includes("nível mínimo 2"))).toBe(true);

    const overBudgetAttempt = validateDraftCommit({
      nodes: sampleNodes,
      edges: sampleEdges,
      level: 2,
      committedAllocations: [{ nodeId: "path_fire", rank: 1, lockedPermanent: true }],
      draftAllocations: [{ nodeId: "fire_minor", rank: 2 }],
    });
    expect(overBudgetAttempt.valid).toBe(false);
    expect(overBudgetAttempt.errors.some((e) => e.includes("Pontos de habilidade insuficientes"))).toBe(
      true,
    );
  });
});

describe("Skill Tree Engine — Agregação de Efeitos e Auto-Layout", () => {
  it("agrega bônus por rank, passivos planos, perícias, magias, imunidades e habilidades ativas", () => {
    const nodes: SkillTreeNodeDTO[] = [
      makeNode({
        id: "n1",
        name: "Treino de Força",
        maxRank: 3,
        effects: [
          { type: "attribute_bonus", attribute: "forca", value: 1, perRank: true },
          { type: "stat_bonus", stat: "hp_max", value: 4, perRank: true },
          { type: "stat_bonus", stat: "block", value: 2, perRank: false },
        ],
      }),
      makeNode({
        id: "n2",
        name: "Golpe Solar",
        activationType: "active",
        resourceConfig: { manaCost: 2, actionCost: 2, rollExpression: "+2d6" },
        effects: [
          { type: "grant_skill", skillName: "Atletismo" },
          { type: "grant_spell", spellName: "Luz" },
          { type: "grant_condition_immunity", conditionName: "Amedrontado" },
          { type: "roll_modifier", scope: "damage", expression: "+2d6", label: "Golpe Solar" },
          { type: "narrative", summary: "Ilumina área de 6m ao acertar." },
        ],
      }),
    ];

    const aggregated = computeSkillTreeEffects(nodes, [
      { nodeId: "n1", rank: 3 },
      { nodeId: "n2", rank: 1 },
    ]);

    expect(aggregated.attributeBonuses.forca).toBe(3);
    expect(aggregated.statBonuses.hp_max).toBe(12);
    expect(aggregated.statBonuses.block).toBe(2); // perRank: false
    expect(aggregated.grantedSkills).toHaveLength(1);
    expect(aggregated.grantedSpells).toHaveLength(1);
    expect(aggregated.conditionImmunities[0].conditionName).toBe("Amedrontado");
    expect(aggregated.rollModifiers[0].expression).toBe("+2d6");
    expect(aggregated.narrativeEffects).toHaveLength(1);
    expect(aggregated.activeAbilities).toHaveLength(1);
    expect(aggregated.activeAbilities[0].resourceConfig.manaCost).toBe(2);
  });

  it("gera coordenadas determinísticas sem NaN e sem sobreposição em radial e vertical", () => {
    const blueprint = resolveDefaultSkillTreeBlueprint("Wizard");
    const nodes = blueprint.nodes.map((n) => ({ ...n, id: n.slug, treeId: "t1" }));
    const edges = blueprint.edges.map((e, i) => makeEdge(e.sourceSlug, e.targetSlug, i));

    for (const mode of ["radial", "vertical"] as const) {
      const laidOut = applyLayout(nodes, edges, mode);
      const seenCoords = new Set<string>();

      for (const n of laidOut) {
        expect(Number.isFinite(n.x)).toBe(true);
        expect(Number.isFinite(n.y)).toBe(true);
        const key = `${n.x},${n.y}`;
        expect(seenCoords.has(key)).toBe(false);
        seenCoords.add(key);
      }

      if (mode === "radial") {
        const root = laidOut.find((n) => n.nodeType === "root")!;
        expect(root.x).toBe(0);
        expect(root.y).toBe(0);
      }
    }
  });
});

describe("Templates de Árvores — 23 PF2e + 12 D&D 5e + Conversor Linear", () => {
  it("resolve templates válidos e íntegros para todas as 23 classes PF2e e aliases PT-BR / D&D 5e", () => {
    expect(AVAILABLE_SKILL_TREE_TEMPLATE_KEYS).toHaveLength(25);

    const allClassNames = [
      ...PF2E_CLASSES.map((c) => c.name),
      "Paladin",
      "Warlock",
      "Guerreiro",
      "Mago",
      "Ladino",
      "Bárbaro",
      "Clérigo",
      "Druida",
      "Bardo",
      "Patrulheiro",
      "Monge",
      "Feiticeiro",
      "Bruxo",
      "Paladino",
    ];

    for (const className of allClassNames) {
      const bp = resolveDefaultSkillTreeBlueprint(className);
      const nodes: SkillTreeNodeDTO[] = bp.nodes.map((n) => ({
        ...n,
        id: n.slug,
        treeId: "t-tpl",
      }));
      const edges = bp.edges.map((e, i) => makeEdge(e.sourceSlug, e.targetSlug, i));
      const report = validateTreeIntegrity(nodes, edges, { pointsPerLevel: bp.pointsPerLevel });

      expect(report.valid, `Template inválido para ${className}: ${report.errors.join("; ")}`).toBe(
        true,
      );
      expect(report.orphanNodeIds, `Órfãos em ${className}`).toHaveLength(0);
      expect(bp.nodes.some((n) => n.nodeType === "root" && n.pointCost === 0)).toBe(true);
      expect(bp.nodes.filter((n) => n.exclusiveGroup === "path_tier_1").length).toBeGreaterThanOrEqual(
        2,
      );
      expect(bp.nodes.filter((n) => n.exclusiveGroup === "apex_tier").length).toBeGreaterThanOrEqual(
        4,
      );
    }
  });

  it("converte class_level_benefits de classes customizadas em uma árvore válida com efeitos reais", () => {
    const bp = buildSkillTreeFromClassBenefits(
      { name: "Cronomante Homebrew", description: "Manipulador das horas." },
      [
        {
          level: 1,
          benefits: {
            mana_bonus: 4,
            advantages: ["Pulso Temporal"],
            description: "Inicia o controle do tempo.",
          },
        },
        {
          level: 3,
          benefits: {
            attribute_bonuses: { inteligencia: 1 },
            skills_granted: ["Arcanismo"],
            advantages: ["Eco do Passado"],
          },
        },
        {
          level: 9,
          benefits: {
            spells_granted: ["Parar o Tempo"],
            advantages: ["Senhor dos Segundos"],
          },
        },
      ],
    );

    const nodes = bp.nodes.map((n) => ({ ...n, id: n.slug, treeId: "custom" }));
    const edges = bp.edges.map((e, i) => makeEdge(e.sourceSlug, e.targetSlug, i));
    const report = validateTreeIntegrity(nodes, edges, { pointsPerLevel: 1 });

    expect(report.valid).toBe(true);
    expect(bp.nodes.length).toBe(4);
    expect(
      bp.nodes.some((n) => n.effects.some((ef) => ef.type === "grant_spell" && ef.spellName === "Parar o Tempo")),
    ).toBe(true);
  });
});

describe("Validadores Zod da Árvore de Habilidades", () => {
  it("valida payloads válidos e rejeita inválidos nos 5 schemas principais", () => {
    const validUuid = "11111111-1111-4111-8111-111111111111";

    expect(
      saveSkillTreeSchema.safeParse({
        classId: validUuid,
        name: "Árvore de Guerreiro",
        nodes: [{ slug: "root_node", name: "Raiz", nodeType: "root", pointCost: 0 }],
        edges: [],
      }).success,
    ).toBe(true);

    expect(
      allocateSkillNodesSchema.safeParse({
        treeId: validUuid,
        allocations: [{ nodeId: validUuid, rank: 2 }],
      }).success,
    ).toBe(true);

    expect(
      abilityTemplateSchema.safeParse({
        name: "Golpe Sísmico",
        category: "offensive",
        activationType: "active",
        effects: [{ type: "roll_modifier", scope: "damage", expression: "+2d6", label: "Impacto" }],
      }).success,
    ).toBe(true);

    expect(
      activateSkillNodeSchema.safeParse({
        nodeId: validUuid,
        targetName: "Goblin Chefe",
      }).success,
    ).toBe(true);

    expect(
      masterSkillTreeActionSchema.safeParse({
        action: "grant_bonus_points",
        delta: 2,
      }).success,
    ).toBe(true);

    expect(
      masterSkillTreeActionSchema.safeParse({
        action: "grant_bonus_points",
        delta: 0,
      }).success,
    ).toBe(false);
  });
});
