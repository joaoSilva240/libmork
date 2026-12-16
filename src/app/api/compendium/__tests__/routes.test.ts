import { describe, expect, it } from "vitest";
import { GET } from "../systems/route";
describe("compendium systems route", () => { it("returns service unavailable without MongoDB", async () => { const previous = process.env.MONGODB_URI; delete process.env.MONGODB_URI; const response = await GET(); expect(response.status).toBe(503); if (previous) process.env.MONGODB_URI = previous; }); });
