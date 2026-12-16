import { describe, expect, it } from "vitest";
import { validateAgainstJsonSchema } from "../json-schema-validator";

describe("validateAgainstJsonSchema", () => {
  const characterSchema = {
    type: "object",
    required: ["name", "level", "special", "origin"],
    additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 2, maxLength: 40 },
      level: { type: "integer", minimum: 1, maximum: 20 },
      hp: { type: "number", minimum: 0 },
      active: { type: "boolean" },
      notes: { type: ["string", "null"] },
      origin: { enum: ["vault_dweller", "wastelander", { code: "custom", tier: 1 }] },
      special: {
        type: "object",
        required: ["str", "per"],
        additionalProperties: { type: "integer", minimum: 1, maximum: 10 },
        properties: {
          str: { type: "integer", minimum: 1, maximum: 10 },
          per: { type: "integer", minimum: 1, maximum: 10 },
        },
      },
      perks: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "rank"],
          additionalProperties: false,
          properties: {
            id: { type: "string", minLength: 1 },
            rank: { type: "integer", minimum: 1, maximum: 5 },
          },
        },
      },
    },
  };

  it("valida payload completo válido", () => {
    const result = validateAgainstJsonSchema(
      {
        name: "Lucy MacLean",
        level: 3,
        hp: 14.5,
        active: true,
        notes: null,
        origin: "vault_dweller",
        special: { str: 5, per: 7, cha: 6 },
        perks: [
          { id: "scrounger", rank: 2 },
          { id: "science", rank: 1 },
        ],
      },
      characterSchema,
    );

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("valida enum com objeto estruturado e união de tipos", () => {
    const result = validateAgainstJsonSchema(
      {
        name: "Wanderer",
        level: 1,
        notes: "Observação",
        origin: { code: "custom", tier: 1 },
        special: { str: 4, per: 4 },
      },
      characterSchema,
    );

    expect(result.valid).toBe(true);
  });

  it("reporta erros detalhados para campos obrigatórios, tipos, limites, comprimentos e enums", () => {
    const result = validateAgainstJsonSchema(
      {
        name: "A",
        level: 25,
        hp: -2,
        origin: "raider",
        special: { str: 11 },
        perks: [{ id: "", rank: 6, extra: true }],
        unexpected: "nope",
      },
      characterSchema,
    );

    expect(result.valid).toBe(false);
    const paths = result.errors.map((e) => e.path);
    expect(paths).toContain("$.name");
    expect(paths).toContain("$.level");
    expect(paths).toContain("$.hp");
    expect(paths).toContain("$.origin");
    expect(paths).toContain("$.special.per");
    expect(paths).toContain("$.special.str");
    expect(paths).toContain("$.perks[0].id");
    expect(paths).toContain("$.perks[0].rank");
    expect(paths).toContain("$.perks[0].extra");
    expect(paths).toContain("$.unexpected");
  });

  it("rejeita NaN/Infinity como number e floats como integer", () => {
    expect(validateAgainstJsonSchema(Number.NaN, { type: "number" }).valid).toBe(false);
    expect(validateAgainstJsonSchema(Number.POSITIVE_INFINITY, { type: "number" }).valid).toBe(
      false,
    );
    expect(validateAgainstJsonSchema(3.5, { type: "integer" }).valid).toBe(false);
    expect(validateAgainstJsonSchema(3, { type: "integer" }).valid).toBe(true);
  });

  it("suporta schemas com tuple items e mantém segurança contra prototype pollution e profundidade", () => {
    const tupleSchema = {
      type: "array",
      items: [{ type: "string" }, { type: "integer", minimum: 0 }],
    };

    expect(validateAgainstJsonSchema(["d20", 15], tupleSchema).valid).toBe(true);
    expect(validateAgainstJsonSchema(["d20", -1], tupleSchema).valid).toBe(false);

    const maliciousPayload = JSON.parse('{"__proto__": {"admin": true}, "name": "Ok"}');
    const strictSchema = {
      type: "object",
      additionalProperties: false,
      properties: {
        name: { type: "string" },
      },
    };
    const protoCheck = validateAgainstJsonSchema(maliciousPayload, strictSchema);
    expect(protoCheck.valid).toBe(false);
    expect(protoCheck.errors[0]?.path).toBe("$.__proto__");

    const deepObj = { a: { b: { c: { d: 1 } } } };
    const deepSchema = {
      type: "object",
      properties: {
        a: {
          type: "object",
          properties: {
            b: {
              type: "object",
              properties: {
                c: { type: "object" },
              },
            },
          },
        },
      },
    };
    const depthCheck = validateAgainstJsonSchema(deepObj, deepSchema, { maxDepth: 2 });
    expect(depthCheck.valid).toBe(false);
    expect(depthCheck.errors[0]?.message).toMatch(/Profundidade máxima/i);
  });
});
