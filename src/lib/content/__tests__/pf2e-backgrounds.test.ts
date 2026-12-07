import { describe, it, expect } from "vitest";
import { PF2E_BACKGROUNDS } from "../pf2e-backgrounds";
import { ATTRIBUTES } from "@/lib/utils/constants";

describe("Pathfinder 2e Backgrounds Catalog", () => {
  it("should contain the backgrounds documented in the architecture spec", () => {
    const keys = PF2E_BACKGROUNDS.map((background) => background.key);

    expect(keys).toEqual(expect.arrayContaining(["gladiator", "nomad", "scholar"]));
    expect(PF2E_BACKGROUNDS.map((background) => background.name)).toEqual(
      expect.arrayContaining(["Gladiador", "Nômade", "Erudito"]),
    );
  });

  it("should grant 2 attribute boosts and 1 trained skill for every background", () => {
    for (const background of PF2E_BACKGROUNDS) {
      expect(background.key).toBeTruthy();
      expect(background.name).toBeTruthy();
      expect(background.description).toBeTruthy();

      expect(background.attributeBoosts).toHaveLength(2);
      expect(new Set(background.attributeBoosts).size).toBe(2);
      for (const boost of background.attributeBoosts) {
        expect(ATTRIBUTES).toContain(boost);
      }

      expect(background.trainedSkill).toBeTruthy();
    }
  });

  it("should not repeat background keys", () => {
    const keys = PF2E_BACKGROUNDS.map((background) => background.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
