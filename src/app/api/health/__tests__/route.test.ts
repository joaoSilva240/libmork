import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "../route";
import { db } from "@/lib/db";
import { isMongoConfigured, pingMongo } from "@/lib/db/mongo";
import { logger } from "@/lib/logger";

vi.mock("@/lib/db", () => ({
  db: {
    execute: vi.fn(),
  },
}));

vi.mock("@/lib/db/mongo", () => ({
  isMongoConfigured: vi.fn(),
  pingMongo: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna HTTP 200 e mongodb { ok: true, configured: false } quando MONGODB_URI não está definido", async () => {
    vi.mocked(db.execute).mockResolvedValueOnce([] as never);
    vi.mocked(isMongoConfigured).mockReturnValueOnce(false);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(json.checks.database.ok).toBe(true);
    expect(json.checks.mongodb).toEqual({ ok: true, configured: false });
    expect(pingMongo).not.toHaveBeenCalled();
  });

  it("retorna HTTP 200 e mongodb { ok: true, configured: true, latencyMs } quando MongoDB responde ao ping", async () => {
    vi.mocked(db.execute).mockResolvedValueOnce([] as never);
    vi.mocked(isMongoConfigured).mockReturnValueOnce(true);
    vi.mocked(pingMongo).mockResolvedValueOnce({ ok: true, latencyMs: 7 });

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(json.checks.database.ok).toBe(true);
    expect(json.checks.mongodb).toEqual({
      ok: true,
      configured: true,
      latencyMs: 7,
    });
    expect(pingMongo).toHaveBeenCalledTimes(1);
  });

  it("retorna HTTP 503 (degraded) quando MONGODB_URI está definido e pingMongo retorna ok: false", async () => {
    vi.mocked(db.execute).mockResolvedValueOnce([] as never);
    vi.mocked(isMongoConfigured).mockReturnValueOnce(true);
    vi.mocked(pingMongo).mockResolvedValueOnce({
      ok: false,
      latencyMs: 120,
      error: "Server selection timed out",
    });

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.status).toBe("degraded");
    expect(json.checks.database.ok).toBe(true);
    expect(json.checks.mongodb).toEqual({
      ok: false,
      configured: true,
      latencyMs: 120,
      error: "Server selection timed out",
    });
    expect(logger.error).toHaveBeenCalled();
  });

  it("retorna HTTP 503 (degraded) quando pingMongo lança exceção inesperada", async () => {
    vi.mocked(db.execute).mockResolvedValueOnce([] as never);
    vi.mocked(isMongoConfigured).mockReturnValueOnce(true);
    vi.mocked(pingMongo).mockRejectedValueOnce(new Error("Unexpected driver failure"));

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.status).toBe("degraded");
    expect(json.checks.mongodb).toEqual({
      ok: false,
      configured: true,
      latencyMs: expect.any(Number),
      error: "Unexpected driver failure",
    });
    expect(logger.error).toHaveBeenCalled();
  });

  it("retorna HTTP 503 quando PostgreSQL falha mesmo com MongoDB não configurado", async () => {
    vi.mocked(db.execute).mockRejectedValueOnce(new Error("PG connection refused"));
    vi.mocked(isMongoConfigured).mockReturnValueOnce(false);

    const res = await GET();
    const json = await res.json();

    expect(res.status).toBe(503);
    expect(json.status).toBe("degraded");
    expect(json.checks.database).toEqual({
      ok: false,
      error: "PG connection refused",
    });
    expect(json.checks.mongodb).toEqual({
      ok: true,
      configured: false,
    });
  });
});
