import type { Collection, Document } from "mongodb";
type StringIdDocument = Document & { _id: string };

export interface LegacyFalloutCharacterRow {
  id: string; campaignId: string | null; ownerId: string; name: string; origin: string; level: number; xp: number; caps: number;
  hpCurrent: number; hpMax: number; radiation: number; luckPointsCurrent: number; defense: number; initiative: number; meleeDamageBonus: number;
  carryWeightMax: number; carryWeightCurrent: number; encumbranceLevel: number; attributes: Record<string, unknown>; skills: Record<string, unknown>;
  tagSkills: unknown[]; bodyParts: Record<string, unknown>; items: unknown[]; perks: unknown[]; conditions?: unknown[]; createdAt: Date; updatedAt: Date;
}
export interface LegacyFalloutCampaignRow { campaignId: string; partyAP: number; maxPartyAP: number; overseerAP: number; scarcityLevel: string; createdAt: Date; updatedAt: Date }

export function toFalloutCharacterSheet(row: LegacyFalloutCharacterRow) {
  return {
    _id: row.id, systemId: "fallout_2d20", schemaVersion: 1, ownerId: row.ownerId, campaignId: row.campaignId,
    summary: { name: row.name, subtitle: `${row.origin} · nível ${row.level}`, level: row.level, resources: [
      { key: "hp", label: "PV", current: row.hpCurrent, max: Math.max(0, row.hpMax - row.radiation), color: "green" },
      { key: "radiation", label: "RAD", current: row.radiation, max: row.hpMax },
      { key: "luck", label: "Sorte", current: row.luckPointsCurrent, max: Number(row.attributes.luc ?? 0) },
    ], conditions: [...(row.conditions ?? []).map(String)], status: row.hpCurrent > 0 ? "active" : "unconscious" },
    data: { id: row.id, ownerId: row.ownerId, campaignId: row.campaignId, name: row.name, origin: row.origin, level: row.level, xp: row.xp, caps: row.caps,
      hpCurrent: row.hpCurrent, hpMax: row.hpMax, radiation: row.radiation, luckPointsCurrent: row.luckPointsCurrent, defense: row.defense, initiative: row.initiative,
      meleeDamageBonus: row.meleeDamageBonus, carryWeightMax: row.carryWeightMax, carryWeightCurrent: row.carryWeightCurrent, encumbranceLevel: row.encumbranceLevel,
      attributes: row.attributes, skills: row.skills, tagSkills: row.tagSkills, bodyParts: row.bodyParts, items: row.items, perks: row.perks, conditions: row.conditions ?? [],
      legacyCreatedAt: row.createdAt.toISOString(), legacyUpdatedAt: row.updatedAt.toISOString() }, createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export function toFalloutCampaignState(row: LegacyFalloutCampaignRow) {
  return { _id: `fallout_2d20:${row.campaignId}`, systemId: "fallout_2d20", campaignId: row.campaignId, schemaVersion: 1,
    state: { partyAP: row.partyAP, maxPartyAP: row.maxPartyAP, overseerAP: row.overseerAP, scarcityLevel: row.scarcityLevel }, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

/** Copy legacy PostgreSQL rows without deleting them. Stable Mongo `_id`s make reruns safe. */
export async function migrateFalloutRows(
  characterRows: LegacyFalloutCharacterRow[], campaignRows: LegacyFalloutCampaignRow[],
  sheets: Collection<StringIdDocument>, states: Collection<StringIdDocument>,
) {
  let charactersInserted = 0; let campaignsInserted = 0;
  for (const row of characterRows) {
    const document = toFalloutCharacterSheet(row);
    const result = await sheets.updateOne({ _id: document._id }, { $setOnInsert: document }, { upsert: true });
    if (result.upsertedCount) charactersInserted += 1;
  }
  for (const row of campaignRows) {
    const document = toFalloutCampaignState(row);
    const result = await states.updateOne({ _id: document._id }, { $setOnInsert: document }, { upsert: true });
    if (result.upsertedCount) campaignsInserted += 1;
  }
  return { charactersScanned: characterRows.length, campaignsScanned: campaignRows.length, charactersInserted, campaignsInserted };
}
