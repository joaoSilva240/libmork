// =============================================================================
// Libmork — Detalhes da campanha para o jogador: motor de regras
// =============================================================================
// O modal de reação defensiva e o de salvaguarda de morte precisam saber qual
// sistema de regras a campanha usa; sem `rulesEngine` na resposta eles caem
// sempre no Libmork, mesmo em campanhas Pathfinder 2e.
// =============================================================================

import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "../route";

const USER_ID = "550e8400-e29b-41d4-a716-446655440000";
const MASTER_ID = "550e8400-e29b-41d4-a716-446655440009";
const CAMPAIGN_ID = "660e8400-e29b-41d4-a716-446655440001";

const campaignRow = {
  id: CAMPAIGN_ID,
  activeAssetId: null,
  dice3dPlayersEnabled: true,
  dice3dMasterEnabled: true,
  rulesEngine: "pf2e",
  masterId: MASTER_ID,
};

const { mockDb, mockRequireAuth } = vi.hoisted(() => ({
  mockDb: { select: vi.fn() },
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mockDb }));

vi.mock("@/lib/db/schema", () => ({
  campaigns: { __name: "campaigns", id: "x", masterId: "x" },
  campaignInvites: { __name: "campaignInvites", userId: "x", campaignId: "x", revoked: "x" },
  establishments: { __name: "establishments", worldId: "x" },
  npcCampaigns: { __name: "npcCampaigns", npcId: "x", campaignId: "x" },
  npcs: { __name: "npcs", id: "x" },
  worlds: { __name: "worlds", campaignId: "x" },
  campaignAssets: { __name: "campaignAssets", id: "x" },
}));

vi.mock("@/lib/auth/session", () => ({ requireAuth: () => mockRequireAuth() }));
vi.mock("drizzle-orm", () => ({ eq: vi.fn(), and: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

function makeChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown[]) => unknown) => resolve(rows),
  };
  for (const method of ["where", "innerJoin", "orderBy", "limit"]) {
    chain[method] = vi.fn(() => chain);
  }
  return chain;
}

function mockTables(overrides: Record<string, unknown[]> = {}) {
  const rows: Record<string, unknown[]> = {
    // A consulta de membro faz innerJoin com campaigns e projeta colunas da campanha.
    campaignInvites: [campaignRow],
    campaigns: [campaignRow],
    campaignAssets: [],
    worlds: [],
    establishments: [],
    npcs: [],
    ...overrides,
  };

  mockDb.select.mockImplementation(() => ({
    from: vi.fn((table: { __name?: string }) => makeChain(rows[table.__name ?? ""] ?? [])),
  }));
}

function callRoute() {
  return GET(new Request(`http://localhost/api/player/campaigns/${CAMPAIGN_ID}/details`), {
    params: Promise.resolve({ id: CAMPAIGN_ID }),
  });
}

describe("GET /api/player/campaigns/[id]/details — rulesEngine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({ user: { id: USER_ID } });
    mockTables();
  });

  it("retorna o motor de regras da campanha para o jogador convidado", async () => {
    const response = await callRoute();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.rulesEngine).toBe("pf2e");
  });

  it("retorna o motor de regras da campanha quando o usuário é o mestre", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: MASTER_ID } });
    mockTables({ campaignInvites: [] });

    const response = await callRoute();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.rulesEngine).toBe("pf2e");
  });
});
