import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const CAMPAIGN_ID = "33333333-3333-4333-8333-333333333333";
const CHARACTER_ID = "44444444-4444-4444-8444-444444444444";

const mockRequireAuth = vi.fn();
const mockGetCampaignAsMaster = vi.fn();
const mockIsMongoConfigured = vi.fn();
const mockDbSelect = vi.fn();
const mockDbInsert = vi.fn();
const mockDbDelete = vi.fn();

const mockCharacterSheetRepo = {
  create: vi.fn(),
  findById: vi.fn(),
  listByOwner: vi.fn(),
  listByCampaign: vi.fn(),
  update: vi.fn(),
  patchDataFields: vi.fn(),
  deleteById: vi.fn(),
};

const mockCampaignSystemStateRepo = {
  findByCampaignAndSystem: vi.fn(),
  upsert: vi.fn(),
  patchStateFields: vi.fn(),
};

const mockSessionLogRepo = {
  append: vi.fn(),
  listByCampaign: vi.fn(),
};

const mockPluginManifestRepo = {
  findLatestByPluginId: vi.fn(),
};

vi.mock("@/lib/auth/session", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/lib/auth/campaign-access", () => ({
  getCampaignAsMaster: (...args: unknown[]) => mockGetCampaignAsMaster(...args),
}));

vi.mock("@/lib/db/mongo", () => ({
  isMongoConfigured: () => mockIsMongoConfigured(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    select: (...args: unknown[]) => mockDbSelect(...args),
    insert: (...args: unknown[]) => mockDbInsert(...args),
    delete: (...args: unknown[]) => mockDbDelete(...args),
  },
}));

vi.mock("@/lib/persistence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/persistence")>();
  return {
    ...actual,
    CharacterSheetRepo: vi.fn(() => mockCharacterSheetRepo),
    CampaignSystemStateRepo: vi.fn(() => mockCampaignSystemStateRepo),
    SessionLogRepo: vi.fn(() => mockSessionLogRepo),
    PluginManifestRepo: vi.fn(() => mockPluginManifestRepo),
  };
});

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

const { GET: getAsset } = await import("../[id]/v/[version]/assets/[...path]/route");
const { GET: listCharacters, POST: createCharacter } = await import("../[id]/characters/route");
const {
  GET: getCharacter,
  PATCH: patchCharacter,
  DELETE: deleteCharacter,
} = await import("../[id]/characters/[characterId]/route");
const { GET: getCampaignState, PATCH: patchCampaignState } = await import(
  "../[id]/campaigns/[cid]/state/route"
);
const { GET: listCampaignLogs, POST: createCampaignLog } = await import(
  "../[id]/campaigns/[cid]/logs/route"
);

function mockSelectChain(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const innerJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ where, innerJoin });
  return { from };
}

describe("APIs Genéricas de Plugins (/api/plugins/*)", () => {
  const originalPluginsDir = process.env.PLUGINS_DIR;
  let tempPluginsDir: string | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      user: { id: USER_ID, displayName: "Jogador Teste" },
      session: { id: "sess-1" },
    });
    mockIsMongoConfigured.mockReturnValue(true);
    mockGetCampaignAsMaster.mockResolvedValue(null);
    mockPluginManifestRepo.findLatestByPluginId.mockResolvedValue(null);
  });

  afterEach(async () => {
    if (originalPluginsDir === undefined) {
      delete process.env.PLUGINS_DIR;
    } else {
      process.env.PLUGINS_DIR = originalPluginsDir;
    }

    if (tempPluginsDir) {
      await fs.rm(tempPluginsDir, { recursive: true, force: true });
      tempPluginsDir = null;
    }
  });

  describe("GET /api/plugins/[id]/v/[version]/assets/[...path]", () => {
    it("serve asset ESM/SVG válido com Cache-Control imutável e headers seguros", async () => {
      tempPluginsDir = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-api-assets-"));
      process.env.PLUGINS_DIR = tempPluginsDir;

      const pluginDir = path.join(tempPluginsDir, "fallout_2d20", "1.0.0");
      await fs.mkdir(pluginDir, { recursive: true });
      await fs.writeFile(path.join(pluginDir, "client.mjs"), "export default {};", "utf8");
      await fs.writeFile(path.join(pluginDir, "logo.svg"), "<svg/>", "utf8");

      const mjsRes = await getAsset(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/v/1.0.0/assets/client.mjs"),
        { params: Promise.resolve({ id: "fallout_2d20", version: "1.0.0", path: ["client.mjs"] }) },
      );

      expect(mjsRes.status).toBe(200);
      expect(mjsRes.headers.get("Content-Type")).toBe("application/javascript; charset=utf-8");
      expect(mjsRes.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
      expect(mjsRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(await mjsRes.text()).toBe("export default {};");

      const svgRes = await getAsset(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/v/1.0.0/assets/logo.svg"),
        { params: Promise.resolve({ id: "fallout_2d20", version: "1.0.0", path: ["logo.svg"] }) },
      );
      expect(svgRes.status).toBe(200);
      expect(svgRes.headers.get("Content-Security-Policy")).toBe("sandbox");
    });

    it("retorna 400, 403 e 404 para requisições inválidas, traversal e ausentes", async () => {
      tempPluginsDir = await fs.mkdtemp(path.join(os.tmpdir(), "libmork-api-assets-err-"));
      process.env.PLUGINS_DIR = tempPluginsDir;

      const badIdRes = await getAsset(
        new NextRequest("http://localhost/api/plugins/BAD/v/1.0.0/assets/client.mjs"),
        { params: Promise.resolve({ id: "BAD", version: "1.0.0", path: ["client.mjs"] }) },
      );
      expect(badIdRes.status).toBe(400);

      const traversalRes = await getAsset(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/v/1.0.0/assets/../secret.json"),
        {
          params: Promise.resolve({
            id: "fallout_2d20",
            version: "1.0.0",
            path: ["..", "secret.json"],
          }),
        },
      );
      expect(traversalRes.status).toBe(403);

      const extRes = await getAsset(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/v/1.0.0/assets/page.html"),
        { params: Promise.resolve({ id: "fallout_2d20", version: "1.0.0", path: ["page.html"] }) },
      );
      expect(extRes.status).toBe(403);

      const missingRes = await getAsset(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/v/1.0.0/assets/missing.mjs"),
        {
          params: Promise.resolve({
            id: "fallout_2d20",
            version: "1.0.0",
            path: ["missing.mjs"],
          }),
        },
      );
      expect(missingRes.status).toBe(404);
    });
  });

  describe("/api/plugins/[id]/characters", () => {
    it("retorna 401 sem autenticação e 503 sem MongoDB configurado", async () => {
      mockRequireAuth.mockResolvedValueOnce(null);
      const unauth = await listCharacters(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/characters"),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(unauth.status).toBe(401);

      mockIsMongoConfigured.mockReturnValueOnce(false);
      const noMongo = await listCharacters(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/characters"),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(noMongo.status).toBe(503);
    });

    it("lista fichas do usuário ou da campanha após validar acesso no PG", async () => {
      mockCharacterSheetRepo.listByOwner.mockResolvedValueOnce([
        {
          _id: CHARACTER_ID,
          systemId: "fallout_2d20",
          schemaVersion: 1,
          ownerId: USER_ID,
          campaignId: null,
          summary: { name: "Maximus", resources: [], conditions: [], status: "alive" },
          data: { str: 7 },
          createdAt: new Date("2026-12-01T00:00:00Z"),
          updatedAt: new Date("2026-12-01T00:00:00Z"),
        },
      ]);

      const resOwner = await listCharacters(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/characters"),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(resOwner.status).toBe(200);
      const ownerJson = await resOwner.json();
      expect(ownerJson.data).toHaveLength(1);
      expect(ownerJson.data[0].id).toBe(CHARACTER_ID);

      // Campanha sem acesso -> 403
      mockDbSelect
        .mockReturnValueOnce(mockSelectChain([{ id: CAMPAIGN_ID, masterId: OTHER_USER_ID }]))
        .mockReturnValueOnce(mockSelectChain([]))
        .mockReturnValueOnce(mockSelectChain([]));

      const denied = await listCharacters(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/characters?campaignId=${CAMPAIGN_ID}`,
        ),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(denied.status).toBe(403);
    });

    it("valida data contra JSON Schema do manifesto, grava PG + MongoDB e faz rollback em erro", async () => {
      mockPluginManifestRepo.findLatestByPluginId.mockResolvedValue({
        pluginId: "fallout_2d20",
        characterSchema: {
          type: "object",
          required: ["str"],
          properties: {
            str: { type: "integer", minimum: 4, maximum: 10 },
          },
        },
      });

      const invalidRes = await createCharacter(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            summary: { name: "Vault Boy", resources: [], conditions: [] },
            data: { str: 2 },
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(invalidRes.status).toBe(400);
      const invalidJson = await invalidRes.json();
      expect(invalidJson.errors[0].path).toBe("$.str");

      // Sucesso 201
      const mockInsertValues = vi.fn().mockResolvedValue(undefined);
      mockDbInsert.mockReturnValue({ values: mockInsertValues });
      mockCharacterSheetRepo.create.mockResolvedValueOnce({
        _id: CHARACTER_ID,
        systemId: "fallout_2d20",
        schemaVersion: 1,
        ownerId: USER_ID,
        campaignId: null,
        summary: { name: "Vault Boy", resources: [], conditions: [], status: "alive" },
        data: { str: 6 },
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      });

      const okRes = await createCharacter(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            summary: { name: "Vault Boy", resources: [], conditions: [] },
            data: { str: 6 },
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(okRes.status).toBe(201);
      expect(mockInsertValues).toHaveBeenCalledTimes(1);

      // Rollback no PG quando MongoDB falha
      const mockDeleteWhere = vi.fn().mockResolvedValue(undefined);
      mockDbDelete.mockReturnValueOnce({ where: mockDeleteWhere });
      mockCharacterSheetRepo.create.mockRejectedValueOnce(new Error("Mongo write error"));

      const failRes = await createCharacter(
        new NextRequest("http://localhost/api/plugins/fallout_2d20/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            summary: { name: "Vault Boy", resources: [], conditions: [] },
            data: { str: 6 },
          }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20" }) },
      );
      expect(failRes.status).toBe(500);
      expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
    });
  });

  describe("/api/plugins/[id]/characters/[characterId]", () => {
    it("executa GET, PATCH (dataPatch + JSON Schema) e DELETE com checagem de ownership", async () => {
      const sheet = {
        _id: CHARACTER_ID,
        systemId: "fallout_2d20",
        schemaVersion: 1,
        ownerId: USER_ID,
        campaignId: CAMPAIGN_ID,
        summary: { name: "Cooper", resources: [], conditions: [], status: "alive" },
        data: { hp: 10, str: 6 },
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      };

      // Outro usuário sem acesso -> 403
      mockRequireAuth.mockResolvedValueOnce({
        user: { id: OTHER_USER_ID, displayName: "Outro" },
        session: { id: "sess-2" },
      });
      mockCharacterSheetRepo.findById.mockResolvedValueOnce(sheet);
      mockDbSelect
        .mockReturnValueOnce(mockSelectChain([{ ownerId: USER_ID }]))
        .mockReturnValueOnce(mockSelectChain([{ id: CAMPAIGN_ID, masterId: USER_ID }]))
        .mockReturnValueOnce(mockSelectChain([]))
        .mockReturnValueOnce(mockSelectChain([]));

      const forbiddenGet = await getCharacter(
        new NextRequest(`http://localhost/api/plugins/fallout_2d20/characters/${CHARACTER_ID}`),
        { params: Promise.resolve({ id: "fallout_2d20", characterId: CHARACTER_ID }) },
      );
      expect(forbiddenGet.status).toBe(403);

      // Dono lê com sucesso
      mockCharacterSheetRepo.findById.mockResolvedValueOnce(sheet);
      mockDbSelect.mockReturnValueOnce(mockSelectChain([{ ownerId: USER_ID }]));
      const okGet = await getCharacter(
        new NextRequest(`http://localhost/api/plugins/fallout_2d20/characters/${CHARACTER_ID}`),
        { params: Promise.resolve({ id: "fallout_2d20", characterId: CHARACTER_ID }) },
      );
      expect(okGet.status).toBe(200);

      // PATCH com dataPatch e validação JSON Schema
      mockCharacterSheetRepo.findById.mockResolvedValueOnce(sheet);
      mockDbSelect.mockReturnValueOnce(mockSelectChain([{ ownerId: USER_ID }]));
      mockPluginManifestRepo.findLatestByPluginId.mockResolvedValueOnce({
        pluginId: "fallout_2d20",
        characterSchema: {
          type: "object",
          properties: {
            hp: { type: "integer", minimum: 0 },
            str: { type: "integer", minimum: 4, maximum: 10 },
          },
        },
      });
      mockCharacterSheetRepo.patchDataFields.mockResolvedValueOnce({
        ...sheet,
        data: { hp: 8, str: 6 },
      });

      const okPatch = await patchCharacter(
        new NextRequest(`http://localhost/api/plugins/fallout_2d20/characters/${CHARACTER_ID}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataPatch: { hp: 8 } }),
        }),
        { params: Promise.resolve({ id: "fallout_2d20", characterId: CHARACTER_ID }) },
      );
      expect(okPatch.status).toBe(200);
      expect(mockCharacterSheetRepo.patchDataFields).toHaveBeenCalledWith(
        CHARACTER_ID,
        { hp: 8 },
        undefined,
      );

      // DELETE remove do PG e MongoDB
      mockCharacterSheetRepo.findById.mockResolvedValueOnce(sheet);
      mockDbSelect.mockReturnValueOnce(mockSelectChain([{ ownerId: USER_ID }]));
      const mockDeleteWhere = vi.fn().mockResolvedValue(undefined);
      mockDbDelete.mockReturnValueOnce({ where: mockDeleteWhere });
      mockCharacterSheetRepo.deleteById.mockResolvedValueOnce(true);

      const okDelete = await deleteCharacter(
        new NextRequest(`http://localhost/api/plugins/fallout_2d20/characters/${CHARACTER_ID}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ id: "fallout_2d20", characterId: CHARACTER_ID }) },
      );
      expect(okDelete.status).toBe(200);
      expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
      expect(mockCharacterSheetRepo.deleteById).toHaveBeenCalledWith(CHARACTER_ID);
    });
  });

  describe("/api/plugins/[id]/campaigns/[cid]/state", () => {
    it("retorna estado vazio quando inexistente e persiste state/patch para membro autorizado", async () => {
      mockDbSelect.mockReturnValueOnce(
        mockSelectChain([{ id: CAMPAIGN_ID, masterId: USER_ID }]),
      );
      mockCampaignSystemStateRepo.findByCampaignAndSystem.mockResolvedValueOnce(null);

      const emptyRes = await getCampaignState(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/campaigns/${CAMPAIGN_ID}/state`,
        ),
        { params: Promise.resolve({ id: "fallout_2d20", cid: CAMPAIGN_ID }) },
      );
      expect(emptyRes.status).toBe(200);
      const emptyJson = await emptyRes.json();
      expect(emptyJson.data.state).toEqual({});

      // PATCH com upsert
      mockDbSelect.mockReturnValueOnce(
        mockSelectChain([{ id: CAMPAIGN_ID, masterId: USER_ID }]),
      );
      mockCampaignSystemStateRepo.upsert.mockResolvedValueOnce({
        _id: `${CAMPAIGN_ID}:fallout_2d20`,
        campaignId: CAMPAIGN_ID,
        systemId: "fallout_2d20",
        schemaVersion: 1,
        state: { partyAP: 3, overseerAP: 2 },
        createdAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
      });

      const patchRes = await patchCampaignState(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/campaigns/${CAMPAIGN_ID}/state`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state: { partyAP: 3, overseerAP: 2 } }),
          },
        ),
        { params: Promise.resolve({ id: "fallout_2d20", cid: CAMPAIGN_ID }) },
      );
      expect(patchRes.status).toBe(200);
      const patchJson = await patchRes.json();
      expect(patchJson.data.state.partyAP).toBe(3);

      // Rejeita campo $ proibido em patch
      mockDbSelect.mockReturnValueOnce(
        mockSelectChain([{ id: CAMPAIGN_ID, masterId: USER_ID }]),
      );
      const badPatchRes = await patchCampaignState(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/campaigns/${CAMPAIGN_ID}/state`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ patch: { "$set.partyAP": 99 } }),
          },
        ),
        { params: Promise.resolve({ id: "fallout_2d20", cid: CAMPAIGN_ID }) },
      );
      expect(badPatchRes.status).toBe(400);
    });
  });

  describe("/api/plugins/[id]/campaigns/[cid]/logs", () => {
    it("lista e cria session logs para membros autorizados", async () => {
      mockDbSelect.mockReturnValueOnce(
        mockSelectChain([{ id: CAMPAIGN_ID, masterId: USER_ID }]),
      );
      mockSessionLogRepo.listByCampaign.mockResolvedValueOnce([
        {
          _id: "55555555-5555-4555-8555-555555555555",
          campaignId: CAMPAIGN_ID,
          systemId: "fallout_2d20",
          actorType: "master",
          actorId: null,
          actorName: "Mestre",
          action: "roll",
          description: "Teste de Sobrevivência",
          payload: { successes: 2 },
          createdById: USER_ID,
          createdAt: new Date("2026-12-01T00:00:00Z"),
        },
      ]);

      const getRes = await listCampaignLogs(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/campaigns/${CAMPAIGN_ID}/logs?action=roll&limit=10`,
        ),
        { params: Promise.resolve({ id: "fallout_2d20", cid: CAMPAIGN_ID }) },
      );
      expect(getRes.status).toBe(200);
      expect(mockSessionLogRepo.listByCampaign).toHaveBeenCalledWith(CAMPAIGN_ID, {
        systemId: "fallout_2d20",
        action: "roll",
        limit: 10,
        before: undefined,
      });

      mockDbSelect.mockReturnValueOnce(
        mockSelectChain([{ id: CAMPAIGN_ID, masterId: USER_ID }]),
      );
      mockSessionLogRepo.append.mockResolvedValueOnce({
        _id: "66666666-6666-4666-8666-666666666666",
        campaignId: CAMPAIGN_ID,
        systemId: "fallout_2d20",
        actorType: "master",
        actorId: null,
        actorName: "Jogador Teste",
        action: "ap-spend",
        description: "Gastou 2 AP",
        payload: { amount: 2 },
        createdById: USER_ID,
        createdAt: new Date("2026-12-01T00:00:00Z"),
      });

      const postRes = await createCampaignLog(
        new NextRequest(
          `http://localhost/api/plugins/fallout_2d20/campaigns/${CAMPAIGN_ID}/logs`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "ap-spend",
              description: "Gastou 2 AP",
              payload: { amount: 2 },
            }),
          },
        ),
        { params: Promise.resolve({ id: "fallout_2d20", cid: CAMPAIGN_ID }) },
      );
      expect(postRes.status).toBe(201);
      const postJson = await postRes.json();
      expect(postJson.data.action).toBe("ap-spend");
    });
  });
});
