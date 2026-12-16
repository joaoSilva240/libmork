"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Boxes,
  ExternalLink,
  Keyboard,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Search,
  Settings,
  X,
} from "lucide-react";
import type { Campaign, Establishment, Encounter, World } from "@/types";
import { ResizeHandle, Spinner, WindowPortal } from "@/components/ui";
import { useResizableLayout } from "@/hooks/useResizableLayout";
import { useSocket } from "@/context/SocketContext";
import { MasterRoster } from "@/components/campaigns/MasterRoster";
import { SessionLog } from "@/components/campaigns/SessionLog";
import { MissingSessionLog } from "@/components/systems/missing/MissingSessionLog";
import { ContentOverlay } from "@/components/campaigns/ContentOverlay";
import { WorldOverlay } from "@/components/campaigns/WorldOverlay";
import { CampaignSettingsModal } from "./CampaignSettingsModal";
import { MasterScreenConfigPanel } from "./MasterScreenConfigPanel";
import { MasterMediaPanel } from "./shield/MasterMediaPanel";
import { MasterActorsPanel } from "./shield/MasterActorsPanel";
import { ShieldCommandPalette } from "./shield/ShieldCommandPalette";
import { useMasterScreenConfig, type ShieldModuleId } from "@/hooks/useMasterScreenConfig";
import { useTheme } from "@/context/ThemeContext";
import { SceneBar } from "./SceneBar";
import { SceneConfirmDialog } from "./SceneConfirmDialog";
import { useCampaignScene } from "@/hooks/useCampaignScene";
import { SCENES, SCENE_ORDER, modulesForScene, type ActiveScene } from "@/lib/scenes/sceneConfig";
import { sanitizeTimeOfDay, type WorldTimeOfDay } from "@/lib/worlds/worldTime";
import type { CombatSessionState } from "@/lib/engine";
import {
  SHIELD_LEFT_MAX,
  SHIELD_LEFT_MIN,
  SHIELD_RIGHT_MAX,
  SHIELD_RIGHT_MIN,
  fitShieldColumns,
  getMaxSideWidth,
  getShieldGridTemplate,
  type ShieldSide,
} from "@/lib/layout/shieldColumns";

export function CampaignDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const {
    socket,
    isConnected,
    presenceList,
    updateCombatState,
    subscribeCombatState,
    setCampaignDice3DSettings,
  } = useSocket();
  const { applyCampaignThemeOverride, clearCampaignThemeOverride } = useTheme();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [selectedWorldEstablishments, setSelectedWorldEstablishments] = useState<Establishment[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [worldError, setWorldError] = useState<string | null>(null);
  const [isEstablishmentsExpanded, setIsEstablishmentsExpanded] = useState(true);
  const [isUpdatingWorldTime, setIsUpdatingWorldTime] = useState(false);

  const [showContentOverlay, setShowContentOverlay] = useState(false);
  const [selectedWorldId, setSelectedWorldId] = useState<string>("");
  const worldsRequestId = useRef(0);
  const [overlayWorld, setOverlayWorld] = useState<{ id: string; name: string } | null>(null);
  const [rosterVersion, setRosterVersion] = useState(0);
  const [isMesaPopped, setIsMesaPopped] = useState(false);
  const [popupBlockedWarning, setPopupBlockedWarning] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [showLayoutDrawer, setShowLayoutDrawer] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

  const leftPanel = useResizableLayout({
    storageKey: campaign ? `libmork:campaign-left-panel:${campaign.id}` : undefined,
    initialWidth: 240,
    minWidth: SHIELD_LEFT_MIN,
    maxWidth: SHIELD_LEFT_MAX,
  });

  const rightPanel = useResizableLayout({
    storageKey: campaign ? `libmork:campaign-right-panel:${campaign.id}` : undefined,
    initialWidth: 260,
    minWidth: SHIELD_RIGHT_MIN,
    maxWidth: SHIELD_RIGHT_MAX,
  });

  const {
    config: screenConfig,
    updateConfig: updateScreenConfig,
    resetConfig: resetScreenConfig,
  } = useMasterScreenConfig();

  const { activeScene, isSaving, setScene } = useCampaignScene({
    campaignId: campaign?.id ?? null,
    initialScene: campaign?.activeScene,
    socket,
  });

  // Confirmacao de troca de cena com combate ativo (Issue #86, Fase 2).
  const [combatState, setCombatState] = useState<CombatSessionState | null>(null);
  const [pendingScene, setPendingScene] = useState<ActiveScene>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeCombatState((state) => setCombatState(state));
    return unsubscribe;
  }, [subscribeCombatState]);

  const [shieldGridEl, setShieldGridEl] = useState<HTMLDivElement | null>(null);
  const [shieldGridWidth, setShieldGridWidth] = useState(0);

  useEffect(() => {
    if (!shieldGridEl) return;
    const measure = () => setShieldGridWidth(shieldGridEl.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(shieldGridEl);
    return () => observer.disconnect();
  }, [shieldGridEl]);

  // A coluna direita existe quando QUALQUER módulo ordenado nela está visível.
  // Não depende apenas de showSessionLog: Jukebox/Assets/etc. podem ser movidos
  // para a direita e o log pode estar oculto (Issue #75).
  const isModuleVisible = (moduleId: ShieldModuleId): boolean => {
    switch (moduleId) {
      case "sessionLog":
        return screenConfig.showSessionLog;
      // Blocos consolidados (issue #89): visíveis quando pelo menos uma aba está ativa.
      // A aba de recursos Fallout independe dos toggles de mídia do telão.
      case "mediaPanel":
        return (
          screenConfig.showMap ||
          screenConfig.showAssets ||
          screenConfig.showJukebox ||
          campaign?.rulesEngine === "fallout_2d20"
        );
      case "actorsPanel":
        return screenConfig.showCharactersNpcs || screenConfig.showPlayers;
      default:
        return false;
    }
  };
  const hasRightColumn = screenConfig.rightColumnOrder.some(isModuleVisible);

  const shieldLayoutInput = {
    left: leftPanel.width,
    right: rightPanel.width,
    containerWidth: shieldGridWidth,
    showSessionLog: hasRightColumn,
  };
  const shieldColumns = fitShieldColumns(shieldLayoutInput);

  const resizeShieldSide = (side: ShieldSide, delta: number) => {
    if (delta === 0) return;
    const panel = side === "left" ? leftPanel : rightPanel;
    const current = shieldColumns[side];
    const maxWidth = getMaxSideWidth(side, { ...shieldLayoutInput, ...shieldColumns });
    // Só cresce até o limite que preserva a coluna central; encolher é sempre permitido.
    const next =
      delta > 0 ? Math.min(current + delta, Math.max(current, maxWidth)) : current + delta;
    if (next !== panel.width) panel.setWidth(next);
  };

  const handleCloseMesaPopOut = useCallback(() => {
    setIsMesaPopped(false);
  }, []);

  const handleBlockedMesaPopOut = useCallback(() => {
    setIsMesaPopped(false);
    setPopupBlockedWarning(true);
  }, []);

  const loadWorlds = useCallback(async () => {
    const requestId = ++worldsRequestId.current;
    try {
      const response = await fetch(`/api/campaigns/${params.id}/worlds`, {
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok) {
        setWorldError(data.error || "Erro ao carregar mundos");
        return;
      }

      if (requestId !== worldsRequestId.current) return;

      const nextWorlds = data.data as World[];
      setWorlds(nextWorlds);
      setSelectedWorldId((currentWorldId) => {
        if (nextWorlds.some((world) => world.id === currentWorldId)) {
          return currentWorldId;
        }
        return nextWorlds[0]?.id ?? "";
      });
    } catch {
      setWorldError("Erro de conexão. Tente novamente.");
    }
  }, [params.id]);

  useEffect(() => {
    async function loadData() {
      try {
        const response = await fetch(`/api/campaigns/${params.id}`, {
          credentials: "include",
        });
        const data = await response.json();

        if (!response.ok) {
          setError(data.error || "Erro ao carregar campanha");
          return;
        }

        setCampaign(data.data);
        await loadWorlds();
      } catch {
        setError("Erro de conexão. Tente novamente.");
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [params.id, loadWorlds]);

  useEffect(() => {
    if (campaign?.theme) {
      applyCampaignThemeOverride(campaign.theme);
    }
    return () => {
      clearCampaignThemeOverride();
    };
  }, [campaign?.theme, applyCampaignThemeOverride, clearCampaignThemeOverride]);

  useEffect(() => {
    if (campaign && setCampaignDice3DSettings) {
      setCampaignDice3DSettings(campaign.id, {
        dice3dPlayersEnabled: campaign.dice3dPlayersEnabled ?? true,
        dice3dMasterEnabled: campaign.dice3dMasterEnabled ?? true,
      });
    }
  }, [
    campaign?.id,
    campaign?.dice3dPlayersEnabled,
    campaign?.dice3dMasterEnabled,
    setCampaignDice3DSettings,
  ]);

  useEffect(() => {
    if (!selectedWorldId) {
      setSelectedWorldEstablishments([]);
      return;
    }

    async function loadEstablishments() {
      try {
        const res = await fetch(`/api/worlds/${selectedWorldId}/establishments`, {
          credentials: "include",
        });
        const data = await res.json();
        if (res.ok && data.data) {
          setSelectedWorldEstablishments(data.data);
        } else {
          setSelectedWorldEstablishments([]);
        }
      } catch {
        setSelectedWorldEstablishments([]);
      }
    }

    loadEstablishments();
  }, [selectedWorldId]);

  // Propaga o mundo ativo da campanha em tempo real para as fichas dos jogadores
  useEffect(() => {
    if (!socket || !isConnected || !campaign?.id || !selectedWorldId) return;
    const activeWorld = worlds.find((w) => w.id === selectedWorldId);
    if (!activeWorld) return;
    socket.emit("campaign:world-select", {
      campaignId: campaign.id,
      world: {
        id: activeWorld.id,
        name: activeWorld.name,
        coverUrl: activeWorld.coverUrl ?? null,
      },
    });
  }, [socket, isConnected, campaign?.id, selectedWorldId, worlds]);

  const handleToggleEstablishment = async (est: Establishment) => {
    if (!selectedWorldId) return;
    const nextState = !est.isOpen;
    const nextOverride = nextState ? "force_open" : "force_closed";
    try {
      const res = await fetch(`/api/worlds/${selectedWorldId}/establishments/${est.id}/toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isOpen: nextState, manualOverride: nextOverride }),
      });

      if (res.ok) {
        setSelectedWorldEstablishments((prev) =>
          prev.map((item) =>
            item.id === est.id
              ? { ...item, isOpen: nextState, manualOverride: nextOverride }
              : item,
          ),
        );
        socket?.emit("toggle-establishment", {
          campaignId: campaign?.id,
          establishment: { id: est.id, name: est.name, worldId: selectedWorldId },
          isOpen: nextState,
        });
      }
    } catch {
      console.error("Erro ao alternar status do estabelecimento");
    }
  };

  const handleUpdateEstablishment = useCallback(
    (updated: Establishment) => {
      setSelectedWorldEstablishments((prev) => {
        const previous = prev.find((item) => item.id === updated.id);
        if (previous && Boolean(previous.isOpen) !== Boolean(updated.isOpen)) {
          socket?.emit("toggle-establishment", {
            campaignId: campaign?.id,
            establishment: { id: updated.id, name: updated.name, worldId: selectedWorldId },
            isOpen: Boolean(updated.isOpen),
          });
        }
        return prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item));
      });
    },
    [campaign?.id, selectedWorldId, socket],
  );

  const handleChangeWorldTime = useCallback(
    async (worldId: string, timeOfDay: WorldTimeOfDay, dayNumber?: number) => {
      setIsUpdatingWorldTime(true);
      setWorldError(null);

      // Atualização otimista do período/dia no mundo
      setWorlds((prev) =>
        prev.map((w) =>
          w.id === worldId
            ? { ...w, timeOfDay, ...(dayNumber !== undefined ? { dayNumber } : {}) }
            : w,
        ),
      );

      try {
        const res = await fetch(`/api/worlds/${worldId}/time`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            timeOfDay,
            ...(dayNumber !== undefined ? { dayNumber } : {}),
            resetOverrides: true,
          }),
        });
        const json = await res.json();

        if (!res.ok || !json.data) {
          setWorldError(json.error || "Erro ao atualizar período do mundo");
          return;
        }

        const updatedWorld = json.data.world as World | undefined;
        const updatedEstablishments = (json.data.establishments ?? []) as Establishment[];
        const changedIds = new Set<string>(json.data.changedIds ?? []);

        if (updatedWorld) {
          setWorlds((prev) => prev.map((w) => (w.id === worldId ? { ...w, ...updatedWorld } : w)));
        }

        if (worldId === selectedWorldId) {
          setSelectedWorldEstablishments(updatedEstablishments);
        }

        socket?.emit("world-time-updated", {
          campaignId: campaign?.id,
          worldId,
          timeOfDay,
          dayNumber: updatedWorld?.dayNumber ?? dayNumber,
          establishments: updatedEstablishments,
        });

        for (const est of updatedEstablishments) {
          if (changedIds.has(est.id)) {
            socket?.emit("toggle-establishment", {
              campaignId: campaign?.id,
              establishment: { id: est.id, name: est.name, worldId },
              isOpen: Boolean(est.isOpen),
            });
          }
        }
      } catch {
        setWorldError("Erro de conexão ao atualizar período do mundo.");
      } finally {
        setIsUpdatingWorldTime(false);
      }
    },
    [campaign?.id, selectedWorldId, socket],
  );

  const handleSyncEstablishmentsSchedule = useCallback(() => {
    if (!selectedWorldId) return;
    const activeWorld = worlds.find((w) => w.id === selectedWorldId);
    const currentTime = sanitizeTimeOfDay(activeWorld?.timeOfDay);
    void handleChangeWorldTime(selectedWorldId, currentTime, activeWorld?.dayNumber ?? 1);
  }, [handleChangeWorldTime, selectedWorldId, worlds]);

  const handleBulkToggleEstablishments = useCallback(
    async (openAll: boolean) => {
      if (!selectedWorldId || selectedWorldEstablishments.length === 0) return;
      const nextOverride = openAll ? "force_open" : "force_closed";
      setIsUpdatingWorldTime(true);
      try {
        await Promise.all(
          selectedWorldEstablishments.map(async (est) => {
            const res = await fetch(
              `/api/worlds/${selectedWorldId}/establishments/${est.id}/toggle`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ isOpen: openAll, manualOverride: nextOverride }),
              },
            );
            if (res.ok) {
              socket?.emit("toggle-establishment", {
                campaignId: campaign?.id,
                establishment: { id: est.id, name: est.name, worldId: selectedWorldId },
                isOpen: openAll,
              });
            }
          }),
        );

        setSelectedWorldEstablishments((prev) =>
          prev.map((item) => ({ ...item, isOpen: openAll, manualOverride: nextOverride })),
        );
      } catch {
        setWorldError("Erro ao atualizar estabelecimentos em lote.");
      } finally {
        setIsUpdatingWorldTime(false);
      }
    },
    [campaign?.id, selectedWorldEstablishments, selectedWorldId, socket],
  );

  // Encontro ativo do mundo selecionado (fonte REST, autoritativa quando o
  // socket não trouxe combat-state — ex.: após recarregar a página).
  // deps sobre o id derivado (primitivo): `campaign?.id` como dep impede o
  // React Compiler de preservar a memoização (react-hooks/preserve-manual-memoization).
  const campaignId = campaign?.id;
  const isMissingCampaign = campaign?.rulesEngine === "missing_zero";

  useEffect(() => {
    if (!campaignId) return;
    try {
      window.localStorage.setItem("libmork:last-campaign-id", campaignId);
    } catch {
      // ignora erros de storage
    }
  }, [campaignId]);

  const fetchActiveEncounter = useCallback(async (): Promise<Encounter | null> => {
    if (!campaignId || !selectedWorldId) return null;
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/worlds/${selectedWorldId}/encounters`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        return (data.data as Encounter[]).find((encounter) => encounter.isActive) ?? null;
      }
    } catch {
      // erro de rede: seguir sem confirmação; a UI de encontros do MasterRoster
      // continua autoritativa (decisão do plano).
    }
    return null;
  }, [campaignId, selectedWorldId]);

  const handleSceneChange = useCallback(
    async (next: ActiveScene) => {
      if (!campaignId) return;
      if (next === activeScene) return;
      if (next === "combat") {
        void setScene(next); // entrar no Combate nunca confirma (retoma ou abre o modal)
        return;
      }
      const encounter = await fetchActiveEncounter();
      if (combatState?.active || encounter) {
        setPendingScene(next);
        setConfirmOpen(true);
        return;
      }
      void setScene(next);
    },
    [campaignId, activeScene, combatState, fetchActiveEncounter, setScene],
  );

  const confirmEndAndSwitch = useCallback(async () => {
    if (!campaignId) return;
    const encounter = await fetchActiveEncounter();
    if (encounter) {
      await fetch(`/api/campaigns/${campaignId}/encounters/${encounter.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false }),
        credentials: "include",
      }).catch(() => {});
    }
    if (combatState?.active) updateCombatState({ ...combatState, active: false });
    setConfirmOpen(false);
    const target = pendingScene;
    setPendingScene(null);
    void setScene(target, "ended");
  }, [campaignId, combatState, fetchActiveEncounter, pendingScene, setScene, updateCombatState]);

  const confirmKeepAndSwitch = useCallback(() => {
    setConfirmOpen(false);
    const target = pendingScene;
    setPendingScene(null);
    void setScene(target, "kept");
  }, [pendingScene, setScene]);

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key;

      if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "k") {
        event.preventDefault();
        setShowCommandPalette((prev) => !prev);
        return;
      }

      if (key === "Escape") {
        if (showCommandPalette) {
          setShowCommandPalette(false);
          return;
        }
        if (showShortcutsModal) {
          setShowShortcutsModal(false);
          return;
        }
        if (showLayoutDrawer) {
          setShowLayoutDrawer(false);
          return;
        }
        return;
      }

      if (isEditableTarget(event.target)) return;

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (!isMissingCampaign && key >= "1" && key <= "5") {
          const scene = SCENE_ORDER[Number(key) - 1];
          if (scene) {
            event.preventDefault();
            void handleSceneChange(scene);
          }
          return;
        }
        if (!isMissingCampaign && key === "0") {
          event.preventDefault();
          void handleSceneChange(null);
          return;
        }
        if (key.toLowerCase() === "f" && !isMesaPopped) {
          event.preventDefault();
          setIsFocusMode((prev) => !prev);
          return;
        }
        if (key.toLowerCase() === "m") {
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("libmork:jukebox-toggle-play"));
          return;
        }
        if (key.toLowerCase() === "n") {
          event.preventDefault();
          window.dispatchEvent(new CustomEvent("libmork:combat-next-turn"));
          return;
        }
      }

      if (key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setShowShortcutsModal((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleSceneChange,
    isMesaPopped,
    isMissingCampaign,
    showCommandPalette,
    showLayoutDrawer,
    showShortcutsModal,
  ]);

  const handleDelete = async () => {
    if (
      !window.confirm(
        "Tem certeza que deseja excluir esta campanha? Todos os mundos e vínculos serão removidos.",
      )
    ) {
      return;
    }

    setIsDeleting(true);
    try {
      const response = await fetch(`/api/campaigns/${params.id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Erro ao excluir campanha");
        setIsDeleting(false);
        return;
      }

      router.push("/master");
    } catch {
      setError("Erro de conexão. Tente novamente.");
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-[400px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-800 bg-red-900/30 p-4 text-red-300">{error}</div>
    );
  }

  if (!campaign) {
    return null;
  }

  const isMissing = campaign.rulesEngine === "missing_zero";
  const isFocusActive = isFocusMode && !isMesaPopped;
  const onlinePresence = Array.isArray(presenceList) ? presenceList.filter((p) => p.online) : [];
  const hasConnectionState = typeof isConnected === "boolean";
  // Missing neutraliza as cenas (fallback "neutral" = comportamento atual).
  const estVis = isMissing ? "neutral" : modulesForScene(activeScene).establishments;

  // Renderiza dinamicamente cada módulo do escudo conforme a ordenação/visibilidade
  // configurada. Módulos consolidados com abas: mediaPanel e actorsPanel (issue #89).
  const renderModule = (moduleId: ShieldModuleId) => {
    switch (moduleId) {
      case "mediaPanel":
        if (!isModuleVisible("mediaPanel")) return null;
        return (
          <MasterMediaPanel
            systemId={campaign.rulesEngine}
            campaignId={campaign.id}
            masterId={campaign.masterId}
            activeAssetId={campaign.activeAssetId ?? null}
            isMissing={isMissing}
            isFallout={campaign.rulesEngine === "fallout_2d20"}
            showMap={screenConfig.showMap}
            showAssets={screenConfig.showAssets}
            showJukebox={screenConfig.showJukebox}
            worlds={worlds}
            worldError={worldError}
            selectedWorldId={selectedWorldId}
            onSelectWorld={setSelectedWorldId}
            onOpenWorld={setOverlayWorld}
            establishments={selectedWorldEstablishments}
            isEstablishmentsExpanded={isEstablishmentsExpanded}
            onToggleEstablishmentsExpanded={() => setIsEstablishmentsExpanded((prev) => !prev)}
            onToggleEstablishment={handleToggleEstablishment}
            onUpdateEstablishment={handleUpdateEstablishment}
            isUpdatingTime={isUpdatingWorldTime}
            onChangeWorldTime={(wId, period, day) => void handleChangeWorldTime(wId, period, day)}
            onSyncEstablishmentsSchedule={handleSyncEstablishmentsSchedule}
            onBulkToggleEstablishments={(openAll) => void handleBulkToggleEstablishments(openAll)}
            activeScene={activeScene}
            className="lg:min-h-[200px]"
          />
        );

      case "actorsPanel":
        if (!isModuleVisible("actorsPanel")) return null;
        return (
          <MasterActorsPanel
            campaignId={campaign.id}
            rosterVersion={rosterVersion}
            showCharactersNpcs={screenConfig.showCharactersNpcs}
            showPlayers={screenConfig.showPlayers}
            className="lg:min-h-[200px]"
          />
        );

      case "sessionLog":
        if (!screenConfig.showSessionLog) return null;
        return (
          <div className="flex-1 min-h-[220px]">
            {!isMissing ? (
              <SessionLog campaignId={campaign.id} showDiceRolls={screenConfig.showDiceRolls} />
            ) : (
              <MissingSessionLog campaignId={campaign.id} />
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header Hero com Imagem de Capa e Gradiente */}
      <div
        data-testid="shield-header"
        className={`relative overflow-hidden mb-2 rounded-xl border px-4 py-2.5 shrink-0 shadow-lg ${
          isMissing
            ? "border-zinc-800 bg-[#0d0e12] font-mono shadow-rose-950/20"
            : "border-dominant-border bg-secondary-card"
        } ${activeScene && !isMissing ? `ring-1 ${SCENES[activeScene].accentClasses}` : ""}`}
        style={
          campaign.coverImageUrl
            ? {
                backgroundImage: `url(${campaign.coverImageUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {campaign.coverImageUrl && (
          <div className="absolute inset-0 bg-gradient-to-r from-dominant-deep via-dominant-deep/85 to-dominant-deep/60 pointer-events-none" />
        )}

        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/master"
              className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold transition-colors drop-shadow ${
                isMissing
                  ? "text-rose-400 hover:text-rose-300"
                  : "text-accent-hover hover:text-accent"
              }`}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Voltar</span>
            </Link>
            <div
              className={`h-4 w-[1px] shrink-0 ${isMissing ? "bg-zinc-700" : "bg-dominant-border"}`}
            />
            <h1 className="text-base font-bold text-secondary-pure truncate drop-shadow-md">
              {campaign.name}
            </h1>
            {campaign.worldMapUrl && (
              <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-950/90 border border-emerald-700/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 drop-shadow">
                <MapIcon size={12} aria-hidden="true" />
                <span>Mapa Mundi</span>
              </span>
            )}
            {isMissing ? (
              <span className="shrink-0 rounded bg-rose-950/90 border border-rose-800 px-2 py-0.5 text-[10px] text-rose-300 font-bold uppercase tracking-wider font-mono">
                <span>MISSING — Edição ZERO</span> {/* ARQUIVO CONFIDENCIAL */}
              </span>
            ) : campaign.rulesEngine === "fallout_2d20" ? (
              <span
                style={{ fontFamily: "var(--font-overseer), 'Overseer', sans-serif" }}
                className="shrink-0 rounded bg-[#0c3260] border border-[#ffc200]/80 px-2.5 py-0.5 text-xs text-[#ffc200] font-bold tracking-wider"
              >
                Fallout 2d20
              </span>
            ) : (
              <span className="hidden sm:inline-flex rounded bg-accent/20 border border-accent/40 px-2 py-0.5 text-[10px] text-accent-hover font-medium">
                {campaign.rulesEngine === "pf2e"
                  ? "Pathfinder 2e"
                  : campaign.rulesEngine === "dual_d20_sum"
                    ? "2d20 somado"
                    : "d20 + mod"}
              </span>
            )}
            {hasConnectionState && (
              <span
                data-testid="shield-connection-status"
                className={`hidden md:inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  isConnected
                    ? "border-emerald-700/60 bg-emerald-950/80 text-emerald-300"
                    : "border-rose-700/60 bg-rose-950/80 text-rose-300"
                }`}
                title={isConnected ? "Conectado em tempo real" : "Reconectando ao servidor..."}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isConnected ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                  }`}
                />
                <span>{isConnected ? "Ao Vivo" : "Conectando..."}</span>
              </span>
            )}
            {onlinePresence.length > 0 && (
              <div
                data-testid="shield-presence-avatars"
                className="hidden xl:flex shrink-0 items-center -space-x-1"
                aria-label={`${onlinePresence.length} participantes online`}
              >
                {onlinePresence.slice(0, 4).map((p) => (
                  <div
                    key={p.userId}
                    title={`${p.userName} (${p.role === "master" ? "Mestre" : "Jogador"})`}
                    className="relative"
                  >
                    <div
                      className={`flex h-5 w-5 items-center justify-center rounded-full border border-dominant-deep text-[9px] font-bold text-white ${
                        p.role === "master" ? "bg-accent" : "bg-blue-600"
                      }`}
                    >
                      {p.userName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full border border-dominant-deep bg-emerald-400" />
                  </div>
                ))}
                {onlinePresence.length > 4 && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border border-dominant-deep bg-dominant-container text-[9px] font-bold text-secondary-pure">
                    +{onlinePresence.length - 4}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isMissing && (
              <SceneBar
                activeScene={activeScene}
                onSceneChange={(next) => void handleSceneChange(next)}
                combatBackgroundActive={!!combatState?.active && activeScene !== "combat"}
                disabled={isSaving}
              />
            )}
            <button
              type="button"
              data-testid="shield-command-btn"
              onClick={() => setShowCommandPalette(true)}
              className={`rounded-lg px-2.5 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                isMissing
                  ? "border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                  : "border border-secondary-border bg-dominant-container hover:bg-dominant-dark text-secondary-pure"
              }`}
              title="Paleta de comandos (Ctrl+K)"
              aria-label="Abrir paleta de comandos"
            >
              <Search size={15} aria-hidden="true" />
              <kbd className="hidden xl:inline rounded border border-secondary-border bg-dominant-deep px-1 text-[10px] font-mono text-secondary-muted">
                Ctrl+K
              </kbd>
            </button>
            {!isMesaPopped && (
              <button
                type="button"
                data-testid="shield-focus-toggle"
                aria-pressed={isFocusMode}
                onClick={() => setIsFocusMode((prev) => !prev)}
                className={`rounded-lg px-2.5 py-1.5 flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                  isFocusMode
                    ? "bg-accent text-white hover:bg-accent-hover"
                    : isMissing
                      ? "border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                      : "border border-secondary-border bg-dominant-container hover:bg-dominant-dark text-secondary-pure"
                }`}
                title={isFocusMode ? "Sair do Modo Foco" : "Modo Foco (ocultar laterais)"}
                aria-label={isFocusMode ? "Sair do Modo Foco" : "Modo Foco (ocultar laterais)"}
              >
                {isFocusMode ? (
                  <Minimize2 size={16} aria-hidden="true" />
                ) : (
                  <Maximize2 size={16} aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              data-testid="shield-layout-btn"
              onClick={() => setShowLayoutDrawer(true)}
              className={`rounded-lg px-2.5 py-1.5 flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                isMissing
                  ? "border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                  : "border border-secondary-border bg-dominant-container hover:bg-dominant-dark text-secondary-pure"
              }`}
              title="Layout do Escudo"
              aria-label="Layout do Escudo"
            >
              <LayoutGrid size={16} aria-hidden="true" />
            </button>
            {!isMissing && (
              <button
                type="button"
                onClick={() => setShowContentOverlay(true)}
                className="bg-accent hover:bg-accent-hover text-white rounded-lg px-2.5 py-1.5 flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                title="Gerenciar Conteúdo"
                aria-label="Gerenciar Conteúdo"
              >
                <Boxes size={16} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className={`rounded-lg px-2.5 py-1.5 flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                isMissing
                  ? "border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                  : "border border-secondary-border bg-dominant-container hover:bg-dominant-dark text-secondary-pure"
              }`}
              title="Configurações e Edição da Campanha"
              aria-label="Configurações e Edição da Campanha"
            >
              <Settings size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {popupBlockedWarning && (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-amber-600/50 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          <span>
            O navegador bloqueou a abertura da janela da Mesa. Permita pop-ups para este site para
            usar esta função.
          </span>
          <button
            onClick={() => setPopupBlockedWarning(false)}
            className="ml-2 font-bold text-amber-400 hover:underline"
          >
            Fechar
          </button>
        </div>
      )}

      {isMesaPopped && (
        <div
          data-testid="mesa-popped-banner"
          className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-secondary-pure shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ExternalLink className="h-4 w-4 shrink-0 text-accent-hover" aria-hidden="true" />
            <span className="font-medium truncate">Mesa destacada em janela externa</span>
          </div>
          <button
            type="button"
            onClick={() => setIsMesaPopped(false)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-white hover:bg-accent-hover transition-colors cursor-pointer"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reencaixar Mesa</span>
          </button>
        </div>
      )}

      <div
        ref={setShieldGridEl}
        data-testid="shield-grid"
        className={`flex-1 grid grid-cols-1 gap-2.5 overflow-hidden min-h-0 min-w-0 w-full ${
          isMesaPopped
            ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
            : isFocusActive
              ? "lg:grid-cols-[minmax(0,1fr)]"
              : "lg:grid-cols-[var(--libmork-columns)]"
        }`}
        style={
          isMesaPopped || isFocusActive
            ? undefined
            : ({
                "--w-l": `${shieldColumns.left}px`,
                "--w-r": `${shieldColumns.right}px`,
                "--libmork-columns": getShieldGridTemplate(hasRightColumn),
              } as CSSProperties)
        }
      >
        {/* ===== Coluna esquerda — módulos ordenados dinamicamente ===== */}
        <div
          data-testid="shield-left-column"
          className={`relative flex-col gap-3 overflow-y-auto min-h-0 h-full min-w-0 ${
            isFocusActive ? "hidden" : "flex"
          }`}
        >
          {screenConfig.leftColumnOrder.map((modId) => (
            <Fragment key={`left-${modId}`}>{renderModule(modId)}</Fragment>
          ))}

          <ResizeHandle
            direction="horizontal"
            variant="edge-vertical"
            position="bottom-right"
            onResize={(dx) => resizeShieldSide("left", dx)}
            onReset={() => leftPanel.reset()}
            title="Redimensionar coluna de gestão"
            data-testid="resize-left-column"
          />
        </div>

        {!isMesaPopped && (
          <div
            className={`relative flex flex-col h-full min-h-0 min-w-0 overflow-hidden rounded-xl border p-2.5 ${
              isMissing
                ? "border-zinc-800 bg-[#0d0e12]"
                : "border-dominant-border bg-secondary-card"
            }`}
          >
            <MasterRoster
              key={`roster-${rosterVersion}`}
              campaignId={campaign.id}
              selectedWorldId={selectedWorldId}
              worlds={worlds}
              onSelectWorld={setSelectedWorldId}
              activeScene={activeScene}
              onTogglePopOut={() => setIsMesaPopped(true)}
              rulesEngine={campaign.rulesEngine}
              showRoster={screenConfig.showRoster}
              showCanvas={screenConfig.showCanvas}
              showMap={screenConfig.showMap}
              onResetConfig={resetScreenConfig}
            />

            {hasRightColumn && !isFocusActive && (
              <ResizeHandle
                direction="horizontal"
                variant="edge-vertical"
                position="bottom-right"
                onResize={(dx) => resizeShieldSide("right", -dx)}
                onReset={() => rightPanel.reset()}
                title="Redimensionar coluna da mesa"
                data-testid="resize-center-column"
              />
            )}
          </div>
        )}

        {/* ===== Coluna direita — módulos ordenados dinamicamente ===== */}
        {hasRightColumn && (
          <div
            data-testid="shield-right-column"
            className={`relative flex-col gap-3 overflow-y-auto min-h-0 h-full min-w-0 ${
              isFocusActive ? "hidden" : "flex"
            }`}
          >
            {screenConfig.rightColumnOrder.map((modId) => (
              <Fragment key={`right-${modId}`}>{renderModule(modId)}</Fragment>
            ))}

            {!isMesaPopped && (
              <ResizeHandle
                direction="horizontal"
                variant="edge-vertical"
                position="bottom-left"
                onResize={(dx) => resizeShieldSide("right", -dx)}
                onReset={() => rightPanel.reset()}
                title="Redimensionar coluna de logs"
                data-testid="resize-right-column"
              />
            )}
          </div>
        )}
      </div>

      {showLayoutDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={() => setShowLayoutDrawer(false)}
        >
          <div
            data-testid="shield-layout-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Layout do Escudo"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-dominant-border bg-dominant-deep shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-dominant-border bg-secondary-card px-4 py-3 shrink-0">
              <div className="flex items-center gap-2">
                <LayoutGrid className="h-4 w-4 text-accent-hover" aria-hidden="true" />
                <h2 className="text-sm font-bold text-secondary-pure">Layout do Escudo</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowLayoutDrawer(false)}
                aria-label="Fechar Layout do Escudo"
                title="Fechar Layout do Escudo"
                className="rounded-lg p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <MasterScreenConfigPanel
                config={screenConfig}
                onUpdate={updateScreenConfig}
                onReset={resetScreenConfig}
              />
            </div>
          </div>
        </div>
      )}

      {showContentOverlay && (
        <ContentOverlay
          campaignId={campaign.id}
          campaign={campaign}
          onClose={() => {
            setShowContentOverlay(false);
            setRosterVersion((v) => v + 1);
            void loadWorlds();
          }}
        />
      )}

      {overlayWorld && (
        <WorldOverlay
          campaignId={campaign.id}
          worldId={overlayWorld.id}
          worldName={overlayWorld.name}
          onClose={() => setOverlayWorld(null)}
          onChanged={() => setRosterVersion((v) => v + 1)}
        />
      )}

      {showSettingsModal && campaign && (
        <CampaignSettingsModal
          campaign={campaign}
          onClose={() => setShowSettingsModal(false)}
          onSaved={(updated) => {
            setCampaign(updated);
            if (updated.theme) {
              applyCampaignThemeOverride(updated.theme);
            }
          }}
          onDelete={handleDelete}
          isDeleting={isDeleting}
        />
      )}

      <ShieldCommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        isMissing={isMissing}
        activeScene={activeScene}
        onSelectScene={(next) => void handleSceneChange(next)}
        worlds={worlds}
        selectedWorldId={selectedWorldId}
        onSelectWorld={setSelectedWorldId}
        onOpenWorld={setOverlayWorld}
        isFocusMode={isFocusMode}
        onToggleFocus={() => setIsFocusMode((prev) => !prev)}
        isMesaPopped={isMesaPopped}
        onTogglePopOut={() => setIsMesaPopped((prev) => !prev)}
        onToggleJukebox={() => {
          window.dispatchEvent(new CustomEvent("libmork:jukebox-toggle-play"));
        }}
        onOpenLayoutDrawer={() => setShowLayoutDrawer(true)}
        onOpenContentOverlay={() => setShowContentOverlay(true)}
        onOpenSettingsModal={() => setShowSettingsModal(true)}
        onOpenShortcutsModal={() => setShowShortcutsModal(true)}
        combatActive={Boolean(combatState?.active)}
        onNextTurn={() => {
          window.dispatchEvent(new CustomEvent("libmork:combat-next-turn"));
        }}
      />

      {showShortcutsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          onClick={() => setShowShortcutsModal(false)}
        >
          <div
            data-testid="shield-shortcuts-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Atalhos de teclado do Escudo"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-xl border border-secondary-border bg-secondary-card text-secondary-pure shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-dominant-border bg-dominant-deep px-4 py-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-accent-hover" aria-hidden="true" />
                <h2 className="text-sm font-bold text-secondary-pure">
                  Atalhos de Teclado do Escudo
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                aria-label="Fechar atalhos de teclado"
                className="rounded-lg p-1 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs">
              {[
                { key: "Ctrl + K", desc: "Abrir / fechar paleta de comandos" },
                ...(!isMissing
                  ? [
                      {
                        key: "Alt + 1..5",
                        desc: "Alternar cena (Combate, Interlúdio, Furtividade, Investigação, Fuga)",
                      },
                      { key: "Alt + 0", desc: "Voltar ao Modo Livre" },
                    ]
                  : []),
                { key: "Alt + F", desc: "Alternar Modo Foco (ocultar laterais)" },
                { key: "Alt + M", desc: "Tocar / Pausar Jukebox de Áudio" },
                { key: "Alt + N", desc: "Avançar para o próximo turno do combate" },
                { key: "?", desc: "Exibir / ocultar esta legenda de atalhos" },
                { key: "Esc", desc: "Fechar modal, paleta ou drawer ativo" },
              ].map((shortcut) => (
                <div
                  key={shortcut.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-dominant-border bg-dominant-deep/70 px-3 py-2"
                >
                  <span className="text-secondary-offwhite">{shortcut.desc}</span>
                  <kbd className="shrink-0 rounded border border-secondary-border bg-secondary-card px-2 py-0.5 text-[10px] font-mono font-semibold text-accent-hover">
                    {shortcut.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <SceneConfirmDialog
        open={confirmOpen}
        targetLabel={pendingScene ? SCENES[pendingScene].label : ""}
        onCancel={() => {
          setConfirmOpen(false);
          setPendingScene(null);
        }}
        onEndAndSwitch={() => void confirmEndAndSwitch()}
        onKeepAndSwitch={confirmKeepAndSwitch}
      />

      <WindowPortal
        isOpen={isMesaPopped}
        onClose={handleCloseMesaPopOut}
        title={`Mesa — ${campaign.name}`}
        width={1280}
        height={800}
        onBlocked={handleBlockedMesaPopOut}
      >
        <div className="flex flex-col h-full w-full overflow-hidden bg-dominant-deep p-2.5">
          <MasterRoster
            key={`roster-popped-${rosterVersion}`}
            campaignId={campaign.id}
            selectedWorldId={selectedWorldId}
            worlds={worlds}
            onSelectWorld={setSelectedWorldId}
            activeScene={activeScene}
            isPoppedOut={true}
            onTogglePopOut={() => setIsMesaPopped(false)}
            rulesEngine={campaign.rulesEngine}
            showRoster={screenConfig.showRoster}
            showCanvas={screenConfig.showCanvas}
            showMap={screenConfig.showMap}
            onResetConfig={resetScreenConfig}
          />
        </div>
      </WindowPortal>
    </div>
  );
}
