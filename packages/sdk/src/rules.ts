import { z } from "zod";

/** Níveis de isolamento de segurança para execução de regras de plugin. */
export const PLUGIN_SECURITY_LEVELS = ["level1_declarative", "level2_worker"] as const;
export type PluginSecurityLevel = (typeof PLUGIN_SECURITY_LEVELS)[number];

export const pluginSecurityLevelSchema = z.enum(PLUGIN_SECURITY_LEVELS);

/** Especificação de sandbox/isolamento declarada pelo adaptador de regras. */
export interface PluginSecuritySpec {
  level: PluginSecurityLevel;
  workerTimeoutMs?: number;
  maxMemoryMb?: number;
  requiresAdminOptIn?: boolean;
}

export const pluginSecuritySpecSchema: z.ZodType<PluginSecuritySpec> = z.object({
  level: pluginSecurityLevelSchema,
  workerTimeoutMs: z.number().int().positive().optional(),
  maxMemoryMb: z.number().int().positive().optional(),
  requiresAdminOptIn: z.boolean().optional(),
});

/** Configuração padrão de segurança: validação declarativa no servidor e cálculo no cliente. */
export const DEFAULT_PLUGIN_SECURITY_SPEC: PluginSecuritySpec = {
  level: "level1_declarative",
  requiresAdminOptIn: false,
};

/** Tonalidades semânticas aceitas nos badges de recurso projetados pelo plugin. */
export const RESOURCE_BADGE_TONES = [
  "neutral",
  "danger",
  "info",
  "warning",
  "success",
  "accent",
] as const;
export type ResourceBadgeTone = (typeof RESOURCE_BADGE_TONES)[number];

/** Recurso numérico exibido pelo Core em cards, roster e carrossel. */
export interface ResourceBadge {
  id: string;
  label: string;
  shortLabel?: string;
  current: number;
  max?: number;
  unit?: string;
  tone?: ResourceBadgeTone;
  color?: string;
  primary?: boolean;
}

export const resourceBadgeSchema: z.ZodType<ResourceBadge> = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1),
  shortLabel: z.string().trim().min(1).optional(),
  current: z.number().finite(),
  max: z.number().finite().optional(),
  unit: z.string().trim().min(1).optional(),
  tone: z.enum(RESOURCE_BADGE_TONES).optional(),
  color: z.string().trim().min(1).optional(),
  primary: z.boolean().optional(),
});

/** Níveis de severidade de condição para destaque visual no Core. */
export const CONDITION_SEVERITIES = ["info", "minor", "major", "critical"] as const;
export type ConditionSeverity = (typeof CONDITION_SEVERITIES)[number];

/** Resumo de condição ativa em uma ficha projetada para o Core. */
export interface ConditionSummary {
  id: string;
  name: string;
  icon?: string;
  severity?: ConditionSeverity;
  permanent?: boolean;
  value?: number;
  description?: string;
}

export const conditionSummarySchema: z.ZodType<ConditionSummary> = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  icon: z.string().trim().min(1).optional(),
  severity: z.enum(CONDITION_SEVERITIES).optional(),
  permanent: z.boolean().optional(),
  value: z.number().finite().optional(),
  description: z.string().trim().min(1).optional(),
});

/** Estado vital normalizado de um personagem para cards e listagens do Core. */
export const CHARACTER_LIFE_STATUSES = [
  "alive",
  "falling",
  "unconscious",
  "dead",
  "reborn",
  "unknown",
] as const;
export type CharacterLifeStatus = (typeof CHARACTER_LIFE_STATUSES)[number];

/** Projeção agnóstica de uma ficha usada pelo Core sem conhecer o schema interno do sistema. */
export interface CharacterSummary {
  name: string;
  subtitle?: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  level?: number;
  resources: ResourceBadge[];
  conditions: ConditionSummary[];
  status?: CharacterLifeStatus;
  tags?: string[];
}

export const characterSummarySchema: z.ZodType<CharacterSummary> = z.object({
  name: z.string().trim().min(1),
  subtitle: z.string().trim().min(1).optional(),
  avatarUrl: z.string().nullable().optional(),
  bannerUrl: z.string().nullable().optional(),
  level: z.number().finite().optional(),
  resources: z.array(resourceBadgeSchema),
  conditions: z.array(conditionSummarySchema),
  status: z.enum(CHARACTER_LIFE_STATUSES).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
});

/** Contexto opcional fornecido ao cálculo de atributos derivados. */
export interface RulesComputeContext {
  campaignId?: string;
  systemId?: string;
  campaignState?: Record<string, unknown>;
  modifiers?: Record<string, number>;
  options?: Record<string, unknown>;
}

/** Resultado individual de um dado em uma rolagem. */
export interface RollDieResult {
  sides: number;
  value: number;
  kept?: boolean;
  critical?: boolean;
  metadata?: Record<string, unknown>;
}

/** Parâmetros genéricos para solicitação de rolagem no adaptador de regras. */
export interface RollInput {
  expression?: string;
  kind?: string;
  pool?: number;
  sides?: number;
  modifier?: number;
  difficulty?: number;
  advantage?: boolean;
  disadvantage?: boolean;
  metadata?: Record<string, unknown>;
}

/** Graus de sucesso estruturados suportados pelo Core e sistemas táticos (ex.: PF2e). */
export type DegreeOfSuccess = "critical_success" | "success" | "failure" | "critical_failure";

/** Saída padronizada de uma rolagem executada pelo plugin. */
export interface RollResult {
  total: number;
  dice: RollDieResult[];
  success?: boolean;
  degree?: DegreeOfSuccess;
  details: string;
  expression?: string;
  metadata?: Record<string, unknown>;
}

/** Contexto de execução passado para `resolveAction`. */
export interface RulesActionContext<TData = Record<string, unknown>> {
  characterId?: string;
  campaignId?: string;
  actorId?: string;
  actorRole?: "player" | "master" | "system";
  data?: TData;
  campaignState?: Record<string, unknown>;
  random?: () => number;
  metadata?: Record<string, unknown>;
}

/** Resultado padronizado da resolução de uma ação de regra. */
export interface RulesActionResult<TData = Record<string, unknown>> {
  success: boolean;
  data?: TData;
  roll?: RollResult;
  logPayload?: Record<string, unknown>;
  summary?: CharacterSummary;
  message?: string;
  errors?: string[];
}

/** Reação defensiva usada em combates táticos compatíveis com `D20CombatAdapter`. */
export type D20DefenseReaction = "dodge" | "block";

/** Parâmetros de resolução de ataque para motores d20 com economia de 3 ações. */
export interface D20AttackParams {
  rawDamage: number;
  reaction: D20DefenseReaction;
  attackRoll: number;
  defenseValue: number;
  vigor: number;
  level: number;
  isPhysical: boolean;
  naturalRoll?: number;
  shieldHardness?: number;
  metadata?: Record<string, unknown>;
}

/** Resultado da resolução de ataque de um adaptador d20. */
export interface D20AttackResult {
  degree?: DegreeOfSuccess;
  hit: boolean;
  damageTaken: number;
  blocked: number;
  details: string;
}

/**
 * Adaptador opcional para sistemas que compartilham o motor de combate tático
 * de 3 ações do Core (como Libmork e Pathfinder 2e).
 */
export interface D20CombatAdapter<TData = Record<string, unknown>> {
  actionsPerTurn: number;
  getInitiativeModifier(data: TData): number;
  getDefenseValue(data: TData, options?: Record<string, unknown>): number;
  getBlockValue?(data: TData): number;
  getActionCost?(actionKind: string, payload?: Record<string, unknown>): number;
  resolveAttack(params: D20AttackParams): D20AttackResult;
  getMultipleAttackPenalty?(attackIndex: number, isAgile?: boolean): number;
}

/**
 * Contrato principal de regras de um plugin baseado em capacidades.
 * Substitui interfaces monolíticas acopladas ao d20.
 */
export interface RulesEngineAdapter<
  TData = Record<string, unknown>,
  TDerived = Record<string, unknown>,
> {
  systemId: string;
  securityLevel?: PluginSecurityLevel;
  security?: PluginSecuritySpec;
  characterSchema: z.ZodType<TData>;
  computeDerived(data: TData, ctx?: RulesComputeContext): TDerived;
  roll(input: RollInput): RollResult | Promise<RollResult>;
  resolveAction(
    action: string,
    payload: Record<string, unknown>,
    ctx?: RulesActionContext<TData>,
  ): RulesActionResult<TData> | Promise<RulesActionResult<TData>>;
  projectSummary(data: TData, derived?: TDerived): CharacterSummary;
  d20Combat?: D20CombatAdapter<TData>;
}
