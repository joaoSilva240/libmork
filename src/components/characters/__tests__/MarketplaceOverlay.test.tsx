// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { MarketplaceOverlay } from "../MarketplaceOverlay";

type SocketListener = (payload: any) => void;

const socketListeners = new Map<string, Set<SocketListener>>();

const mockSocket = {
  on: vi.fn((event: string, listener: SocketListener) => {
    if (!socketListeners.has(event)) {
      socketListeners.set(event, new Set());
    }
    socketListeners.get(event)!.add(listener);
  }),
  off: vi.fn((event: string, listener: SocketListener) => {
    socketListeners.get(event)?.delete(listener);
  }),
  emit: vi.fn(),
};

function emitSocketEvent(event: string, payload: unknown) {
  const listeners = socketListeners.get(event);
  if (!listeners) return;
  for (const listener of listeners) {
    listener(payload);
  }
}

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: mockSocket,
    isConnected: true,
    joinCampaign: vi.fn(),
    leaveCampaign: vi.fn(),
  }),
}));

describe("MarketplaceOverlay", () => {
  beforeEach(() => {
    socketListeners.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("exibe preço efetivo com desconto/ágio de confiança, preço base riscado, badge de confiança e período do mundo", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/campaigns/camp-1/worlds") {
        return new Response(
          JSON.stringify({
            data: [{ id: "world-1", name: "Valdoria", timeOfDay: "afternoon", dayNumber: 3 }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments") {
        return new Response(
          JSON.stringify({
            data: [
              { id: "est-1", name: "Forja do Dragão", isOpen: true, trustLevel: 2 },
              { id: "est-2", name: "Mercado Negro", isOpen: true, trustLevel: -3 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments/est-1/inventory") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "inv-1",
                name: "Espada de Aço",
                contentType: "items",
                priceGold: 100,
                stock: 2,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments/est-2/inventory") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "inv-2",
                name: "Veneno Sombrio",
                contentType: "items",
                priceGold: 50,
                stock: -1,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<MarketplaceOverlay campaignId="camp-1" characterId="char-1" />);

    // Minimizado inicialmente, com badge de período do mundo visível
    const triggerButton = await screen.findByRole("button", {
      name: /Mercado: Forja do Dragão, Mercado Negro/i,
    });
    expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Tarde");
    expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Dia 3");

    // Expande o marketplace
    fireEvent.click(triggerButton);

    expect(await screen.findByText("Espada de Aço")).toBeTruthy();
    expect(screen.getByText("Veneno Sombrio")).toBeTruthy();
    expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Tarde");

    // Confiança +2 => -20% (100 -> 80 Ouro) com preço original 100 riscado e badge Confiável
    expect(screen.getByText("80 Ouro")).toBeTruthy();
    const struckBaseDiscount = screen.getByText("100");
    expect(struckBaseDiscount.className).toContain("line-through");
    expect(screen.getByText("Confiável (-20%)")).toBeTruthy();
    expect(screen.getByText("• 2 disp.")).toBeTruthy();

    // Confiança -3 => +30% (50 -> 65 Ouro) com preço original 50 riscado e badge Hostil
    expect(screen.getByText("65 Ouro")).toBeTruthy();
    const struckBaseSurcharge = screen.getByText("50");
    expect(struckBaseSurcharge.className).toContain("line-through");
    expect(screen.getByText("Hostil (+30%)")).toBeTruthy();
  });

  it("sincroniza ao vivo nos eventos world-time-updated e establishment-inventory-updated", async () => {
    let currentTimeOfDay = "morning";
    let currentDayNumber = 1;
    let currentTrustLevel = 0;
    let currentPriceGold = 40;
    let currentStock = 3;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/campaigns/camp-1/worlds") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "world-1",
                name: "Valdoria",
                timeOfDay: currentTimeOfDay,
                dayNumber: currentDayNumber,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "est-1",
                name: "Taverna da Lua",
                isOpen: true,
                trustLevel: currentTrustLevel,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments/est-1/inventory") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "inv-1",
                name: "Hidromel Antigo",
                contentType: "items",
                priceGold: currentPriceGold,
                stock: currentStock,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<MarketplaceOverlay campaignId="camp-1" characterId="char-1" />);

    const triggerButton = await screen.findByRole("button", { name: /Mercado: Taverna da Lua/i });
    fireEvent.click(triggerButton);

    expect(await screen.findByText("40 Ouro")).toBeTruthy();
    expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Manhã");

    // Evento de outra campanha não deve alterar estado
    act(() => {
      emitSocketEvent("world-time-updated", {
        campaignId: "outra-campanha",
        worldId: "world-x",
        timeOfDay: "night",
        dayNumber: 9,
      });
    });
    expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Manhã");

    // Evento world-time-updated da campanha atual atualiza período e recarrega
    currentTimeOfDay = "night";
    currentDayNumber = 2;
    act(() => {
      emitSocketEvent("world-time-updated", {
        campaignId: "camp-1",
        worldId: "world-1",
        timeOfDay: "night",
        dayNumber: 2,
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Noite");
      expect(screen.getByTestId("marketplace-world-time").textContent).toContain("Dia 2");
    });

    // Evento establishment-inventory-updated atualiza preço, confiança e estoque
    currentTrustLevel = 3; // Aliado (-30%) => 100 -> 70 Ouro
    currentPriceGold = 100;
    currentStock = 5;
    act(() => {
      emitSocketEvent("establishment-inventory-updated", {
        campaignId: "camp-1",
        worldId: "world-1",
        establishmentId: "est-1",
      });
    });

    await waitFor(() => {
      expect(screen.getByText("70 Ouro")).toBeTruthy();
      expect(screen.getByText("Aliado (-30%)")).toBeTruthy();
      expect(screen.getByText("• 5 disp.")).toBeTruthy();
    });
  });

  it("decrementa estoque localmente logo após compra bem-sucedida e marca como Esgotado ao zerar", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/campaigns/camp-1/worlds") {
        return new Response(
          JSON.stringify({
            data: [{ id: "world-1", name: "Valdoria", timeOfDay: "morning", dayNumber: 1 }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments") {
        return new Response(
          JSON.stringify({
            data: [{ id: "est-1", name: "Boticário", isOpen: true, trustLevel: 1 }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/worlds/world-1/establishments/est-1/inventory") {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "inv-potion",
                name: "Poção de Cura",
                contentType: "items",
                priceGold: 20,
                stock: 1,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/campaigns/camp-1/establishments/buy" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            message: 'Item "Poção de Cura" comprado!',
            basePrice: 20,
            finalPrice: 18,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<MarketplaceOverlay campaignId="camp-1" characterId="char-1" />);

    const triggerButton = await screen.findByRole("button", { name: /Mercado: Boticário/i });
    fireEvent.click(triggerButton);

    expect(await screen.findByText("18 Ouro")).toBeTruthy();
    expect(screen.getByText("• 1 disp.")).toBeTruthy();

    const buyButton = screen.getByRole("button", { name: "Comprar" });
    fireEvent.click(buyButton);

    await waitFor(() => {
      expect(screen.getByText('Item "Poção de Cura" comprado!')).toBeTruthy();
      expect(screen.getByText("• Esgotado")).toBeTruthy();
    });

    const soldOutButton = screen.getByRole("button", { name: "Esgotado" }) as HTMLButtonElement;
    expect(soldOutButton.disabled).toBe(true);
  });
});
