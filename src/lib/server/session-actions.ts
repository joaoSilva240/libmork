import { notifyCharacterXp } from "./push-notifications";
// =============================================================================
// Libmork — Ações de Sessão do Escudo do Mestre (RF-035, RF-049, RF-050)
// =============================================================================
// Aplicação de deltas de HP/Mana/XP (com level-up automático, D-18) e de
// condições sobre personagens/NPCs, registrando tudo em campaign_logs.
// =============================================================================

import { db } from "@/lib/db";
import {
  characters,
  npcs,
  campaignLogs,
  characterConditions,
  conditions,
  characterCampaigns,
  falloutCharacters,
} from "@/lib/db/schema";
import { XP_PER_LEVEL, REFERENCE_MAX_LEVEL } from "@/lib/utils/constants";
import { isRadiationImmune } from "@/lib/systems/fallout/rules";
import type { FalloutOrigin } from "@/lib/systems/fallout/types";
import {
  getFalloutConditionById,
  isFalloutConditionId,
  toFalloutRosterConditions,
} from "@/lib/systems/fallout/conditions";
import { eq, inArray, and } from "drizzle-orm";
import { isConditionImmune } from "@/lib/skill-tree/catalog-resolver";
import {
  getCharacterConditionImmunities,
  reconcileCharacterDerivedStats,
} from "@/lib/server/character-reconciler";

type LogInput = {
  actorType: "character" | "npc" | "system";
  actorId: string | null;
  actorName: string | null;
  actorImageUrl?: string | null;
  action: string;
  description: string | null;
  payload?: Record<string, unknown>;
};

export type ActorUpdateInput = {
  hpDelta?: number;
  manaDelta?: number;
  hitPointsCurrent?: number;
  manaPointsCurrent?: number;
  xpDelta?: number;
  level?: number;
  conditionsAdd?: string[];
  conditionsRemove?: string[];
  ignoreImmunities?: boolean;
  reason?: string;
};

async function writeLog(campaignId: string, userId: string, log: LogInput) {
  const [entry] = await db
    .insert(campaignLogs)
    .values({
      campaignId,
      createdById: userId,
      actorType: log.actorType,
      actorId: log.actorId,
      actorName: log.actorName,
      action: log.action,
      description: log.description,
      payload: {
        actorImageUrl: log.actorImageUrl ?? null,
        ...(log.payload ?? {}),
      },
    })
    .returning();

  return entry;
}

/**
 * Aplica progressão de XP com level-up automático (D-18, RF-035).
 */
function resolveXpProgress(currentXp: number, currentLevel: number, delta: number) {
  let xp = currentXp + delta;
  let level = currentLevel;

  while (xp >= XP_PER_LEVEL) {
    xp -= XP_PER_LEVEL;
    level = Math.min(level + 1, REFERENCE_MAX_LEVEL);
  }

  return { xp, level, leveledUp: level > currentLevel };
}

/**
 * Aplica as mutações do mestre em um PERSONAGEM da campanha e registra logs.
 */
export async function applyCharacterUpdate(
  campaignId: string,
  characterId: string,
  userId: string,
  input: ActorUpdateInput,
) {
  const [character] = await db
    .select()
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) {
    return { error: "Personagem não encontrado" as const };
  }

  const [membership] = await db
    .select({ characterId: characterCampaigns.characterId })
    .from(characterCampaigns)
    .where(
      and(
        eq(characterCampaigns.characterId, characterId),
        eq(characterCampaigns.campaignId, campaignId),
      ),
    )
    .limit(1);
  if (!membership) return { error: "Personagem não pertence à campanha" as const };

  const logs: unknown[] = [];
  const blockedByImmunity: string[] = [];
  let levelChanged = false;

  const setFields: Record<string, unknown> = {};
  const next = {
    hitPointsCurrent: character.hitPointsCurrent,
    manaPointsCurrent: character.manaPointsCurrent,
    xp: character.xp,
    level: character.level,
  };

  if (input.hpDelta !== undefined) {
    const from = next.hitPointsCurrent;
    next.hitPointsCurrent = Math.min(
      Math.max(next.hitPointsCurrent + input.hpDelta, 0),
      character.hitPointsMax,
    );
    setFields.hitPointsCurrent = next.hitPointsCurrent;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: character.imageUrl,
        action: "hp_change",
        description: `HP de ${character.name}: ${from} → ${next.hitPointsCurrent} (${input.hpDelta >= 0 ? "+" : ""}${input.hpDelta})${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.hitPointsCurrent, delta: input.hpDelta },
      }),
    );
  }

  if (input.manaDelta !== undefined) {
    const from = next.manaPointsCurrent;
    next.manaPointsCurrent = Math.min(
      Math.max(next.manaPointsCurrent + input.manaDelta, 0),
      character.manaPointsMax,
    );
    setFields.manaPointsCurrent = next.manaPointsCurrent;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: character.imageUrl,
        action: "mana_change",
        description: `Mana de ${character.name}: ${from} → ${next.manaPointsCurrent} (${input.manaDelta >= 0 ? "+" : ""}${input.manaDelta})${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.manaPointsCurrent, delta: input.manaDelta },
      }),
    );
  }

  if (input.hitPointsCurrent !== undefined) {
    const from = next.hitPointsCurrent;
    next.hitPointsCurrent = Math.min(Math.max(input.hitPointsCurrent, 0), character.hitPointsMax);
    setFields.hitPointsCurrent = next.hitPointsCurrent;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: character.imageUrl,
        action: "hp_change",
        description: `HP de ${character.name}: ${from} → ${next.hitPointsCurrent}${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.hitPointsCurrent },
      }),
    );
  }

  if (input.manaPointsCurrent !== undefined) {
    const from = next.manaPointsCurrent;
    next.manaPointsCurrent = Math.min(
      Math.max(input.manaPointsCurrent, 0),
      character.manaPointsMax,
    );
    setFields.manaPointsCurrent = next.manaPointsCurrent;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: character.imageUrl,
        action: "mana_change",
        description: `Mana de ${character.name}: ${from} → ${next.manaPointsCurrent}${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.manaPointsCurrent },
      }),
    );
  }

  if (input.xpDelta !== undefined && input.xpDelta !== 0) {
    const { xp, level, leveledUp } = resolveXpProgress(next.xp, next.level, input.xpDelta);
    next.xp = xp;
    next.level = level;
    setFields.xp = xp;
    setFields.level = level;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: character.imageUrl,
        action: "xp_gain",
        description: `${character.name} ganhou ${input.xpDelta} XP (agora ${xp}/100)${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { amount: input.xpDelta, xp, level },
      }),
    );
    if (leveledUp) {
      levelChanged = true;
      logs.push(
        await writeLog(campaignId, userId, {
          actorType: "character",
          actorId: characterId,
          actorName: character.name,
          actorImageUrl: character.imageUrl,
          action: "level_up",
          description: `${character.name} subiu para o nível ${level}!`,
          payload: { level },
        }),
      );
    }
  }

  if (input.level !== undefined) {
    const from = next.level;
    next.level = input.level;
    setFields.level = input.level;
    if (input.level !== from) {
      levelChanged = true;
    }
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: character.imageUrl,
        action: "level_change",
        description: `Nível de ${character.name}: ${from} → ${input.level}`,
        payload: { from, to: input.level },
      }),
    );
  }

  if (input.conditionsAdd?.length) {
    const existing = await db
      .select()
      .from(characterConditions)
      .where(
        and(
          eq(characterConditions.characterId, characterId),
          inArray(characterConditions.conditionId, input.conditionsAdd),
        ),
      );

    const existingIds = new Set(existing.map((row) => row.conditionId));
    const toAdd = input.conditionsAdd.filter((id) => !existingIds.has(id));

    if (toAdd.length) {
      const conditionRows = await db.select().from(conditions).where(inArray(conditions.id, toAdd));
      const immunities = input.ignoreImmunities
        ? []
        : await getCharacterConditionImmunities(db, characterId);

      const allowedRows: typeof conditionRows = [];
      for (const condition of conditionRows) {
        if (isConditionImmune(condition.name, immunities)) {
          blockedByImmunity.push(condition.name);
          logs.push(
            await writeLog(campaignId, userId, {
              actorType: "character",
              actorId: characterId,
              actorName: character.name,
              actorImageUrl: character.imageUrl,
              action: "condition_immune",
              description: `${character.name} resistiu à condição "${condition.name}" por imunidade da Árvore de Habilidades.`,
              payload: {
                conditionId: condition.id,
                conditionName: condition.name,
                blockedByImmunity: true,
              },
            }),
          );
        } else {
          allowedRows.push(condition);
        }
      }

      if (allowedRows.length) {
        await db
          .insert(characterConditions)
          .values(allowedRows.map((c) => ({ characterId, conditionId: c.id })));

        for (const condition of allowedRows) {
          logs.push(
            await writeLog(campaignId, userId, {
              actorType: "character",
              actorId: characterId,
              actorName: character.name,
              actorImageUrl: character.imageUrl,
              action: "condition_add",
              description: `Condição "${condition.name}" aplicada em ${character.name}`,
              payload: { conditionId: condition.id, conditionName: condition.name },
            }),
          );
        }
      }
    }
  }

  if (input.conditionsRemove?.length) {
    await db
      .delete(characterConditions)
      .where(
        and(
          eq(characterConditions.characterId, characterId),
          inArray(characterConditions.conditionId, input.conditionsRemove),
        ),
      );

    const conditionRows = await db
      .select()
      .from(conditions)
      .where(inArray(conditions.id, input.conditionsRemove));

    for (const condition of conditionRows) {
      logs.push(
        await writeLog(campaignId, userId, {
          actorType: "character",
          actorId: characterId,
          actorName: character.name,
          actorImageUrl: character.imageUrl,
          action: "condition_remove",
          description: `Condição "${condition.name}" removida de ${character.name}`,
          payload: { conditionId: condition.id, conditionName: condition.name },
        }),
      );
    }
  }

  if (Object.keys(setFields).length) {
    setFields.updatedAt = new Date();
    await db.update(characters).set(setFields).where(eq(characters.id, characterId));
  }

  if (levelChanged) {
    await reconcileCharacterDerivedStats(db, characterId, { overrideLevel: next.level });
  }

  if (input.xpDelta && input.xpDelta > 0)
    await notifyCharacterXp(character.ownerId, characterId, character.name, input.xpDelta);

  const [refreshed] = await db
    .select()
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  return { data: refreshed, logs, blockedByImmunity };
}

/**
 * Aplica as mutações do mestre em um PERSONAGEM Fallout 2d20 da campanha e registra logs.
 */
export async function applyFalloutCharacterUpdate(
  campaignId: string,
  characterId: string,
  userId: string,
  input: ActorUpdateInput,
) {
  const [character] = await db
    .select()
    .from(falloutCharacters)
    .where(and(eq(falloutCharacters.id, characterId), eq(falloutCharacters.campaignId, campaignId)))
    .limit(1);

  if (!character) {
    return { error: "Personagem não está nesta campanha" as const, status: 404 as const };
  }

  if (input.conditionsAdd?.some((id) => !isFalloutConditionId(id))) {
    return {
      error: "Condição inválida para o sistema Fallout 2d20" as const,
      status: 400 as const,
    };
  }

  const logs: unknown[] = [];
  const setFields: Record<string, unknown> = {};
  const effectiveMaxHp = isRadiationImmune(character.origin as FalloutOrigin)
    ? character.hpMax
    : Math.max(0, character.hpMax - character.radiation);

  const next = {
    hpCurrent: character.hpCurrent,
    xp: character.xp,
    level: character.level,
  };

  if (input.hpDelta !== undefined) {
    const from = next.hpCurrent;
    next.hpCurrent = Math.min(Math.max(next.hpCurrent + input.hpDelta, 0), effectiveMaxHp);
    setFields.hpCurrent = next.hpCurrent;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: null,
        action: "hp_change",
        description: `HP de ${character.name}: ${from} → ${next.hpCurrent} (${input.hpDelta >= 0 ? "+" : ""}${input.hpDelta})${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.hpCurrent, delta: input.hpDelta },
      }),
    );
  }

  if (input.hitPointsCurrent !== undefined) {
    const from = next.hpCurrent;
    next.hpCurrent = Math.min(Math.max(input.hitPointsCurrent, 0), effectiveMaxHp);
    setFields.hpCurrent = next.hpCurrent;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: null,
        action: "hp_change",
        description: `HP de ${character.name}: ${from} → ${next.hpCurrent}${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.hpCurrent },
      }),
    );
  }

  if (input.xpDelta !== undefined && input.xpDelta !== 0) {
    next.xp = Math.max(0, next.xp + input.xpDelta);
    setFields.xp = next.xp;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: null,
        action: "xp_gain",
        description: `${character.name} ganhou ${input.xpDelta} XP (total ${next.xp} XP)${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { amount: input.xpDelta, xp: next.xp, level: next.level },
      }),
    );
  }

  if (input.level !== undefined) {
    const from = next.level;
    next.level = Math.max(1, input.level);
    setFields.level = next.level;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "character",
        actorId: characterId,
        actorName: character.name,
        actorImageUrl: null,
        action: "level_change",
        description: `Nível de ${character.name}: ${from} → ${next.level}`,
        payload: { from, to: next.level },
      }),
    );
  }

  const currentConditions = Array.isArray((character as { conditions?: unknown }).conditions)
    ? [...(character as { conditions: string[] }).conditions]
    : [];
  let nextConditions = [...currentConditions];
  let conditionsChanged = false;

  if (input.conditionsAdd?.length) {
    const seen = new Set(nextConditions);
    const toAdd: string[] = [];
    for (const condId of input.conditionsAdd) {
      if (!seen.has(condId)) {
        seen.add(condId);
        nextConditions.push(condId);
        toAdd.push(condId);
      }
    }
    if (toAdd.length > 0) {
      conditionsChanged = true;
      for (const condId of toAdd) {
        const condName = getFalloutConditionById(condId)?.name ?? condId;
        logs.push(
          await writeLog(campaignId, userId, {
            actorType: "character",
            actorId: characterId,
            actorName: character.name,
            actorImageUrl: null,
            action: "condition_add",
            description: `Condição "${condName}" aplicada em ${character.name}`,
            payload: { conditionId: condId, conditionName: condName },
          }),
        );
      }
    }
  }

  if (input.conditionsRemove?.length) {
    const removeSet = new Set(input.conditionsRemove);
    const removedIds = nextConditions.filter((id) => removeSet.has(id));
    if (removedIds.length > 0) {
      nextConditions = nextConditions.filter((id) => !removeSet.has(id));
      conditionsChanged = true;
      for (const condId of removedIds) {
        const condName = getFalloutConditionById(condId)?.name ?? condId;
        logs.push(
          await writeLog(campaignId, userId, {
            actorType: "character",
            actorId: characterId,
            actorName: character.name,
            actorImageUrl: null,
            action: "condition_remove",
            description: `Condição "${condName}" removida de ${character.name}`,
            payload: { conditionId: condId, conditionName: condName },
          }),
        );
      }
    }
  }

  if (conditionsChanged) {
    setFields.conditions = nextConditions;
  }

  if (Object.keys(setFields).length) {
    setFields.updatedAt = new Date();
    await db
      .update(falloutCharacters)
      .set(setFields)
      .where(
        and(eq(falloutCharacters.id, characterId), eq(falloutCharacters.campaignId, campaignId)),
      );
  }

  if (input.xpDelta && input.xpDelta > 0)
    await notifyCharacterXp(
      character.ownerId,
      characterId,
      character.name,
      input.xpDelta,
      "/player",
    );

  const [refreshed] = await db
    .select()
    .from(falloutCharacters)
    .where(eq(falloutCharacters.id, characterId))
    .limit(1);

  const finalRow = refreshed ?? character;
  const finalConditions = Array.isArray((finalRow as { conditions?: unknown }).conditions)
    ? (finalRow as { conditions: string[] }).conditions
    : nextConditions;

  return {
    data: {
      ...finalRow,
      hitPointsCurrent: finalRow.hpCurrent,
      hitPointsMax: finalRow.hpMax,
      manaPointsCurrent: 0,
      manaPointsMax: 0,
      conditions: toFalloutRosterConditions(finalConditions),
      system: "fallout_2d20",
    },
    logs,
  };
}

/**
 * Aplica as mutações do mestre em um NPC da campanha e registra logs.
 */
export async function applyNpcUpdate(
  campaignId: string,
  npcId: string,
  userId: string,
  input: ActorUpdateInput,
) {
  const [npc] = await db.select().from(npcs).where(eq(npcs.id, npcId)).limit(1);

  if (!npc) {
    return { error: "NPC não encontrado" as const };
  }

  const logs: unknown[] = [];
  const blockedByImmunity: string[] = [];
  let levelChanged = false;

  const setFields: Record<string, unknown> = {};
  const next = {
    hitPoints: npc.hitPoints,
    manaPoints: npc.manaPoints,
    xp: npc.xp,
    level: npc.level,
  };

  if (input.hpDelta !== undefined) {
    const from = next.hitPoints;
    next.hitPoints = Math.min(Math.max(next.hitPoints + input.hpDelta, 0), npc.hitPointsMax);
    setFields.hitPoints = next.hitPoints;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "npc",
        actorId: npcId,
        actorName: npc.name,
        actorImageUrl: npc.imageUrl,
        action: "hp_change",
        description: `HP de ${npc.name}: ${from} → ${next.hitPoints} (${input.hpDelta >= 0 ? "+" : ""}${input.hpDelta})${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.hitPoints, delta: input.hpDelta },
      }),
    );
  }

  if (input.manaDelta !== undefined) {
    const from = next.manaPoints;
    next.manaPoints = Math.min(Math.max(next.manaPoints + input.manaDelta, 0), npc.manaPointsMax);
    setFields.manaPoints = next.manaPoints;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "npc",
        actorId: npcId,
        actorName: npc.name,
        actorImageUrl: npc.imageUrl,
        action: "mana_change",
        description: `Mana de ${npc.name}: ${from} → ${next.manaPoints} (${input.manaDelta >= 0 ? "+" : ""}${input.manaDelta})${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.manaPoints, delta: input.manaDelta },
      }),
    );
  }

  if (input.hitPointsCurrent !== undefined) {
    const from = next.hitPoints;
    next.hitPoints = Math.min(Math.max(input.hitPointsCurrent, 0), npc.hitPointsMax);
    setFields.hitPoints = next.hitPoints;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "npc",
        actorId: npcId,
        actorName: npc.name,
        actorImageUrl: npc.imageUrl,
        action: "hp_change",
        description: `HP de ${npc.name}: ${from} → ${next.hitPoints}${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.hitPoints },
      }),
    );
  }

  if (input.manaPointsCurrent !== undefined) {
    const from = next.manaPoints;
    next.manaPoints = Math.min(Math.max(input.manaPointsCurrent, 0), npc.manaPointsMax);
    setFields.manaPoints = next.manaPoints;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "npc",
        actorId: npcId,
        actorName: npc.name,
        actorImageUrl: npc.imageUrl,
        action: "mana_change",
        description: `Mana de ${npc.name}: ${from} → ${next.manaPoints}${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { from, to: next.manaPoints },
      }),
    );
  }

  if (input.xpDelta !== undefined && input.xpDelta !== 0) {
    const { xp, level, leveledUp } = resolveXpProgress(next.xp, next.level, input.xpDelta);
    next.xp = xp;
    next.level = level;
    setFields.xp = xp;
    setFields.level = level;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "npc",
        actorId: npcId,
        actorName: npc.name,
        actorImageUrl: npc.imageUrl,
        action: "xp_gain",
        description: `${npc.name} ganhou ${input.xpDelta} XP (agora ${xp}/100)${input.reason ? ` — ${input.reason}` : ""}`,
        payload: { amount: input.xpDelta, xp, level },
      }),
    );
    if (leveledUp) {
      logs.push(
        await writeLog(campaignId, userId, {
          actorType: "npc",
          actorId: npcId,
          actorName: npc.name,
          actorImageUrl: npc.imageUrl,
          action: "level_up",
          description: `${npc.name} subiu para o nível ${level}!`,
          payload: { level },
        }),
      );
    }
  }

  if (input.level !== undefined) {
    const from = next.level;
    next.level = input.level;
    setFields.level = input.level;
    logs.push(
      await writeLog(campaignId, userId, {
        actorType: "npc",
        actorId: npcId,
        actorName: npc.name,
        actorImageUrl: npc.imageUrl,
        action: "level_change",
        description: `Nível de ${npc.name}: ${from} → ${input.level}`,
        payload: { from, to: input.level },
      }),
    );
  }

  if (Object.keys(setFields).length) {
    setFields.updatedAt = new Date();
    await db.update(npcs).set(setFields).where(eq(npcs.id, npcId));
  }

  const [refreshed] = await db.select().from(npcs).where(eq(npcs.id, npcId)).limit(1);

  return { data: refreshed, logs };
}

/**
 * Resolve a imagem do ator para o avatar registrado no log.
 */
async function resolveActorImageUrl(
  actorType: "character" | "npc",
  actorId: string,
): Promise<string | null> {
  const table = actorType === "character" ? characters : npcs;
  const [row] = await db
    .select({ imageUrl: table.imageUrl })
    .from(table)
    .where(eq(table.id, actorId))
    .limit(1);

  return row?.imageUrl ?? null;
}

/**
 * Cria uma requisição de rolagem no log da campanha (RF-041).
 */
export async function createRollRequest(
  campaignId: string,
  userId: string,
  input: {
    actorType: "character" | "npc";
    actorId: string;
    actorName: string;
    rollExpression: string;
    reason?: string;
  },
) {
  const actorImageUrl = await resolveActorImageUrl(input.actorType, input.actorId);

  return writeLog(campaignId, userId, {
    actorType: input.actorType,
    actorId: input.actorId,
    actorName: input.actorName,
    actorImageUrl,
    action: "roll_request",
    description: `${input.actorName} deve rolar ${input.rollExpression}${input.reason ? ` (${input.reason})` : ""}`,
    payload: { rollExpression: input.rollExpression, reason: input.reason ?? null, result: null },
  });
}

/**
 * Preenche o resultado de uma rolagem requisitada (RF-041).
 */
export async function fillRollResult(logId: string, result: number, description?: string) {
  const [log] = await db.select().from(campaignLogs).where(eq(campaignLogs.id, logId)).limit(1);

  if (!log || log.action !== "roll_request") {
    return { error: "Rolagem não encontrada" as const };
  }

  const rollExpression = ((log.payload as Record<string, unknown>).rollExpression as string) ?? "—";

  const [updated] = await db
    .update(campaignLogs)
    .set({
      action: "roll_result",
      description:
        description ?? `${log.actorName ?? "Alguém"} rolou ${rollExpression} e obteve ${result}`,
      payload: { ...(log.payload as Record<string, unknown>), result },
    })
    .where(eq(campaignLogs.id, logId))
    .returning();

  return { data: updated };
}
