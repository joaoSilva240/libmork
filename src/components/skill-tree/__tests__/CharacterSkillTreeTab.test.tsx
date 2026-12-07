// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { CharacterSkillTreeTab } from "../CharacterSkillTreeTab";
import { FalloutPerksTree } from "../FalloutPerksTree";
import type { ClassSkillTreeDTO } from "@/lib/skill-tree/types";

const mockEmit = vi.fn();
const mockOn = vi.fn();
const mockOff = vi.fn();

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: { emit: mockEmit, on: mockOn, off: mockOff },
    isConnected: true,
  }),
}));

const sampleTree: ClassSkillTreeDTO = {
  id: "tree-1",
  classId: "class-1",
  campaignId: null,
  name: "Árvore de Mago",
  description: "Especializações arcanas",
  layoutMode: "radial",
  pointsPerLevel: 1,
  pointsByLevel: null,
  isPublished: true,
  nodes: [
    {
      id: "node-root",
      treeId: "tree-1",
      slug: "wizard_root",
      name: "Grimório Arcano",
      description: "Fundamentos mágicos.",
      icon: "BookOpen",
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
      effects: [{ type: "stat_bonus", stat: "mana_max", value: 4, perRank: false }],
    },
    {
      id: "node-fire",
      treeId: "tree-1",
      slug: "wizard_fire",
      name: "Escola da Evocação",
      description: "Magia ofensiva flamejante.",
      icon: "Flame",
      nodeType: "keystone",
      branchName: "Evocação",
      branchColor: "#ef4444",
      x: -160,
      y: -120,
      tier: 1,
      minLevel: 1,
      pointCost: 1,
      maxRank: 1,
      exclusiveGroup: "path_tier_1",
      prerequisiteMode: "any",
      activationType: "passive",
      resourceConfig: {},
      effects: [{ type: "attribute_bonus", attribute: "inteligencia", value: 1, perRank: false }],
    },
    {
      id: "node-ice",
      treeId: "tree-1",
      slug: "wizard_ice",
      name: "Égide Arcana",
      description: "Barreiras protetoras.",
      icon: "Shield",
      nodeType: "keystone",
      branchName: "Abjuração",
      branchColor: "#3b82f6",
      x: 160,
      y: -120,
      tier: 1,
      minLevel: 1,
      pointCost: 1,
      maxRank: 1,
      exclusiveGroup: "path_tier_1",
      prerequisiteMode: "any",
      activationType: "passive",
      resourceConfig: {},
      effects: [{ type: "stat_bonus", stat: "block", value: 2, perRank: false }],
    },
    {
      id: "node-blast",
      treeId: "tree-1",
      slug: "wizard_blast",
      name: "Esculpir Explosão",
      description: "Concentra dano ígneo poupando aliados.",
      icon: "Zap",
      nodeType: "notable",
      branchName: "Evocação",
      branchColor: "#ef4444",
      x: -240,
      y: -260,
      tier: 2,
      minLevel: 1,
      pointCost: 1,
      maxRank: 1,
      exclusiveGroup: null,
      prerequisiteMode: "any",
      activationType: "active",
      resourceConfig: { manaCost: 2, actionCost: 2, rollExpression: "+2d8" },
      effects: [{ type: "roll_modifier", scope: "damage", expression: "+2d8", label: "Explosão" }],
    },
  ],
  edges: [
    { id: "e1", treeId: "tree-1", sourceNodeId: "node-root", targetNodeId: "node-fire" },
    { id: "e2", treeId: "tree-1", sourceNodeId: "node-root", targetNodeId: "node-ice" },
    { id: "e3", treeId: "tree-1", sourceNodeId: "node-fire", targetNodeId: "node-blast" },
  ],
};

describe("CharacterSkillTreeTab & SkillTreeCanvas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("executa fluxo Mobile-First: 1º toque inspeciona → Selecionar entra em Rascunho → Modal de Trava Permanente → Confirmação", async () => {
    const onCharacterUpdate = vi.fn();
    const onAvailablePointsChange = vi.fn();

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/characters/char-1/skill-tree" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              tree: sampleTree,
              allocations: [],
              character: {
                id: "char-1",
                name: "Kael",
                level: 2,
                classId: "class-1",
                className: "Mago",
                campaignId: "camp-1",
                bonusSkillPoints: 0,
                manaPointsCurrent: 10,
                manaPointsMax: 10,
              },
            },
          }),
          { status: 200 },
        );
      }

      if (url === "/api/characters/char-1/skill-tree/allocate" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              tree: sampleTree,
              allocations: [{ nodeId: "node-fire", rank: 1, lockedPermanent: true }],
              character: {
                id: "char-1",
                name: "Kael",
                level: 2,
                classId: "class-1",
                className: "Mago",
                campaignId: "camp-1",
                bonusSkillPoints: 0,
                attributes: {
                  forca: 8,
                  destreza: 10,
                  vigor: 10,
                  inteligencia: 15,
                  empatia: 10,
                  sorte: 10,
                },
                hitPointsMax: 18,
                hitPointsCurrent: 18,
                manaPointsCurrent: 10,
                manaPointsMax: 10,
                block: 0,
              },
              log: { id: "log-1", action: "skill_tree_unlock" },
            },
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <CharacterSkillTreeTab
        characterId="char-1"
        characterLevel={2}
        campaignId="camp-1"
        onCharacterUpdate={onCharacterUpdate}
        onAvailablePointsChange={onAvailablePointsChange}
      />,
    );

    const pointsBadge = await screen.findByTestId("skill-tree-points-badge");
    expect(pointsBadge).toHaveAttribute("aria-label", expect.stringContaining("2 pontos disponíveis"));
    expect(onAvailablePointsChange).toHaveBeenCalledWith(2);

    // Controles flutuantes de zoom presentes no canvas
    expect(screen.getByTestId("skill-tree-zoom-controls")).toBeInTheDocument();

    // 1º toque no nó exclusivo Evocação -> apenas inspeciona (não gasta ponto nem abre barra de rascunho ainda)
    fireEvent.click(screen.getByTestId("skill-node-node-fire"));
    expect(screen.getByTestId("skill-tree-inspector")).toHaveTextContent("Escola da Evocação");
    expect(screen.queryByTestId("skill-tree-draft-bar")).not.toBeInTheDocument();
    expect(screen.getByTestId("skill-node-node-fire")).toHaveAttribute("data-node-state", "available");

    // Fechar e reabrir inspector pelo botão X
    fireEvent.click(screen.getByTestId("skill-inspector-close"));
    expect(screen.queryByTestId("skill-inspector-add-draft")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("skill-node-node-fire"));

    // Clique em "Selecionar (1 pt)" dentro do Bottom Sheet -> entra em Rascunho e sela Abjuração na prévia
    fireEvent.click(screen.getByTestId("skill-inspector-add-draft"));

    expect(screen.getByTestId("skill-tree-draft-bar")).toBeInTheDocument();
    expect(screen.getByTestId("skill-node-node-fire")).toHaveAttribute("data-node-state", "draft");
    expect(screen.getByTestId("skill-node-node-ice")).toHaveAttribute(
      "data-node-state",
      "sealed_permanent",
    );

    // Solicita confirmação -> abre modal de Trava Permanente citando Égide Arcana
    fireEvent.click(screen.getByTestId("skill-tree-confirm-draft"));
    const modal = screen.getByTestId("skill-tree-exclusive-modal");
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveTextContent("Égide Arcana");

    // Confirma permanentemente
    fireEvent.click(screen.getByTestId("skill-tree-confirm-permanent-btn"));

    await waitFor(() => {
      expect(onCharacterUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          attributes: expect.objectContaining({ inteligencia: 15 }),
        }),
      );
      expect(mockEmit).toHaveBeenCalledWith(
        "skill-tree-updated",
        expect.objectContaining({
          campaignId: "camp-1",
          characterId: "char-1",
          action: "allocate",
        }),
      );
    });
  });

  it("alterna para modo Lista acessível e aciona habilidade ativa consumindo mana", async () => {
    const onCharacterUpdate = vi.fn();

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/characters/char-1/skill-tree") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              tree: sampleTree,
              allocations: [
                { nodeId: "node-fire", rank: 1, lockedPermanent: true },
                { nodeId: "node-blast", rank: 1, lockedPermanent: true },
              ],
              character: {
                id: "char-1",
                name: "Kael",
                level: 5,
                classId: "class-1",
                className: "Mago",
                campaignId: "camp-1",
                bonusSkillPoints: 0,
                manaPointsCurrent: 10,
                manaPointsMax: 10,
              },
            },
          }),
          { status: 200 },
        );
      }

      if (url === "/api/characters/char-1/skill-tree/activate" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              manaPointsCurrent: 8,
              manaCost: 2,
              nodeName: "Esculpir Explosão",
              rollExpression: "+2d8",
              log: { id: "log-act" },
            },
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <CharacterSkillTreeTab
        characterId="char-1"
        characterLevel={5}
        campaignId="camp-1"
        onCharacterUpdate={onCharacterUpdate}
      />,
    );

    // Habilidade ativa desbloqueada aparece pronta para acionar
    const activateBtn = await screen.findByTestId("skill-activate-node-blast");
    fireEvent.click(activateBtn);

    await waitFor(() => {
      expect(onCharacterUpdate).toHaveBeenCalledWith({ manaPointsCurrent: 8 });
      expect(screen.getByText(/Esculpir Explosão ativada!/i)).toBeInTheDocument();
    });

    // Alterna visualização para Lista acessível
    fireEvent.click(screen.getByTestId("skill-tree-view-list"));
    expect(screen.getByTestId("skill-tree-list-view")).toBeInTheDocument();
    expect(screen.getByTestId("skill-list-node-node-blast")).toBeInTheDocument();
  });

  it("renderiza FalloutPerksTree com 7 raízes S.P.E.C.I.A.L. e valida requisitos de perks", () => {
    const onSelectPerk = vi.fn();
    render(
      <FalloutPerksTree
        catalog={[
          {
            id: "p1",
            name: "Armeiro",
            description: "Modifica armaduras.",
            requirements: "STR 5, Level 1",
            maxRank: 4,
          },
          {
            id: "p2",
            name: "Gênio Científico",
            description: "Tecnologia avançada.",
            requirements: "INT 9, Level 5",
            maxRank: 1,
          },
        ]}
        ownedPerks={[{ name: "Armeiro", rank: 1 }]}
        attributes={{ str: 6, per: 5, end: 5, cha: 5, int: 6, agi: 5, luc: 5 }}
        level={3}
        onSelectPerk={onSelectPerk}
      />,
    );

    expect(screen.getByTestId("fallout-perks-tree")).toBeInTheDocument();
    expect(screen.getByTestId("skill-node-perk_p1")).toHaveAttribute("data-node-state", "unlocked");
    expect(screen.getByTestId("skill-node-perk_p2")).toHaveAttribute("data-node-state", "locked");
  });
});
