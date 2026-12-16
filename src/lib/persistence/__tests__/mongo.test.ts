import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockConnect, mockClose, mockDbCommand, mockDbFn, constructorCalls } = vi.hoisted(() => {
  const mockConnect = vi.fn();
  const mockClose = vi.fn().mockResolvedValue(undefined);
  const mockDbCommand = vi.fn().mockResolvedValue({ ok: 1 });
  const mockDbFn = vi.fn(() => ({ command: mockDbCommand }));
  const constructorCalls: Array<{ uri: string; options: unknown }> = [];

  return { mockConnect, mockClose, mockDbCommand, mockDbFn, constructorCalls };
});

vi.mock("mongodb", () => {
  class MockMongoClient {
    constructor(uri: string, options?: unknown) {
      constructorCalls.push({ uri, options });
    }
    connect = mockConnect;
    close = mockClose;
    db = mockDbFn;
  }

  return {
    MongoClient: MockMongoClient,
  };
});

import {
  closeMongo,
  getMongoClient,
  getMongoDb,
  getMongoDbName,
  isMongoConfigured,
  pingMongo,
} from "@/lib/db/mongo";

describe("lib/db/mongo — singleton e helpers", () => {
  const originalUri = process.env.MONGODB_URI;
  const originalDbName = process.env.MONGODB_DB_NAME;

  beforeEach(async () => {
    await closeMongo();
    vi.clearAllMocks();
    constructorCalls.length = 0;
    delete process.env.MONGODB_URI;
    delete process.env.MONGODB_DB_NAME;
    mockConnect.mockImplementation(function (this: unknown) {
      return Promise.resolve({
        close: mockClose,
        db: mockDbFn,
      });
    });
  });

  afterEach(async () => {
    await closeMongo();
    if (originalUri !== undefined) {
      process.env.MONGODB_URI = originalUri;
    } else {
      delete process.env.MONGODB_URI;
    }
    if (originalDbName !== undefined) {
      process.env.MONGODB_DB_NAME = originalDbName;
    } else {
      delete process.env.MONGODB_DB_NAME;
    }
  });

  it("isMongoConfigured retorna false quando MONGODB_URI está ausente ou vazio", () => {
    expect(isMongoConfigured()).toBe(false);
    process.env.MONGODB_URI = "   ";
    expect(isMongoConfigured()).toBe(false);
    process.env.MONGODB_URI = "mongodb://localhost:27017/libmork";
    expect(isMongoConfigured()).toBe(true);
  });

  it("getMongoDbName retorna 'libmork' como padrão ou respeita MONGODB_DB_NAME", () => {
    expect(getMongoDbName()).toBe("libmork");
    process.env.MONGODB_DB_NAME = "custom_db";
    expect(getMongoDbName()).toBe("custom_db");
  });

  it("getMongoClient lança erro claro quando MONGODB_URI não está definido", async () => {
    await expect(getMongoClient()).rejects.toThrow("MONGODB_URI não definida");
  });

  it("getMongoClient reutiliza singleton e compartilha promessa concorrente", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/libmork";

    const [c1, c2] = await Promise.all([getMongoClient(), getMongoClient()]);
    const c3 = await getMongoClient();

    expect(c1).toBe(c2);
    expect(c2).toBe(c3);
    expect(constructorCalls).toHaveLength(1);
    expect(constructorCalls[0]?.uri).toBe("mongodb://localhost:27017/libmork");
    expect(mockConnect).toHaveBeenCalledTimes(1);
  });

  it("getMongoClient limpa cache quando connect falha permitindo nova tentativa", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/libmork";
    mockConnect.mockRejectedValueOnce(new Error("connection refused"));

    await expect(getMongoClient()).rejects.toThrow("connection refused");

    await getMongoClient();
    expect(constructorCalls).toHaveLength(2);
    expect(mockConnect).toHaveBeenCalledTimes(2);
  });

  it("getMongoDb seleciona o banco padrão ou customizado", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/libmork";
    await getMongoDb();
    expect(mockDbFn).toHaveBeenCalledWith("libmork");

    await getMongoDb("tenant_db");
    expect(mockDbFn).toHaveBeenCalledWith("tenant_db");
  });

  it("pingMongo retorna ok: true em sucesso e ok: false quando command({ ping: 1 }) falha", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/libmork";

    const okRes = await pingMongo();
    expect(okRes.ok).toBe(true);
    expect(typeof okRes.latencyMs).toBe("number");
    expect(mockDbCommand).toHaveBeenCalledWith({ ping: 1 });

    mockDbCommand.mockRejectedValueOnce(new Error("topology closed"));
    const failRes = await pingMongo();
    expect(failRes.ok).toBe(false);
    expect(failRes.error).toBe("topology closed");
  });

  it("closeMongo fecha o cliente conectado e limpa cache", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/libmork";
    await getMongoClient();
    await closeMongo();

    expect(mockClose).toHaveBeenCalledTimes(1);

    await getMongoClient();
    expect(constructorCalls).toHaveLength(2);
  });
});
