import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockAuth = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getSession: vi.fn(),
}));

const dbQueue = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  updateResults: [] as unknown[][],
  updatePayloads: [] as Record<string, unknown>[],
  insertPayloads: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/auth/session", () => ({
  requireAuth: mockAuth.requireAuth,
  getSession: mockAuth.getSession,
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => {
  const makeSelectChain = () => {
    const resolveNext = () => Promise.resolve(dbQueue.selectResults.shift() ?? []);
    const chain: Record<string, unknown> = {
      from: vi.fn(() => chain),
      where: vi.fn(() => chain),
      limit: vi.fn(() => resolveNext()),
      orderBy: vi.fn(() => resolveNext()),
      then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        resolveNext().then(onFulfilled, onRejected),
    };
    return chain;
  };

  const makeUpdateChain = () => {
    const resolveNext = () => Promise.resolve(dbQueue.updateResults.shift() ?? []);
    const chain: Record<string, unknown> = {
      set: vi.fn((payload: Record<string, unknown>) => {
        dbQueue.updatePayloads.push(payload);
        return chain;
      }),
      where: vi.fn(() => chain),
      returning: vi.fn(() => resolveNext()),
      then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        resolveNext().then(onFulfilled, onRejected),
    };
    return chain;
  };

  const makeInsertChain = () => {
    const chain: Record<string, unknown> = {
      values: vi.fn((payload: Record<string, unknown>) => {
        dbQueue.insertPayloads.push(payload);
        return chain;
      }),
      returning: vi.fn(() => Promise.resolve([dbQueue.insertPayloads.at(-1)])),
      then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        Promise.resolve([]).then(onFulfilled, onRejected),
    };
    return chain;
  };

  return {
    db: {
      select: vi.fn(() => makeSelectChain()),
      update: vi.fn(() => makeUpdateChain()),
      insert: vi.fn(() => makeInsertChain()),
      delete: vi.fn(() => ({ where: vi.fn(() => Promise.resolve()) })),
    },
  };
});

import { PATCH as patchWorldTime } from "../[worldId]/time/route";
import { PATCH as patchToggle } from "../[worldId]/establishments/[estId]/toggle/route";
import { PATCH as patchInventoryItem } from "../[worldId]/establishments/[estId]/inventory/[itemId]/route";
import { POST as postBuy } from "../../campaigns/[id]/establishments/buy/route";

describe("APIs de Tempo do Mundo, Estabelecimentos e Compra com Confiança (Fase A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbQueue.selectResults = [];
    dbQueue.updateResults = [];
    dbQueue.updatePayloads = [];
    dbQueue.insertPayloads = [];

    mockAuth.requireAuth.mockResolvedValue({ user: { id: "master-1" } });
    mockAuth.getSession.mockResolvedValue({ user: { id: "master-1" } });
  });

  describe("PATCH /api/worlds/[worldId]/time", () => {
    it("atualiza período/dia, recalcula estabelecimentos por horário e limpa overrides manuais", async () => {
      dbQueue.selectResults = [
        // 1. world existente
        [{ id: "w1", name: "Valen", timeOfDay: "morning", dayNumber: 1 }],
        // 2. estabelecimentos do mundo
        [
          {
            id: "est-taverna",
            worldId: "w1",
            name: "Taverna do Javali",
            isOpen: false,
            openPeriods: ["afternoon", "night"],
            manualOverride: "force_closed",
          },
          {
            id: "est-ferreiro",
            worldId: "w1",
            name: "Forja do Anão",
            isOpen: true,
            openPeriods: ["morning", "afternoon"],
            manualOverride: "auto",
          },
        ],
      ];

      dbQueue.updateResults = [
        // 1. update world
        [{ id: "w1", name: "Valen", timeOfDay: "night", dayNumber: 2 }],
        // 2. update taverna -> abre à noite e volta para auto
        [
          {
            id: "est-taverna",
            worldId: "w1",
            name: "Taverna do Javali",
            isOpen: true,
            openPeriods: ["afternoon", "night"],
            manualOverride: "auto",
          },
        ],
        // 3. update ferreiro -> fecha à noite
        [
          {
            id: "est-ferreiro",
            worldId: "w1",
            name: "Forja do Anão",
            isOpen: false,
            openPeriods: ["morning", "afternoon"],
            manualOverride: "auto",
          },
        ],
      ];

      const req = new NextRequest("http://localhost/api/worlds/w1/time", {
        method: "PATCH",
        body: JSON.stringify({ timeOfDay: "night", dayNumber: 2, resetOverrides: true }),
      });

      const res = await patchWorldTime(req, { params: Promise.resolve({ worldId: "w1" }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.world.timeOfDay).toBe("night");
      expect(json.data.world.dayNumber).toBe(2);
      expect(json.data.changedIds).toEqual(["est-taverna", "est-ferreiro"]);
      expect(json.data.establishments[0].isOpen).toBe(true);
      expect(json.data.establishments[0].manualOverride).toBe("auto");
      expect(json.data.establishments[1].isOpen).toBe(false);
    });

    it("retorna 400 para período inválido", async () => {
      const req = new NextRequest("http://localhost/api/worlds/w1/time", {
        method: "PATCH",
        body: JSON.stringify({ timeOfDay: "midnight" }),
      });

      const res = await patchWorldTime(req, { params: Promise.resolve({ worldId: "w1" }) });
      expect(res.status).toBe(400);
    });
  });

  describe("PATCH /api/worlds/[worldId]/establishments/[estId]/toggle", () => {
    it("aplica clamp em trustLevel (-5..+5) e recalcula isOpen ao atualizar openPeriods", async () => {
      dbQueue.selectResults = [
        // 1. world timeOfDay
        [{ timeOfDay: "night" }],
        // 2. existing establishment
        [{ id: "est-1", isOpen: false, openPeriods: null, manualOverride: "auto" }],
      ];

      dbQueue.updateResults = [
        [
          {
            id: "est-1",
            isOpen: true,
            trustLevel: 5,
            openPeriods: ["night"],
            manualOverride: "auto",
          },
        ],
      ];

      const req = new NextRequest("http://localhost/api/worlds/w1/establishments/est-1/toggle", {
        method: "PATCH",
        body: JSON.stringify({ trustLevel: 12, openPeriods: ["night"] }),
      });

      const res = await patchToggle(req, {
        params: Promise.resolve({ worldId: "w1", estId: "est-1" }),
      });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(dbQueue.updatePayloads[0]).toMatchObject({
        trustLevel: 5,
        openPeriods: ["night"],
        isOpen: true,
      });
      expect(json.data.trustLevel).toBe(5);
    });
  });

  describe("PATCH /api/worlds/[worldId]/establishments/[estId]/inventory/[itemId]", () => {
    it("atualiza preço e estoque de mercadoria existente e rejeita preço negativo", async () => {
      dbQueue.updateResults = [
        [{ id: "inv-1", name: "Poção Maior", priceGold: 75, stock: 4 }],
      ];

      const validReq = new NextRequest(
        "http://localhost/api/worlds/w1/establishments/est-1/inventory/inv-1",
        {
          method: "PATCH",
          body: JSON.stringify({ name: "Poção Maior", priceGold: 75, stock: 4 }),
        },
      );

      const res = await patchInventoryItem(validReq, {
        params: Promise.resolve({ worldId: "w1", estId: "est-1", itemId: "inv-1" }),
      });
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data).toMatchObject({ name: "Poção Maior", priceGold: 75, stock: 4 });

      const invalidReq = new NextRequest(
        "http://localhost/api/worlds/w1/establishments/est-1/inventory/inv-1",
        {
          method: "PATCH",
          body: JSON.stringify({ priceGold: -5 }),
        },
      );
      const badRes = await patchInventoryItem(invalidReq, {
        params: Promise.resolve({ worldId: "w1", estId: "est-1", itemId: "inv-1" }),
      });
      expect(badRes.status).toBe(400);
    });
  });

  describe("POST /api/campaigns/[id]/establishments/buy", () => {
    it("aplica desconto de confiança (+3 => -30%) no preço final e deduz apenas finalPrice", async () => {
      dbQueue.selectResults = [
        // 1. item do estabelecimento
        [
          {
            id: "inv-sword",
            establishmentId: "est-1",
            contentType: "items",
            contentId: "item-sword",
            name: "Espada Longa",
            priceGold: 100,
            stock: 2,
          },
        ],
        // 2. establishment trustLevel = +3 (-30%)
        [{ trustLevel: 3 }],
        // 3. character coins = 80 ouro (insuficiente para 100, suficiente para 70!)
        [{ coins: { bronze: 0, prata: 0, ouro: 80, platina: 0, diamante: 0 } }],
        // 4. existing characterItem (nenhum)
        [],
      ];

      const req = new NextRequest("http://localhost/api/campaigns/c1/establishments/buy", {
        method: "POST",
        body: JSON.stringify({ characterId: "char-1", inventoryItemId: "inv-sword" }),
      });

      const res = await postBuy(req, { params: Promise.resolve({ id: "c1" }) });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.basePrice).toBe(100);
      expect(json.finalPrice).toBe(70);
      expect(json.remainingCoins.ouro).toBe(10);
    });

    it("aplica ágio de confiança (-2 => +20%) e bloqueia compra se ouro insuficiente para finalPrice", async () => {
      dbQueue.selectResults = [
        [
          {
            id: "inv-potion",
            establishmentId: "est-2",
            contentType: "items",
            contentId: "item-potion",
            name: "Elixir",
            priceGold: 50,
            stock: -1,
          },
        ],
        [{ trustLevel: -2 }], // +20% => 60 ouro
        [{ coins: { bronze: 0, prata: 0, ouro: 55, platina: 0, diamante: 0 } }],
      ];

      const req = new NextRequest("http://localhost/api/campaigns/c1/establishments/buy", {
        method: "POST",
        body: JSON.stringify({ characterId: "char-1", inventoryItemId: "inv-potion" }),
      });

      const res = await postBuy(req, { params: Promise.resolve({ id: "c1" }) });
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.error).toContain("60 Ouro");
    });
  });
});
