import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ActorOverlay, type RosterActor } from "../ActorOverlay";
import { FALLOUT_2D20_CONDITIONS } from "@/lib/systems/fallout/conditions";

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    rollDice: vi.fn(),
    updateActorStatus: vi.fn(),
    updateCombatState: vi.fn(),
    requestDefenseReaction: vi.fn(),
    isConnected: true,
  }),
}));

const sampleItems = [
  { id: "item-1", name: "Espada Longa", description: "Lâmina afiada" },
  { id: "item-2", name: "Poção de Cura", description: "Restaura 2d4+2 HP" },
  { id: "item-3", name: "Escudo de Madeira", description: "Proteção básica" },
];

const mockCharacter: RosterActor = {
  id: "char-1",
  kind: "character",
  name: "Kaelen",
  imageUrl: null,
  level: 3,
  xp: 250,
  hitPoints: 18,
  hitPointsMax: 24,
  manaPoints: 0,
  manaPointsMax: 0,
  conditions: [],
};

describe("ActorOverlay — Visão Unificada & Busca Mínima de 4 Caracteres", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/campaigns/camp-1/content/items")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: sampleItems }),
        });
      }
      if (url.includes("/campaigns/camp-1/content/conditions")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: [{ id: "cond-1", name: "Envenenado" }],
          }),
        });
      }
      if (url.includes("/campaigns/camp-1/content/")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: [] }),
        });
      }
      if (url.includes("/characters/char-1/content/")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { linked: [] } }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }) as any;
  });

  it("exibe Modificar Status & XP, Rolagem Rápida, Recursos & Inventário e Conteúdos da Campanha em uma única tela sem 4 abas", async () => {
    render(
      <ActorOverlay
        actor={mockCharacter}
        campaignId="camp-1"
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    expect(screen.getByText("Modificar Status & XP")).toBeInTheDocument();
    expect(screen.getByText("Rolagem Rápida")).toBeInTheDocument();
    expect(screen.getByText(/Recursos & Inventário/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Conteúdos da Campanha/i })).toBeInTheDocument();

    // Não existem as 4 abas antigas com emojis
    expect(screen.queryByRole("button", { name: /🎒 Inventário/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /⚡ Modificar/i })).not.toBeInTheDocument();

    // Mana ocultada quando manaPointsMax === 0
    expect(screen.queryByLabelText("Variação de Mana")).not.toBeInTheDocument();
    expect(screen.queryByText(/Mana 0\/0/)).not.toBeInTheDocument();

    // Condições são carregadas automaticamente ao abrir
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Envenenado" })).toBeInTheDocument();
    });
  });

  it("exige no mínimo 4 caracteres para listar itens em Conteúdos da Campanha", async () => {
    render(
      <ActorOverlay
        actor={mockCharacter}
        campaignId="camp-1"
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Conteúdos da Campanha (3)")).toBeInTheDocument();
    });

    // Com 0 caracteres, não renderiza os itens
    expect(screen.queryByText("Espada Longa")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Digite ao menos 4 caracteres para buscar nos 3 conteúdos da campanha/i),
    ).toBeInTheDocument();

    const searchInput = screen.getByLabelText("Buscar conteúdos da campanha");

    // Com 3 caracteres, ainda não lista os itens e indica quantos faltam
    fireEvent.change(searchInput, { target: { value: "Esp" } });
    expect(screen.queryByText("Espada Longa")).not.toBeInTheDocument();
    expect(screen.getByText(/Digite mais 1 caractere\(s\) para buscar/i)).toBeInTheDocument();

    // Com 4+ caracteres, lista apenas os itens correspondentes
    fireEvent.change(searchInput, { target: { value: "Espa" } });
    expect(screen.getByText("Espada Longa")).toBeInTheDocument();
    expect(screen.queryByText("Poção de Cura")).not.toBeInTheDocument();
    expect(screen.getByText("Conteúdos da Campanha (1)")).toBeInTheDocument();
  });

  it("em Fallout 2d20 exibe apenas as 14 condições do sistema sem buscar /content/conditions e envia PATCH add/remove", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/roster/characters/char-1") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        const conditions = body.conditionsAdd?.includes("bleeding")
          ? [{ junctionId: "bleeding", conditionId: "bleeding", conditionName: "Sangrando", permanent: false }]
          : [];
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { conditions },
          }),
        });
      }
      if (url.includes("/campaigns/camp-1/content/")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: [] }),
        });
      }
      if (url.includes("/characters/char-1/content/")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { linked: [] } }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    });
    global.fetch = fetchMock as any;

    render(
      <ActorOverlay
        actor={{ ...mockCharacter, system: "fallout_2d20" }}
        rulesEngine="fallout_2d20"
        campaignId="camp-1"
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    // Todas as 14 condições de Fallout 2d20 visíveis, sem duplicação
    for (const cond of FALLOUT_2D20_CONDITIONS) {
      expect(screen.getAllByRole("button", { name: cond.name })).toHaveLength(1);
    }

    // Não deve chamar /content/conditions (D&D)
    const conditionContentCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/content/conditions"),
    );
    expect(conditionContentCalls).toHaveLength(0);

    // Clica para aplicar Sangrando
    const bleedingBtn = screen.getByRole("button", { name: "Sangrando" });
    expect(bleedingBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(bleedingBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sangrando" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
    const addCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).includes("/roster/characters/char-1") &&
        (init as RequestInit)?.method === "PATCH",
    );
    expect(JSON.parse(String(addCall?.[1]?.body))).toEqual({ conditionsAdd: ["bleeding"] });

    // Clica novamente para remover Sangrando
    fireEvent.click(screen.getByRole("button", { name: "Sangrando" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sangrando" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });
    const patchCalls = fetchMock.mock.calls.filter(
      ([url, init]) =>
        String(url).includes("/roster/characters/char-1") &&
        (init as RequestInit)?.method === "PATCH",
    );
    expect(JSON.parse(String(patchCalls[1]?.[1]?.body))).toEqual({
      conditionsRemove: ["bleeding"],
    });
  });

  it("carrossel horizontal infinito de 2 linhas rotaciona circularmente por botões e wheel sem duplicar botões", async () => {
    render(
      <ActorOverlay
        actor={{ ...mockCharacter, system: "fallout_2d20" }}
        rulesEngine="fallout_2d20"
        campaignId="camp-1"
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    const track = screen.getByTestId("conditions-carousel-track");
    const getColumnPairs = () =>
      Array.from(track.children).map((col) =>
        Array.from(col.querySelectorAll("button")).map((b) => b.textContent),
      );

    const initial = getColumnPairs();
    // 14 condições em 2 linhas = 7 colunas de 2 itens
    expect(initial).toHaveLength(7);
    expect(initial[0]).toEqual(["Sangrando", "Ferido"]);
    expect(within(track).getAllByRole("button")).toHaveLength(14);

    // Avançar 1 coluna pelas setas
    fireEvent.click(screen.getByRole("button", { name: "Próximas condições" }));
    const afterNext = getColumnPairs();
    expect(afterNext[0]).toEqual(initial[1]);
    expect(afterNext[6]).toEqual(initial[0]);
    expect(within(track).getAllByRole("button")).toHaveLength(14);

    // Voltar 1 coluna pelas setas retorna ao início; voltar mais 1 envolve para a última coluna
    fireEvent.click(screen.getByRole("button", { name: "Condições anteriores" }));
    expect(getColumnPairs()).toEqual(initial);
    fireEvent.click(screen.getByRole("button", { name: "Condições anteriores" }));
    expect(getColumnPairs()[0]).toEqual(initial[6]);

    // Roda do mouse (wheel) para frente volta à posição inicial
    fireEvent.wheel(track, { deltaY: 100 });
    expect(getColumnPairs()).toEqual(initial);

    // Roda do mouse para trás volta à última coluna
    fireEvent.wheel(track, { deltaY: -100 });
    expect(getColumnPairs()[0]).toEqual(initial[6]);
  });
});
