// =============================================================================
// Libmork — Validators: Classes (RF-033, D-21)
// =============================================================================

import { z } from "zod";
import { skillNodeEffectSchema } from "./skill-tree";

/**
 * Item inicial da classe (schema JSONB initial_items).
 */
const initialItemSchema = z.object({
  item_id: z.string().uuid().nullable().optional(),
  name: z.string().min(1, "Nome do item é obrigatório"),
  quantity: z.number().int().min(1).default(1),
  description: z.string().max(5000).optional(),
  hitRoll: z.string().max(200).optional().nullable(),
  damageRoll: z.string().max(200).optional().nullable(),
});

/**
 * Proficiências da classe (schema JSONB proficiencies).
 */
const proficienciesSchema = z.object({
  weapons: z.array(z.string()).optional(),
  armor: z.array(z.string()).optional(),
  languages: z.array(z.string()).optional(),
  tools: z.array(z.string()).optional(),
});

const grantedItemBenefitSchema = z.object({
  item_id: z.string().uuid().nullable().optional(),
  name: z.string().min(1, "Nome do item é obrigatório").max(160),
  quantity: z.number().int().min(1).default(1),
  description: z.string().max(1000).optional(),
  hitRoll: z.string().max(200).optional().nullable(),
  damageRoll: z.string().max(200).optional().nullable(),
});

const classLevelBenefitObjectSchema = z.object({
  attribute_bonuses: z
    .object({
      forca: z.number().int().optional(),
      destreza: z.number().int().optional(),
      vigor: z.number().int().optional(),
      inteligencia: z.number().int().optional(),
      empatia: z.number().int().optional(),
      sorte: z.number().int().optional(),
    })
    .optional(),
  hp_bonus: z.number().int().optional(),
  mana_bonus: z.number().int().optional(),
  armor_class_bonus: z.number().int().optional(),
  block_bonus: z.number().int().optional(),
  speed_bonus: z.number().int().optional(),
  skills_granted: z.array(z.string()).optional(),
  spells_granted: z.array(z.string()).optional(),
  items_granted: z.array(grantedItemBenefitSchema).optional(),
  structured_effects: z.array(skillNodeEffectSchema).optional(),
  extra_trained_skills: z.number().int().optional(),
  advantages: z.array(z.string()).optional(),
  description: z.string().max(5000).optional(),
});

/**
 * Benefícios por nível da classe (schema JSONB benefits, D-21).
 */
export const createClassBenefitSchema = z.object({
  level: z.number().int().min(1).max(20),
  benefits: classLevelBenefitObjectSchema.default({}),
});

export const updateClassBenefitSchema = z.object({
  level: z.number().int().min(1).max(20).optional(),
  benefits: classLevelBenefitObjectSchema.optional(),
});

/**
 * Schema de criação de classe (RF-033, D-21).
 */
export const createClassSchema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres").max(100),
  description: z.string().max(5000).optional().nullable(),
  initialItems: z.array(initialItemSchema).default([]),
  proficiencies: proficienciesSchema.default({}),
  levelBenefits: z.array(createClassBenefitSchema).optional(),
});

export const updateClassSchema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres").max(100).optional(),
  description: z.string().max(5000).optional().nullable(),
  initialItems: z.array(initialItemSchema).optional(),
  proficiencies: proficienciesSchema.optional(),
});
