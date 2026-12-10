// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { GET as listBackups, POST as createBackup } from "../route";
import { GET as downloadBackup, DELETE as deleteBackup } from "../[filename]/route";
import { resetStorageProviderForTests } from "@/lib/storage";

const { mockDb, mockRequireAuth, mockGetCampaignAsMaster } = vi.hoisted(() => ({
  mockDb: {
    select: vi.fn(),
  },
  mockRequireAuth: vi.fn(),
  mockGetCampaignAsMaster: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: mockDb,
}));

vi.mock("@/lib/auth/session", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/lib/auth/campaign-access", () => ({
  getCampaignAsMaster: (...args: unknown[]) => mockGetCampaignAsMaster(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe("/api/campaigns/[id]/backups", () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await mkdtemp(path.join(os.tmpdir(), "libmork-backups-route-"));
    process.env.UPLOAD_DIR = tempDir;
    delete process.env.STORAGE_DRIVER;
    resetStorageProviderForTests();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    resetStorageProviderForTests();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("retorna 403 quando usuário não é o mestre da campanha", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: "player-1" } });
    mockGetCampaignAsMaster.mockResolvedValue(null);

    const res = await listBackups(new NextRequest("http://localhost/api/campaigns/camp-1/backups"), {
      params: Promise.resolve({ id: "camp-1" }),
    });
    expect(res.status).toBe(403);
  });

  it("cria, lista, faz download e exclui snapshot JSON da campanha", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: "master-1" } });
    mockGetCampaignAsMaster.mockResolvedValue({ id: "camp-1", masterId: "master-1" });

    // Query 1: campaign
    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            { id: "camp-1", name: "Crônicas S3", masterId: "master-1" },
          ]),
        }),
      }),
    });

    // Queries 2..7: worlds, assets, audioTracks, docs, charLinks, npcLinks (6 chamadas em Promise.all)
    for (let i = 0; i < 6; i += 1) {
      mockDb.select.mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      });
    }

    // 1. POST cria backup
    const postRes = await createBackup(
      new NextRequest("http://localhost/api/campaigns/camp-1/backups", { method: "POST" }),
      { params: Promise.resolve({ id: "camp-1" }) },
    );
    expect(postRes.status).toBe(201);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.driver).toBe("local");
    const filename: string = postData.data.filename;
    expect(filename).toMatch(/^backup-.*\.json$/);

    // 2. GET lista backups
    const listRes = await listBackups(
      new NextRequest("http://localhost/api/campaigns/camp-1/backups"),
      { params: Promise.resolve({ id: "camp-1" }) },
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.data).toHaveLength(1);
    expect(listData.data[0].filename).toBe(filename);

    // 3. GET download JSON
    const dlRes = await downloadBackup(
      new NextRequest(`http://localhost/api/campaigns/camp-1/backups/${filename}`),
      { params: Promise.resolve({ id: "camp-1", filename }) },
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-disposition")).toContain(`attachment; filename="${filename}"`);
    const snapshot = JSON.parse(await dlRes.text());
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.type).toBe("campaign");
    expect(snapshot.campaignName).toBe("Crônicas S3");

    // 4. DELETE remove backup
    const delRes = await deleteBackup(
      new NextRequest(`http://localhost/api/campaigns/camp-1/backups/${filename}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "camp-1", filename }) },
    );
    expect(delRes.status).toBe(200);

    // Lista volta vazia
    const listAfter = await listBackups(
      new NextRequest("http://localhost/api/campaigns/camp-1/backups"),
      { params: Promise.resolve({ id: "camp-1" }) },
    );
    expect((await listAfter.json()).data).toHaveLength(0);
  });
});
