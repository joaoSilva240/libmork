// =============================================================================
// Libmork — Resolvedor Bilíngue PT-BR ↔ EN do Catálogo para Árvore de Habilidades
// Mapeia perícias (18), condições (15), itens e magias entre nomes em português
// usados nas Árvores de Habilidades e os registros reais do banco.
// =============================================================================

import { ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { items, skills, spells } from "@/lib/db/schema";

export type CatalogDbClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Normaliza texto removendo acentos, espaços extras e convertendo para minúsculas. */
export function normalizeLookupKey(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Dicionário canônico das 18 perícias base do catálogo (EN) com todos os
 * equivalentes e sinônimos comuns em Português (Brasil).
 */
export const CANONICAL_SKILL_ALIASES: Record<string, string> = {
  // Acrobatics
  acrobatics: "Acrobatics",
  acrobacia: "Acrobatics",
  equilibrio: "Acrobatics",
  // Animal Handling
  "animal handling": "Animal Handling",
  "adestrar animais": "Animal Handling",
  "lidar com animais": "Animal Handling",
  "trato com animais": "Animal Handling",
  adestramento: "Animal Handling",
  // Arcana
  arcana: "Arcana",
  arcanismo: "Arcana",
  ocultismo: "Arcana",
  alquimia: "Arcana",
  "conhecimento arcano": "Arcana",
  // Athletics
  athletics: "Athletics",
  atletismo: "Athletics",
  // Deception
  deception: "Deception",
  enganacao: "Deception",
  blefe: "Deception",
  dissimulacao: "Deception",
  // History
  history: "History",
  historia: "History",
  sociedade: "History",
  erudicao: "History",
  // Insight
  insight: "Insight",
  intuicao: "Insight",
  "sentir motivacao": "Insight",
  // Intimidation
  intimidation: "Intimidation",
  intimidacao: "Intimidation",
  coercao: "Intimidation",
  // Investigation
  investigation: "Investigation",
  investigacao: "Investigation",
  deducao: "Investigation",
  // Medicine
  medicine: "Medicine",
  medicina: "Medicine",
  "primeiros socorros": "Medicine",
  // Nature
  nature: "Nature",
  natureza: "Nature",
  // Perception
  perception: "Perception",
  percepcao: "Perception",
  observacao: "Perception",
  // Performance
  performance: "Performance",
  atuacao: "Performance",
  musica: "Performance",
  arte: "Performance",
  // Persuasion
  persuasion: "Persuasion",
  persuasao: "Persuasion",
  diplomacia: "Persuasion",
  // Religion
  religion: "Religion",
  religiao: "Religion",
  teologia: "Religion",
  // Sleight of Hand
  "sleight of hand": "Sleight of Hand",
  prestidigitacao: "Sleight of Hand",
  ladinagem: "Sleight of Hand",
  gazuas: "Sleight of Hand",
  "maos leves": "Sleight of Hand",
  arrombamento: "Sleight of Hand",
  // Stealth
  stealth: "Stealth",
  furtividade: "Stealth",
  esconder: "Stealth",
  // Survival
  survival: "Survival",
  sobrevivencia: "Survival",
  rastreamento: "Survival",
};

/**
 * Dicionário canônico das 15 condições base do catálogo (EN) com equivalentes em PT-BR.
 */
export const CANONICAL_CONDITION_ALIASES: Record<string, string> = {
  // Blinded
  blinded: "Blinded",
  cego: "Blinded",
  cegado: "Blinded",
  cegueira: "Blinded",
  ofuscado: "Blinded",
  // Charmed
  charmed: "Charmed",
  enfeiticado: "Charmed",
  encantado: "Charmed",
  fascinado: "Charmed",
  // Deafened
  deafened: "Deafened",
  surdo: "Deafened",
  ensurdecido: "Deafened",
  surdez: "Deafened",
  // Exhaustion
  exhaustion: "Exhaustion",
  exaustao: "Exhaustion",
  exausto: "Exhaustion",
  fatigado: "Exhaustion",
  fadiga: "Exhaustion",
  // Frightened
  frightened: "Frightened",
  amedrontado: "Frightened",
  assustado: "Frightened",
  medo: "Frightened",
  apavorado: "Frightened",
  // Grappled
  grappled: "Grappled",
  agarrado: "Grappled",
  // Incapacitated
  incapacitated: "Incapacitated",
  incapacitado: "Incapacitated",
  // Invisible
  invisible: "Invisible",
  invisivel: "Invisible",
  // Paralyzed
  paralyzed: "Paralyzed",
  paralisado: "Paralyzed",
  paralisia: "Paralyzed",
  // Petrified
  petrified: "Petrified",
  petrificado: "Petrified",
  // Poisoned
  poisoned: "Poisoned",
  envenenado: "Poisoned",
  veneno: "Poisoned",
  enjoado: "Poisoned",
  intoxicado: "Poisoned",
  // Prone
  prone: "Prone",
  caido: "Prone",
  prostrado: "Prone",
  derrubado: "Prone",
  // Restrained
  restrained: "Restrained",
  imobilizado: "Restrained",
  contido: "Restrained",
  preso: "Restrained",
  // Stunned
  stunned: "Stunned",
  atordoado: "Stunned",
  confuso: "Stunned",
  // Unconscious
  unconscious: "Unconscious",
  inconsciente: "Unconscious",
  desmaiado: "Unconscious",
};

/**
 * Retorna os nomes candidatos (original + canônico bilíngue) para localizar uma perícia no banco.
 */
export function resolveSkillNameCandidates(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const key = normalizeLookupKey(trimmed);
  const canonical = CANONICAL_SKILL_ALIASES[key];

  const out: string[] = [trimmed];
  if (canonical && canonical.toLowerCase() !== trimmed.toLowerCase()) {
    out.push(canonical);
  }
  return out;
}

/**
 * Resolve uma condição para sua forma canônica (EN para as 15 condições padrão,
 * ou chave normalizada para condições customizadas/homebrew).
 */
export function resolveConditionCanonicalName(name: string): string {
  const key = normalizeLookupKey(name);
  if (!key) return "";
  return CANONICAL_CONDITION_ALIASES[key] ?? key;
}

/**
 * Verifica se o personagem possui imunidade a `conditionName` considerando equivalência PT-BR ↔ EN.
 */
export function isConditionImmune(
  conditionName: string,
  immunities: Array<string | { conditionName: string }>,
): boolean {
  const targetCanonical = resolveConditionCanonicalName(conditionName);
  const targetNormalized = normalizeLookupKey(conditionName);
  if (!targetNormalized) return false;

  for (const entry of immunities) {
    const raw = typeof entry === "string" ? entry : entry.conditionName;
    if (!raw) continue;
    const entryNormalized = normalizeLookupKey(raw);
    const entryCanonical = resolveConditionCanonicalName(raw);
    if (entryNormalized === targetNormalized || entryCanonical === targetCanonical) {
      return true;
    }
  }

  return false;
}

/**
 * Resolve o UUID real de uma perícia no banco usando busca direta por ID ou candidatos bilíngues.
 */
export async function resolveSkillId(
  tx: CatalogDbClient,
  grant: { skillId?: string | null; skillName: string },
): Promise<string | null> {
  if (grant.skillId) return grant.skillId;
  const candidates = resolveSkillNameCandidates(grant.skillName);
  if (candidates.length === 0) return null;

  const [found] = await tx
    .select({ id: skills.id })
    .from(skills)
    .where(or(...candidates.map((cand) => ilike(skills.name, cand))))
    .limit(1);

  return found?.id ?? null;
}

/**
 * Resolve o UUID real de uma magia no banco por ID ou nome (case-insensitive).
 */
export async function resolveSpellId(
  tx: CatalogDbClient,
  grant: { spellId?: string | null; spellName: string },
): Promise<string | null> {
  if (grant.spellId) return grant.spellId;
  const trimmed = grant.spellName.trim();
  if (!trimmed) return null;

  const [found] = await tx
    .select({ id: spells.id })
    .from(spells)
    .where(ilike(spells.name, trimmed))
    .limit(1);

  return found?.id ?? null;
}

/**
 * Localiza um item no catálogo pelo ID ou nome (case-insensitive);
 * se não existir ainda, cria um registro global limpo em `items` para permitir o vínculo.
 */
export async function resolveOrCreateItemForGrant(
  tx: CatalogDbClient,
  grant: { itemId?: string | null; itemName: string; description?: string },
): Promise<string | null> {
  if (grant.itemId) return grant.itemId;
  const trimmed = grant.itemName.trim();
  if (!trimmed) return null;

  const [found] = await tx
    .select({ id: items.id })
    .from(items)
    .where(sql`LOWER(${items.name}) = LOWER(${trimmed})`)
    .limit(1);

  if (found) return found.id;

  const [created] = await tx
    .insert(items)
    .values({
      name: trimmed,
      description: grant.description ?? null,
      campaignId: null,
    })
    .returning({ id: items.id });

  return created?.id ?? null;
}

export { inArray };
