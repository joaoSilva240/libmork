import { describe, expect, it } from "vitest";
import { migrateFalloutRows, toFalloutCampaignState, toFalloutCharacterSheet } from "../fallout-plugin";

const date = new Date("2026-01-01T00:00:00.000Z");
const row = { id: "source-id", campaignId: "campaign-id", ownerId: "owner-id", name: "Vault 111", origin: "vault_dweller", level: 2, xp: 20, caps: 5, hpCurrent: 12, hpMax: 20, radiation: 3, luckPointsCurrent: 4, defense: 2, initiative: 12, meleeDamageBonus: 1, carryWeightMax: 220, carryWeightCurrent: 12, encumbranceLevel: 0, attributes: { luc: 7 }, skills: { athletics: { rank: 1, isTag: true } }, tagSkills: ["athletics"], bodyParts: {}, items: [], perks: [], conditions: ["radiation"], createdAt: date, updatedAt: date };

describe("Fallout PostgreSQL to plugin document migration", () => {
  it("preserves identity and full character data in the generic character collection", () => {
    const converted = toFalloutCharacterSheet(row);
    expect(converted).toMatchObject({ _id: row.id, systemId: "fallout_2d20", ownerId: row.ownerId, campaignId: row.campaignId });
    expect(converted.data).toMatchObject({ attributes: row.attributes, skills: row.skills, bodyParts: {}, items: [], perks: [] });
    expect(converted.summary.resources[0]).toMatchObject({ key: "hp", current: 12, max: 17 });
  });

  it("uses a stable campaign/system state key for idempotent upserts", () => {
    const converted = toFalloutCampaignState({ campaignId: "campaign-id", partyAP: 2, maxPartyAP: 6, overseerAP: 1, scarcityLevel: "standard", createdAt: date, updatedAt: date });
    expect(converted).toMatchObject({ _id: "fallout_2d20:campaign-id", campaignId: "campaign-id", systemId: "fallout_2d20", state: { partyAP: 2, maxPartyAP: 6, overseerAP: 1 } });
  });

  it("uses insert-only upserts for both collections so repeat runs cannot overwrite or duplicate", async () => {
    const writes: Array<{ collection: string; filter: unknown; update: unknown; options: unknown }> = [];
    const sheets = { updateOne: async (filter: unknown, update: unknown, options: unknown) => { writes.push({ collection: "sheets", filter, update, options }); return { upsertedCount: 1 }; } };
    const states = { updateOne: async (filter: unknown, update: unknown, options: unknown) => { writes.push({ collection: "states", filter, update, options }); return { upsertedCount: 1 }; } };
    const result = await migrateFalloutRows([row], [{ campaignId: "campaign-id", partyAP: 2, maxPartyAP: 6, overseerAP: 1, scarcityLevel: "standard", createdAt: date, updatedAt: date }], sheets as never, states as never);
    expect(result).toMatchObject({ charactersScanned: 1, campaignsScanned: 1, charactersInserted: 1, campaignsInserted: 1 });
    expect(writes).toHaveLength(2);
    expect(writes[0]?.update).toHaveProperty("$setOnInsert");
    expect(writes[1]?.filter).toEqual({ _id: "fallout_2d20:campaign-id" });
  });
});
