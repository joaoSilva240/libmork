import { describe, expect, it } from "vitest";
import { validatePluginManifest } from "@libmork/sdk";
import { missingManifest } from "../manifest";
import { missingZeroPlugin } from "../plugin";
import { missingCharacterSchema } from "../character";
import { resolveTest, canDeclareEpiphany } from "../rules";
import { mapLegacyCampaignState, mapLegacyHabitant, mapLegacyLedgerEntry, migrateMissingRows, type MissingMongoCollection, type MissingMongoDocument } from "../migration";

describe("MISSING — Edição ZERO plugin package", () => {
  it("declares valid SDK metadata, character slots, shield panels and no d20 combat adapter", () => {
    expect(validatePluginManifest(missingManifest).ok).toBe(true);
    expect(missingZeroPlugin.manifest.id).toBe("missing_zero");
    expect(missingZeroPlugin.character.creator).toBeDefined();
    expect(missingZeroPlugin.character.sheet).toBeDefined();
    expect(missingZeroPlugin.shield?.panels?.map((panel) => panel.id)).toEqual(["voice", "investigation", "session-ledger"]);
    expect(missingZeroPlugin.rules.d20Combat).toBeUndefined();
  });

  it("validates a three-slot habitant and keeps common/probable/improbable 2d6 outcomes", () => {
    const data = { name: "Ana", status: "active" as const, lines: [{ id: "l1", index: 1, text: "A casa", isErased: false }], equipments: [1, 2, 3].map((slot) => ({ id: `e${slot}`, slot: slot as 1 | 2 | 3, name: "", status: "active" as const })) as [{ id: string; slot: 1; name: string; status: "active" }, { id: string; slot: 2; name: string; status: "active" }, { id: string; slot: 3; name: string; status: "active" }] };
    expect(missingCharacterSchema.safeParse(data).success).toBe(true);
    expect(resolveTest({ type: "common", dice: [3] }).outcome).toBe("loss");
    expect(resolveTest({ type: "probable", dice: [2, 5] }).selectedDie).toBe(5);
    expect(resolveTest({ type: "improbable", dice: [2, 5] }).selectedDie).toBe(2);
    expect(canDeclareEpiphany([{ type: "cause" }, { type: "origin" }, { type: "perspective" }] as never, 1).canDeclare).toBe(true);
  });
});

describe("MISSING PostgreSQL migration", () => {
  const when = new Date("2026-01-02T03:04:05.000Z");

  it("maps the legacy identifiers and fields to the MongoDB host collections", () => {
    expect(mapLegacyHabitant({ id: "h1", owner_id: "u1", campaign_id: "c1", name: "Ana", status: "active", lines: [{ text: "A" }], equipments: [], created_at: when, updated_at: when })).toMatchObject({ _id: "h1", systemId: "missing_zero", ownerId: "u1", campaignId: "c1", data: { name: "Ana", lines: [{ text: "A" }] } });
    expect(mapLegacyCampaignState({ id: "s1", campaign_id: "c1", active_scene: { title: "Casa" }, clues_bank: [], investigation_web: { connections: [] }, epiphany_history: [], created_at: when, updated_at: when })).toMatchObject({ _id: "s1", systemId: "missing_zero", state: { activeScene: { title: "Casa" } } });
    expect(mapLegacyLedgerEntry({ id: "l1", campaign_id: "c1", habitant_id: "h1", actor_role: "voice", actor_id: "u1", event_type: "TEST_ROLLED", payload: { total: 4 }, created_at: when })).toMatchObject({ _id: "l1", systemId: "missing_zero", actorType: "master", action: "test_rolled", payload: { eventType: "TEST_ROLLED", habitantId: "h1", total: 4 } });
  });

  it("is repeatable and preserves documents already edited in MongoDB", async () => {
    const collections = [new MemoryCollection(), new MemoryCollection(), new MemoryCollection()];
    const input = {
      habitants: [{ id: "h1", owner_id: "u1", campaign_id: "c1", name: "Ana", status: "active", lines: [], equipments: [], created_at: when, updated_at: when }],
      campaignStates: [{ id: "s1", campaign_id: "c1", active_scene: {}, clues_bank: [], investigation_web: {}, epiphany_history: [], created_at: when, updated_at: when }],
      ledger: [{ id: "l1", campaign_id: "c1", habitant_id: null, actor_role: "writer", actor_id: "u1", event_type: "LINE_ERASED", payload: {}, created_at: when }],
      characterSheets: collections[0], campaignSystemStates: collections[1], sessionLogs: collections[2],
    };
    expect(await migrateMissingRows(input)).toEqual({ habitants: 1, campaignStates: 1, ledger: 1 });
    collections[0].documents.get("h1")!.data = { name: "Edited in Mongo" };
    expect(await migrateMissingRows(input)).toEqual({ habitants: 0, campaignStates: 0, ledger: 0 });
    expect(collections[0].documents.get("h1")!.data).toEqual({ name: "Edited in Mongo" });
  });
});

class MemoryCollection implements MissingMongoCollection {
  documents = new Map<string, MissingMongoDocument>();
  async updateOne(filter: Record<string, unknown>, update: { $setOnInsert: MissingMongoDocument }) {
    if ([...this.documents.values()].some((doc) => Object.entries(filter).every(([key, value]) => doc[key] === value))) return { upsertedCount: 0 };
    this.documents.set(update.$setOnInsert._id, structuredClone(update.$setOnInsert));
    return { upsertedCount: 1 };
  }
}
