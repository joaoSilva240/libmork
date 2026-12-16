import { describe, expect, it } from "vitest";
import { vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: { select: () => ({ from: () => ({ where: async () => [], then: (resolve: (rows: unknown[]) => unknown) => resolve([]) }) }) } }));
import { migrateLibraryToCompendium } from "../migrate-library-to-mongodb-compendium";
describe("library compendium migration", () => { it("supports dry run without MongoDB", async () => { const previous = process.env.MONGODB_URI; delete process.env.MONGODB_URI; const result = await migrateLibraryToCompendium({ dryRun: true }); expect(result).toHaveProperty("skills"); if (previous) process.env.MONGODB_URI = previous; }); });
