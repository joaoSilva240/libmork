import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { EstablishmentAccordionCard } from "../EstablishmentAccordionCard";
import type { Establishment } from "@/types";

const mockEmit = vi.fn();

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: { emit: mockEmit },
  }),
}));

const baseEst: Establishment = {
  id: "est-1",
  worldId: "w1",
  name: "Forja do Anão",
  type: "Ferreiro",
  description: "Armas e armaduras.",
  isOpen: true,
  trustLevel: 0,
  openPeriods: ["morning", "afternoon"],
  manualOverride: "auto",
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("EstablishmentAccordionCard (Remodelagem Mundos — Fase C)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/inventory") && (!init?.method || init.method === "GET")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: [
              {
                id: "inv-1",
                establishmentId: "est-1",
                contentType: "items",
                name: "Espada de Aço",
                priceGold: 100,
                stock: 2,
              },
            ],
          }),
        });
      }

      if (url.endsWith("/inventory") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { id: "inv-new", establishmentId: "est-1", ...body },
          }),
        });
      }

      if (url.includes("/inventory/inv-1") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              id: "inv-1",
              establishmentId: "est-1",
              contentType: "items",
              name: "Espada de Aço",
              priceGold: 100,
              stock: body.stock,
            },
          }),
        });
      }

      if (url.includes("/inventory/inv-1") && init?.method === "DELETE") {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true }),
        });
      }

      if (url.endsWith("/toggle") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { ...baseEst, ...body },
          }),
        });
      }

      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }) as unknown as typeof fetch;
  });

  it("aciona onToggleOpen pelo switch tátil sem expandir o card", () => {
    const onToggleOpen = vi.fn();
    render(
      <EstablishmentAccordionCard
        establishment={baseEst}
        worldId="w1"
        campaignId="c1"
        currentTimeOfDay="morning"
        onToggleOpen={onToggleOpen}
      />,
    );

    const toggleSwitch = screen.getByTestId("est-switch-est-1");
    expect(toggleSwitch).toHaveAttribute("role", "switch");
    expect(toggleSwitch).toHaveAttribute("aria-checked", "true");

    fireEvent.click(toggleSwitch);
    expect(onToggleOpen).toHaveBeenCalledWith(baseEst);
    expect(screen.queryByTestId("est-body-est-1")).not.toBeInTheDocument();
  });

  it("permite alternar horário cravado M/T/N e resetar override direto na Camada 1 sem precisar expandir, e expande para mercadorias", async () => {
    const onUpdate = vi.fn();
    render(
      <EstablishmentAccordionCard
        establishment={{ ...baseEst, manualOverride: "force_closed" }}
        worldId="w1"
        campaignId="c1"
        currentTimeOfDay="morning"
        onToggleOpen={vi.fn()}
        onUpdateEstablishment={onUpdate}
      />,
    );

    // Card ainda recolhido: horários e badge de override manual já estão clicáveis na Camada 1
    expect(screen.queryByTestId("est-body-est-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("est-manual-badge-est-1")).toBeInTheDocument();
    expect(screen.getByTestId("est-period-est-1-morning")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("est-period-est-1-night")).toHaveAttribute("aria-pressed", "false");

    // Ativa período Noite direto da Camada 1 → ["morning", "afternoon", "night"] + manualOverride: "auto"
    fireEvent.click(screen.getByTestId("est-period-est-1-night"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/worlds/w1/establishments/est-1/toggle",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            openPeriods: ["morning", "afternoon", "night"],
            manualOverride: "auto",
          }),
        }),
      );
      expect(onUpdate).toHaveBeenCalled();
    });

    // Clique no badge de override manual reseta para auto direto na Camada 1
    fireEvent.click(screen.getByTestId("est-reset-override-est-1"));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/worlds/w1/establishments/est-1/toggle",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ manualOverride: "auto" }),
        }),
      );
    });

    // Expande Camada 2 para Confiança e Mercadorias
    fireEvent.click(screen.getByTestId("est-expand-est-1"));
    expect(screen.getByTestId("est-body-est-1")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Espada de Aço")).toBeInTheDocument();
    });
  });

  it("ajusta confiança, emite evento WebSocket e exibe preço efetivo com base riscada", async () => {
    const onUpdate = vi.fn();
    const { rerender } = render(
      <EstablishmentAccordionCard
        establishment={baseEst}
        worldId="w1"
        campaignId="c1"
        currentTimeOfDay="morning"
        onToggleOpen={vi.fn()}
        onUpdateEstablishment={onUpdate}
      />,
    );

    fireEvent.click(screen.getByTestId("est-expand-est-1"));
    await waitFor(() => {
      expect(screen.getByTestId("est-item-final-price-inv-1")).toHaveTextContent("100g");
    });

    // Clique em +10% (trustLevel: 0 -> 1)
    fireEvent.click(screen.getByTestId("est-trust-inc-est-1"));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/worlds/w1/establishments/est-1/toggle",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ trustLevel: 1 }),
        }),
      );
      expect(mockEmit).toHaveBeenCalledWith("establishment-inventory-updated", {
        campaignId: "c1",
        worldId: "w1",
        establishmentId: "est-1",
      });
    });

    // Rerenderiza com trustLevel=3 (Aliado · 30% desc.) -> 100g riscado + 70g efetivo
    rerender(
      <EstablishmentAccordionCard
        establishment={{ ...baseEst, trustLevel: 3 }}
        worldId="w1"
        campaignId="c1"
        currentTimeOfDay="morning"
        onToggleOpen={vi.fn()}
        onUpdateEstablishment={onUpdate}
      />,
    );

    expect(screen.getByTestId("est-trust-label-est-1")).toHaveTextContent("Aliado · 30% desc.");
    expect(screen.getByTestId("est-item-base-price-inv-1")).toHaveTextContent("100g");
    expect(screen.getByTestId("est-item-final-price-inv-1")).toHaveTextContent("70g");
  });

  it("gerencia estoque inline (-, +, infinito), cria novo produto e remove item", async () => {
    render(
      <EstablishmentAccordionCard
        establishment={baseEst}
        worldId="w1"
        campaignId="c1"
        currentTimeOfDay="morning"
        onToggleOpen={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("est-expand-est-1"));
    await waitFor(() => {
      expect(screen.getByTestId("est-item-stock-val-inv-1")).toHaveTextContent("2");
    });

    // Decrementa estoque 2 -> 1
    fireEvent.click(screen.getByTestId("est-item-stock-dec-inv-1"));
    await waitFor(() => {
      expect(screen.getByTestId("est-item-stock-val-inv-1")).toHaveTextContent("1");
    });

    // Alterna para estoque infinito (-1)
    fireEvent.click(screen.getByTestId("est-item-stock-inf-inv-1"));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/worlds/w1/establishments/est-1/inventory/inv-1",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ stock: -1 }),
        }),
      );
    });

    // Adiciona novo produto pelo mini-form inline
    fireEvent.click(screen.getByTestId("est-add-item-toggle-est-1"));
    fireEvent.change(screen.getByRole("textbox", { name: "Nome do produto" }), {
      target: { value: "Escudo de Carvalho" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Preço em ouro" }), {
      target: { value: "45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));

    await waitFor(() => {
      expect(screen.getByText("Escudo de Carvalho")).toBeInTheDocument();
    });

    // Remove item original
    fireEvent.click(screen.getByTestId("est-item-delete-inv-1"));
    await waitFor(() => {
      expect(screen.queryByText("Espada de Aço")).not.toBeInTheDocument();
    });
  });
});
