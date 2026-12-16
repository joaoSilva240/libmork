import { describe, expect, it, vi } from "vitest";
import { CompendiumService } from "../service";

describe("CompendiumService", () => {
  it("requires MongoDB configuration", async () => {
    const previous = process.env.MONGODB_URI; delete process.env.MONGODB_URI;
    await expect(new CompendiumService().listCompendiumSystems()).rejects.toMatchObject({ status: 503 });
    if (previous) process.env.MONGODB_URI = previous;
  });
  it("uses installed active plugins and cached compendium declarations", async () => {
    process.env.MONGODB_URI = "mongodb://test";
    const manifests = { list: vi.fn().mockResolvedValue([{ pluginId: "plugin-x", version: "1", name: "Plugin X", compendiums: [{ collectionType: "gear", label: "Gear", jsonSchema: { type: "object" } }] }]) };
    const service = new CompendiumService({} as never, manifests as never, async () => [{ id: "plugin-x", version: "1", enabled: true }]);
    const systems = await service.listCompendiumSystems();
    expect(systems.find((s) => s.systemId === "plugin-x")?.compendiums[0].collectionType).toBe("gear");
    delete process.env.MONGODB_URI;
  });
});
