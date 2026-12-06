import { describe, it, expect } from "vitest";
import {
  createCharacterSchema,
  updateCharacterSchema,
  attributesSchema,
} from "../character";

const LIBMORK_ATTRIBUTES = {
  forca: 10,
  destreza: 10,
  vigor: 10,
  inteligencia: 10,
  empatia: 10,
  sorte: 8,
};

const PF2E_ATTRIBUTES = {
  strength: 18,
  dexterity: 14,
  constitution: 16,
  intelligence: 10,
  wisdom: 12,
  charisma: 8,
};

describe("Character Validator Schemas", () => {
  it("should validate attributesSchema requiring all 6 attributes including sorte", () => {
    const valid = {
      forca: 10,
      destreza: 10,
      vigor: 10,
      inteligencia: 10,
      empatia: 10,
      sorte: 8,
    };
    expect(attributesSchema.safeParse(valid).success).toBe(true);

    const missingSorte = {
      forca: 10,
      destreza: 10,
      vigor: 10,
      inteligencia: 10,
      empatia: 10,
    };
    expect(attributesSchema.safeParse(missingSorte).success).toBe(false);
  });

  it("should accept the six canonical Pathfinder 2e attributes", () => {
    expect(attributesSchema.safeParse(PF2E_ATTRIBUTES).success).toBe(true);
  });

  it("should reject attributes mixing Libmork and Pathfinder 2e keys", () => {
    const mixed = { ...LIBMORK_ATTRIBUTES, strength: 12 };
    expect(attributesSchema.safeParse(mixed).success).toBe(false);

    const mixedReversed = { ...PF2E_ATTRIBUTES, forca: 12 };
    expect(attributesSchema.safeParse(mixedReversed).success).toBe(false);
  });

  it("should reject unknown attribute keys", () => {
    const unknownLibmork = { ...LIBMORK_ATTRIBUTES, agilidade: 12 };
    expect(attributesSchema.safeParse(unknownLibmork).success).toBe(false);

    const unknownPf2e = { ...PF2E_ATTRIBUTES, luck: 12 };
    expect(attributesSchema.safeParse(unknownPf2e).success).toBe(false);
  });

  it("should enforce int values between 1 and 30 for Pathfinder 2e attributes", () => {
    expect(attributesSchema.safeParse({ ...PF2E_ATTRIBUTES, strength: 0 }).success).toBe(false);
    expect(attributesSchema.safeParse({ ...PF2E_ATTRIBUTES, strength: 31 }).success).toBe(false);
    expect(attributesSchema.safeParse({ ...PF2E_ATTRIBUTES, strength: 12.5 }).success).toBe(
      false,
    );
  });

  it("should validate character creation without campaignId", () => {
    const payload = {
      name: "Valeros",
      attributes: {
        forca: 12,
        destreza: 10,
        vigor: 10,
        inteligencia: 10,
        empatia: 8,
        sorte: 8, // 12+10+10+10+8+8 = 58 (6*8 + 10)
      },
    };

    const result = createCharacterSchema.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe("Valeros");
      expect(result.data.campaignId).toBeUndefined();
    }
  });

  it("should validate character creation with valid campaignId uuid", () => {
    const payload = {
      name: "Merisiel",
      campaignId: "550e8400-e29b-41d4-a716-446655440000",
      attributes: {
        forca: 8,
        destreza: 14,
        vigor: 10,
        inteligencia: 8,
        empatia: 10,
        sorte: 8, // 8+14+10+8+10+8 = 58
      },
    };

    const result = createCharacterSchema.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe("Merisiel");
      expect(result.data.campaignId).toBe("550e8400-e29b-41d4-a716-446655440000");
    }
  });

  it("should reject invalid campaignId (non-uuid format)", () => {
    const payload = {
      name: "Kyra",
      campaignId: "invalid-campaign-id",
    };

    const result = createCharacterSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("should reject character with attribute sum different from 48", () => {
    const payload = {
      name: "Ezren",
      attributes: {
        forca: 18,
        destreza: 18,
        vigor: 18,
        inteligencia: 18,
        empatia: 18, // Sum = 90 (expected 48)
      },
    };

    const result = createCharacterSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("should keep enforcing the 58 point budget for Libmork attributes", () => {
    const payload = {
      name: "Ezren",
      attributes: { ...LIBMORK_ATTRIBUTES, forca: 18 }, // 66 != 58
    };

    expect(createCharacterSchema.safeParse(payload).success).toBe(false);
  });

  it("should not enforce the 58 point budget for Pathfinder 2e attributes", () => {
    const payload = {
      name: "Valeros",
      attributes: PF2E_ATTRIBUTES, // soma 78 — boosts não usam orçamento de pontos
    };

    const result = createCharacterSchema.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.attributes).toEqual(PF2E_ATTRIBUTES);
    }
  });

  it("should reject a Pathfinder 2e payload mixing attribute shapes", () => {
    const payload = {
      name: "Valeros",
      attributes: { ...PF2E_ATTRIBUTES, forca: 10 },
    };

    expect(createCharacterSchema.safeParse(payload).success).toBe(false);
  });

  it("should remain valid without attributes", () => {
    const result = createCharacterSchema.safeParse({ name: "Kyra" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.attributes).toBeUndefined();
    }
  });

  it("should reject character names shorter than 2 characters", () => {
    const payload = {
      name: "A",
    };

    const result = createCharacterSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("should validate update character payload", () => {
    const updatePayload = {
      name: "Valeros o Bravo",
      raceId: "550e8400-e29b-41d4-a716-446655440000",
      hitPointsCurrent: 12,
      xp: 150,
    };

    const result = updateCharacterSchema.safeParse(updatePayload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.raceId).toBe("550e8400-e29b-41d4-a716-446655440000");
    }

    const nullRacePayload = {
      raceId: null,
    };
    const nullResult = updateCharacterSchema.safeParse(nullRacePayload);
    expect(nullResult.success).toBe(true);
    if (nullResult.success) {
      expect(nullResult.data.raceId).toBeNull();
    }
  });

  it("should accept Pathfinder 2e attributes in updateCharacterSchema", () => {
    const result = updateCharacterSchema.safeParse({ attributes: PF2E_ATTRIBUTES });
    expect(result.success).toBe(true);
  });

  it("should validate activeHeritages up to 2 items in updateCharacterSchema", () => {
    const validPayload = {
      activeHeritages: ["Herança Ancestral", "Herança Dracônica"],
    };
    const validResult = updateCharacterSchema.safeParse(validPayload);
    expect(validResult.success).toBe(true);
    if (validResult.success) {
      expect(validResult.data.activeHeritages).toEqual(["Herança Ancestral", "Herança Dracônica"]);
    }

    const invalidPayload = {
      activeHeritages: ["Herança 1", "Herança 2", "Herança 3"],
    };
    const invalidResult = updateCharacterSchema.safeParse(invalidPayload);
    expect(invalidResult.success).toBe(false);
  });
});
