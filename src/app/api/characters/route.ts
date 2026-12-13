// =============================================================================
// Libmork — API Route: Listar e Criar Personagens (RF-006)
// =============================================================================

import { initialRanks, pf2eStats } from "@/lib/engine/pf2e-character";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  characters,
  characterCampaigns,
  campaigns,
  rpgRaces,
  rpgClasses,
  items,
  characterItems,
  characterSpells,
  characterSkills,
} from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { createCharacterSchema } from "@/lib/validators/character";
import {
  getDerivedStats,
  getHeritageHitPointsMax,
  getActiveHeritageBonuses,
  normalizeAttributeMap,
  transitionRaceHeritageAttributes,
} from "@/lib/engine/attributes";
import { eq, sql } from "drizzle-orm";
import { logger } from "@/lib/logger";
import { computeSkillTreeEffects } from "@/lib/skill-tree/engine";
import {
  applySkillTreeAttributeDelta,
  createEmptyAggregatedEffects,
  getOrCreateClassSkillTree,
  loadCharacterAllocations,
} from "@/lib/server/skill-tree-service";
import {
  ensureRootSkillNodeAllocated,
  reconcileCharacterDerivedStats,
  syncCharacterSkillGrants,
} from "@/lib/server/character-reconciler";

/**
 * GET /api/characters
 * Lista todos os personagens do usuário autenticado.
 */
export async function GET() {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const userCharacters = await db
      .select({
        id: characters.id,
        ownerId: characters.ownerId,
        classId: characters.classId,
        raceId: characters.raceId,
        activeHeritages: characters.activeHeritages,
        name: characters.name,
        imageUrl: characters.imageUrl,
        hitPointsMax: characters.hitPointsMax,
        hitPointsCurrent: characters.hitPointsCurrent,
        manaPointsMax: characters.manaPointsMax,
        manaPointsCurrent: characters.manaPointsCurrent,
        attributes: characters.attributes,
        level: characters.level,
        xp: characters.xp,
        block: characters.block,
        deathStatus: characters.deathStatus,
        deathSuccesses: characters.deathSuccesses,
        deathFailures: characters.deathFailures,
        coins: characters.coins,
        createdAt: characters.createdAt,
        updatedAt: characters.updatedAt,
        className: rpgClasses.name,
        raceName: rpgRaces.name,
        campaignId: campaigns.id,
        campaignName: campaigns.name,
      })
      .from(characters)
      .leftJoin(rpgClasses, eq(characters.classId, rpgClasses.id))
      .leftJoin(rpgRaces, eq(characters.raceId, rpgRaces.id))
      .leftJoin(characterCampaigns, eq(characters.id, characterCampaigns.characterId))
      .leftJoin(campaigns, eq(characterCampaigns.campaignId, campaigns.id))
      .where(eq(characters.ownerId, session.user.id));

    return NextResponse.json({
      success: true,
      data: userCharacters,
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar personagens");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/characters
 * Cria um novo personagem para o usuário autenticado.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();

    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const body = await request.json();
    const validation = createCharacterSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados inválidos",
          errors: validation.error.issues,
        },
        { status: 400 },
      );
    }

    const {
      name,
      classId,
      imageUrl,
      attributes,
      pf2e,
      campaignId,
      raceId,
      activeHeritages,
      items: itemsInput,
      spells: spellsInput,
      skills: skillsInput,
    } = validation.data;

    let heritageBonuses = { hitPointsBonus: 0, attributeBonuses: {} };
    if (activeHeritages.length > 0) {
      if (!raceId) {
        return NextResponse.json(
          { success: false, error: "Heranças ativas exigem uma raça selecionada" },
          { status: 400 },
        );
      }

      const [race] = await db
        .select({
          heritages: rpgRaces.heritages,
        })
        .from(rpgRaces)
        .where(eq(rpgRaces.id, raceId));
      if (!race) {
        return NextResponse.json(
          { success: false, error: "Raça selecionada não encontrada" },
          { status: 400 },
        );
      }

      try {
        heritageBonuses = getActiveHeritageBonuses(race.heritages, activeHeritages);
      } catch (error) {
        return NextResponse.json(
          { success: false, error: error instanceof Error ? error.message : "Heranças inválidas" },
          { status: 400 },
        );
      }
    }

    // Aceita tanto as chaves do Libmork quanto as canônicas do Pathfinder 2e,
    // persistindo sempre no formato do Libmork usado pelo motor de regras.
    const finalAttributes = normalizeAttributeMap(attributes ?? {});
    const effectiveAttributes = transitionRaceHeritageAttributes(
      finalAttributes,
      {},
      heritageBonuses.attributeBonuses,
    );
    const derived = pf2e
      ? pf2eStats(effectiveAttributes, 1, pf2e)
      : getDerivedStats(effectiveAttributes, 1);
    const hitPointsMax = pf2e
      ? derived.hitPointsMax
      : getHeritageHitPointsMax(effectiveAttributes, 1, heritageBonuses.hitPointsBonus);

    const classTree = classId ? await getOrCreateClassSkillTree(classId, campaignId ?? null) : null;

    const newCharacter = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(characters)
        .values({
          ownerId: session.user.id,
          name,
          description: validation.data.description ?? null,
          classId: classId || null,
          raceId: raceId || null,
          activeHeritages,
          imageUrl: imageUrl || null,
          attributes: effectiveAttributes,
          pf2e: pf2e ? { ...pf2e, ranks: initialRanks(pf2e) } : null,
          hitPointsMax,
          hitPointsCurrent: hitPointsMax,
          manaPointsMax: derived.manaPointsMax,
          manaPointsCurrent: derived.manaPointsMax,
          block: derived.block,
          level: 1,
          xp: 0,
          deathStatus: "alive",
          deathSuccesses: 0,
          deathFailures: 0,
        })
        .returning();

      // Vínculo com campanha (se informado)
      if (campaignId) {
        await tx.insert(characterCampaigns).values({
          campaignId,
          characterId: created.id,
          origin: "player_created",
          approvalStatus: "approved",
        });
      }

      // Perícias selecionadas (marcar como treinadas)
      if (skillsInput && skillsInput.length > 0) {
        await tx.insert(characterSkills).values(
          skillsInput.map((skillId) => ({
            characterId: created.id,
            skillId,
            trained: true,
          })),
        );
      }

      // Magias selecionadas
      if (spellsInput && spellsInput.length > 0) {
        await tx.insert(characterSpells).values(
          spellsInput.map((spellId) => ({
            characterId: created.id,
            spellId,
          })),
        );
      }

      // Itens Manuais (se fornecidos pelo frontend)
      if (itemsInput && itemsInput.length > 0) {
        await tx.insert(characterItems).values(
          itemsInput.map((item) => ({
            characterId: created.id,
            itemId: item.itemId,
            quantity: item.quantity,
          })),
        );
      }

      // Itens Iniciais da Classe (Atribuição Automática)
      if (classId) {
        const [rpgClass] = await tx
          .select({ initialItems: rpgClasses.initialItems })
          .from(rpgClasses)
          .where(eq(rpgClasses.id, classId));

        if (rpgClass && Array.isArray(rpgClass.initialItems) && rpgClass.initialItems.length > 0) {
          const initialItemsList = rpgClass.initialItems as Array<{
            item_id?: string | null;
            name: string;
            quantity: number;
            description?: string;
            hitRoll?: string | null;
            damageRoll?: string | null;
          }>;

          for (const initItem of initialItemsList) {
            if (!initItem.name) continue;

            let targetItemId: string | null = initItem.item_id || null;

            // Se não tiver item_id, busca na biblioteca de itens pelo nome (case-insensitive)
            if (!targetItemId) {
              const [foundItem] = await tx
                .select({ id: items.id })
                .from(items)
                .where(sql`LOWER(${items.name}) = LOWER(${initItem.name})`)
                .limit(1);

              if (foundItem) {
                targetItemId = foundItem.id;
              } else {
                // Cria o item na biblioteca se não existir (somente dados bibliográficos)
                const [newItem] = await tx
                  .insert(items)
                  .values({
                    name: initItem.name,
                    description: initItem.description || null,
                    campaignId: null,
                  })
                  .returning({ id: items.id });
                targetItemId = newItem.id;
              }
            }

            if (targetItemId) {
              // Persiste fórmulas no vínculo character_items
              await tx
                .insert(characterItems)
                .values({
                  characterId: created.id,
                  itemId: targetItemId,
                  quantity: initItem.quantity || 1,
                  hitRoll: initItem.hitRoll || null,
                  damageRoll: initItem.damageRoll || null,
                })
                .onConflictDoNothing();
            }
          }
        }
      }

      // Nó Raiz gratuito da Árvore de Habilidades (Nv 1) + Grants + Reconciliação de Stats
      if (classTree) {
        await ensureRootSkillNodeAllocated(tx, created.id, classTree, 1);
        const rootAllocations = await loadCharacterAllocations(tx, created.id, classTree.id);
        if (rootAllocations.length > 0) {
          const rootEffects = computeSkillTreeEffects(classTree.nodes, rootAllocations);
          await applySkillTreeAttributeDelta(
            tx,
            created.id,
            createEmptyAggregatedEffects(),
            rootEffects,
          );
          await syncCharacterSkillGrants(tx, created.id, classTree, rootAllocations);
          const reconciled = await reconcileCharacterDerivedStats(tx, created.id);
          if (reconciled) {
            return reconciled;
          }
        }
      }

      return created;
    });

    return NextResponse.json(
      {
        success: true,
        data: newCharacter,
      },
      { status: 201 },
    );
  } catch (error) {
    logger.error({ err: error }, "Erro ao criar personagem");
    return NextResponse.json(
      { success: false, error: "Erro interno do servidor" },
      { status: 500 },
    );
  }
}
