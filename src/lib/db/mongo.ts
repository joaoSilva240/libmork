// =============================================================================
// Libmork — Conexão com MongoDB (Driver oficial + Cache singleton em globalThis)
// =============================================================================

import { MongoClient, type Db } from "mongodb";

const globalForMongo = globalThis as unknown as {
  _libmorkMongoClient?: MongoClient;
  _libmorkMongoClientPromise?: Promise<MongoClient>;
};

let _client: MongoClient | null = globalForMongo._libmorkMongoClient ?? null;
let _clientPromise: Promise<MongoClient> | null = globalForMongo._libmorkMongoClientPromise ?? null;

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

export function getMongoDbName(): string {
  return process.env.MONGODB_DB_NAME?.trim() || "libmork";
}

export async function getMongoClient(): Promise<MongoClient> {
  if (_client) return _client;
  if (_clientPromise) return _clientPromise;

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      "MONGODB_URI não definida. Configure a variável MONGODB_URI no ambiente ou .env.local",
    );
  }

  const client = new MongoClient(uri, {
    maxPoolSize: 10,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });

  const connectPromise = client
    .connect()
    .then((connectedClient) => {
      if (_clientPromise === connectPromise) {
        _client = connectedClient;
        if (process.env.NODE_ENV !== "production") {
          globalForMongo._libmorkMongoClient = connectedClient;
        }
      }
      return connectedClient;
    })
    .catch((error: unknown) => {
      if (_clientPromise === connectPromise) {
        _client = null;
        _clientPromise = null;
        globalForMongo._libmorkMongoClient = undefined;
        globalForMongo._libmorkMongoClientPromise = undefined;
      }
      throw error;
    });

  _clientPromise = connectPromise;
  if (process.env.NODE_ENV !== "production") {
    globalForMongo._libmorkMongoClientPromise = connectPromise;
  }

  return connectPromise;
}

export async function getMongoDb(dbName?: string): Promise<Db> {
  const client = await getMongoClient();
  return client.db(dbName ?? getMongoDbName());
}

export async function pingMongo(): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    const db = await getMongoDb();
    await db.command({ ping: 1 });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: error instanceof Error ? error.message : "Unknown",
    };
  }
}

export async function closeMongo(): Promise<void> {
  const clientToClose = _client ?? globalForMongo._libmorkMongoClient ?? null;
  const promiseToWait = _clientPromise ?? globalForMongo._libmorkMongoClientPromise ?? null;

  _client = null;
  _clientPromise = null;
  globalForMongo._libmorkMongoClient = undefined;
  globalForMongo._libmorkMongoClientPromise = undefined;

  if (clientToClose) {
    await clientToClose.close();
    return;
  }

  if (promiseToWait) {
    try {
      const connected = await promiseToWait;
      await connected.close();
    } catch {
      // Ignora falha de conexão pendente durante encerramento
    }
  }
}
