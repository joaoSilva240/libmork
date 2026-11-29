/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "crypto";

const { mockRequireAuth, mockGetCampaignAsMaster, store } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockGetCampaignAsMaster: vi.fn(),
  store: {
    falloutCharacters: [] as any[],
    characterCampaigns: [] as any[],
    characters: [] as any[],
    characterConditions: [] as any[],
    conditions: [] as any[],
    campaignLogs: [] as any[],
  },
}));

function tableRows(table: any): any[] {
  const name = table?.[Symbol.for("drizzle:Name")] || table?.name;
  if (name === "fallout_characters") return store.falloutCharacters;
  if (name === "character_campaigns") return store.characterCampaigns;
  if (name === "characters") return store.characters;
  if (name === "character_conditions") return store.characterConditions;
  if (name === "conditions") return store.conditions;
  if (name === "campaign_logs") return store.campaignLogs;
  return [];
}

function matchCondition(item: any, cond: any): boolean {
  if (!cond) return true;
  if (cond.op === "eq") {
    const colName = cond.col?.name ?? cond.col;
    const camel = String(colName).replace(/_([a-z])/g, (_: any, l: string) => l.toUpperCase());
    const val = item[camel] !== undefined ? item[camel] : item[colName];
    return val === cond.val;
  }
  if (cond.op === "inArray") {
    const colName = cond.col?.name ?? cond.col;
    const camel = String(colName).replace(/_([a-z])/g, (_: any, l: string) => l.toUpperCase());
    const val = item[camel] !== undefined ? item[camel] : item[colName];
    return Array.isArray(cond.vals) && cond.vals.includes(val);
  }
  if (cond.op === "and") return cond.args.every((c: any) => matchCondition(item, c));
  return true;
}

vi.mock("@/lib/auth/session", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/lib/auth/campaign-access", () => ({
  getCampaignAsMaster: (...args: any[]) => mockGetCampaignAsMaster(...args),
}));

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, val: any) => ({ op: "eq", col, val }),
    inArray: (col: any, vals: any[]) => ({ op: "inArray", col, vals }),
    and: (...args: any[]) => ({ op: "and", args }),
  };
});

vi.mock("@/lib/db", () => {
  const selectChain = (table: any) => {
    const state: { cond: any } = { cond: null };
    const rows = () => tableRows(table).filter((item) => matchCondition(item, state.cond));
    const chain: any = {
      where(cond: any) {
        state.cond = cond;
        return chain;
      },
      limit: (n: number) => Promise.resolve(rows().slice(0, n)),
      then: (res: any, rej: any) => Promise.resolve(rows()).then(res, rej),
    };
    return chain;
  };

  const dbMock: any = {
    select: () => ({ from: (table: any) => selectChain(table) }),
    insert: (table: any) => ({
      values: (data: any) => {
        const rows = tableRows(table);
        const list = Array.isArray(data) ? data : [data];
        const inserted = list.map((d) => ({
          id: d.id || randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...d,
        }));
        const commit = () => {
          rows.push(...inserted);
          return inserted;
        };
        const chain: any = {
          returning: () => Promise.resolve(commit()),
          then: (res: any, rej: any) => Promise.resolve(commit()).then(res, rej),
        };
        return chain;
      },
    }),
    update: (table: any) => ({
      set: (data: any) => {
        const state: { cond: any } = { cond: null };
        let applied: any[] | null = null;
        const commit = () => {
          if (applied) return applied;
          applied = [];
          tableRows(table).forEach((row) => {
            if (matchCondition(row, state.cond)) {
              Object.assign(row, data, { updatedAt: new Date() });
              applied!.push(row);
            }
          });
          return applied;
        };
        const chain: any = {
          where(cond: any) {
            state.cond = cond;
            return chain;
          },
          returning: () => Promise.resolve(commit()),
          then: (res: any, rej: any) => Promise.resolve(commit()).then(res, rej),
        };
        return chain;
      },
    }),
    delete: (table: any) => ({
      where(cond: any) {
        const rows = tableRows(table);
        for (let i = rows.length - 1; i >= 0; i--) {
          if (matchCondition(rows[i], cond)) {
            rows.splice(i, 1);
          }
        }
        return Promise.resolve([]);
      },
    }),
  };

  return { db: dbMock };
});

import { PATCH } from "../route";

describe("PATCH /api/campaigns/[id]/roster/characters/[characterId]", () => {
  const userId = randomUUID();
  const campaignId = randomUUID();
  const otherCampaignId = randomUUID();
  const survivorId = randomUUID();

  beforeEach(() => {
    vi.clearAllMocks();
    store.falloutCharacters = [];
    store.characterCampaigns = [];
    store.characters = [];
    store.characterConditions = [];
    store.conditions = [];
    store.campaignLogs = [];

    mockRequireAuth.mockResolvedValue({ user: { id: userId } });
    mockGetCampaignAsMaster.mockResolvedValue({
      id: campaignId,
      masterId: userId,
      rulesEngine: "fallout_2d20",
    });

    store.falloutCharacters.push({
      id: survivorId,
      campaignId,
      ownerId: userId,
      name: "Lucy MacLean",
      origin: "vault_dweller",
      level: 2,
      xp: 80,
      hpCurrent: 12,
      hpMax: 15,
      radiation: 2, // teto efetivo = 13
      conditions: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it("adiciona e remove condições em fallout_characters sem exigir linha em character_campaigns", async () => {
    const addReq = new NextRequest(
      `http://localhost/api/campaigns/${campaignId}/roster/characters/${survivorId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ conditionsAdd: ["bleeding"] }),
      },
    );

    const addRes = await PATCH(addReq, {
      params: Promise.resolve({ id: campaignId, characterId: survivorId }),
    });
    const addData = await addRes.json();

    expect(addRes.status).toBe(200);
    expect(addData.success).toBe(true);
    expect(addData.data.conditions).toEqual([
      {
        junctionId: "bleeding",
        conditionId: "bleeding",
        conditionName: "Sangrando",
        permanent: false,
      },
    ]);
    expect(store.falloutCharacters[0].conditions).toEqual(["bleeding"]);
    expect(store.campaignLogs).toHaveLength(1);
    expect(store.campaignLogs[0].action).toBe("condition_add");
    expect(store.campaignLogs[0].description).toContain("Sangrando");

    // Remover condição
    const removeReq = new NextRequest(
      `http://localhost/api/campaigns/${campaignId}/roster/characters/${survivorId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ conditionsRemove: ["bleeding"] }),
      },
    );

    const removeRes = await PATCH(removeReq, {
      params: Promise.resolve({ id: campaignId, characterId: survivorId }),
    });
    const removeData = await removeRes.json();

    expect(removeRes.status).toBe(200);
    expect(removeData.data.conditions).toEqual([]);
    expect(store.falloutCharacters[0].conditions).toEqual([]);
    expect(store.campaignLogs[1].action).toBe("condition_remove");
  });

  it("aplica HP respeitando teto com radiação e soma XP sem auto-level d20", async () => {
    const req = new NextRequest(
      `http://localhost/api/campaigns/${campaignId}/roster/characters/${survivorId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ hpDelta: 5, xpDelta: 50 }),
      },
    );

    const res = await PATCH(req, {
      params: Promise.resolve({ id: campaignId, characterId: survivorId }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.data.hpCurrent).toBe(13); // clamped em 15 - 2 radiação = 13
    expect(data.data.xp).toBe(130); // soma direta sem reset d20 a cada 100
    expect(data.data.level).toBe(2);
  });

  it("bloqueia condição fora do sistema Fallout 2d20 com status 400", async () => {
    const req = new NextRequest(
      `http://localhost/api/campaigns/${campaignId}/roster/characters/${survivorId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ conditionsAdd: ["dnd_paralyzed"] }),
      },
    );

    const res = await PATCH(req, {
      params: Promise.resolve({ id: campaignId, characterId: survivorId }),
    });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Condição inválida para o sistema Fallout 2d20");
    expect(store.falloutCharacters[0].conditions).toEqual([]);
  });

  it("retorna 404 para personagem Fallout de outra campanha", async () => {
    store.falloutCharacters[0].campaignId = otherCampaignId;

    const req = new NextRequest(
      `http://localhost/api/campaigns/${campaignId}/roster/characters/${survivorId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ conditionsAdd: ["bleeding"] }),
      },
    );

    const res = await PATCH(req, {
      params: Promise.resolve({ id: campaignId, characterId: survivorId }),
    });
    const data = await res.json();

    expect(res.status).toBe(404);
    expect(data.error).toBe("Personagem não está nesta campanha");
  });

  it("no fluxo d20 rejeita condição com ID não-UUID com status 400", async () => {
    const d20CharId = randomUUID();
    mockGetCampaignAsMaster.mockResolvedValue({
      id: campaignId,
      masterId: userId,
      rulesEngine: "d20_mod",
    });
    store.characterCampaigns.push({ campaignId, characterId: d20CharId });

    const req = new NextRequest(
      `http://localhost/api/campaigns/${campaignId}/roster/characters/${d20CharId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ conditionsAdd: ["bleeding"] }),
      },
    );

    const res = await PATCH(req, {
      params: Promise.resolve({ id: campaignId, characterId: d20CharId }),
    });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Condição inválida");
  });
});
