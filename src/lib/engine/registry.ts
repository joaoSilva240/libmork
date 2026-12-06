// =============================================================================
// Libmork — Gerenciador e Registro de Sistemas de Regras (Modular Systems)
// =============================================================================

import type { GameSystem } from "./types";
import { libmorkSystem } from "./systems/libmorkSystem";
import { pf2eSystem } from "./systems/pf2eSystem";

const systemsRegistry = new Map<string, GameSystem>();

// Registra sistemas disponíveis
systemsRegistry.set(libmorkSystem.id, libmorkSystem);
systemsRegistry.set(pf2eSystem.id, pf2eSystem);

/**
 * Registra um novo sistema de regras na engine.
 */
export function registerGameSystem(system: GameSystem): void {
  systemsRegistry.set(system.id, system);
}

/**
 * Retorna uma instância do sistema pelo ID ou o sistema padrão (Libmork).
 */
export function getGameSystem(systemId: string = "libmork"): GameSystem {
  const system = systemsRegistry.get(systemId);
  if (!system) {
    // Fallback para Libmork se o sistema solicitado não estiver registrado
    return libmorkSystem;
  }
  return system;
}

/**
 * Lista todos os sistemas de regras disponíveis.
 */
export function listGameSystems(): Array<{ id: string; name: string; description: string }> {
  return Array.from(systemsRegistry.values()).map((sys) => ({
    id: sys.id,
    name: sys.name,
    description: sys.description,
  }));
}

/**
 * Traduz o motor de regras da campanha (`campaigns.rules_engine`) no sistema registrado.
 * Motores sem sistema próprio no registry continuam no Libmork, que é o comportamento atual.
 */
export function getGameSystemForRulesEngine(rulesEngine?: string | null): GameSystem {
  switch (rulesEngine) {
    case "pf2e":
      return getGameSystem("pf2e");
    default:
      return getGameSystem("libmork");
  }
}
