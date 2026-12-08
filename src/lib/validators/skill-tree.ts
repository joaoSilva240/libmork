// =============================================================================
// Libmork — Validators Zod: Árvore de Habilidades de Classe
// =============================================================================

import { z } from "zod";
import {
  ABILITY_TEMPLATE_CATEGORIES,
  SKILL_ACTIVATION_TYPES,
  SKILL_ATTRIBUTE_KEYS,
  SKILL_NODE_TYPES,
  SKILL_PREREQUISITE_MODES,
  SKILL_REST_TYPES,
  SKILL_ROLL_SCOPES,
  SKILL_STAT_KEYS,
  SKILL_TREE_LAYOUT_MODES,
} from "@/lib/skill-tree/types";

export const skillResourceConfigSchema = z
  .object({
    manaCost: z.number().int().min(0).max(999).optional(),
    actionCost: z.number().int().min(0).max(10).optional(),
    usesPerRest: z.number().int().min(1).max(99).optional(),
    restType: z.enum(SKILL_REST_TYPES).optional(),
    rollExpression: z.string().trim().max(80).optional(),
    attackExpression: z.string().trim().max(80).optional(),
    damageExpression: z.string().trim().max(80).optional(),
    damageType: z.string().trim().max(50).optional(),
    criticalRange: z.number().int().min(1).max(20).optional(),
  })
  .default({});

export const skillNodeEffectSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("attribute_bonus"),
    attribute: z.enum(SKILL_ATTRIBUTE_KEYS),
    value: z.number().int().min(-20).max(20),
    perRank: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("stat_bonus"),
    stat: z.enum(SKILL_STAT_KEYS),
    value: z.number().int().min(-100).max(500),
    perRank: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("grant_skill"),
    skillId: z.string().uuid().optional().nullable(),
    skillName: z.string().trim().min(1, "Nome da perícia é obrigatório").max(120),
  }),
  z.object({
    type: z.literal("grant_spell"),
    spellId: z.string().uuid().optional().nullable(),
    spellName: z.string().trim().min(1, "Nome da magia é obrigatório").max(120),
  }),
  z.object({
    type: z.literal("grant_condition_immunity"),
    conditionId: z.string().uuid().optional().nullable(),
    conditionName: z.string().trim().min(1, "Nome da condição é obrigatório").max(120),
  }),
  z.object({
    type: z.literal("roll_modifier"),
    scope: z.enum(SKILL_ROLL_SCOPES),
    expression: z.string().trim().min(1, "Expressão do modificador é obrigatória").max(60),
    label: z.string().trim().min(1, "Rótulo do modificador é obrigatório").max(120),
  }),
  z.object({
    type: z.literal("grant_item"),
    itemId: z.string().uuid().optional().nullable(),
    itemName: z.string().trim().min(1, "Nome do item é obrigatório").max(120),
    quantity: z.number().int().min(1).max(99).optional(),
    description: z.string().trim().max(500).optional(),
    hitRoll: z.string().trim().max(80).optional().nullable(),
    damageRoll: z.string().trim().max(80).optional().nullable(),
  }),
  z.object({
    type: z.literal("spell_circle_unlock"),
    maxCircle: z.number().int().min(1).max(9),
  }),
  z.object({
    type: z.literal("narrative"),
    summary: z.string().trim().min(1, "Resumo narrativo é obrigatório").max(500),
  }),
]);

export const skillTreeNodeInputSchema = z.object({
  id: z.string().uuid().optional(),
  templateId: z.string().uuid().optional().nullable(),
  slug: z
    .string()
    .trim()
    .min(1, "Slug do nó é obrigatório")
    .max(100)
    .regex(/^[a-zA-Z0-9_-]+$/, "Slug deve conter apenas letras, números, '_' ou '-'"),
  name: z.string().trim().min(1, "Nome do nó é obrigatório").max(120),
  description: z.string().max(2000).optional().nullable(),
  icon: z.string().trim().min(1).max(60).default("Sparkles"),
  nodeType: z.enum(SKILL_NODE_TYPES).default("minor"),
  branchName: z.string().trim().max(80).optional().nullable(),
  branchColor: z.string().trim().max(30).default("#8b5cf6"),
  x: z.number().finite().default(0),
  y: z.number().finite().default(0),
  tier: z.number().int().min(1).max(20).default(1),
  minLevel: z.number().int().min(1).max(20).default(1),
  pointCost: z.number().int().min(0).max(20).default(1),
  maxRank: z.number().int().min(1).max(10).default(1),
  exclusiveGroup: z.string().trim().max(80).optional().nullable(),
  prerequisiteMode: z.enum(SKILL_PREREQUISITE_MODES).default("any"),
  activationType: z.enum(SKILL_ACTIVATION_TYPES).default("passive"),
  resourceConfig: skillResourceConfigSchema,
  effects: z.array(skillNodeEffectSchema).default([]),
});

export const skillTreeEdgeInputSchema = z.object({
  sourceSlug: z.string().trim().min(1).max(100),
  targetSlug: z.string().trim().min(1).max(100),
});

/**
 * Schema para salvar/atualizar uma Árvore de Habilidades completa no Estúdio do Mestre.
 */
export const saveSkillTreeSchema = z.object({
  classId: z.string().uuid("ID da classe inválido"),
  campaignId: z.string().uuid("ID da campanha inválido").optional().nullable(),
  name: z.string().trim().min(2, "Nome da árvore deve ter no mínimo 2 caracteres").max(150),
  description: z.string().max(2000).optional().nullable(),
  layoutMode: z.enum(SKILL_TREE_LAYOUT_MODES).default("radial"),
  pointsPerLevel: z.number().int().min(0).max(10).default(1),
  pointsByLevel: z.record(z.string(), z.number().int().min(0).max(10)).optional().nullable(),
  isPublished: z.boolean().default(true),
  nodes: z.array(skillTreeNodeInputSchema).min(1, "A árvore precisa de pelo menos 1 nó"),
  edges: z.array(skillTreeEdgeInputSchema).default([]),
});

export type SaveSkillTreeInput = z.infer<typeof saveSkillTreeSchema>;

/**
 * Schema para o jogador confirmar a alocação (commit de rascunho) de nós na árvore.
 */
export const allocateSkillNodesSchema = z.object({
  treeId: z.string().uuid("ID da árvore inválido"),
  allocations: z
    .array(
      z.object({
        nodeId: z.string().uuid("ID do nó inválido"),
        rank: z.number().int().min(1).max(10),
      }),
    )
    .min(1, "Selecione pelo menos um nó para confirmar"),
});

export type AllocateSkillNodesInput = z.infer<typeof allocateSkillNodesSchema>;

/**
 * Schema para criar/editar um template reutilizável na Biblioteca de Habilidades.
 */
export const abilityTemplateSchema = z.object({
  campaignId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2, "Nome deve ter no mínimo 2 caracteres").max(120),
  description: z.string().max(2000).optional().nullable(),
  icon: z.string().trim().min(1).max(60).default("Sparkles"),
  category: z.enum(ABILITY_TEMPLATE_CATEGORIES).default("offensive"),
  activationType: z.enum(SKILL_ACTIVATION_TYPES).default("passive"),
  resourceConfig: skillResourceConfigSchema,
  effects: z.array(skillNodeEffectSchema).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});

export type AbilityTemplateInput = z.infer<typeof abilityTemplateSchema>;

/**
 * Schema para acionar uma habilidade ativa/reação desbloqueada (consome mana/loga na sessão).
 */
export const activateSkillNodeSchema = z.object({
  nodeId: z.string().uuid("ID do nó inválido"),
  campaignId: z.string().uuid().optional().nullable(),
  targetName: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type ActivateSkillNodeInput = z.infer<typeof activateSkillNodeSchema>;

/**
 * Schema para ações exclusivas do Mestre sobre a Árvore de Habilidades de um personagem
 * (conceder pontos bônus, resetar árvore completa ou destravar/reverter um nó específico).
 */
export const masterSkillTreeActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("grant_points"),
    delta: z
      .number()
      .int()
      .min(-20)
      .max(20)
      .refine((v) => v !== 0, "Delta deve ser diferente de zero"),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("respec"),
    treeId: z.string().uuid("ID da árvore inválido").optional(),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("grant_bonus_points"),
    delta: z
      .number()
      .int()
      .min(-20)
      .max(20)
      .refine((v) => v !== 0, "Delta deve ser diferente de zero"),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("reset_tree"),
    treeId: z.string().uuid("ID da árvore inválido").optional(),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("unlock_node_override"),
    nodeId: z.string().uuid("ID do nó inválido"),
    reason: z.string().trim().max(300).optional(),
  }),
]);

export type MasterSkillTreeActionInput = z.infer<typeof masterSkillTreeActionSchema>;
