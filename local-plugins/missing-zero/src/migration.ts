export interface LegacyHabitantRow {
  id: string; campaign_id: string | null; owner_id: string; name: string; status: string;
  lines: unknown; equipments: unknown; created_at: Date | string; updated_at: Date | string;
}
export interface LegacyCampaignStateRow {
  id: string; campaign_id: string; active_scene: unknown; clues_bank: unknown;
  investigation_web: unknown; epiphany_history: unknown; created_at: Date | string; updated_at: Date | string;
}
export interface LegacyLedgerRow {
  id: string; campaign_id: string; habitant_id: string | null; actor_role: string; actor_id: string;
  event_type: string; payload: Record<string, unknown>; created_at: Date | string;
}

export type MissingMongoDocument = Record<string, unknown> & { _id: string };
export interface MissingMongoCollection {
  updateOne(filter: Record<string, unknown>, update: { $setOnInsert: MissingMongoDocument }, options: { upsert: true }): Promise<{ upsertedCount: number }>;
}

function asDate(value: Date | string): Date { return value instanceof Date ? value : new Date(value); }

export function mapLegacyHabitant(row: LegacyHabitantRow): MissingMongoDocument {
  const data = { name: row.name, status: row.status === "missing" ? "missing" : "active", lines: row.lines ?? [], equipments: row.equipments ?? [] };
  return { _id: row.id, systemId: "missing_zero", schemaVersion: 1, ownerId: row.owner_id, campaignId: row.campaign_id, summary: { name: row.name, subtitle: "Habitante · MISSING — Edição ZERO", resources: [], conditions: [], status: data.status === "missing" ? "unknown" : "alive", tags: ["missing_zero"] }, data, createdAt: asDate(row.created_at), updatedAt: asDate(row.updated_at) };
}

export function mapLegacyCampaignState(row: LegacyCampaignStateRow): MissingMongoDocument {
  return { _id: row.id, campaignId: row.campaign_id, systemId: "missing_zero", schemaVersion: 1, state: { activeScene: row.active_scene, cluesBank: row.clues_bank, investigationWeb: row.investigation_web, epiphanyHistory: row.epiphany_history }, createdAt: asDate(row.created_at), updatedAt: asDate(row.updated_at) };
}

export function mapLegacyLedgerEntry(row: LegacyLedgerRow): MissingMongoDocument {
  const actorType = row.actor_role === "voice" ? "master" : row.actor_role === "writer" ? "player" : "system";
  return { _id: row.id, campaignId: row.campaign_id, systemId: "missing_zero", actorType, actorId: row.actor_id, actorName: null, action: row.event_type.toLowerCase(), description: typeof row.payload?.details === "string" ? row.payload.details : null, payload: { ...row.payload, eventType: row.event_type, habitantId: row.habitant_id, actorRole: row.actor_role }, createdById: row.actor_id, createdAt: asDate(row.created_at) };
}

async function insertIfAbsent(collection: MissingMongoCollection, docs: MissingMongoDocument[], naturalKey?: (doc: MissingMongoDocument) => Record<string, unknown>): Promise<number> {
  let inserted = 0;
  for (const document of docs) {
    const result = await collection.updateOne(naturalKey?.(document) ?? { _id: document._id }, { $setOnInsert: document }, { upsert: true });
    inserted += result.upsertedCount;
  }
  return inserted;
}

export async function migrateMissingRows(input: {
  habitants: LegacyHabitantRow[];
  campaignStates: LegacyCampaignStateRow[];
  ledger: LegacyLedgerRow[];
  characterSheets: MissingMongoCollection;
  campaignSystemStates: MissingMongoCollection;
  sessionLogs: MissingMongoCollection;
}) {
  const [habitants, campaignStates, ledger] = await Promise.all([
    insertIfAbsent(input.characterSheets, input.habitants.map(mapLegacyHabitant)),
    insertIfAbsent(input.campaignSystemStates, input.campaignStates.map(mapLegacyCampaignState), (doc) => ({ campaignId: doc.campaignId, systemId: doc.systemId })),
    insertIfAbsent(input.sessionLogs, input.ledger.map(mapLegacyLedgerEntry)),
  ]);
  return { habitants, campaignStates, ledger };
}
