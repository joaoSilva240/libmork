import { z } from "zod";
import type { CharacterSummary, RollInput, RollResult, RulesEngineAdapter } from "@libmork/sdk";
import { evaluateRollDice, evaluateCombatDieFace, calculateMaxHp, calculateDefense, calculateCarryWeightMax, calculateEncumbranceLevel, getRadiationCondition } from "./rules";
import { FALLOUT_ATTRIBUTES, FALLOUT_SKILLS, FALLOUT_ATTRIBUTE_CONFIGS, FALLOUT_SKILL_CONFIGS } from "./types";

export const FALLOUT_SYSTEM_ID = "fallout_2d20";
export const falloutCharacterSchema = z.object({
  name: z.string().trim().min(1), origin: z.string().default("vault_dweller"), level: z.number().int().min(1).default(1), xp: z.number().int().min(0).default(0),
  attributes: z.record(z.enum(FALLOUT_ATTRIBUTES), z.number().int().min(4).max(15)),
  skills: z.record(z.enum(FALLOUT_SKILLS), z.object({ rank: z.number().int().min(0).max(6), isTag: z.boolean() })),
  hpCurrent: z.number().int().min(0), hpMax: z.number().int().min(1), radiation: z.number().int().min(0).default(0), luckPointsCurrent: z.number().int().min(0).default(0),
  defense: z.number().int().default(1), initiative: z.number().int().default(1), meleeDamageBonus: z.number().int().default(0), carryWeightMax: z.number().default(200), carryWeightCurrent: z.number().default(0), encumbranceLevel: z.number().int().default(0),
  caps: z.number().int().min(0).default(0), items: z.array(z.record(z.string(), z.unknown())).default([]), perks: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])).default([]), tagSkills: z.array(z.string()).default([]), bodyParts: z.record(z.string(), z.unknown()).default({}), conditions: z.array(z.string()).default([]),
}).passthrough();
export type FalloutCharacterData = z.infer<typeof falloutCharacterSchema>;

export function createFalloutCharacter(name = "Sobrevivente", origin = "vault_dweller"): FalloutCharacterData {
  const attributes = Object.fromEntries(FALLOUT_ATTRIBUTES.map((key) => [key, 8])) as Record<(typeof FALLOUT_ATTRIBUTES)[number], number>;
  const skills = Object.fromEntries(FALLOUT_SKILLS.map((key) => [key, { rank: 0, isTag: false }])) as FalloutCharacterData["skills"];
  const hpMax = calculateMaxHp(attributes.end, attributes.luc);
  return falloutCharacterSchema.parse({ name, origin, level: 1, xp: 0, attributes, skills, hpCurrent: hpMax, hpMax, radiation: 0, luckPointsCurrent: attributes.luc, defense: calculateDefense(attributes.agi), initiative: attributes.per + attributes.agi, meleeDamageBonus: 1, carryWeightMax: calculateCarryWeightMax(attributes.str), carryWeightCurrent: 0, encumbranceLevel: 0, caps: 0, items: [], perks: [], tagSkills: [], bodyParts: {}, conditions: [] });
}

export function projectFalloutSummary(data: FalloutCharacterData): CharacterSummary {
  const radiation = getRadiationCondition(data.radiation, data.hpMax);
  return { name: data.name, subtitle: `${data.origin} • Nível ${data.level}`, level: data.level, status: data.hpCurrent <= 0 ? "unconscious" : "alive", resources: [
    { id: "hp", label: "Pontos de Vida", shortLabel: "PV", current: data.hpCurrent, max: Math.max(0, data.hpMax - data.radiation), primary: true, tone: data.hpCurrent <= data.hpMax / 2 ? "warning" : "success" },
    { id: "luck", label: "Pontos de Sorte", shortLabel: "SOR", current: data.luckPointsCurrent, max: data.attributes.luc },
    { id: "radiation", label: "Radiação", shortLabel: "RAD", current: data.radiation, max: data.hpMax, tone: radiation.stage === "clean" ? "success" : "warning" },
  ], conditions: radiation.stage === "clean" ? [] : [{ id: `radiation-${radiation.stage}`, name: radiation.label, severity: radiation.stage === "incapacitated" ? "critical" : "major", description: radiation.description }], tags: [data.origin] };
}

function falloutRoll(input: RollInput): RollResult {
  const metadata = input.metadata ?? {};
  const attributeValue = Number(metadata.attributeValue ?? 8);
  const skillRank = Number(metadata.skillRank ?? 0);
  const isTagSkill = Boolean(metadata.isTagSkill);
  const extraDiceCount = Math.max(0, Math.min(3, Math.trunc(Number(metadata.extraDiceCount ?? 0))));
  const rolled = Array.from({ length: 2 + extraDiceCount }, () => Math.floor(Math.random() * 20) + 1);
  const result = evaluateRollDice(rolled, { attributeValue, skillRank, isTagSkill, difficulty: input.difficulty ?? 1, complicationThreshold: Number(metadata.complicationThreshold ?? 20) });
  return { total: result.totalSuccesses, dice: result.dice.map((die) => ({ sides: 20, value: die.value, critical: die.isCritical, metadata: { successes: die.successes, complication: die.isComplication } })), success: result.isSuccess, details: `${result.totalSuccesses} sucesso(s), ${result.totalComplications} complicação(ões)`, expression: `${rolled.length}d20`, metadata: { ...metadata, targetNumber: result.targetNumber, apGenerated: result.apGenerated, complications: result.totalComplications } };
}

export const falloutRulesAdapter: RulesEngineAdapter<FalloutCharacterData> = {
  systemId: FALLOUT_SYSTEM_ID, characterSchema: falloutCharacterSchema,
  computeDerived(data) { return { effectiveMaxHp: Math.max(0, data.hpMax - data.radiation), radiation: getRadiationCondition(data.radiation, data.hpMax), carryWeightMax: calculateCarryWeightMax(data.attributes.str), encumbranceLevel: calculateEncumbranceLevel(data.carryWeightCurrent, calculateCarryWeightMax(data.attributes.str)) }; },
  roll: falloutRoll,
  resolveAction(action, payload, ctx) { const data = ctx?.data; if (!data) return { success: false, errors: ["Ficha Fallout ausente."] }; if (action === "roll") return { success: true, roll: falloutRoll(payload as RollInput) }; if (action === "combat-dice") { const count = Math.max(1, Math.min(50, Number(payload.count ?? 1))); const dice = Array.from({ length: count }, () => evaluateCombatDieFace(Math.floor(Math.random() * 6) + 1)); return { success: true, logPayload: { dice, totalDamage: dice.reduce((sum, die) => sum + die.damage, 0), totalEffects: dice.filter((die) => die.effect).length } }; } return { success: false, errors: [`Ação desconhecida: ${action}`] }; },
  projectSummary: projectFalloutSummary,
};

export { FALLOUT_ATTRIBUTES, FALLOUT_SKILLS, FALLOUT_ATTRIBUTE_CONFIGS, FALLOUT_SKILL_CONFIGS };
