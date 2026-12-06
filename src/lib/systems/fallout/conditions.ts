// =============================================================================
// Libmork — Sistema Fallout 2d20: Condições Oficiais
// Alinhado 1:1 com os ícones em public/assets/conditions/ e conditionIcons.ts.
// =============================================================================

export const FALLOUT_2D20_CONDITIONS = [
  { id: "bleeding", name: "Sangrando" },
  { id: "blind", name: "Cego" },
  { id: "burning", name: "Em Chamas" },
  { id: "dead", name: "Morto" },
  { id: "deaf", name: "Surdo" },
  { id: "diseased", name: "Doente" },
  { id: "drugged", name: "Drogado" },
  { id: "injured", name: "Ferido" },
  { id: "poisoned", name: "Envenenado" },
  { id: "prone", name: "Caído" },
  { id: "radiation", name: "Irradiado" },
  { id: "restrained", name: "Imobilizado" },
  { id: "stunned", name: "Atordoado" },
  { id: "unconscious", name: "Inconsciente" },
] as const;

export type FalloutConditionId = (typeof FALLOUT_2D20_CONDITIONS)[number]["id"];

const CONDITION_MAP = new Map<string, (typeof FALLOUT_2D20_CONDITIONS)[number]>(
  FALLOUT_2D20_CONDITIONS.map((c) => [c.id, c]),
);

export function isFalloutConditionId(value: string): value is FalloutConditionId {
  return CONDITION_MAP.has(value);
}

export function getFalloutConditionById(id: string) {
  return CONDITION_MAP.get(id);
}

export interface FalloutRosterCondition {
  junctionId: string;
  conditionId: string;
  conditionName: string;
  permanent: boolean;
}

export function toFalloutRosterConditions(ids: readonly string[]): FalloutRosterCondition[] {
  const result: FalloutRosterCondition[] = [];
  for (const id of ids) {
    const cond = CONDITION_MAP.get(id);
    if (!cond) continue;
    result.push({
      junctionId: cond.id,
      conditionId: cond.id,
      conditionName: cond.name,
      permanent: false,
    });
  }
  return result;
}
