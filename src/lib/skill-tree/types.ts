// =============================================================================
// Libmork — Tipos de Domínio da Árvore de Habilidades de Classe
// =============================================================================

export const SKILL_NODE_TYPES = ["root", "minor", "notable", "keystone"] as const;
export type SkillNodeType = (typeof SKILL_NODE_TYPES)[number];

export const SKILL_ACTIVATION_TYPES = ["passive", "active", "reaction"] as const;
export type SkillActivationType = (typeof SKILL_ACTIVATION_TYPES)[number];

export const SKILL_TREE_LAYOUT_MODES = ["radial", "vertical", "free"] as const;
export type SkillTreeLayoutMode = (typeof SKILL_TREE_LAYOUT_MODES)[number];

export const SKILL_PREREQUISITE_MODES = ["all", "any"] as const;
export type SkillPrerequisiteMode = (typeof SKILL_PREREQUISITE_MODES)[number];

export const ABILITY_TEMPLATE_CATEGORIES = [
  "offensive",
  "defensive",
  "utility",
  "magic",
  "social",
] as const;
export type AbilityTemplateCategory = (typeof ABILITY_TEMPLATE_CATEGORIES)[number];

export const SKILL_ATTRIBUTE_KEYS = [
  "forca",
  "destreza",
  "vigor",
  "inteligencia",
  "empatia",
  "sorte",
] as const;
export type SkillAttributeKey = (typeof SKILL_ATTRIBUTE_KEYS)[number];

export const SKILL_STAT_KEYS = [
  "hp_max",
  "mana_max",
  "block",
  "armor_class",
  "speed",
  "extra_trained_skills",
] as const;
export type SkillStatKey = (typeof SKILL_STAT_KEYS)[number];

export const SKILL_ROLL_SCOPES = ["attack", "damage", "skill", "save"] as const;
export type SkillRollScope = (typeof SKILL_ROLL_SCOPES)[number];

export const SKILL_REST_TYPES = ["short", "long", "scene"] as const;
export type SkillRestType = (typeof SKILL_REST_TYPES)[number];

export interface SkillResourceConfig {
  manaCost?: number;
  actionCost?: number;
  usesPerRest?: number;
  restType?: SkillRestType;
  rollExpression?: string;
  attackExpression?: string;
  damageExpression?: string;
  damageType?: string;
  criticalRange?: number;
}

export type SkillNodeEffect =
  | {
      type: "attribute_bonus";
      attribute: SkillAttributeKey;
      value: number;
      perRank?: boolean;
    }
  | {
      type: "stat_bonus";
      stat: SkillStatKey;
      value: number;
      perRank?: boolean;
    }
  | {
      type: "grant_skill";
      skillId?: string | null;
      skillName: string;
    }
  | {
      type: "grant_spell";
      spellId?: string | null;
      spellName: string;
    }
  | {
      type: "grant_condition_immunity";
      conditionId?: string | null;
      conditionName: string;
    }
  | {
      type: "roll_modifier";
      scope: SkillRollScope;
      expression: string;
      label: string;
    }
  | {
      type: "grant_item";
      itemId?: string | null;
      itemName: string;
      quantity?: number;
      description?: string;
      hitRoll?: string | null;
      damageRoll?: string | null;
    }
  | {
      type: "spell_circle_unlock";
      maxCircle: number;
    }
  | {
      type: "narrative";
      summary: string;
    };

export interface SkillTreeNodeDTO {
  id: string;
  treeId: string;
  templateId?: string | null;
  slug: string;
  name: string;
  description?: string | null;
  icon: string;
  nodeType: SkillNodeType;
  branchName?: string | null;
  branchColor: string;
  x: number;
  y: number;
  tier: number;
  minLevel: number;
  pointCost: number;
  maxRank: number;
  exclusiveGroup?: string | null;
  prerequisiteMode: SkillPrerequisiteMode;
  activationType: SkillActivationType;
  resourceConfig: SkillResourceConfig;
  effects: SkillNodeEffect[];
}

export interface SkillTreeEdgeDTO {
  id: string;
  treeId: string;
  sourceNodeId: string;
  targetNodeId: string;
}

export interface SkillTreePointsConfig {
  pointsPerLevel: number;
  pointsByLevel?: Record<string, number> | null;
}

export interface ClassSkillTreeDTO extends SkillTreePointsConfig {
  id: string;
  classId: string;
  campaignId?: string | null;
  name: string;
  description?: string | null;
  layoutMode: SkillTreeLayoutMode;
  isPublished: boolean;
  nodes: SkillTreeNodeDTO[];
  edges: SkillTreeEdgeDTO[];
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface CharacterSkillAllocationDTO {
  id?: string;
  characterId?: string;
  treeId?: string;
  nodeId: string;
  rank: number;
  unlockedAtLevel?: number;
  lockedPermanent?: boolean;
  usesRemaining?: number | null;
  unlockedAt?: Date | string;
}

export interface AbilityTemplateDTO {
  id: string;
  campaignId?: string | null;
  name: string;
  description?: string | null;
  icon: string;
  category: AbilityTemplateCategory;
  activationType: SkillActivationType;
  resourceConfig: SkillResourceConfig;
  effects: SkillNodeEffect[];
  tags: string[];
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export type SkillNodeVisualState =
  | "unlocked"
  | "draft"
  | "available"
  | "locked"
  | "sealed_permanent";

export interface ComputedSkillNodeState {
  nodeId: string;
  state: SkillNodeVisualState;
  committedRank: number;
  draftRank: number;
  effectiveRank: number;
  maxRank: number;
  canUpgrade: boolean;
  isFreeRoot: boolean;
  lockReasons: string[];
  willSealNodeIds: string[];
}

export interface SkillTreeStateSnapshot {
  totalPoints: number;
  committedSpentPoints: number;
  draftDeltaPoints: number;
  spentPoints: number;
  remainingPoints: number;
  nodeStates: Record<string, ComputedSkillNodeState>;
  newlySealedByDraft: string[];
}

export interface DraftCommitValidationResult {
  valid: boolean;
  errors: string[];
  newlyLockedExclusiveNodes: string[];
  totalCost: number;
}

export interface AggregatedSkillTreeEffects {
  attributeBonuses: Record<SkillAttributeKey, number>;
  statBonuses: Record<SkillStatKey, number>;
  grantedItems: Array<{
    itemId?: string | null;
    itemName: string;
    quantity: number;
    description?: string;
    hitRoll?: string | null;
    damageRoll?: string | null;
    sourceNodeId: string;
  }>;
  grantedSkills: Array<{ skillId?: string | null; skillName: string; sourceNodeId: string }>;
  grantedSpells: Array<{ spellId?: string | null; spellName: string; sourceNodeId: string }>;
  conditionImmunities: Array<{
    conditionId?: string | null;
    conditionName: string;
    sourceNodeId: string;
  }>;
  maxSpellCircleUnlocked: number;
  rollModifiers: Array<{
    scope: SkillRollScope;
    expression: string;
    label: string;
    sourceNodeId: string;
    rank: number;
  }>;
  narrativeEffects: Array<{
    summary: string;
    sourceNodeId: string;
    sourceNodeName: string;
    rank: number;
  }>;
  activeAbilities: Array<{
    nodeId: string;
    name: string;
    description?: string | null;
    icon: string;
    activationType: Exclude<SkillActivationType, "passive">;
    rank: number;
    maxRank: number;
    usesRemaining?: number | null;
    branchName?: string | null;
    branchColor: string;
    resourceConfig: SkillResourceConfig;
    effects: SkillNodeEffect[];
  }>;
}

export interface TreeIntegrityReport {
  valid: boolean;
  hasCycle: boolean;
  cycleNodeIds: string[];
  orphanNodeIds: string[];
  brokenEdgeIds: string[];
  duplicateSlugs: string[];
  warnings: string[];
  errors: string[];
}

export interface SkillTreeBlueprintNode
  extends Omit<SkillTreeNodeDTO, "id" | "treeId" | "templateId"> {
  slug: string;
}

export interface SkillTreeBlueprintEdge {
  sourceSlug: string;
  targetSlug: string;
}

export interface SkillTreeBlueprint {
  name: string;
  description: string;
  layoutMode: SkillTreeLayoutMode;
  pointsPerLevel: number;
  nodes: SkillTreeBlueprintNode[];
  edges: SkillTreeBlueprintEdge[];
}
