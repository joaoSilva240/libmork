import { z } from "zod";
import type {
  CharacterSummary,
  RollDieResult,
  RollInput,
  RollResult,
  RulesActionContext,
  RulesActionResult,
  RulesComputeContext,
  RulesEngineAdapter,
} from "@libmork/sdk";

export const EXAMPLE_SYSTEM_ID = "example-system";

export const exampleAttributesSchema = z.object({
  might: z.number().int().min(1).max(20),
  agility: z.number().int().min(1).max(20),
  mind: z.number().int().min(1).max(20),
});

export const exampleCharacterSchema = z.object({
  name: z.string().trim().min(1, "Nome do personagem é obrigatório."),
  archetype: z.string().trim().min(1, "Arquétipo é obrigatório."),
  level: z.number().int().min(1).max(20),
  attributes: exampleAttributesSchema,
  hp: z.object({
    current: z.number().int(),
    max: z.number().int().min(1),
  }),
  energy: z.object({
    current: z.number().int().min(0),
    max: z.number().int().min(0),
  }),
  notes: z.string().optional(),
});

export type ExampleCharacterData = z.infer<typeof exampleCharacterSchema>;
export type ExampleAttributeKey = keyof ExampleCharacterData["attributes"];

export interface ExampleDerivedStats {
  defense: number;
  initiativeBonus: number;
  isBloodied: boolean;
  modifiers: Record<ExampleAttributeKey, number>;
}

/** Cria uma ficha inicial válida para o sistema de exemplo. */
export function createDefaultExampleCharacter(
  overrides: Partial<ExampleCharacterData> = {},
): ExampleCharacterData {
  return {
    name: overrides.name ?? "Aventureiro Sem Nome",
    archetype: overrides.archetype ?? "Sentinela",
    level: overrides.level ?? 1,
    attributes: overrides.attributes ?? {
      might: 12,
      agility: 10,
      mind: 10,
    },
    hp: overrides.hp ?? {
      current: 16,
      max: 16,
    },
    energy: overrides.energy ?? {
      current: 4,
      max: 4,
    },
    notes: overrides.notes ?? "",
  };
}

function attributeModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

function rollDie(sides: number, random: () => number = Math.random): number {
  const safeSides = Math.max(2, Math.floor(sides));
  return Math.floor(random() * safeSides) + 1;
}

function parseSimpleDiceExpression(
  expression: string,
  random: () => number = Math.random,
): { dice: RollDieResult[]; modifier: number; total: number } {
  const cleaned = expression.replace(/\s+/g, "");
  const match = /^(\d*)d(\d+)([+-]\d+)?$/i.exec(cleaned);
  if (!match) {
    const fallback = rollDie(20, random);
    return {
      dice: [{ sides: 20, value: fallback, kept: true, critical: fallback === 20 }],
      modifier: 0,
      total: fallback,
    };
  }

  const count = Math.min(Math.max(Number(match[1] || "1"), 1), 50);
  const sides = Math.min(Math.max(Number(match[2]), 2), 1000);
  const modifier = match[3] ? Number(match[3]) : 0;

  const dice: RollDieResult[] = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const value = rollDie(sides, random);
    sum += value;
    dice.push({
      sides,
      value,
      kept: true,
      critical: sides === 20 && value === 20,
    });
  }

  return {
    dice,
    modifier,
    total: sum + modifier,
  };
}

function executeRoll(input: RollInput, random: () => number = Math.random): RollResult {
  if (input.expression) {
    const parsed = parseSimpleDiceExpression(input.expression, random);
    const extraMod = input.modifier ?? 0;
    const total = parsed.total + extraMod;
    const success = typeof input.difficulty === "number" ? total >= input.difficulty : undefined;

    return {
      total,
      dice: parsed.dice,
      success,
      degree:
        typeof input.difficulty === "number"
          ? total >= input.difficulty + 10
            ? "critical_success"
            : total >= input.difficulty
              ? "success"
              : "failure"
          : undefined,
      expression: input.expression,
      details: `${input.expression} = ${total} [${parsed.dice.map((d) => d.value).join(", ")}]`,
      metadata: input.metadata,
    };
  }

  const pool = Math.min(Math.max(input.pool ?? 1, 1), 20);
  const sides = Math.min(Math.max(input.sides ?? 20, 2), 1000);
  const modifier = input.modifier ?? 0;

  const dice: RollDieResult[] = [];
  let sum = 0;
  for (let i = 0; i < pool; i++) {
    const value = rollDie(sides, random);
    sum += value;
    dice.push({
      sides,
      value,
      kept: true,
      critical: sides === 20 && value === 20,
    });
  }

  const total = sum + modifier;
  const success = typeof input.difficulty === "number" ? total >= input.difficulty : undefined;

  return {
    total,
    dice,
    success,
    expression: `${pool}d${sides}${modifier >= 0 ? (modifier > 0 ? `+${modifier}` : "") : modifier}`,
    details: `${pool}d${sides}${modifier !== 0 ? (modifier > 0 ? `+${modifier}` : modifier) : ""} -> ${total}`,
    metadata: input.metadata,
  };
}

/**
 * Adaptador de regras isomórfico do sistema exemplo.
 * Não importa `react`, `window` ou `@libmork/sdk/host`, podendo rodar em Node.js puro.
 */
export const exampleRulesAdapter = {
  systemId: EXAMPLE_SYSTEM_ID,
  securityLevel: "level1_declarative" as const,
  characterSchema: exampleCharacterSchema,

  computeDerived(data: ExampleCharacterData, ctx?: RulesComputeContext): ExampleDerivedStats {
    const mightMod = attributeModifier(data.attributes.might);
    const agilityMod = attributeModifier(data.attributes.agility);
    const mindMod = attributeModifier(data.attributes.mind);
    const defenseBonus = Number(ctx?.modifiers?.defense ?? 0);

    return {
      defense: 10 + agilityMod + Math.floor(data.level / 2) + defenseBonus,
      initiativeBonus: agilityMod + Math.floor(data.level / 2),
      isBloodied: data.hp.current <= Math.floor(data.hp.max / 2),
      modifiers: {
        might: mightMod,
        agility: agilityMod,
        mind: mindMod,
      },
    };
  },

  roll(input: RollInput): RollResult {
    return executeRoll(input);
  },

  resolveAction(
    action: string,
    payload: Record<string, unknown>,
    ctx?: RulesActionContext<ExampleCharacterData>,
  ): RulesActionResult<ExampleCharacterData> {
    const random = ctx?.random ?? Math.random;
    const baseData = ctx?.data;

    if (action === "roll_attribute") {
      const attrKey = String(payload.attribute ?? "might") as ExampleAttributeKey;
      const score = baseData?.attributes[attrKey] ?? 10;
      const mod = attributeModifier(score);
      const difficulty = typeof payload.difficulty === "number" ? payload.difficulty : undefined;
      const rollResult = executeRoll(
        {
          pool: 1,
          sides: 20,
          modifier: mod,
          difficulty,
          metadata: { attribute: attrKey },
        },
        random,
      );
      return {
        success: true,
        roll: rollResult,
        logPayload: { action, attribute: attrKey, total: rollResult.total },
        message: `Teste de ${attrKey}: ${rollResult.details}`,
      };
    }

    if (!baseData) {
      return {
        success: false,
        errors: ["Dados do personagem ausentes no contexto da ação."],
      };
    }

    if (action === "damage") {
      const amount = Math.max(0, Math.floor(Number(payload.amount ?? 0)));
      const nextHp = Math.max(0, baseData.hp.current - amount);
      const nextData: ExampleCharacterData = {
        ...baseData,
        hp: { ...baseData.hp, current: nextHp },
      };
      const summary = this.projectSummary(nextData, this.computeDerived(nextData));
      return {
        success: true,
        data: nextData,
        summary,
        logPayload: { action, amount, hpCurrent: nextHp },
        message: `${baseData.name} sofreu ${amount} de dano.`,
      };
    }

    if (action === "heal") {
      const amount = Math.max(0, Math.floor(Number(payload.amount ?? 0)));
      const nextHp = Math.min(baseData.hp.max, baseData.hp.current + amount);
      const nextData: ExampleCharacterData = {
        ...baseData,
        hp: { ...baseData.hp, current: nextHp },
      };
      const summary = this.projectSummary(nextData, this.computeDerived(nextData));
      return {
        success: true,
        data: nextData,
        summary,
        logPayload: { action, amount, hpCurrent: nextHp },
        message: `${baseData.name} recuperou ${nextHp - baseData.hp.current} PV.`,
      };
    }

    if (action === "spend_energy") {
      const cost = Math.max(1, Math.floor(Number(payload.cost ?? 1)));
      if (baseData.energy.current < cost) {
        return {
          success: false,
          errors: ["Energia insuficiente para executar a ação."],
        };
      }
      const nextData: ExampleCharacterData = {
        ...baseData,
        energy: { ...baseData.energy, current: baseData.energy.current - cost },
      };
      return {
        success: true,
        data: nextData,
        summary: this.projectSummary(nextData, this.computeDerived(nextData)),
        logPayload: { action, cost, energyCurrent: nextData.energy.current },
        message: `${baseData.name} gastou ${cost} de energia.`,
      };
    }

    if (action === "rest") {
      const nextData: ExampleCharacterData = {
        ...baseData,
        hp: { ...baseData.hp, current: baseData.hp.max },
        energy: { ...baseData.energy, current: baseData.energy.max },
      };
      return {
        success: true,
        data: nextData,
        summary: this.projectSummary(nextData, this.computeDerived(nextData)),
        logPayload: { action },
        message: `${baseData.name} completou um descanso longo.`,
      };
    }

    return {
      success: false,
      errors: [`Ação desconhecida: "${action}".`],
    };
  },

  projectSummary(data: ExampleCharacterData, derived?: ExampleDerivedStats): CharacterSummary {
    const computed = derived ?? this.computeDerived(data);
    return {
      name: data.name,
      subtitle: `${data.archetype} • Nível ${data.level}`,
      level: data.level,
      status: data.hp.current <= 0 ? "unconscious" : "alive",
      resources: [
        {
          id: "hp",
          label: "Vitalidade",
          shortLabel: "PV",
          current: data.hp.current,
          max: data.hp.max,
          tone: computed.isBloodied ? "warning" : "danger",
          primary: true,
        },
        {
          id: "energy",
          label: "Energia",
          shortLabel: "EN",
          current: data.energy.current,
          max: data.energy.max,
          tone: "info",
        },
      ],
      conditions: computed.isBloodied
        ? [
            {
              id: "bloodied",
              name: "Ferido",
              severity: "minor",
              description: "Vitalidade abaixo ou igual à metade do máximo.",
            },
          ]
        : [],
      tags: [data.archetype],
    };
  },
} satisfies RulesEngineAdapter<ExampleCharacterData, ExampleDerivedStats>;

export default exampleRulesAdapter;
