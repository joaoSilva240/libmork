// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { POST } from "../route";
import { getStorageProvider, resetStorageProviderForTests } from "@/lib/storage";

const { mockDb, mockRequireAuth } = vi.hoisted(() => ({
  mockDb: {
    select: vi.fn(),
    update: vi.fn(),
  },
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: mockDb,
}));

vi.mock("@/lib/auth/session", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe("POST /api/community/profile/image", () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await mkdtemp(path.join(os.tmpdir(), "libmork-profile-img-test-"));
    process.env.UPLOAD_DIR = tempDir;
    delete process.env.STORAGE_DRIVER;
    resetStorageProviderForTests();
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    resetStorageProviderForTests();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("retorna 401 quando não autenticado", async () => {
    mockRequireAuth.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/community/profile/image", { method: "POST" });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("faz upload do avatar, atualiza perfil e remove avatar antigo do storage", async () => {
    mockRequireAuth.mockResolvedValue({ user: { id: "user-42" } });

    const provider = getStorageProvider();
    await provider.putObject({
      key: "profiles/user-42/old-avatar.webp",
      body: Buffer.from("old-bytes"),
      contentType: "image/webp",
    });

    mockDb.select.mockReturnValueOnce({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: "user-42",
              masterAvatar: "/api/uploads/profiles/user-42/old-avatar.webp",
              masterBannerUrl: null,
            },
          ]),
        }),
      }),
    });

    mockDb.update.mockReturnValueOnce({
      set: vi.fn().mockImplementation((values: { masterAvatar?: string }) => ({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([
            {
              id: "user-42",
              displayName: "Mestre",
              masterName: "Mestre Arcano",
              masterAvatar: values.masterAvatar,
              masterBio: null,
              masterBannerUrl: null,
            },
          ]),
        }),
      })),
    });

    const formData = new FormData();
    formData.append(
      "image",
      new File([new Uint8Array([137, 80, 78, 71])], "avatar.png", { type: "image/png" }),
    );
    formData.append("target", "avatar");

    const req = new NextRequest("http://localhost/api/community/profile/image", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.target).toBe("avatar");
    expect(data.url).toMatch(/^\/api\/uploads\/profiles\/user-42\/[a-f0-9]+\.png$/);

    // Arquivo novo existe e antigo foi removido
    const newKey = data.url.replace("/api/uploads/", "");
    expect(await provider.headObject(newKey)).not.toBeNull();
    expect(await provider.headObject("profiles/user-42/old-avatar.webp")).toBeNull();
  });
});
