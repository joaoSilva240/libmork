// =============================================================================
// Libmork — Helpers Compartilhados dos Repositórios MongoDB
// =============================================================================

import type { Collection, Db, Document } from "mongodb";
import { getMongoDb } from "@/lib/db/mongo";
import type { MongoCollectionName } from "./types";

export async function resolveMongoDb(injectedDb?: Db): Promise<Db> {
  return injectedDb ?? (await getMongoDb());
}

export async function resolveCollection<T extends Document>(
  injectedDb: Db | undefined,
  collectionName: MongoCollectionName,
): Promise<Collection<T>> {
  const db = await resolveMongoDb(injectedDb);
  return db.collection<T>(collectionName);
}
