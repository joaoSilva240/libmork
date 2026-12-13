import type { CombatSessionState, DefenseReaction } from "./combat";
import {
  applyHpChange,
  applyManaChange,
  getDefenseValue,
  resolveAttack,
  spendCombatActions,
} from "./combat";
import { hasEnoughMana, resolveSpellCost } from "./spells";
import { getGameSystemForRulesEngine } from "./registry";
import type { AttackResolutionResult, GameSystem } from "./types";

/**
 * Valida o custo de uma magia usando o sistema de regras informado.
 * Equivale a `resolveSpellCost`, mas o custo de ações vem do sistema (ex.: PF2e = 2 ações).
 */
function resolveSpellCostForSystem(
  system: GameSystem,
  actionsRemaining: number,
  currentMana: number,
  circle: number,
  manaCost: number,
  actionCostOverride?: number | null,
) {
  const actionCost = system.getSpellActionCost(circle, actionCostOverride);
  if (!Number.isInteger(actionsRemaining) || actionsRemaining < actionCost) {
    return { valid: false, actionCost, message: "Ações insuficientes." };
  }
  if (!hasEnoughMana(currentMana, manaCost)) {
    return { valid: false, actionCost, message: "Mana insuficiente." };
  }
  return { valid: true, actionCost, message: "Magia validada." };
}

/**
 * Gasta mana e ações ao conjurar uma magia.
 *
 * @param rulesEngine Motor de regras da campanha (`campaigns.rules_engine`).
 *   Quando informado, o custo de ações vem do sistema correspondente; sem ele,
 *   o comportamento permanece idêntico ao do Libmork.
 */
export function spendSpell(
  session: CombatSessionState,
  attackerId: string,
  circle: number,
  manaCost: number,
  actionCostOverride?: number | null,
  rulesEngine?: string | null,
) {
  const attacker = session.combatants.find((c) => c.id === attackerId);
  if (!attacker || attacker.id !== session.combatants[session.currentTurnIndex]?.id)
    return { session, success: false, message: "Não é o turno deste combatente." };
  if (attacker.manaCurrent == null)
    return { session, success: false, message: "Mana não está disponível neste combate." };
  const cost =
    rulesEngine == null
      ? resolveSpellCost(
          attacker.actionsRemaining,
          attacker.manaCurrent,
          circle,
          manaCost,
          actionCostOverride,
        )
      : resolveSpellCostForSystem(
          getGameSystemForRulesEngine(rulesEngine),
          attacker.actionsRemaining,
          attacker.manaCurrent,
          circle,
          manaCost,
          actionCostOverride,
        );
  if (!cost.valid) return { session, success: false, message: cost.message };
  const manaSession = {
    ...session,
    combatants: session.combatants.map((c) =>
      c.id === attackerId ? applyManaChange(c, -manaCost) : c,
    ),
  };
  return spendCombatActions(manaSession, attackerId, cost.actionCost);
}

/**
 * Aplica o dano resolvido de um ataque a um combatente.
 *
 * @param rulesEngine Motor de regras da campanha (`campaigns.rules_engine`).
 *   Quando informado, defesa, bloqueio (dureza do escudo) e resolução do ataque
 *   vêm do sistema correspondente; sem ele, o comportamento permanece o do Libmork.
 */
export function applyResolvedDamage(
  session: CombatSessionState,
  targetId: string,
  rawDamage: number,
  attackRoll: number,
  reaction: DefenseReaction,
  isPhysical: boolean,
  rulesEngine?: string | null,
  naturalRoll?: number,
): { session: CombatSessionState; result: AttackResolutionResult } {
  const target = session.combatants.find((c) => c.id === targetId);
  if (!target) {
    const missingResult =
      rulesEngine == null
        ? resolveAttack({
            rawDamage: 0,
            reaction,
            attackRoll,
            defenseValue: 0,
            vigor: 0,
            level: 1,
            isPhysical,
          })
        : getGameSystemForRulesEngine(rulesEngine).resolveAttack({
            naturalRoll,
            rawDamage: 0,
            reaction,
            attackRoll,
            defenseValue: 0,
            vigor: 0,
            level: 1,
            isPhysical,
          });
    return { session, result: missingResult };
  }

  const result =
    rulesEngine == null
      ? resolveAttack({
          rawDamage: Math.max(0, rawDamage),
          reaction,
          attackRoll,
          defenseValue: getDefenseValue(target.destreza),
          vigor: target.vigor,
          level: target.level,
          isPhysical,
        })
      : (() => {
          const system = getGameSystemForRulesEngine(rulesEngine);
          return system.resolveAttack({
            naturalRoll,
            rawDamage: Math.max(0, rawDamage),
            reaction,
            attackRoll,
            defenseValue:
              rulesEngine === "pf2e" && target.pf2eAc != null
                ? target.pf2eAc
                : system.getDefenseValue(target.destreza, target.level),
            vigor: target.vigor,
            level: target.level,
            isPhysical,
            shieldHardness: system.getBlockValue(target.vigor, target.level),
          });
        })();

  return {
    session: {
      ...session,
      combatants: session.combatants.map((c) =>
        c.id === targetId ? applyHpChange(c, -result.damageTaken) : c,
      ),
    },
    result,
  };
}
