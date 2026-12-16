"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Backpack,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Dices,
  GitBranch,
  GripVertical,
  HeartPulse,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Sword,
  X,
  Zap,
} from "lucide-react";
import { useSocket } from "@/context/SocketContext";
import { FALLOUT_2D20_CONDITIONS } from "@/lib/systems/fallout/conditions";
import { getModifier } from "@/lib/engine/attributes";
import { getGameSystemForRulesEngine } from "@/lib/engine/registry";
import type { CombatSessionState, Combatant } from "@/lib/engine";
import { TargetSelectionModal } from "@/components/combat/TargetSelectionModal";
import { ConditionIcon } from "@/components/ui";
import {
  spendSpell,
  spendCombatActions,
  applyResolvedDamage,
  type AttackResolutionResult,
  applyHealing,
  rollExpression as rollExpressionFn,
} from "@/lib/engine";
import { recordPf2eAttack, pf2eAttackExpression } from "@/lib/engine/pf2e-rules";
import { resolveNpcPinAttack, doubleDamageDice, type NpcPinAttack } from "@/lib/engine/npc-attack";
import { d20s, showDice3D, type Dice3DDie } from "@/lib/dice3d";
import { PluginSlotRenderer } from "@/components/plugins/PluginSlotRenderer";
import { defaultPluginRegistry } from "@/lib/plugins/registry";
import { RULES_ENGINES } from "@/lib/utils/constants";

export type RosterCondition = {
  junctionId: string;
  conditionId: string;
  conditionName: string;
  permanent: boolean;
};

export type RosterPlayer = {
  attributes?: { vigor: number; destreza: number };
  id: string;
  name: string;
  imageUrl: string | null;
  level: number;
  xp: number;
  hitPointsCurrent: number;
  hitPointsMax: number;
  manaPointsCurrent: number;
  manaPointsMax: number;
  conditions: RosterCondition[];
  status?: string;
  /** Sistema da campanha quando o ator não vem da junção d20 (ex: fallout_2d20) */
  system?: string;
  origin?: string;
};

export type RosterActor = {
  attributes?: RosterPlayer["attributes"];
  pf2eAc?: number;
  kind: "character" | "npc";
  id: string;
  name: string;
  imageUrl: string | null;
  level: number;
  xp: number;
  hitPoints: number;
  hitPointsMax: number;
  manaPoints: number;
  manaPointsMax: number;
  npcType?: string;
  xpReward?: number;
  conditions?: RosterCondition[];
  status?: string;
  system?: string;
  origin?: string;
};

export type ContentCategory = "items" | "spells" | "skills";

export type ManagedContentItem = {
  id: string;
  junctionId?: string;
  name: string;
  category: ContentCategory;
  description?: string | null;
};

type ConditionOption = { id: string; name: string };

const ROLL_QUICK = ["1d20", "2d20", "1d6", "1d8", "1d10", "1d12", "2d6", "3d6"];
const DELTA_QUICK = [-10, -5, -1, 1, 5, 10];
const XP_QUICK = [10, 25, 50, 100];

export function matchActorId(id1?: string | null, id2?: string | null): boolean {
  if (!id1 || !id2) return false;
  const clean1 = id1.replace(/^(npc:|character:)/, "");
  const clean2 = id2.replace(/^(npc:|character:)/, "");
  return clean1 === clean2;
}

type ActorOverlayProps = {
  campaignId: string;
  actor: RosterActor;
  rulesEngine?: string;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
  combatState?: CombatSessionState | null;
};

export type NpcPinItem = {
  id: string;
  pinType: string;
  label: string;
  rollExpression?: string | null;
  attackExpression?: string | null;
  damageExpression?: string | null;
  damageType?: string | null;
  criticalRange?: number | null;
  manaCost?: number | null;
  circle?: number | null;
};

export type NpcFullData = {
  pf2eStats?: import("@/lib/content/pf2e-monsters").Pf2eMonsterStats | null;
  attributes: Record<string, number>;
  pins: NpcPinItem[];
  block: number;
  level: number;
  xpReward: number;
  hitPoints: number;
  hitPointsMax: number;
  manaPoints: number;
  manaPointsMax: number;
};

export function ActorOverlay({
  campaignId,
  actor,
  rulesEngine,
  onClose,
  onChanged,
  combatState,
}: ActorOverlayProps) {
  const { socket, updateActorStatus, rollDice, updateCombatState, requestDefenseReaction } =
    useSocket();
  const isFallout = rulesEngine === "fallout_2d20" || actor.system === "fallout_2d20";
  // Sistema de regras da campanha: sem `rulesEngine` disponível, cai no Libmork.
  const gameSystem = getGameSystemForRulesEngine(rulesEngine);
  const actorPlugin = useSyncExternalStore(
    (notify) =>
      defaultPluginRegistry.subscribeRegistry((event) => {
        if (event.pluginId === actor.system) notify();
      }),
    () => (actor.system ? defaultPluginRegistry.getPlugin(actor.system) : undefined),
    () => (actor.system ? defaultPluginRegistry.getPlugin(actor.system) : undefined),
  );
  const actorPluginId = actorPlugin?.manifest.id ?? null;
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedActionItem, setSelectedActionItem] = useState<{
    name: string;
    isHealing: boolean;
    rollExpr?: string;
    damageExpr?: string;
    damagePreview?: string;
    noDamageWarning?: boolean;
    isPhysical: boolean;
    manaCost?: number;
    circle?: number;
    criticalRange?: number;
    pinType: string;
  } | null>(null);

  const [npcFullData, setNpcFullData] = useState<NpcFullData | null>(null);
  const monster = rulesEngine === "pf2e" ? npcFullData?.pf2eStats : null;

  const [rollExpression, setRollExpression] = useState("1d20");
  const [rollReason, setRollReason] = useState("");
  const [rollMode, setRollMode] = useState<"digital" | "manual">("digital");
  const [manualValue, setManualValue] = useState("");
  const [hpDelta, setHpDelta] = useState("");
  const [manaDelta, setManaDelta] = useState("");
  const [modifyReason, setModifyReason] = useState("");
  const [conditionOptions, setConditionOptions] = useState<ConditionOption[]>([]);
  const [appliedConditions, setAppliedConditions] = useState<RosterCondition[]>(
    actor.conditions ?? [],
  );
  const [conditionCarouselOffset, setConditionCarouselOffset] = useState(0);
  const [xpAmount, setXpAmount] = useState("25");
  const [xpReason, setXpReason] = useState("");
  const [confirmRespec, setConfirmRespec] = useState(false);

  // Conteúdos da campanha e inventário do personagem
  const [managedContents, setManagedContents] = useState<ManagedContentItem[]>([]);
  const [contentSearch, setContentSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<ContentCategory | "all">("all");
  const [inventoryItems, setInventoryItems] = useState<ManagedContentItem[]>([]);

  // Carregar Conteúdos Gerenciados da Campanha e Inventário da Ficha do DB
  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      try {
        const categories: ContentCategory[] = ["items", "spells", "skills"];

        // 1. Conteúdos da campanha
        const managedPromises = categories.map((cat) =>
          fetch(`/api/campaigns/${campaignId}/content/${cat}`).then((r) => r.json()),
        );

        // 2. Inventário do personagem do DB se for character
        const inventoryPromises =
          actor.kind === "character"
            ? categories.map((cat) =>
                fetch(`/api/characters/${actor.id}/content/${cat}`).then((r) => r.json()),
              )
            : [];

        const [managedResults, inventoryResults] = await Promise.all([
          Promise.all(managedPromises),
          Promise.all(inventoryPromises),
        ]);

        if (cancelled) return;

        // Processar Conteúdos da Campanha
        const allManaged: ManagedContentItem[] = [];
        categories.forEach((cat, idx) => {
          const resData = managedResults[idx];
          if (resData && resData.success && Array.isArray(resData.data)) {
            resData.data.forEach(
              (item: { id: string; name: string; description?: string | null }) => {
                allManaged.push({
                  id: item.id,
                  name: item.name,
                  category: cat,
                  description: item.description ?? null,
                });
              },
            );
          }
        });
        setManagedContents(allManaged);

        // Buscar Ficha Completa e Pins do NPC
        if (actor.kind === "npc") {
          try {
            const npcRes = await fetch(`/api/npcs/${actor.id}`);
            const npcData = await npcRes.json();
            if (npcRes.ok && npcData.data) {
              setNpcFullData(npcData.data);
            }
          } catch {
            // Silencioso se opcional
          }
        }
        if (actor.kind === "character") {
          const allInventory: ManagedContentItem[] = [];
          categories.forEach((cat, idx) => {
            const resData = inventoryResults[idx];
            if (resData && resData.success && resData.data?.linked) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              resData.data.linked.forEach((linkItem: any) => {
                allInventory.push({
                  id: linkItem.content.id,
                  junctionId: linkItem.junction.id,
                  name: linkItem.content.name,
                  category: cat,
                  description: linkItem.content.description ?? null,
                });
              });
            }
          });
          setInventoryItems(allInventory);
        }
      } catch {
        // Erro silencioso em conteúdos opcionais
      }
    };

    void loadAll();

    return () => {
      cancelled = true;
    };
  }, [campaignId, actor.id, actor.kind]);

  const handleAddToInventory = async (item: ManagedContentItem) => {
    if (inventoryItems.some((i) => i.id === item.id && i.category === item.category)) {
      return;
    }

    if (actor.kind === "character") {
      try {
        const response = await fetch(`/api/characters/${actor.id}/content/${item.category}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contentId: item.id }),
        });

        const data = await response.json();

        if (response.ok && data.data) {
          const newItem: ManagedContentItem = {
            ...item,
            junctionId: data.data.id,
          };
          setInventoryItems((prev) => [...prev, newItem]);
          onChanged();
          return;
        }
      } catch {
        setError("Erro ao vincular item ao banco de dados.");
        return;
      }
    }

    setInventoryItems((prev) => [...prev, item]);
  };

  const handleRemoveFromInventory = async (
    itemId: string,
    category: ContentCategory,
    junctionId?: string,
  ) => {
    if (actor.kind === "character" && junctionId) {
      try {
        await fetch(`/api/characters/${actor.id}/content/${category}/${junctionId}`, {
          method: "DELETE",
        });
        onChanged();
      } catch {
        setError("Erro ao desvincular item no banco de dados.");
      }
    }

    setInventoryItems((prev) => prev.filter((i) => !(i.id === itemId && i.category === category)));
  };

  const handleDropToInventory = (e: React.DragEvent) => {
    e.preventDefault();
    try {
      const dataStr = e.dataTransfer.getData("application/json");
      if (!dataStr) return;
      const item: ManagedContentItem = JSON.parse(dataStr);
      if (item && item.id && item.category) {
        handleAddToInventory(item);
      }
    } catch {}
  };

  useEffect(() => {
    setAppliedConditions(actor.conditions ?? []);
  }, [actor.id, actor.conditions]);

  useEffect(() => {
    setConditionCarouselOffset(0);
  }, [actor.id, conditionOptions.length]);

  useEffect(() => {
    if (actor.kind !== "character") return;
    if (isFallout) {
      setConditionOptions(FALLOUT_2D20_CONDITIONS.map((c) => ({ id: c.id, name: c.name })));
      return;
    }

    let cancelled = false;

    const loadConditions = async () => {
      try {
        const campaignResponse = await fetch(`/api/campaigns/${campaignId}/content/conditions`);
        const campaignData = await campaignResponse.json();
        if (cancelled) return;
        if (campaignResponse.ok && Array.isArray(campaignData?.data)) {
          setConditionOptions(
            (campaignData.data as ConditionOption[]).map((condition) => ({
              id: condition.id,
              name: condition.name,
            })),
          );
        }
      } catch {
        // condições são opcionais no overlay
      }
    };

    void loadConditions();
    return () => {
      cancelled = true;
    };
  }, [campaignId, actor.id, actor.kind, isFallout]);

  const requestRoll = async () => {
    setError(null);
    setSuccess(null);
    setIsBusy(true);

    try {
      let finalResult = 0;
      let detailText = "";
      let rolledDice: Dice3DDie[] = [];
      const isManual = rollMode === "manual";

      if (isManual) {
        const val = Number(manualValue);
        if (Number.isNaN(val) || manualValue.trim() === "") {
          setError("Informe um resultado válido para o dado físico.");
          setIsBusy(false);
          return;
        }
        finalResult = val;
        detailText = `Resultado informado manualmente: ${val}`;
      } else {
        const match = rollExpression.trim().match(/^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?$/i);
        if (match) {
          const count = parseInt(match[1], 10);
          const sides = parseInt(match[2], 10);
          const sign = match[3] === "-" ? -1 : 1;
          const mod = match[4] ? parseInt(match[4], 10) * sign : 0;
          let sum = 0;
          const rolls: number[] = [];
          for (let i = 0; i < count; i++) {
            const r = Math.floor(Math.random() * sides) + 1;
            rolls.push(r);
            sum += r;
          }
          finalResult = sum + mod;
          detailText = `Rolou [${rolls.join(", ")}]${mod !== 0 ? (mod > 0 ? ` + ${mod}` : ` - ${Math.abs(mod)}`) : ""} = ${finalResult}`;
          rolledDice = rolls.map((value) => ({ sides, value }));
          showDice3D(rolledDice);
        } else {
          finalResult = Math.floor(Math.random() * 20) + 1;
          detailText = `Rolou [${finalResult}]`;
          rolledDice = d20s(finalResult);
          showDice3D(rolledDice);
        }
      }

      // Notificar via WebSocket em tempo real (RF-041, RF-046)
      rollDice({
        campaignId,
        actorId: actor.id,
        actorName: actor.name,
        rollType: rollReason || "Rolagem",
        formula: rollExpression,
        result: finalResult,
        diceDetail: detailText,
        isManual,
        senderRole: "master",
        rolledDice,
      });

      // Gravar no backend de logs
      await fetch(`/api/campaigns/${campaignId}/rolls`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorType: actor.kind,
          actorId: actor.id,
          actorName: actor.name,
          rollExpression,
          result: finalResult,
          reason: rollReason || undefined,
          isManual,
        }),
      });

      setSuccess(
        `Rolagem (${isManual ? "Manual" : "Digital"}) concluída: ${finalResult} (${detailText})`,
      );
    } catch {
      setError("Erro ao executar rolagem. Tente novamente.");
    } finally {
      setIsBusy(false);
    }
  };

  const actorEndpoint = () =>
    actor.kind === "character"
      ? `/api/campaigns/${campaignId}/roster/characters/${actor.id}`
      : `/api/campaigns/${campaignId}/npcs/${actor.id}/session`;

  const applyModification = async () => {
    const payload: Record<string, unknown> = {};
    const hp = Number(hpDelta);
    const mana = Number(manaDelta);

    if (hpDelta !== "" && !Number.isNaN(hp) && hp !== 0) {
      payload.hpDelta = hp;
    }
    if (manaDelta !== "" && !Number.isNaN(mana) && mana !== 0) {
      payload.manaDelta = mana;
    }
    if (modifyReason) {
      payload.reason = modifyReason;
    }

    if (Object.keys(payload).length === 0) {
      setError("Informe pelo menos uma alteração de HP ou Mana.");
      return;
    }

    setError(null);
    setSuccess(null);
    setIsBusy(true);

    try {
      const response = await fetch(actorEndpoint(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Erro ao modificar elementos");
        return;
      }

      setHpDelta("");
      setManaDelta("");
      setModifyReason("");
      setSuccess(`Elementos de ${actor.name} atualizados.`);
      const updatedActor = data.data;
      const currentHp =
        actor.kind === "character" ? updatedActor.hitPointsCurrent : updatedActor.hitPoints;
      const currentMana =
        actor.kind === "character" ? updatedActor.manaPointsCurrent : updatedActor.manaPoints;
      const maxHp =
        actor.kind === "character" ? updatedActor.hitPointsMax : updatedActor.hitPointsMax;
      const maxMana =
        actor.kind === "character" ? updatedActor.manaPointsMax : updatedActor.manaPointsMax;

      // Notificar a sala por WebSocket (RF-025, RF-049)
      updateActorStatus({
        campaignId,
        actorId: actor.id,
        currentHp,
        currentMana,
        maxHp,
        maxMana,
      });

      await onChanged();
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleActionClick = (pin: NpcPinItem) => {
    const isInCombat = combatState && combatState.active;
    if (isInCombat) {
      const attacker = combatState.combatants[combatState.currentTurnIndex];
      const isMyTurn =
        attacker &&
        (matchActorId(attacker.id, actor.id) ||
          matchActorId(attacker.npcId, actor.id) ||
          matchActorId(attacker.characterId, actor.id));
      if (!isMyTurn) {
        setError("Este NPC não está no turno atual do combate.");
        return;
      }
    }

    const name = pin.label;
    const desc = pin.label.toLowerCase();
    const isHealing =
      desc.includes("cura") ||
      desc.includes("poção") ||
      desc.includes("healer") ||
      desc.includes("recupera");

    // Dano configurado (issue #90): resolve via módulo puro; nunca inventa dano.
    const resolved: NpcPinAttack = resolveNpcPinAttack(pin);
    const { attackExpr, damageExpr } = resolved;
    const isAttackWithoutDamage = pin.pinType === "attack" && !damageExpr;
    const damagePreview = damageExpr
      ? `${damageExpr}${resolved.damageType ? ` ${resolved.damageType}` : ""}`
      : undefined;

    if (isInCombat) {
      setSelectedActionItem({
        name,
        isHealing,
        rollExpr: attackExpr,
        damageExpr,
        damagePreview,
        noDamageWarning: isAttackWithoutDamage,
        isPhysical: pin.pinType === "attack",
        criticalRange: pin.criticalRange ?? undefined,
        manaCost: pin.manaCost || undefined,
        circle: pin.circle || undefined,
        pinType: pin.pinType,
      });
    } else {
      // Sem alvo, o PF2e não tem CA para determinar um crítico.
      const attack = rollExpressionFn(attackExpr, 1);
      const isCritical =
        rulesEngine !== "pf2e" &&
        (attack.rolledDice ?? []).some((die) => die.sides === 20 && die.value === 20);
      const outCritExpr = isCritical ? doubleDamageDice(damageExpr) : undefined;
      const damage =
        (outCritExpr ?? damageExpr) ? rollExpressionFn(outCritExpr ?? damageExpr, 0) : null;
      showDice3D([...(attack.rolledDice ?? []), ...(damage?.rolledDice ?? [])]);
      const die = attack.total;
      const formula = damage
        ? `${attackExpr}${isCritical ? " ⚡CRÍTICO!" : ""} (dano ${outCritExpr ?? damageExpr})`
        : attackExpr;
      const diceDetail = damage
        ? `Rolou ${pin.label}: ${attack.detail}. Dano${isCritical ? " CRÍTICO (dados dobrados)" : ""}: ${damage.detail}`
        : isAttackWithoutDamage
          ? `Rolou ${pin.label}: ${attack.detail}. Ataque sem dano configurado — nenhum dano será aplicado.`
          : `Rolou ${pin.label}: ${attack.detail}`;
      rollDice({
        campaignId,
        actorId: actor.id,
        actorName: actor.name,
        rollType: `Rolagem: ${pin.label}`,
        formula,
        result: die,
        diceDetail,
        senderRole: "master",
        rolledDice: [...(attack.rolledDice ?? []), ...(damage?.rolledDice ?? [])],
      });
      if (isAttackWithoutDamage) {
        setError(
          "Ataque sem dano configurado — nenhum dano será aplicado. Configure o dano no atalho do NPC.",
        );
      } else {
        setSuccess(
          damage
            ? `Rolou ${pin.label}: ${attack.detail}. Dano: ${damage.detail}`
            : `Rolou ${pin.label}: ${attack.detail}`,
        );
      }
    }
  };

  const handleConfirmTarget = async (target: Combatant) => {
    if (!selectedActionItem || !combatState || !campaignId) return;

    const attacker = combatState.combatants[combatState.currentTurnIndex];
    if (
      !attacker ||
      (!matchActorId(attacker.id, actor.id) &&
        !matchActorId(attacker.npcId, actor.id) &&
        !matchActorId(attacker.characterId, actor.id))
    ) {
      setError("Este NPC não está no turno atual do combate.");
      return;
    }

    const hydratedCombatState = { ...combatState };
    const isSpell = selectedActionItem.pinType === "spell";

    const spent =
      isSpell && selectedActionItem.circle
        ? spendSpell(
            hydratedCombatState,
            attacker.id,
            selectedActionItem.circle,
            selectedActionItem.manaCost ?? 0,
            null,
            rulesEngine,
          )
        : spendCombatActions(hydratedCombatState, attacker.id, 1);

    if (!spent.success) {
      setError(spent.message);
      return;
    }

    const strike = rulesEngine === "pf2e" && selectedActionItem.pinType === "attack";
    if (strike) spent.session = recordPf2eAttack(spent.session);
    updateCombatState(spent.session);

    const updatedAttacker = spent.session.combatants.find((c) => c.id === attacker.id);
    if (updatedAttacker) {
      updateActorStatus({
        campaignId,
        actorId: updatedAttacker.npcId ?? updatedAttacker.characterId ?? updatedAttacker.id,
        currentHp: updatedAttacker.hpCurrent,
        currentMana: updatedAttacker.manaCurrent,
        maxHp: updatedAttacker.hpMax,
        maxMana: updatedAttacker.manaMax,
      });

      // Persiste status do atacante
      await fetch(`/api/campaigns/${campaignId}/actors/${updatedAttacker.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hitPointsCurrent: updatedAttacker.hpCurrent,
          ...(updatedAttacker.manaCurrent == null
            ? {}
            : { manaPointsCurrent: updatedAttacker.manaCurrent }),
          reason: "combate",
        }),
      });
    }

    const actorSocketId = (act: Combatant) => act.characterId ?? act.npcId ?? act.id;

    if (selectedActionItem.isHealing) {
      const healed = rollExpressionFn(selectedActionItem.rollExpr, 0);
      showDice3D(healed.rolledDice ?? []);
      const healAmount = Math.max(0, healed.total);

      const currentTarget = spent.session.combatants.find(
        (combatant) => combatant.id === target.id,
      );
      if (!currentTarget) {
        setError("Alvo não está mais no combate ativo.");
        return;
      }

      const healedTarget = applyHealing(currentTarget, healAmount);
      const healedState = {
        ...spent.session,
        combatants: spent.session.combatants.map((combatant) =>
          combatant.id === healedTarget.id ? healedTarget : combatant,
        ),
      };

      updateCombatState(healedState);
      updateActorStatus({
        campaignId,
        actorId: actorSocketId(healedTarget),
        currentHp: healedTarget.hpCurrent,
        maxHp: healedTarget.hpMax,
      });

      // Persiste HP do alvo curado no BD
      await fetch(`/api/campaigns/${campaignId}/actors/${healedTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hitPointsCurrent: healedTarget.hpCurrent,
          reason: "combate",
        }),
      });

      rollDice({
        campaignId,
        actorId: actor.id,
        actorName: actor.name,
        rollType: `Cura: ${selectedActionItem.name}`,
        formula: healed.formula,
        result: healAmount,
        diceDetail: `Curou +${healAmount} HP em ${target.name}`,
        senderRole: "master",
        rolledDice: healed.rolledDice ?? [],
      });

      setSuccess(`Curou +${healAmount} HP em ${target.name}`);
      await onChanged();
    } else {
      const expr = selectedActionItem.rollExpr || "1d20";
      const attack = rollExpressionFn(
        strike
          ? pf2eAttackExpression(
              expr,
              attacker.pf2eAttacks,
              monster?.agileAttacks?.includes(selectedActionItem.name),
            )
          : expr,
        1,
      );
      // No PF2e, só o motor dobra o dano total após comparar o ataque com a CA.
      const naturalRoll = attack.rolledDice?.find((die) => die.sides === 20)?.value;
      const natural20 = (attack.rolledDice ?? []).some(
        (die) => die.sides === 20 && die.value === 20,
      );
      const withinCritRange =
        selectedActionItem.criticalRange &&
        (attack.rolledDice ?? []).some(
          (die) => die.sides === 20 && die.value >= selectedActionItem.criticalRange!,
        );
      const isCritical = rulesEngine !== "pf2e" && Boolean(natural20 || withinCritRange);
      const critExpr = isCritical ? doubleDamageDice(selectedActionItem.damageExpr) : undefined;
      let damage = rollExpressionFn(critExpr ?? selectedActionItem.damageExpr, 0);
      if (isCritical && critExpr) {
        damage = {
          ...damage,
          detail: `CRÍTICO! ${damage.detail} (dados dobrados)`,
        };
      }
      showDice3D([...(attack.rolledDice ?? []), ...(damage.rolledDice ?? [])]);
      const damageConfigured = !damage.missing && damage.valid;

      const currentTarget = spent.session.combatants.find(
        (combatant) => combatant.id === target.id,
      );
      if (!currentTarget) {
        setError("Alvo não está mais no combate ativo.");
        return;
      }

      let resolution: AttackResolutionResult | undefined;
      if (currentTarget.type === "npc" && damageConfigured) {
        const resolved = applyResolvedDamage(
          spent.session,
          currentTarget.id,
          Math.max(0, damage.total),
          attack.total,
          currentTarget.defenseReaction ?? "dodge",
          selectedActionItem.isPhysical,
          rulesEngine,
          naturalRoll,
        );
        resolution = resolved.result;
        updateCombatState(resolved.session);

        const updatedTarget = resolved.session.combatants.find((c) => c.id === currentTarget.id);
        if (updatedTarget) {
          updateActorStatus({
            campaignId,
            actorId: actorSocketId(updatedTarget),
            currentHp: updatedTarget.hpCurrent,
            maxHp: updatedTarget.hpMax,
          });

          // Persiste HP do NPC alvo
          await fetch(`/api/campaigns/${campaignId}/actors/${updatedTarget.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              hitPointsCurrent: updatedTarget.hpCurrent,
              reason: "combate",
            }),
          });
        }

        setSuccess(`Ataque contra ${target.name}: ${resolved.result.details}`);
        await onChanged();
      } else if (currentTarget.type !== "npc" && damageConfigured) {
        const sanitizedTargetId =
          currentTarget.characterId ?? currentTarget.id.replace(/^character:/, "");
        // Envia requisição de reação defensiva ativa para o jogador alvo.
        // A rolagem/dano NÃO são publicados aqui: o jogador só os vê depois de
        // escolher esquivar ou bloquear (issue #90). O log/3D sai do próprio
        // jogador via rollDice de defesa após a escolha.
        requestDefenseReaction({
          campaignId,
          id: `react_${Date.now()}`,
          attackerId: attacker.id,
          attackerName: actor.name,
          targetId: sanitizedTargetId,
          targetName: currentTarget.name,
          rawDamage: Math.max(0, damage.total),
          attackRoll: attack.total,
          naturalRoll,
          isPhysical: selectedActionItem.isPhysical,
          actionName: selectedActionItem.name,
        });
        setSuccess(
          `Solicitada reação defensiva a ${target.name} (Ataque: ${attack.total}, Dano bruto: ${damage.total})`,
        );
        setSelectedActionItem(null);
        return;
      }

      // Alvo NPC: publica a rolagem completa (ataque + dano) no log e 3D.
      rollDice({
        campaignId,
        actorId: actor.id,
        actorName: actor.name,
        rollType: `Ataque: ${selectedActionItem.name}`,
        formula: attack.formula,
        result: attack.total,
        degree: resolution?.degree,
        diceDetail: resolution?.degree
          ? `Ataque contra ${target.name}: ${attack.detail}; ${resolution.details}`
          : `Ataque contra ${target.name}: ${attack.detail}; dano: ${damage.detail || damage.total}`,
        senderRole: "master",
        rolledDice: [...(attack.rolledDice ?? []), ...(damage.rolledDice ?? [])],
      });
    }

    setSelectedActionItem(null);
  };

  const toggleCondition = async (conditionId: string, currentlyApplied: boolean) => {
    setError(null);
    setSuccess(null);
    setIsBusy(true);

    try {
      const response = await fetch(actorEndpoint(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          currentlyApplied ? { conditionsRemove: [conditionId] } : { conditionsAdd: [conditionId] },
        ),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Erro ao alterar condição");
        return;
      }

      if (Array.isArray(data?.data?.conditions)) {
        setAppliedConditions(data.data.conditions);
      }

      if (Array.isArray(data?.blockedByImmunity) && data.blockedByImmunity.length > 0) {
        setError(
          `${actor.name} é imune a ${data.blockedByImmunity.join(", ")} pela Árvore de Habilidades.`,
        );
      }

      // Notificar sala por WebSocket (RF-025, RF-049)
      updateActorStatus({
        campaignId,
        actorId: actor.id,
      });

      onChanged();
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setIsBusy(false);
    }
  };

  const grantXp = async () => {
    const amount = Number(xpAmount);

    if (Number.isNaN(amount) || amount === 0) {
      setError("Informe um valor de XP válido.");
      return;
    }

    setError(null);
    setSuccess(null);
    setIsBusy(true);

    try {
      const response = await fetch(actorEndpoint(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xpDelta: amount, reason: xpReason || undefined }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Erro ao adicionar XP");
        return;
      }

      setSuccess(`${amount} XP concedidos a ${actor.name}.`);

      // Notificar sala por WebSocket
      updateActorStatus({
        campaignId,
        actorId: actor.id,
        currentXp: actor.xp + amount,
      });

      onChanged();
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleGrantSkillPoint = async () => {
    if (actor.kind !== "character") return;
    setError(null);
    setSuccess(null);
    setIsBusy(true);
    try {
      const response = await fetch(
        `/api/campaigns/${campaignId}/roster/characters/${actor.id}/skill-tree`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ action: "grant_points", delta: 1 }),
        },
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "Erro ao conceder ponto de habilidade");
        return;
      }

      setSuccess(`+1 ponto na Árvore de Habilidades concedido a ${actor.name}.`);
      socket?.emit("skill-tree-updated", {
        campaignId,
        characterId: actor.id,
        action: "grant_points",
        bonusSkillPoints: data.data?.character?.bonusSkillPoints,
        log: data.data?.log ?? null,
      });
      await onChanged();
    } catch {
      setError("Erro de conexão ao conceder ponto de habilidade.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleRespecSkillTree = async () => {
    if (actor.kind !== "character") return;
    if (!confirmRespec) {
      setConfirmRespec(true);
      return;
    }

    setError(null);
    setSuccess(null);
    setIsBusy(true);
    try {
      const response = await fetch(
        `/api/campaigns/${campaignId}/roster/characters/${actor.id}/skill-tree`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ action: "respec" }),
        },
      );
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "Erro ao resetar Árvore de Habilidades");
        return;
      }

      setConfirmRespec(false);
      setSuccess(`Respec completo aplicado à Árvore de Habilidades de ${actor.name}.`);
      socket?.emit("skill-tree-updated", {
        campaignId,
        characterId: actor.id,
        action: "respec",
        log: data.data?.log ?? null,
      });
      await onChanged();
    } catch {
      setError("Erro de conexão ao resetar Árvore de Habilidades.");
    } finally {
      setIsBusy(false);
    }
  };

  const appliedConditionIds = new Set(appliedConditions.map((condition) => condition.conditionId));

  const colCount = Math.ceil(conditionOptions.length / 2);
  const conditionColumns = Array.from({ length: colCount }, (_, i) => ({
    key: conditionOptions[i]?.id ?? String(i),
    top: conditionOptions[i],
    bottom: conditionOptions[i + colCount] ?? null,
  }));
  const safeConditionOffset =
    conditionColumns.length > 0 ? conditionCarouselOffset % conditionColumns.length : 0;
  const orderedConditionColumns = [
    ...conditionColumns.slice(safeConditionOffset),
    ...conditionColumns.slice(0, safeConditionOffset),
  ];

  const categoryLabel = (cat: ContentCategory) => {
    switch (cat) {
      case "items":
        return "Item";
      case "spells":
        return "Magia";
      case "skills":
        return "Perícia";
    }
  };

  const categoryIcon = (cat: ContentCategory) => {
    switch (cat) {
      case "items":
        return <Sword size={12} className="shrink-0 text-accent-vibrant" />;
      case "spells":
        return <Sparkles size={12} className="shrink-0 text-accent-vibrant" />;
      case "skills":
        return <BookOpen size={12} className="shrink-0 text-accent-vibrant" />;
    }
  };

  const trimmedSearch = contentSearch.trim();
  const hasMinSearch = trimmedSearch.length >= 4;

  const filteredContents = hasMinSearch
    ? managedContents.filter((item) => {
        const matchCat = selectedCategory === "all" || item.category === selectedCategory;
        const matchName = item.name.toLowerCase().includes(trimmedSearch.toLowerCase());
        return matchCat && matchName;
      })
    : [];

  const visibleContents = filteredContents.slice(0, 100);

  const inputClass =
    "w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-1.5 text-xs text-secondary-pure placeholder-secondary-muted/70 focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50";

  if (actor.kind === "npc") {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
        onClick={onClose}
      >
        <div
          className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-gray-800 bg-gray-900 p-4"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Cabeçalho do NPC */}
          <div className="mb-3 flex items-center justify-between border-b border-gray-800 pb-3">
            <div className="flex items-center gap-3">
              {actor.imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={actor.imageUrl}
                  alt={actor.name}
                  className="h-12 w-12 rounded-lg object-cover border border-purple-800/60"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-800 text-lg font-bold text-gray-400 border border-gray-700">
                  {actor.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">{actor.name}</h2>
                  <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-red-950 text-red-300 border border-red-800/60">
                    {actor.npcType === "enemy" ? "Inimigo (NPC)" : "NPC Comum"}
                  </span>
                </div>
                <div className="flex gap-2 text-xs text-gray-400">
                  <span>Nível {actor.level}</span>
                  <span>•</span>
                  <span className="text-rose-400 font-bold">
                    HP {actor.hitPoints}/{actor.hitPointsMax}
                  </span>
                  <span>•</span>
                  <span className="text-blue-400 font-bold">
                    Mana {actor.manaPoints}/{actor.manaPointsMax}
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="rounded-lg px-2 py-1 text-sm text-gray-400 hover:text-white"
            >
              ✕
            </button>
          </div>

          {/* Ficha Completa do NPC estilo Ficha de Personagem */}
          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {/* Status & Defesas Derivadas */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-gray-800 bg-gray-950 p-2.5 text-center">
                <div className="text-[10px] font-bold text-gray-400 uppercase">
                  Defesa Estática (Esquiva)
                </div>
                <div className="text-sm font-extrabold text-amber-300 mt-0.5">
                  {monster?.ac ??
                    gameSystem.getDefenseValue(
                      npcFullData?.attributes?.destreza ?? 10,
                      actor.level,
                    )}
                </div>
              </div>

              <div className="rounded-xl border border-gray-800 bg-gray-950 p-2.5 text-center">
                <div className="text-[10px] font-bold text-gray-400 uppercase">
                  Mitigação Bloqueio
                </div>
                <div className="text-sm font-extrabold text-blue-300 mt-0.5">
                  {gameSystem.getBlockValue(npcFullData?.attributes?.vigor ?? 10, actor.level)}
                </div>
              </div>

              <div className="rounded-xl border border-gray-800 bg-gray-950 p-2.5 text-center">
                <div className="text-[10px] font-bold text-gray-400 uppercase">Recompensa XP</div>
                <div className="text-sm font-extrabold text-purple-300 mt-0.5">
                  +{npcFullData?.xpReward ?? actor.xpReward ?? 0} XP
                </div>
              </div>

              <div className="rounded-xl border border-gray-800 bg-gray-950 p-2.5 text-center">
                <div className="text-[10px] font-bold text-gray-400 uppercase">
                  Nível do Inimigo
                </div>
                <div className="text-sm font-extrabold text-gray-200 mt-0.5">
                  Nível {actor.level}
                </div>
              </div>
            </div>

            {monster && (
              <section className="rounded-xl border border-purple-500/30 p-3 text-sm">
                <h4 className="mb-2 font-semibold">Pathfinder 2e · Nível {monster.level}</h4>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["CA", monster.ac],
                      ["Percepção", monster.perception],
                      ["Fortitude", monster.fortitude],
                      ["Reflexos", monster.reflex],
                      ["Vontade", monster.will],
                      ["Deslocamento", monster.speed],
                    ] as const
                  ).map(
                    ([label, value]) =>
                      value != null && (
                        <span key={label}>
                          {label}{" "}
                          <strong>
                            {value}
                            {label === "Deslocamento" && " pés"}
                          </strong>
                        </span>
                      ),
                  )}
                </div>
              </section>
            )}
            {/* Atributos do NPC */}
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-3 space-y-2">
              <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider">
                Atributos do Inimigo
              </h4>
              <div className="grid grid-cols-5 gap-2 text-center text-xs">
                {[
                  ["forca", "Força", "⚔️"],
                  ["destreza", "Destreza", "🏹"],
                  ["vigor", "Vigor", "🛡️"],
                  ["inteligencia", "Inteligência", "🧠"],
                  ["empatia", "Empatia", "💬"],
                ].map(([attrKey, label, icon]) => {
                  const val = npcFullData?.attributes?.[attrKey] ?? 10;
                  const mod = getModifier(val);
                  return (
                    <div
                      key={attrKey}
                      className="rounded-lg border border-gray-800 bg-gray-900 p-2"
                    >
                      <div className="text-[10px] text-gray-400">
                        {icon} {label}
                      </div>
                      <div className="text-sm font-bold text-white mt-0.5">{val}</div>
                      <div className="text-[10px] text-purple-300 font-semibold">
                        {mod >= 0 ? `+${mod}` : mod}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Aviso de ataque sem dano configurado (issue #90) */}
            {error && (
              <div
                className="rounded-lg border border-amber-700/60 bg-amber-950/40 p-2 text-xs text-amber-300"
                role="alert"
              >
                {error}
              </div>
            )}

            {/* Ações & Ataques Configurados (Pins da API / Ficha) */}
            <div className="rounded-xl border border-purple-900/60 bg-purple-950/20 p-3 space-y-2">
              <h4 className="text-xs font-bold text-purple-300 uppercase tracking-wider flex items-center justify-between">
                <span>Ataques & Habilidades Configuradas</span>
                <span className="text-[10px] text-purple-400 font-normal">
                  {npcFullData?.pins?.length ?? 0} ação(ões)
                </span>
              </h4>

              {!npcFullData?.pins || npcFullData.pins.length === 0 ? (
                <div className="py-3 text-center text-xs text-gray-400">
                  Nenhum ataque ou habilidade configurada para este NPC.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {npcFullData.pins.map((pin) => (
                    <div
                      key={pin.id}
                      className="flex items-center justify-between rounded-xl border border-gray-800 bg-gray-900 p-2.5 text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">{pin.label}</div>
                        <div
                          className="text-[10px] text-purple-300 font-mono"
                          title={
                            pin.damageExpression
                              ? `${pin.attackExpression || pin.rollExpression || "1d20"} → ${pin.damageExpression}${pin.damageType ? ` ${pin.damageType}` : ""}`
                              : pin.attackExpression || pin.rollExpression || "1d20"
                          }
                        >
                          {pin.attackExpression
                            ? `${pin.attackExpression} → ${pin.damageExpression ?? "sem dano"}${pin.damageType ? ` (${pin.damageType})` : ""}`
                            : pin.rollExpression || "1d20"}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleActionClick(pin)}
                        className="rounded-lg bg-purple-600 px-3 py-1.5 font-bold text-white hover:bg-purple-500 transition shadow"
                      >
                        {combatState?.active ? "⚔️ Atacar" : "🎲 Rolar"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Alteração Rápida de HP / Mana */}
            <div className="rounded-xl border border-gray-800 bg-gray-950 p-3 space-y-2">
              <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider">
                Ajuste Rápido de Vida / Mana
              </h4>
              <div className="flex flex-wrap gap-2">
                {DELTA_QUICK.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      void (async () => {
                        const response = await fetch(actorEndpoint(), {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ hpDelta: d }),
                        });
                        const data = await response.json();
                        if (!response.ok) {
                          setError(data.error || "Erro ao modificar HP");
                          return;
                        }
                        const updatedActor = data.data;
                        updateActorStatus({
                          campaignId,
                          actorId: actor.id,
                          currentHp:
                            actor.kind === "character"
                              ? updatedActor.hitPointsCurrent
                              : updatedActor.hitPoints,
                          currentMana:
                            actor.kind === "character"
                              ? updatedActor.manaPointsCurrent
                              : updatedActor.manaPoints,
                          maxHp: updatedActor.hitPointsMax,
                          maxMana: updatedActor.manaPointsMax,
                        });
                        await onChanged();
                      })().catch(() => setError("Erro de conexão."));
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition border ${
                      d > 0
                        ? "bg-emerald-950 border-emerald-800 text-emerald-300 hover:bg-emerald-900"
                        : "bg-rose-950 border-rose-800 text-rose-300 hover:bg-rose-900"
                    }`}
                  >
                    {d > 0 ? `+${d}` : d} HP
                  </button>
                ))}
              </div>
            </div>
          </div>

          {selectedActionItem && (
            <TargetSelectionModal
              actionName={selectedActionItem.name}
              isHealing={selectedActionItem.isHealing}
              combatants={combatState?.combatants ?? []}
              myCharacterId={actor.id}
              isOpen={Boolean(selectedActionItem)}
              damagePreview={selectedActionItem.damagePreview}
              noDamageWarning={selectedActionItem.noDamageWarning}
              onClose={() => setSelectedActionItem(null)}
              onConfirmTarget={handleConfirmTarget}
            />
          )}
        </div>
      </div>
    );
  }

  if (actorPluginId && defaultPluginRegistry.getPluginSlot(actorPluginId, "character.actorOverlay")) {
    return (
      <PluginSlotRenderer
        systemId={actorPluginId}
        campaignId={campaignId}
        slot="character.actorOverlay"
        componentProps={{
          actorId: actor.id,
          actorKind: actor.kind,
          campaignId,
          canEdit: true,
          onClose,
          onUpdate: onChanged,
        }}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
      onClick={onClose}
    >
      {actor.system &&
        !RULES_ENGINES.some((engine) => engine === actor.system) &&
        !actorPlugin && (
          <div className="absolute left-4 right-4 top-4 z-10 rounded-lg border border-amber-700 bg-amber-950/95 p-3 text-sm text-amber-100">
            O plugin <strong>{actor.system}</strong> desta ficha não está carregado. Os controles
            genéricos continuam disponíveis.
            <Link href="/master/systems" className="ml-2 underline">
              Abrir Loja de Sistemas
            </Link>
          </div>
        )}
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col rounded-xl border border-secondary-border bg-secondary-card p-4 text-secondary-pure shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho do Jogador */}
        <div className="mb-3 flex items-center justify-between border-b border-dominant-border pb-3">
          <div className="flex items-center gap-3 min-w-0">
            {actor.imageUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={actor.imageUrl}
                alt={actor.name}
                className="h-11 w-11 shrink-0 rounded-lg object-cover border border-accent/40"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-dominant-container text-base font-bold text-secondary-muted border border-dominant-border">
                {actor.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-bold text-secondary-pure">{actor.name}</h2>
                <span className="shrink-0 text-[10px] px-2 py-0.5 rounded font-bold bg-accent/15 text-accent-hover border border-accent/40">
                  Jogador
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-secondary-muted">
                <span>Nível {actor.level}</span>
                <span>•</span>
                <span className="text-rose-400 font-bold">
                  HP {actor.hitPoints}/{actor.hitPointsMax}
                </span>
                {actor.manaPointsMax > 0 && (
                  <>
                    <span>•</span>
                    <span className="text-blue-400 font-bold">
                      Mana {actor.manaPoints}/{actor.manaPointsMax}
                    </span>
                  </>
                )}
                <span>•</span>
                <span className="text-accent-hover font-semibold">{actor.xp} XP</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="shrink-0 rounded-lg p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure cursor-pointer transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="mb-2 rounded-lg border border-rose-500/40 bg-rose-500/15 p-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 p-2 text-xs text-emerald-300">
            {success}
          </div>
        )}

        {/* Corpo unificado em 2 colunas (sem abas) */}
        <div className="flex flex-1 flex-col md:flex-row gap-4 overflow-hidden">
          {/* Coluna Esquerda: Status & XP, Rolagem Rápida, Recursos & Inventário */}
          <div className="flex-1 space-y-3 overflow-y-auto pr-1">
            {/* 1. Modificar Status & XP */}
            <section className="rounded-xl border border-dominant-border bg-dominant-dark/70 p-3 space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent-hover">
                <HeartPulse size={14} className="text-rose-400" />
                Modificar Status & XP
              </h3>

              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-secondary-muted">
                      Variação de HP (negativo = dano)
                    </label>
                    <input
                      type="number"
                      aria-label="Variação de HP"
                      placeholder="HP ±"
                      value={hpDelta}
                      onChange={(e) => setHpDelta(e.target.value)}
                      disabled={isBusy}
                      className={inputClass}
                    />
                  </div>
                  {actor.manaPointsMax > 0 && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-secondary-muted">
                        Variação de Mana
                      </label>
                      <input
                        type="number"
                        aria-label="Variação de Mana"
                        placeholder="Mana ±"
                        value={manaDelta}
                        onChange={(e) => setManaDelta(e.target.value)}
                        disabled={isBusy}
                        className={inputClass}
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1">
                  {DELTA_QUICK.map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => setHpDelta(String(delta))}
                      disabled={isBusy}
                      className={`rounded px-2 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                        delta < 0
                          ? "bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25"
                          : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                      }`}
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={modifyReason}
                    onChange={(e) => setModifyReason(e.target.value)}
                    disabled={isBusy}
                    placeholder="Motivo (opcional)"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={applyModification}
                    disabled={isBusy}
                    className="shrink-0 rounded-lg bg-accent px-4 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer transition-opacity"
                  >
                    {isBusy ? "..." : "Aplicar"}
                  </button>
                </div>
              </div>

              {/* XP compacto */}
              <div className="border-t border-dominant-border pt-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-accent-hover">
                    <Star size={12} />
                    XP
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {XP_QUICK.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => setXpAmount(String(amount))}
                        disabled={isBusy}
                        className="rounded border border-secondary-border bg-dominant-container px-2 py-0.5 text-[11px] font-semibold text-secondary-offwhite hover:border-accent hover:text-secondary-pure cursor-pointer"
                      >
                        +{amount}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="number"
                    aria-label="Quantidade de XP"
                    value={xpAmount}
                    onChange={(e) => setXpAmount(e.target.value)}
                    disabled={isBusy}
                    className={`${inputClass} sm:w-24`}
                  />
                  <input
                    type="text"
                    aria-label="Motivo do XP"
                    value={xpReason}
                    onChange={(e) => setXpReason(e.target.value)}
                    disabled={isBusy}
                    placeholder="Motivo do XP (opcional)"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={grantXp}
                    disabled={isBusy}
                    className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {isBusy ? "..." : `Adicionar ${xpAmount || "..."} XP`}
                  </button>
                </div>
              </div>

              {/* Árvore de Habilidades — Controles exclusivos do Mestre (+1 Ponto / Respec) */}
              {actor.kind === "character" && !isFallout && (
                <div className="border-t border-dominant-border pt-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-accent-hover">
                      <GitBranch size={12} aria-hidden="true" />
                      Árvore de Habilidades
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="master-skill-tree-grant-point"
                        disabled={isBusy}
                        onClick={() => void handleGrantSkillPoint()}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-950/50 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-900/60 disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles size={12} aria-hidden="true" />
                        <span>+1 Ponto</span>
                      </button>

                      <button
                        type="button"
                        data-testid="master-skill-tree-respec"
                        disabled={isBusy}
                        onClick={() => void handleRespecSkillTree()}
                        onBlur={() => setConfirmRespec(false)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                          confirmRespec
                            ? "border-rose-500 bg-rose-700 text-white hover:bg-rose-600"
                            : "border-rose-800/70 bg-rose-950/40 text-rose-300 hover:bg-rose-900/60"
                        }`}
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>{confirmRespec ? "Confirmar Respec?" : "Respec Árvore"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Condições em carrossel horizontal infinito de 2 linhas */}
              {actor.kind === "character" && conditionOptions.length > 0 && (
                <div className="border-t border-dominant-border pt-2.5">
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-secondary-muted">
                    Condições
                  </p>
                  <div className="flex items-center gap-1" data-testid="conditions-carousel">
                    <button
                      type="button"
                      aria-label="Condições anteriores"
                      title="Condições anteriores"
                      onClick={() =>
                        setConditionCarouselOffset(
                          (prev) => (prev - 1 + conditionColumns.length) % conditionColumns.length,
                        )
                      }
                      className="shrink-0 rounded border border-secondary-border bg-dominant-container p-1 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
                    >
                      <ChevronLeft size={14} />
                    </button>

                    <div
                      data-testid="conditions-carousel-track"
                      onWheel={(e) => {
                        if (conditionColumns.length <= 1) return;
                        e.preventDefault();
                        if (e.deltaY > 0 || e.deltaX > 0) {
                          setConditionCarouselOffset(
                            (prev) => (prev + 1) % conditionColumns.length,
                          );
                        } else {
                          setConditionCarouselOffset(
                            (prev) =>
                              (prev - 1 + conditionColumns.length) % conditionColumns.length,
                          );
                        }
                      }}
                      className="flex min-w-0 flex-1 items-stretch gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {orderedConditionColumns.map((col) => (
                        <div key={col.key} className="flex shrink-0 flex-col gap-1.5">
                          {[col.top, col.bottom].map((condition) => {
                            if (!condition) return null;
                            const applied = appliedConditionIds.has(condition.id);
                            return (
                              <button
                                key={condition.id}
                                type="button"
                                onClick={() => toggleCondition(condition.id, applied)}
                                disabled={isBusy}
                                aria-pressed={applied}
                                className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                                  applied
                                    ? "border-accent bg-accent/20 text-accent-hover"
                                    : "border-secondary-border bg-dominant-container text-secondary-muted hover:text-secondary-pure"
                                }`}
                              >
                                <ConditionIcon name={condition.name} className="h-3.5 w-3.5" />
                                <span>{condition.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      aria-label="Próximas condições"
                      title="Próximas condições"
                      onClick={() =>
                        setConditionCarouselOffset((prev) => (prev + 1) % conditionColumns.length)
                      }
                      className="shrink-0 rounded border border-secondary-border bg-dominant-container p-1 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 2. Rolagem Rápida */}
            <section className="rounded-xl border border-dominant-border bg-dominant-dark/70 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent-hover">
                  <Dices size={14} />
                  Rolagem Rápida
                </h3>
                <div className="flex rounded-lg bg-dominant-deep p-0.5 border border-secondary-border">
                  <button
                    type="button"
                    onClick={() => setRollMode("digital")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      rollMode === "digital"
                        ? "bg-accent text-white"
                        : "text-secondary-muted hover:text-secondary-pure"
                    }`}
                  >
                    <Zap size={11} />
                    Digital (RNG)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRollMode("manual")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      rollMode === "manual"
                        ? "bg-amber-600 text-white"
                        : "text-secondary-muted hover:text-secondary-pure"
                    }`}
                  >
                    <Dices size={11} />
                    Assistida (Manual)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {ROLL_QUICK.map((roll) => (
                  <button
                    key={roll}
                    type="button"
                    onClick={() => setRollExpression(roll)}
                    disabled={isBusy}
                    className="rounded border border-secondary-border bg-dominant-container px-2 py-0.5 text-[11px] font-semibold text-secondary-offwhite hover:border-accent hover:text-secondary-pure cursor-pointer"
                  >
                    {roll}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="Fórmula de rolagem"
                  value={rollExpression}
                  onChange={(e) => setRollExpression(e.target.value)}
                  disabled={isBusy}
                  placeholder="Fórmula (ex: 1d20+3)"
                  className={inputClass}
                />
                <input
                  type="text"
                  aria-label="Motivo da rolagem"
                  value={rollReason}
                  onChange={(e) => setRollReason(e.target.value)}
                  disabled={isBusy}
                  placeholder="Motivo (opcional)"
                  className={inputClass}
                />
              </div>

              {rollMode === "manual" && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-amber-400">
                    Resultado do Dado Físico (Preenchimento Manual)
                  </label>
                  <input
                    type="number"
                    value={manualValue}
                    onChange={(e) => setManualValue(e.target.value)}
                    disabled={isBusy}
                    placeholder="Ex.: 17"
                    className="w-full rounded-lg border border-amber-500/60 bg-dominant-deep px-3 py-1.5 text-xs text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={requestRoll}
                disabled={isBusy}
                className={`w-full rounded-lg px-4 py-2 text-xs font-bold text-white transition-opacity disabled:opacity-50 cursor-pointer ${
                  rollMode === "manual"
                    ? "bg-amber-600 hover:opacity-90"
                    : "bg-accent hover:opacity-90"
                }`}
              >
                {isBusy
                  ? "..."
                  : rollMode === "manual"
                    ? "Enviar Resultado Físico"
                    : "Rolar Dados (Digital)"}
              </button>
            </section>

            {/* 3. Recursos & Inventário */}
            <section
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDropToInventory}
              className="rounded-xl border-2 border-dashed border-secondary-border bg-dominant-dark/50 p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent-hover">
                  <Backpack size={14} />
                  Recursos & Inventário ({inventoryItems.length})
                </h3>
                <span className="text-[10px] text-secondary-muted">
                  Arraste do painel ao lado ou clique em + Add
                </span>
              </div>

              {inventoryItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-4 text-center text-xs text-secondary-muted">
                  <Backpack size={20} className="mb-1 opacity-70" />
                  <p>Inventário vazio.</p>
                  <p className="text-[11px] opacity-80">
                    Busque itens, magias ou perícias ao lado para vincular ao personagem.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {inventoryItems.map((item) => (
                    <div
                      key={`${item.category}-${item.id}`}
                      className="flex items-center justify-between rounded-lg border border-dominant-border bg-secondary-card p-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {categoryIcon(item.category)}
                        <div className="min-w-0">
                          <span className="font-semibold text-secondary-pure">{item.name}</span>
                          <span className="ml-2 text-[10px] text-secondary-muted">
                            {categoryLabel(item.category)}
                          </span>
                          {item.description && (
                            <p className="mt-0.5 truncate text-[10px] text-secondary-muted/80">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveFromInventory(item.id, item.category, item.junctionId)
                        }
                        className="ml-2 shrink-0 rounded p-1 text-secondary-muted hover:text-rose-400 cursor-pointer"
                        title="Remover do personagem"
                        aria-label={`Remover ${item.name}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Coluna Direita: Conteúdos da Campanha (busca mínima de 4 caracteres) */}
          <div className="w-full md:w-80 lg:w-96 flex flex-col overflow-hidden rounded-xl border border-dominant-border bg-dominant-dark/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-muted">
                Conteúdos da Campanha (
                {hasMinSearch ? filteredContents.length : managedContents.length})
              </h3>
            </div>

            <div className="mb-2 space-y-1.5">
              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-secondary-muted"
                />
                <input
                  type="text"
                  aria-label="Buscar conteúdos da campanha"
                  placeholder="Buscar (mín. 4 caracteres)..."
                  value={contentSearch}
                  onChange={(e) => setContentSearch(e.target.value)}
                  className="w-full rounded-lg border border-secondary-border bg-dominant-deep pl-8 pr-2.5 py-1.5 text-xs text-secondary-pure placeholder-secondary-muted/70 focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="flex gap-1 overflow-x-auto text-[10px]">
                {(
                  [
                    ["all", "Todos"],
                    ["items", "Itens"],
                    ["spells", "Magias"],
                    ["skills", "Perícias"],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-accent text-white"
                        : "bg-dominant-container text-secondary-muted hover:text-secondary-pure"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {!hasMinSearch ? (
              <div className="flex flex-1 flex-col items-center justify-center p-4 text-center text-xs text-secondary-muted">
                <Search size={20} className="mb-2 opacity-60" />
                <p>
                  {trimmedSearch.length === 0
                    ? `Digite ao menos 4 caracteres para buscar nos ${managedContents.length} conteúdos da campanha.`
                    : `Digite mais ${4 - trimmedSearch.length} caractere(s) para buscar...`}
                </p>
              </div>
            ) : visibleContents.length === 0 ? (
              <p className="py-6 text-center text-xs text-secondary-muted">
                Nenhum conteúdo encontrado para essa busca.
              </p>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                {filteredContents.length > 100 && (
                  <p className="mb-1.5 text-[10px] text-accent-hover">
                    Exibindo 100 de {filteredContents.length} resultados — refine sua busca.
                  </p>
                )}
                <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                  {visibleContents.map((item) => (
                    <div
                      key={`${item.category}-${item.id}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("application/json", JSON.stringify(item));
                      }}
                      className="group flex cursor-grab items-center justify-between rounded-lg border border-dominant-border bg-secondary-card p-2 transition-colors hover:border-accent active:cursor-grabbing"
                      title="Arraste para o Inventário ou clique em + Add"
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <GripVertical
                          size={14}
                          className="shrink-0 text-secondary-muted group-hover:text-accent-vibrant"
                        />
                        {categoryIcon(item.category)}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-secondary-pure">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-secondary-muted">
                            {categoryLabel(item.category)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddToInventory(item)}
                        className="shrink-0 inline-flex items-center gap-0.5 rounded bg-accent px-2 py-1 text-[10px] font-bold text-white hover:opacity-90 cursor-pointer"
                        title="Adicionar ao inventário"
                      >
                        <Plus size={12} /> Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {selectedActionItem && (
        <TargetSelectionModal
          actionName={selectedActionItem.name}
          isHealing={selectedActionItem.isHealing}
          combatants={combatState?.combatants ?? []}
          myCharacterId={actor.id}
          isOpen={Boolean(selectedActionItem)}
          onClose={() => setSelectedActionItem(null)}
          onConfirmTarget={handleConfirmTarget}
        />
      )}
    </div>
  );
}
