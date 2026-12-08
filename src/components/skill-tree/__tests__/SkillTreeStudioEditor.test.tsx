// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { SkillTreeStudioEditor } from "../SkillTreeStudioEditor";
import type { ClassSkillTreeDTO } from "@/lib/skill-tree/types";

const initialTree: ClassSkillTreeDTO = {
  id: "tree-1",
  classId: "class-1",
  campaignId: null,
  name: "Árvore de Guerreiro",
  description: "Especializações marciais.",
  layoutMode: "radial",
  pointsPerLevel: 1,
  pointsByLevel: null,
  isPublished: true,
  nodes: [
    {
      id: "node-root",
      treeId: "tree-1",
      slug: "fighter_root",
      name: "Maestria Marcial",
      description: "Origem do Guerreiro.",
      icon: "Swords",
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
      effects: [],
    },
    {
      id: "node-vanguard",
      treeId: "tree-1",
      slug: "fighter_vanguard",
      name: "Vanguarda",
      description: "Estilo ofensivo.",
      icon: "Sword",
      nodeType: "keystone",
      branchName: "Vanguarda",
      branchColor: "#ef4444",
      x: -160,
      y: -120,
      tier: 1,
      minLevel: 1,
      pointCost: 1,
      maxRank: 1,
      exclusiveGroup: null,
      prerequisiteMode: "any",
      activationType: "passive",
      resourceConfig: {},
      effects: [],
    },
    {
      id: "node-bulwark",
      treeId: "tree-1",
      slug: "fighter_bulwark",
      name: "Baluarte",
      description: "Estilo defensivo.",
      icon: "Shield",
      nodeType: "keystone",
      branchName: "Baluarte",
      branchColor: "#3b82f6",
      x: 160,
      y: -120,
      tier: 1,
      minLevel: 1,
      pointCost: 1,
      maxRank: 1,
      exclusiveGroup: null,
      prerequisiteMode: "any",
      activationType: "passive",
      resourceConfig: {},
      effects: [],
    },
  ],
  edges: [
    { id: "e1", treeId: "tree-1", sourceNodeId: "node-root", targetNodeId: "node-vanguard" },
    { id: "e2", treeId: "tree-1", sourceNodeId: "node-root", targetNodeId: "node-bulwark" },
  ],
};

describe("SkillTreeStudioEditor (MVP 2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("carrega árvore, cria novo nó, adiciona efeito via EffectBuilder, agrupa exclusivos (OU) e salva via PUT", async () => {
    let savedPayload: Record<string, unknown> | null = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/classes") {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: "class-1", name: "Guerreiro", description: null }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/classes/class-1/skill-tree" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ success: true, data: initialTree }), { status: 200 });
      }
      if (url === "/api/classes/class-1/skill-tree" && init?.method === "PUT") {
        savedPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ success: true, data: initialTree }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SkillTreeStudioEditor initialClassId="class-1" />);

    expect(await screen.findByTestId("skill-node-node-vanguard")).toBeInTheDocument();
    expect(screen.getByTestId("studio-integrity-badge")).toHaveTextContent("Válida");

    // Multi-seleção com Shift+Click em Vanguarda + Baluarte -> Tornar Exclusivos (OU)
    fireEvent.click(screen.getByTestId("skill-node-node-vanguard"));
    fireEvent.click(screen.getByTestId("skill-node-node-bulwark"), { shiftKey: true });

    const exclusiveBtn = screen.getByTestId("studio-make-exclusive-btn") as HTMLButtonElement;
    expect(exclusiveBtn.disabled).toBe(false);
    fireEvent.click(exclusiveBtn);

    expect(await screen.findByText(/2 nós agrupados em escolha mutuamente exclusiva/i)).toBeInTheDocument();

    // Cria novo nó e adiciona efeito de atributo via EffectBuilder
    fireEvent.click(screen.getByTestId("studio-add-node-btn"));
    fireEvent.click(screen.getByTestId("effect-builder-add-attribute"));
    expect(screen.getByTestId("effect-builder-row-0")).toBeInTheDocument();

    // Salva árvore via PUT
    fireEvent.click(screen.getByTestId("studio-save-btn"));

    await waitFor(() => {
      expect(savedPayload).not.toBeNull();
    });

    const nodesSaved = (savedPayload as unknown as { nodes: Array<{ slug: string; exclusiveGroup?: string | null; effects: unknown[] }> }).nodes;
    expect(nodesSaved).toHaveLength(4);
    const vanguard = nodesSaved.find((n) => n.slug === "fighter_vanguard");
    const bulwark = nodesSaved.find((n) => n.slug === "fighter_bulwark");
    expect(vanguard?.exclusiveGroup).toBeTruthy();
    expect(vanguard?.exclusiveGroup).toBe(bulwark?.exclusiveGroup);
    expect(nodesSaved.some((n) => n.effects.length === 1)).toBe(true);
  });

  it("permite testar a árvore ao vivo no Simulador de Nível 1-20 ('Testar como Jogador')", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/classes") {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: "class-1", name: "Guerreiro", description: null }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/classes/class-1/skill-tree") {
        return new Response(JSON.stringify({ success: true, data: initialTree }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SkillTreeStudioEditor initialClassId="class-1" />);
    expect(await screen.findByTestId("skill-node-node-vanguard")).toBeInTheDocument();

    // Entra no modo Simulador
    fireEvent.click(screen.getByTestId("studio-simulate-toggle"));
    expect(screen.getByTestId("studio-simulator-bar")).toBeInTheDocument();
    expect(screen.getByTestId("studio-simulate-points")).toHaveTextContent("5 / 5 pts");

    // Ajusta slider para Nível 10
    fireEvent.change(screen.getByTestId("studio-simulate-level"), { target: { value: "10" } });
    expect(screen.getByTestId("studio-simulate-points")).toHaveTextContent("10 / 10 pts");

    // Clica em Vanguarda na simulação -> gasta 1 ponto (9 / 10 pts)
    fireEvent.click(screen.getByTestId("skill-node-node-vanguard"));
    expect(screen.getByTestId("studio-simulate-points")).toHaveTextContent("9 / 10 pts");
  });

  it("permite configurar ataque/dano em habilidade ativa, efeito grant_item/armor_class e escolher modo de compilação", async () => {
    let savedPayload: Record<string, unknown> | null = null;
    let generatePayload: Record<string, unknown> | null = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/classes") {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: "class-1", name: "Guerreiro", description: null }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/classes/class-1/skill-tree" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ success: true, data: initialTree }), { status: 200 });
      }
      if (url === "/api/classes/class-1/skill-tree" && init?.method === "PUT") {
        savedPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ success: true, data: initialTree }), { status: 200 });
      }
      if (url === "/api/classes/class-1/skill-tree/generate-from-benefits" && init?.method === "POST") {
        generatePayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ success: true, data: initialTree }), { status: 200 });
      }
      if (url.startsWith("/api/content/")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ id: "item-uuid-1", name: "Escudo Torre" }],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SkillTreeStudioEditor initialClassId="class-1" />);
    expect(await screen.findByTestId("skill-node-node-vanguard")).toBeInTheDocument();

    // Seleciona Vanguarda, muda para Ativa e configura Expressão de Ataque/Dano/Tipo
    fireEvent.click(screen.getByTestId("skill-node-node-vanguard"));
    fireEvent.change(screen.getByLabelText("Tipo de ativação do nó"), {
      target: { value: "active" },
    });
    fireEvent.change(screen.getByLabelText("Expressão de ataque do nó"), {
      target: { value: "1d20+@forca" },
    });
    fireEvent.change(screen.getByLabelText("Expressão de dano do nó"), {
      target: { value: "2d8+@forca" },
    });
    fireEvent.change(screen.getByLabelText("Tipo de dano do nó"), {
      target: { value: "cortante" },
    });

    // Adiciona efeito grant_item e efeito stat_bonus (armor_class)
    fireEvent.click(screen.getByTestId("effect-builder-add-item"));
    fireEvent.change(screen.getByLabelText("Nome do item concedido"), {
      target: { value: "Escudo Torre" },
    });
    fireEvent.click(screen.getByTestId("effect-builder-add-stat"));
    fireEvent.change(screen.getByLabelText("Status do bônus"), {
      target: { value: "armor_class" },
    });

    // Salva e valida payload
    fireEvent.click(screen.getByTestId("studio-save-btn"));
    await waitFor(() => expect(savedPayload).not.toBeNull());

    const nodesSaved = (
      savedPayload as unknown as {
        nodes: Array<{
          slug: string;
          activationType: string;
          resourceConfig: Record<string, unknown>;
          effects: Array<Record<string, unknown>>;
        }>;
      }
    ).nodes;
    const vanguard = nodesSaved.find((n) => n.slug === "fighter_vanguard");
    expect(vanguard?.activationType).toBe("active");
    expect(vanguard?.resourceConfig).toMatchObject({
      attackExpression: "1d20+@forca",
      damageExpression: "2d8+@forca",
      damageType: "cortante",
    });
    expect(vanguard?.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "grant_item", itemName: "Escudo Torre" }),
        expect.objectContaining({ type: "stat_bonus", stat: "armor_class" }),
      ]),
    );

    // Altera modo de compilação para "benefits_only" e aciona "Gerar dos Níveis"
    fireEvent.change(screen.getByTestId("studio-compile-mode-select"), {
      target: { value: "benefits_only" },
    });
    fireEvent.click(screen.getByTestId("studio-generate-btn"));

    await waitFor(() => {
      expect(generatePayload).toMatchObject({ mode: "benefits_only" });
    });
  });
});
