// =============================================================================
// Libmork — Barrel Export da Camada de Persistência Poliglota (MongoDB)
// =============================================================================

import type { Db } from "mongodb";
import { CampaignSystemStateRepo } from "./campaign-system-state-repo";
import { CharacterSheetRepo } from "./character-sheet-repo";
import { CrossDbCleanupService } from "./cleanup-service";
import { CompendiumRepo } from "./compendium-repo";
import { PluginManifestRepo } from "./plugin-manifest-repo";
import { SessionLogRepo } from "./session-log-repo";
import { ThemeRepo } from "./theme-repo";
import { UserPreferencesRepo } from "./user-preferences-repo";

export * from "./types";
export * from "./indexes";
export * from "./theme-repo";
export * from "./user-preferences-repo";
export * from "./character-sheet-repo";
export * from "./compendium-repo";
export * from "./campaign-system-state-repo";
export * from "./session-log-repo";
export * from "./plugin-manifest-repo";
export * from "./cleanup-service";

export interface PersistenceContainer {
  themes: ThemeRepo;
  userPreferences: UserPreferencesRepo;
  characterSheets: CharacterSheetRepo;
  compendium: CompendiumRepo;
  campaignSystemStates: CampaignSystemStateRepo;
  sessionLogs: SessionLogRepo;
  pluginManifests: PluginManifestRepo;
  cleanup: CrossDbCleanupService;
}

export function createPersistenceContainer(db?: Db): PersistenceContainer {
  return {
    themes: new ThemeRepo(db),
    userPreferences: new UserPreferencesRepo(db),
    characterSheets: new CharacterSheetRepo(db),
    compendium: new CompendiumRepo(db),
    campaignSystemStates: new CampaignSystemStateRepo(db),
    sessionLogs: new SessionLogRepo(db),
    pluginManifests: new PluginManifestRepo(db),
    cleanup: new CrossDbCleanupService(db),
  };
}
