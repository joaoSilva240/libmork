"use client";

import { useEffect, useState, useSyncExternalStore, useCallback } from "react";
import { Image, Music, Radiation } from "lucide-react";
import { LmScenesIcon } from "@/components/icons";
import { MasterJukebox } from "@/components/campaigns/MasterJukebox";
import { MasterAssetsPanel } from "@/components/campaigns/MasterAssetsPanel";
import { MasterWorldsPanel } from "./MasterWorldsPanel";
import { MasterFalloutPanel } from "./MasterFalloutPanel";
import { ShieldTabContainer, type ShieldTabDef } from "./ShieldTabContainer";
import { useSocket } from "@/context/SocketContext";
import type { Establishment, World } from "@/types";
import type { ActiveScene } from "@/lib/scenes/sceneConfig";
import type { WorldTimeOfDay } from "@/lib/worlds/worldTime";
import { defaultPluginRegistry } from "@/lib/plugins/registry";
import type { ShieldPanelDefinition } from "@libmork/sdk";

type MasterMediaPanelProps = {
  systemId: string;
  campaignId: string;
  masterId: string;
  activeAssetId: string | null;
  isMissing: boolean;
  /** Aba de recursos (AP e Radiação) exclusiva de campanhas Fallout 2d20. */
  isFallout: boolean;
  showMap: boolean;
  showAssets: boolean;
  showJukebox: boolean;
  // Conteúdo da aba de Mundos (estado permanece em CampaignDetail):
  worlds: World[];
  worldError: string | null;
  selectedWorldId: string;
  onSelectWorld: (worldId: string) => void;
  onOpenWorld: (world: { id: string; name: string }) => void;
  establishments: Establishment[];
  isEstablishmentsExpanded: boolean;
  onToggleEstablishmentsExpanded: () => void;
  onToggleEstablishment: (establishment: Establishment) => void;
  onUpdateEstablishment?: (updated: Establishment) => void;
  isUpdatingTime?: boolean;
  onChangeWorldTime?: (worldId: string, timeOfDay: WorldTimeOfDay, dayNumber?: number) => void;
  onSyncEstablishmentsSchedule?: () => void;
  onBulkToggleEstablishments?: (isOpen: boolean) => void;
  className?: string;
  activeScene?: ActiveScene;
};

const EMPTY_PLUGIN_PANELS: ShieldPanelDefinition[] = [];

/**
 * Painel Unificado de Cenário & Mídia do Escudo (issue #89): consolida
 * Mundos, Assets e Jukebox em um contêiner com abas. As abas ficam montadas
 * enquanto visíveis — o áudio da Jukebox não para ao trocar de aba.
 * Campanhas Fallout 2d20 ganham a aba de recursos (AP e Radiação).
 */
export function MasterMediaPanel({
  systemId,
  campaignId,
  masterId,
  activeAssetId,
  isMissing,
  isFallout,
  showMap,
  showAssets,
  showJukebox,
  worlds,
  worldError,
  selectedWorldId,
  onSelectWorld,
  onOpenWorld,
  establishments,
  isEstablishmentsExpanded,
  onToggleEstablishmentsExpanded,
  onToggleEstablishment,
  onUpdateEstablishment,
  isUpdatingTime,
  onChangeWorldTime,
  onSyncEstablishmentsSchedule,
  onBulkToggleEstablishments,
  className = "",
  activeScene = null,
}: MasterMediaPanelProps) {
  const { subscribeCampaignAssetActivated, subscribeCampaignAssetDeactivated } = useSocket();
  const [liveAssetId, setLiveAssetId] = useState<string | null>(activeAssetId);
  const [playingCount, setPlayingCount] = useState(0);
  const subscribe = useCallback(
    (listener: () => void) =>
      defaultPluginRegistry.subscribeRegistry((event) => {
        if (event.pluginId === systemId) listener();
      }),
    [systemId],
  );
  const pluginPanels = useSyncExternalStore(
    subscribe,
    () => defaultPluginRegistry.getPluginSlot(systemId, "shield.panels") ?? EMPTY_PLUGIN_PANELS,
    () => defaultPluginRegistry.getPluginSlot(systemId, "shield.panels") ?? EMPTY_PLUGIN_PANELS,
  );

  useEffect(() => {
    setLiveAssetId(activeAssetId);
  }, [activeAssetId]);

  useEffect(() => {
    const unsubActivated = subscribeCampaignAssetActivated?.((asset) => {
      if (!asset || (asset.campaignId && asset.campaignId !== campaignId)) return;
      setLiveAssetId(asset.id);
    });
    const unsubDeactivated = subscribeCampaignAssetDeactivated?.(() => {
      setLiveAssetId(null);
    });
    return () => {
      unsubActivated?.();
      unsubDeactivated?.();
    };
  }, [campaignId, subscribeCampaignAssetActivated, subscribeCampaignAssetDeactivated]);

  const tabs: ShieldTabDef[] = [
    {
      id: "fallout",
      label: "Recursos Fallout 2d20 — AP e Radiação",
      shortLabel: "2d20",
      icon: Radiation,
      visible: isFallout,
      content: <MasterFalloutPanel campaignId={campaignId} />,
    },
    {
      id: "worlds",
      label: isMissing ? "Cenas / Locais de Investigação" : "Mundos & Cenas de Investigação",
      shortLabel: isMissing ? "Cenas" : "Mundos",
      badge: worlds.length > 0 ? worlds.length : undefined,
      icon: LmScenesIcon,
      visible: showMap,
      content: (
        <MasterWorldsPanel
          campaignId={campaignId}
          isMissing={isMissing}
          worlds={worlds}
          worldError={worldError}
          selectedWorldId={selectedWorldId}
          onSelectWorld={onSelectWorld}
          onOpenWorld={onOpenWorld}
          establishments={establishments}
          isEstablishmentsExpanded={isEstablishmentsExpanded}
          onToggleEstablishmentsExpanded={onToggleEstablishmentsExpanded}
          onToggleEstablishment={onToggleEstablishment}
          onUpdateEstablishment={onUpdateEstablishment}
          isUpdatingTime={isUpdatingTime}
          onChangeWorldTime={onChangeWorldTime}
          onSyncEstablishmentsSchedule={onSyncEstablishmentsSchedule}
          onBulkToggleEstablishments={onBulkToggleEstablishments}
          activeScene={activeScene}
        />
      ),
    },
    {
      id: "assets",
      label: "Assets & Handouts",
      shortLabel: "Assets",
      isLive: Boolean(liveAssetId),
      liveTitle: liveAssetId ? "Assets & Handouts — projeção ativa aos jogadores" : undefined,
      icon: Image,
      visible: showAssets,
      content: (
        <MasterAssetsPanel
          campaignId={campaignId}
          initialActiveAssetId={activeAssetId}
          className="h-full w-full overflow-y-auto border-0 bg-transparent p-3"
          isCompact={true}
        />
      ),
    },
    {
      id: "jukebox",
      label: "Jukebox de Áudio",
      shortLabel: "Jukebox",
      isLive: playingCount > 0,
      badge: playingCount > 0 ? playingCount : undefined,
      liveTitle:
        playingCount > 0
          ? `Jukebox de Áudio — ${playingCount} faixa(s) em reprodução`
          : undefined,
      icon: Music,
      visible: showJukebox,
      content: (
        <MasterJukebox
          campaignId={campaignId}
          userId={masterId}
          userName="Mestre"
          activeScene={activeScene}
          isFallout={isFallout}
          onPlayingCountChange={setPlayingCount}
          className="h-full w-full overflow-y-auto border-0 bg-transparent p-3"
        />
      ),
    },
  ];

  const registeredTabs: ShieldTabDef[] = (pluginPanels as ShieldPanelDefinition[]).map((panel) => {
    const Panel = panel.component;
    return {
      id: `plugin:${systemId}:${panel.id}`,
      label: panel.label,
      shortLabel: panel.shortLabel,
      icon: panel.icon,
      badge: panel.badge,
      isLive: panel.isLive,
      liveTitle: panel.liveTitle,
      visible: panel.defaultVisible ?? true,
      content: (
        <Panel
          campaignId={campaignId}
          masterId={masterId}
          systemId={systemId}
          isActive
        />
      ),
    };
  });

  return (
    <ShieldTabContainer
      persistKey="libmork:shield-tab:media"
      tabs={[...tabs, ...registeredTabs]}
      className={className}
    />
  );
}
