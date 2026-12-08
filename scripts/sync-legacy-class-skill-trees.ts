// =============================================================================
// Libmork — Script Idempotente de Implantação Legada: Árvores de Habilidades
// 1. Garante `initial_items` de todas as classes na tabela `items` (item_id preenchido)
// 2. Compila e sincroniza árvores híbridas reais para todas as classes existentes
//    preservando UUIDs por `slug` (não quebra alocações em `character_skill_nodes`)
// 3. Popula de forma idempotente os 24 `ability_templates` iniciais do catálogo
// 4. Sincroniza Nó Raiz (Nv 1), `character_skill_grants` e stats derivados dos personagens
//
// Uso:
//   npm run db:sync-class-trees            (executa sincronização completa)
//   npm run db:sync-class-trees -- --dry-run (valida compilação sem alterar o banco)
// =============================================================================

import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  abilityTemplates,
  characters,
  classLevelBenefits,
  rpgClasses,
} from "@/lib/db/schema";
import { compileClassSkillTreeFromBenefits } from "@/lib/skill-tree/benefit-compiler";
import { detectCycle } from "@/lib/skill-tree/engine";
import { INITIAL_ABILITY_TEMPLATES } from "@/lib/skill-tree/initial-ability-templates";
import {
  ensureClassInitialItemsInLibrary,
  findExistingClassSkillTree,
  loadCharacterAllocations,
  replaceClassSkillTree,
} from "@/lib/server/skill-tree-service";
import {
  ensureRootSkillNodeAllocated,
  reconcileCharacterDerivedStats,
  syncCharacterSkillGrants,
} from "@/lib/server/character-reconciler";
import type { ClassLevelBenefit, InitialItem } from "@/types";

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log(
    `[sync-class-trees] Iniciando sincronização idempotente (${isDryRun ? "DRY-RUN — sem mutações no banco" : "MODO REAL"})...`,
  );

  // 1. Carregar todas as classes da biblioteca
  const allClasses = await db.select().from(rpgClasses).orderBy(asc(rpgClasses.name));
  console.log(`[sync-class-trees] Classes encontradas em rpg_classes: ${allClasses.length}`);

  let syncedTreesCount = 0;
  let fixedItemsCount = 0;
  let totalNodesCompiled = 0;

  for (const cls of allClasses) {
    const benefitsRows = await db
      .select()
      .from(classLevelBenefits)
      .where(eq(classLevelBenefits.classId, cls.id))
      .orderBy(asc(classLevelBenefits.level));

    const mappedBenefits = benefitsRows.map((b) => ({
      level: b.level,
      benefits: (b.benefits as ClassLevelBenefit) ?? {},
    }));

    const blueprint = compileClassSkillTreeFromBenefits(
      { name: cls.name, description: cls.description },
      mappedBenefits,
      { mode: "hybrid" },
    );

    const cycleCheck = detectCycle(
      blueprint.nodes.map((n) => ({ id: n.slug })),
      blueprint.edges.map((e) => ({ sourceNodeId: e.sourceSlug, targetNodeId: e.targetSlug })),
    );
    if (cycleCheck.hasCycle) {
      throw new Error(
        `Ciclo detectado ao compilar árvore da classe "${cls.name}": ${cycleCheck.cycleNodeIds.join(", ")}`,
      );
    }

    totalNodesCompiled += blueprint.nodes.length;

    const rawInitialItems = Array.isArray(cls.initialItems)
      ? (cls.initialItems as InitialItem[])
      : [];
    const missingItemIds = rawInitialItems.filter((i) => i?.name && !i.item_id).length;

    if (isDryRun) {
      console.log(
        `  [DRY-RUN] Classe "${cls.name}": ${blueprint.nodes.length} nós, ${blueprint.edges.length} arestas, ${missingItemIds} item(ns) inicial(is) sem item_id.`,
      );
      syncedTreesCount++;
      fixedItemsCount += missingItemIds;
      continue;
    }

    // 1a. Garante todos os initialItems na tabela items
    if (rawInitialItems.length > 0) {
      const resolvedItems = await db.transaction((tx) =>
        ensureClassInitialItemsInLibrary(tx, rawInitialItems),
      );
      const changed =
        resolvedItems.length !== rawInitialItems.length ||
        resolvedItems.some((item, idx) => item.item_id !== rawInitialItems[idx]?.item_id);

      if (changed) {
        await db
          .update(rpgClasses)
          .set({ initialItems: resolvedItems })
          .where(eq(rpgClasses.id, cls.id));
        fixedItemsCount += missingItemIds || resolvedItems.length;
      }
    }

    // 1b. Sincroniza a árvore híbrida preservando UUIDs por slug
    await replaceClassSkillTree(
      cls.id,
      {
        classId: cls.id,
        campaignId: null,
        name: blueprint.name,
        description: blueprint.description,
        layoutMode: blueprint.layoutMode,
        pointsPerLevel: blueprint.pointsPerLevel,
        pointsByLevel: null,
        isPublished: true,
        nodes: blueprint.nodes.map((n) => ({
          slug: n.slug,
          name: n.name,
          description: n.description ?? null,
          icon: n.icon,
          nodeType: n.nodeType,
          branchName: n.branchName ?? null,
          branchColor: n.branchColor,
          x: n.x,
          y: n.y,
          tier: n.tier,
          minLevel: n.minLevel,
          pointCost: n.pointCost,
          maxRank: n.maxRank,
          exclusiveGroup: n.exclusiveGroup ?? null,
          prerequisiteMode: n.prerequisiteMode,
          activationType: n.activationType,
          resourceConfig: n.resourceConfig,
          effects: n.effects,
        })),
        edges: blueprint.edges,
      },
      null,
    );
    syncedTreesCount++;
  }

  // 2. Upsert idempotente dos 24 ability_templates iniciais (globais)
  let templatesInserted = 0;
  let templatesUpdated = 0;

  if (isDryRun) {
    console.log(
      `[DRY-RUN] Catálogo inicial de ability_templates pronto: ${INITIAL_ABILITY_TEMPLATES.length} templates.`,
    );
  } else {
    for (const tpl of INITIAL_ABILITY_TEMPLATES) {
      const [existing] = await db
        .select({ id: abilityTemplates.id })
        .from(abilityTemplates)
        .where(
          and(
            isNull(abilityTemplates.campaignId),
            sql`LOWER(${abilityTemplates.name}) = LOWER(${tpl.name})`,
          ),
        )
        .limit(1);

      if (existing) {
        await db
          .update(abilityTemplates)
          .set({
            description: tpl.description,
            icon: tpl.icon,
            category: tpl.category,
            activationType: tpl.activationType,
            resourceConfig: tpl.resourceConfig,
            effects: tpl.effects,
            updatedAt: new Date(),
          })
          .where(eq(abilityTemplates.id, existing.id));
        templatesUpdated++;
      } else {
        await db.insert(abilityTemplates).values({
          campaignId: null,
          name: tpl.name,
          description: tpl.description,
          icon: tpl.icon,
          category: tpl.category,
          activationType: tpl.activationType,
          resourceConfig: tpl.resourceConfig,
          effects: tpl.effects,
        });
        templatesInserted++;
      }
    }
  }

  // 3. Reconciliar todos os personagens existentes com classe atribuída
  const classedCharacters = await db
    .select({
      id: characters.id,
      name: characters.name,
      classId: characters.classId,
      level: characters.level,
    })
    .from(characters)
    .where(isNotNull(characters.classId));

  let charactersReconciled = 0;
  let rootsEnsured = 0;
  let grantsAdded = 0;

  if (isDryRun) {
    console.log(
      `[DRY-RUN] Personagens com classe que seriam reconciliados: ${classedCharacters.length}`,
    );
  } else {
    for (const ch of classedCharacters) {
      if (!ch.classId) continue;
      const tree = await findExistingClassSkillTree(ch.classId, null);
      if (!tree) continue;

      await db.transaction(async (tx) => {
        const insertedRoots = await ensureRootSkillNodeAllocated(tx, ch.id, tree, ch.level);
        rootsEnsured += insertedRoots.length;

        const allocs = await loadCharacterAllocations(tx, ch.id, tree.id);
        const grantSync = await syncCharacterSkillGrants(tx, ch.id, tree, allocs);
        grantsAdded += grantSync.addedCount;

        await reconcileCharacterDerivedStats(tx, ch.id);
      });

      charactersReconciled++;
    }
  }

  console.log("\n=== Resumo da Sincronização de Árvores de Habilidades ===");
  console.log(`• Classes sincronizadas: ${syncedTreesCount} (${totalNodesCompiled} nós compilados)`);
  console.log(`• Itens iniciais regularizados (item_id): ${fixedItemsCount}`);
  console.log(
    `• Ability Templates (catálogo de ${INITIAL_ABILITY_TEMPLATES.length}): +${templatesInserted} inseridos, ${templatesUpdated} atualizados`,
  );
  console.log(
    `• Personagens reconciliados: ${charactersReconciled} (raízes garantidas: ${rootsEnsured}, grants adicionados: ${grantsAdded})`,
  );
  console.log("=========================================================\n");
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("[sync-class-trees] Falha na sincronização:", err);
    process.exit(1);
  });
