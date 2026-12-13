// =============================================================================
// Libmork — Validators: Personagens
// =============================================================================

import { z } from "zod";
import { PF2E_ATTRIBUTES, PF2E_PROFICIENCY_RANKS } from "@/lib/utils/constants";
import { PF2E_RACES } from "@/lib/content/pf2e-races";
import { PF2E_CLASSES } from "@/lib/content/pf2e-classes";
import { PF2E_BACKGROUNDS } from "@/lib/content/pf2e-backgrounds";
import { buildAttributes } from "@/lib/engine/pf2e-character";
import { ATTRIBUTES, ATTRIBUTE_BASE_VALUE, ATTRIBUTE_FREE_POINTS } from "@/lib/utils/constants";
import { mediaUrlSchema } from "./media-url";

const attributeValueSchema = z.number().int().min(1).max(30);

/**
 * Schema de atributos do personagem no padrão Libmork.
 * Base: 8 pontos em cada atributo + 10 pontos livres (D-17, Issue #14)
 */
export const libmorkAttributesSchema = z
  .object({
    forca: attributeValueSchema,
    destreza: attributeValueSchema,
    vigor: attributeValueSchema,
    inteligencia: attributeValueSchema,
    empatia: attributeValueSchema,
    sorte: attributeValueSchema,
  })
  .strict();

/**
 * Schema de atributos do personagem no padrão canônico do Pathfinder 2e.
 * Fichas PF2e usam boosts (sem orçamento de pontos), por isso não há validação de soma.
 */
export const pf2eAttributesSchema = z
  .object({
    strength: attributeValueSchema,
    dexterity: attributeValueSchema,
    constitution: attributeValueSchema,
    intelligence: attributeValueSchema,
    wisdom: attributeValueSchema,
    charisma: attributeValueSchema,
  })
  .strict();

/**
 * Atributos aceitos: as seis chaves do Libmork OU as seis chaves canônicas do PF2e.
 * As duas formas nunca podem ser misturadas e chaves desconhecidas são rejeitadas.
 */
export const attributesSchema = z.union([libmorkAttributesSchema, pf2eAttributesSchema]);

export type LibmorkAttributes = z.infer<typeof libmorkAttributesSchema>;
export type Pf2eAttributes = z.infer<typeof pf2eAttributesSchema>;

/** Indica se o mapa de atributos usa as chaves do Libmork (e não as canônicas do PF2e). */
export function isLibmorkAttributes(
  attributes: LibmorkAttributes | Pf2eAttributes,
): attributes is LibmorkAttributes {
  return "forca" in attributes;
}

/** Indica se o mapa de atributos usa as chaves canônicas do Pathfinder 2e. */
export function isPf2eAttributes(
  attributes: LibmorkAttributes | Pf2eAttributes,
): attributes is Pf2eAttributes {
  return "strength" in attributes;
}

/** Total de atributos na criação Libmork: 6×8 + 10 = 58 (D-17, Issue #14). */
const LIBMORK_CREATION_TOTAL = ATTRIBUTES.length * ATTRIBUTE_BASE_VALUE + ATTRIBUTE_FREE_POINTS;

/** Schema JSONB para a carteira de moedas do personagem (Issue #35). */
export const coinsSchema = z
  .object({
    bronze: z.number().int().min(0).default(0),
    prata: z.number().int().min(0).default(0),
    ouro: z.number().int().min(0).default(0),
    platina: z.number().int().min(0).default(0),
    diamante: z.number().int().min(0).default(0),
  })
  .strict();

export type CoinsBalance = z.infer<typeof coinsSchema>;

/**
 * Schema de criação de personagem (RF-006).
 * Campos mínimos: nome, classe (opcional), atributos
 * Wizard de criação: raça, itens, magias, perícias, descrição, imagem
 */
const distinctBoosts = (count: number) =>
  z
    .array(z.enum(PF2E_ATTRIBUTES))
    .length(count)
    .refine((values) => new Set(values).size === count, "Aumentos repetidos");
const buildSchema = z
  .object({
    raceKey: z.string(),
    heritageName: z.string(),
    backgroundKey: z.string(),
    classKey: z.string(),
    ancestryBoosts: distinctBoosts(2),
    freeBoosts: distinctBoosts(4),
  })
  .strict()
  .refine(
    (build) =>
      PF2E_RACES.find((r) => r.key === build.raceKey)?.heritages.some(
        (h) => h.name === build.heritageName,
      ) &&
      PF2E_CLASSES.some((c) => c.key === build.classKey) &&
      PF2E_BACKGROUNDS.some((b) => b.key === build.backgroundKey),
    "Escolhas de criação PF2e inválidas",
  );

export const createCharacterSchema = z
  .object({
    name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres").max(100),
    description: z.string().max(2000).optional().nullable(),
    classId: z.string().uuid().optional().nullable(),
    raceId: z.string().uuid().optional().nullable(),
    activeHeritages: z.array(z.string()).max(2).optional().default([]),
    campaignId: z.string().uuid().optional().nullable(),
    imageUrl: z
      .union([mediaUrlSchema(), z.literal("")])
      .optional()
      .nullable(),
    attributes: attributesSchema.optional(),
    pf2e: buildSchema.optional(),
    skills: z.array(z.string().uuid()).optional().default([]),
    spells: z.array(z.string().uuid()).optional().default([]),
    items: z
      .array(
        z.object({
          itemId: z.string().uuid(),
          quantity: z.number().int().min(1).default(1),
        }),
      )
      .optional()
      .default([]),
  })
  .refine((data) => {
    const { pf2e, attributes } = data;
    if (!pf2e) {
      if (!attributes || !isPf2eAttributes(attributes)) return true;
      // Clientes antigos sem escolhas estruturadas ainda precisam de uma distribuição válida.
      const scores = Object.values(attributes);
      return (
        scores.every((n) => n >= 8 && n <= 18 && n % 2 === 0) &&
        scores.reduce((sum, n) => sum + n, 0) === 78 &&
        scores.filter((n) => n === 8).length <= 1
      );
    }
    if (
      !attributes ||
      !isPf2eAttributes(attributes) ||
      data.raceId ||
      data.classId ||
      data.activeHeritages.length
    )
      return false;
    const expected = buildAttributes(pf2e);
    return PF2E_ATTRIBUTES.every((key) => attributes[key] === expected[key]);
  }, "Distribuição de atributos PF2e inválida para o nível 1")
  .refine(
    (data) => {
      // Validar soma de atributos na criação (se fornecidos).
      // Fichas PF2e usam boosts e não têm orçamento de pontos — a soma não se aplica.
      const attributes = data.attributes;
      if (!attributes || !isLibmorkAttributes(attributes)) {
        return true;
      }
      const sum = ATTRIBUTES.reduce((acc, attr) => acc + attributes[attr], 0);
      return sum === LIBMORK_CREATION_TOTAL;
    },
    {
      message: `A soma dos atributos deve ser ${LIBMORK_CREATION_TOTAL}`,
    },
  );

export type CreateCharacterInput = z.infer<typeof createCharacterSchema>;

/**
 * Schema de atualização de personagem (RF-009).
 * Todos os campos são opcionais
 */
export const updateCharacterSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    description: z.string().max(2000).optional().nullable(),
    classId: z.string().uuid().optional().nullable(),
    raceId: z.string().uuid().optional().nullable(),
    activeHeritages: z.array(z.string()).max(2, "Máximo de 2 heranças ativas").optional(),
    bannerUrl: mediaUrlSchema({ message: "Use um link HTTP, HTTPS ou /api/uploads/..." })
      .optional()
      .nullable(),
    imageUrl: mediaUrlSchema({ message: "Use um link HTTP, HTTPS ou /api/uploads/..." })
      .optional()
      .nullable(),
    attributes: attributesSchema.optional(),
    hitPointsCurrent: z.number().int().min(0).optional(),
    manaPointsCurrent: z.number().int().min(0).optional(),
    block: z.number().int().min(0).optional(),
    xp: z.number().int().min(0).optional(),
    coins: coinsSchema.optional(),
    pf2eRanks: z
      .record(
        z
          .string()
          .min(1)
          .max(100)
          .regex(/^[\p{L}\p{N} .()_-]+$/u),
        z.enum(PF2E_PROFICIENCY_RANKS),
      )
      .refine((ranks) => Object.keys(ranks).length <= 200)
      .optional(),
    restType: z
      .enum(["precarious", "mediocre", "comfortable", "luxurious", "short", "long", "scene"])
      .optional(),
  })
  .partial();

export type UpdateCharacterInput = z.infer<typeof updateCharacterSchema>;

export const characterRestSchema = z.object({
  restType: z.enum(["precarious", "mediocre", "comfortable", "luxurious"]),
});

export type CharacterRestInput = z.infer<typeof characterRestSchema>;
