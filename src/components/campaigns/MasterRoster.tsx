"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Npc, World, Encounter } from "@/types";
import { ActorOverlay } from "@/components/campaigns/ActorOverlay";
import type { RosterActor, RosterPlayer } from "@/components/campaigns/ActorOverlay";
import { InfiniteCanvas } from "@/components/campaigns/InfiniteCanvas";
import { CharacterCarousel } from "@/components/campaigns/CharacterCarousel";
import { EncounterModal } from "@/components/campaigns/EncounterModal";
import { useSocket } from "@/context/SocketContext";
import type { CombatSessionState } from "@/lib/engine";
import { advanceCombatTurn, spendCombatActions } from "@/lib/engine";
import { Spinner } from "@/components/ui";
import { ResizeHandle } from "@/components/ui";
import { useResizableLayout } from "@/hooks/useResizableLayout";
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  Flag,
  Map as MapIcon,
  Minimize2,
  Palette,
  Pin,
  SkipForward,
  Swords,
  X,
  Zap,
} from "lucide-react";
import { MissingHabitantSheet } from "@/components/systems/missing/MissingHabitantSheet";
import type { MissingHabitant, EquipmentStatus } from "@/lib/systems/missing/types";
import { NEUTRAL_MODULES, modulesForScene, type ActiveScene } from "@/lib/scenes/sceneConfig";

const CombatTrackerModal = dynamic(
  () =>
    import("@/components/combat/CombatTrackerModal").then((m) => ({
      default: m.CombatTrackerModal,
    })),
  {
    ssr: false,
    loading: () => null,
  },
);

const MapEditor = dynamic(
  () => import("@/components/campaigns/MapEditor").then((m) => ({ default: m.MapEditor })),
  {
    ssr: false,
    loading: () => <div className="animate-pulse bg-gray-800 h-96 rounded-lg" />,
  },
);

type RosterData = {
  players: RosterPlayer[];
  npcs: Npc[];
};

type MasterRosterProps = {
  campaignId: string;
  selectedWorldId: string;
  worlds?: World[];
  onSelectWorld?: (worldId: string) => void;
  isPoppedOut?: boolean;
  onTogglePopOut?: () => void;
  rulesEngine?: string;
  showRoster?: boolean;
  showCanvas?: boolean;
  showMap?: boolean;
  onResetConfig?: () => void;
  activeScene?: ActiveScene;
};

export function MasterRoster({
  campaignId,
  selectedWorldId,
  worlds: externalWorlds,
  onSelectWorld,
  isPoppedOut = false,
  onTogglePopOut,
  rulesEngine,
  showRoster = true,
  showCanvas = true,
  showMap = true,
  onResetConfig,
  activeScene,
}: MasterRosterProps) {
  const isMissing = rulesEngine === "missing_zero";
  // Missing ignora a matriz; cena undefined/null = neutro (comportamento atual).
  const sceneMods = isMissing ? NEUTRAL_MODULES : modulesForScene(activeScene ?? null);
  const {
    socket,
    isConnected,
    presenceList,
    joinCampaign,
    subscribeActorStatus,
    subscribeCombatState,
    updateCombatState,
    updateActorStatus,
  } = useSocket();
  const [roster, setRoster] = useState<RosterData>({ players: [], npcs: [] });
  const [worlds, setWorlds] = useState<World[]>([]);
  const [activeEncounter, setActiveEncounter] = useState<Encounter | null>(null);
  const [showEncounterModal, setShowEncounterModal] = useState(false);
  const [combatState, setCombatState] = useState<CombatSessionState | null>(null);
  const [showCombatTrackerModal, setShowCombatTrackerModal] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<RosterActor | null>(null);
  const [selectedMissingHabitant, setSelectedMissingHabitant] = useState<MissingHabitant | null>(
    null,
  );
  const [activeCenterView, setActiveCenterView] = useState<"canvas" | "map">("canvas");
  const [isDragOver, setIsDragOver] = useState(false);
  const [confirmEndCombat, setConfirmEndCombat] = useState(false);
  const [busyActorId, setBusyActorId] = useState<string | null>(null);

  useEffect(() => {
    if (!showCanvas && activeCenterView === "canvas" && showMap) setActiveCenterView("map");
    if (!showMap && activeCenterView === "map" && showCanvas) setActiveCenterView("canvas");
  }, [showCanvas, showMap, activeCenterView]);

  const [deskActors, setDeskActors] = useState<RosterActor[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(`carousel-desk-${campaignId}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isCarouselCollapsed, setIsCarouselCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const saved = localStorage.getItem(`carousel-collapsed-${campaignId}`);
      return saved === "true";
    } catch {
      return false;
    }
  });

  const carouselPanel = useResizableLayout({
    storageKey: campaignId ? `libmork:campaign-carousel:${campaignId}` : undefined,
    initialHeight: 224,
    minHeight: 160,
    maxHeight: 520,
  });

  const saveDeskActors = (newActors: RosterActor[]) => {
    setDeskActors(newActors);
    try {
      localStorage.setItem(`carousel-desk-${campaignId}`, JSON.stringify(newActors));
    } catch {}
  };

  const toggleCarousel = () => {
    const newState = !isCarouselCollapsed;
    setIsCarouselCollapsed(newState);
    try {
      localStorage.setItem(`carousel-collapsed-${campaignId}`, String(newState));
    } catch {}
  };

  // handleDropActor moved after handleRosterChanged (see below)

  const handleRemoveDeskActor = (actorId: string, kind: string) => {
    const updated = deskActors.filter((a) => !(a.id === actorId && a.kind === kind));
    saveDeskActors(updated);
  };

  const handleRosterChanged = useCallback(async () => {
    try {
      const response = await fetch(`/api/campaigns/${campaignId}/roster`, {
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Erro ao carregar personagens da campanha");
        return;
      }

      setRoster(data.data);

      const playersList: RosterPlayer[] = data.data.players || [];
      const npcsList: Npc[] = data.data.npcs || [];

      setDeskActors((prev) => {
        const updated = prev.map((actor) => {
          if (actor.kind === "character") {
            const freshPlayer = playersList.find((p) => p.id === actor.id);
            if (freshPlayer) {
              return {
                ...actor,
                attributes: rulesEngine === "pf2e" ? freshPlayer.attributes : undefined,
                level: freshPlayer.level,
                xp: freshPlayer.xp,
                hitPoints: freshPlayer.hitPointsCurrent,
                hitPointsMax: freshPlayer.hitPointsMax,
                manaPoints: freshPlayer.manaPointsCurrent,
                manaPointsMax: freshPlayer.manaPointsMax,
                conditions: freshPlayer.conditions,
                status: freshPlayer.status,
                system: freshPlayer.system,
                origin: freshPlayer.origin,
              };
            }
          } else if (actor.kind === "npc") {
            const freshNpc = npcsList.find((n) => n.id === actor.id);
            if (freshNpc) {
              return {
                ...actor,
                attributes: rulesEngine === "pf2e" ? freshNpc.attributes : undefined,
                pf2eAc: rulesEngine === "pf2e" ? freshNpc.pf2eStats?.ac : undefined,
                level: freshNpc.level,
                xp: freshNpc.xp,
                hitPoints: freshNpc.hitPoints,
                hitPointsMax: freshNpc.hitPointsMax,
                manaPoints: freshNpc.manaPoints,
                manaPointsMax: freshNpc.manaPointsMax,
              };
            }
          }
          return actor;
        });

        try {
          localStorage.setItem(`carousel-desk-${campaignId}`, JSON.stringify(updated));
        } catch {}
        return updated;
      });
    } catch {
      setError("Erro de conexão. Tente novamente.");
    }
  }, [campaignId, rulesEngine]);

  const handleDropActor = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      try {
        const dataStr = e.dataTransfer.getData("application/json");
        if (!dataStr) return;
        const actor: RosterActor = JSON.parse(dataStr);
        if (actor && actor.id) {
          setDeskActors((prev) => {
            if (prev.some((a) => a.id === actor.id && a.kind === actor.kind)) {
              return prev;
            }
            const next = [...prev, actor];
            try {
              localStorage.setItem(`carousel-desk-${campaignId}`, JSON.stringify(next));
            } catch {}
            return next;
          });
          void handleRosterChanged();
        }
      } catch {}
    },
    [campaignId, handleRosterChanged],
  );

  // Entrar no Socket da campanha e escutar atualizações em tempo real
  useEffect(() => {
    joinCampaign({ campaignId, role: "master" });

    const unsubscribeStatus = subscribeActorStatus(() => {
      void handleRosterChanged();
    });

    const handleSkillTreeUpdated = () => {
      void handleRosterChanged();
    };
    socket?.on("skill-tree-updated", handleSkillTreeUpdated);

    return () => {
      unsubscribeStatus();
      socket?.off("skill-tree-updated", handleSkillTreeUpdated);
    };
  }, [campaignId, joinCampaign, subscribeActorStatus, handleRosterChanged, socket]);

  const checkActiveEncounter = useCallback(async () => {
    if (!selectedWorldId) {
      setActiveEncounter(null);
      return;
    }
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/worlds/${selectedWorldId}/encounters`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.data) {
        const active = (data.data as Encounter[]).find((e) => e.isActive);
        setActiveEncounter(active || null);
      }
    } catch {
      // ignore
    }
  }, [campaignId, selectedWorldId]);

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        const [rosterRes, campaignWorldsRes, globalWorldsRes] = await Promise.all([
          fetch(`/api/campaigns/${campaignId}/roster`, { credentials: "include" }),
          fetch(`/api/campaigns/${campaignId}/worlds`, { credentials: "include" }),
          fetch(`/api/worlds`, { credentials: "include" }),
        ]);

        const rosterData = await rosterRes.json();
        const campaignWorldsData = await campaignWorldsRes.json();
        const globalWorldsData = await globalWorldsRes.json();

        if (cancelled) return;

        if (rosterRes.ok) {
          setRoster(rosterData.data);
        } else {
          setError(rosterData.error || "Erro ao carregar personagens da campanha");
        }

        const allWorldsMap = new Map<string, World>();
        if (campaignWorldsRes.ok && campaignWorldsData.data) {
          (campaignWorldsData.data as World[]).forEach((w) => allWorldsMap.set(w.id, w));
        }
        if (globalWorldsRes.ok && globalWorldsData.data) {
          (globalWorldsData.data as World[]).forEach((w) => allWorldsMap.set(w.id, w));
        }

        const combinedWorlds = Array.from(allWorldsMap.values());
        setWorlds(combinedWorlds);
      } catch {
        if (!cancelled) {
          setError("Erro de conexão. Tente novamente.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  useEffect(() => {
    if (isLoading || !selectedWorldId) return;
    if (worlds.some((w) => w.id === selectedWorldId)) return;

    let cancelled = false;
    const loadSelectedWorld = async () => {
      try {
        const res = await fetch(`/api/worlds/${selectedWorldId}`, { credentials: "include" });
        const json = await res.json();
        if (!cancelled && res.ok && json.data) {
          setWorlds((prev) =>
            prev.some((w) => w.id === selectedWorldId) ? prev : [...prev, json.data as World],
          );
        }
      } catch {
        // Fallback silencioso: MapEditor abre modo global se o mundo não puder ser buscado
      }
    };

    void loadSelectedWorld();
    return () => {
      cancelled = true;
    };
  }, [isLoading, selectedWorldId, worlds]);

  useEffect(() => {
    let cancelled = false;

    const checkActive = async () => {
      if (!selectedWorldId) {
        if (!cancelled) setActiveEncounter(null);
        return;
      }
      try {
        const res = await fetch(
          `/api/campaigns/${campaignId}/worlds/${selectedWorldId}/encounters`,
          {
            credentials: "include",
          },
        );
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data.data) {
          const active = (data.data as Encounter[]).find((e) => e.isActive);
          setActiveEncounter(active || null);
        }
      } catch {
        // ignore
      }
    };

    void checkActive();

    const unsubscribeCombat = subscribeCombatState((state) => {
      setCombatState(state);
    });

    return () => {
      cancelled = true;
      unsubscribeCombat();
    };
  }, [campaignId, selectedWorldId, subscribeCombatState]);

  // Automação da cena Combate: abrir seleção de participantes ao ENTRAR na cena
  // (silencioso se já há encontro ativo); fechar o modal ao SAIR da cena.
  // `undefined` = ainda sem referência: a PRIMEIRA execução só semeia a cena
  // atual (montar/remontar direto em combat não conta como "entrar na cena").
  const prevSceneRef = useRef<ActiveScene | undefined>(undefined);
  useEffect(() => {
    if (isMissing) return;
    const prev = prevSceneRef.current;
    const current = activeScene ?? null;
    if (prev === current) return;
    prevSceneRef.current = current;
    if (prev === undefined) return;

    if (current === "combat" && prev !== "combat") {
      const hasActiveCombat = !!combatState?.active || !!activeEncounter;
      // Transição real (guarda por ref acima): sincronizar o estado do modal com
      // a entrada na cena, padrão já estabelecido no repositório.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (!hasActiveCombat && selectedWorldId) setShowEncounterModal(true);
    }
    if (current !== "combat" && prev === "combat") {
      setShowEncounterModal(false);
    }
  }, [
    activeScene,
    isMissing,
    combatState?.active,
    activeEncounter,
    selectedWorldId,
    setShowEncounterModal,
  ]);

  useEffect(() => {
    if (!confirmEndCombat) return;
    const timer = window.setTimeout(() => setConfirmEndCombat(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmEndCombat]);

  useEffect(() => {
    if (!combatState?.active) {
      setConfirmEndCombat(false);
    }
  }, [combatState?.active]);

  const handleNextTurn = useCallback(() => {
    if (!combatState || !combatState.active) return;
    const nextState = advanceCombatTurn(combatState);
    updateCombatState(nextState);
  }, [combatState, updateCombatState]);

  useEffect(() => {
    const onGlobalNextTurn = () => {
      handleNextTurn();
    };
    window.addEventListener("libmork:combat-next-turn", onGlobalNextTurn);
    return () => window.removeEventListener("libmork:combat-next-turn", onGlobalNextTurn);
  }, [handleNextTurn]);

  const handleSpendAction = (cost: number = 1) => {
    if (!combatState || !combatState.active || combatState.combatants.length === 0) return;
    const current = combatState.combatants[combatState.currentTurnIndex];
    if (!current) return;
    const result = spendCombatActions(combatState, current.id, cost);
    if (result.success) {
      updateCombatState(result.session);
    }
  };

  const handleEndEncounter = async () => {
    if (!activeEncounter && !combatState?.active) return;
    setConfirmEndCombat(false);
    try {
      if (activeEncounter) {
        await fetch(`/api/campaigns/${campaignId}/encounters/${activeEncounter.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: false }),
          credentials: "include",
        });
        setActiveEncounter(null);
      }

      if (combatState) {
        updateCombatState({
          ...combatState,
          active: false,
        });
      }
    } catch {
      setError("Erro ao encerrar encontro");
    }
  };

  const handleQuickHpDelta = useCallback(
    async (actor: RosterActor, delta: number) => {
      if (delta === 0) return;
      setBusyActorId(actor.id);
      setError(null);
      try {
        const endpoint =
          actor.kind === "character"
            ? `/api/campaigns/${campaignId}/roster/characters/${actor.id}`
            : `/api/campaigns/${campaignId}/npcs/${actor.id}/session`;

        const response = await fetch(endpoint, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ hpDelta: delta }),
        });

        const data = await response.json();
        if (!response.ok) {
          setError(data.error || "Erro ao ajustar HP");
          return;
        }

        const updated = data.data ?? {};
        const fallbackHp = Math.max(0, Math.min(actor.hitPointsMax, actor.hitPoints + delta));
        const nextHp =
          actor.kind === "character"
            ? (updated.hitPointsCurrent ?? fallbackHp)
            : (updated.hitPoints ?? fallbackHp);
        const nextMaxHp = updated.hitPointsMax ?? actor.hitPointsMax;
        const nextMana =
          actor.kind === "character"
            ? (updated.manaPointsCurrent ?? actor.manaPoints)
            : (updated.manaPoints ?? actor.manaPoints);
        const nextMaxMana = updated.manaPointsMax ?? actor.manaPointsMax;

        setRoster((prev) => ({
          players:
            actor.kind === "character"
              ? prev.players.map((p) =>
                  p.id === actor.id
                    ? { ...p, hitPointsCurrent: nextHp, hitPointsMax: nextMaxHp }
                    : p,
                )
              : prev.players,
          npcs:
            actor.kind === "npc"
              ? prev.npcs.map((n) =>
                  n.id === actor.id ? { ...n, hitPoints: nextHp, hitPointsMax: nextMaxHp } : n,
                )
              : prev.npcs,
        }));

        setDeskActors((prev) =>
          prev.map((a) =>
            a.id === actor.id && a.kind === actor.kind
              ? { ...a, hitPoints: nextHp, hitPointsMax: nextMaxHp }
              : a,
          ),
        );

        updateActorStatus?.({
          campaignId,
          actorId: actor.id,
          currentHp: nextHp,
          maxHp: nextMaxHp,
          currentMana: nextMana,
          maxMana: nextMaxMana,
        });

        void handleRosterChanged();
      } catch {
        setError("Erro de conexão ao ajustar HP.");
      } finally {
        setBusyActorId(null);
      }
    },
    [campaignId, handleRosterChanged, updateActorStatus],
  );

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedMissingHabitant(null);
        setSelected(null);
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  const handleSelectActor = async (actor: RosterActor) => {
    if (isMissing && actor.kind === "character") {
      try {
        const res = await fetch(
          `/api/systems/missing/campaigns/${campaignId}/habitants/${actor.id}`,
          { credentials: "include" },
        );
        if (res.ok) {
          const json = await res.json();
          if (json.data) {
            setSelectedMissingHabitant(json.data);
            setSelected(actor);
            return;
          }
        }
        const fallbackRes = await fetch(`/api/systems/missing/habitants/${actor.id}`, {
          credentials: "include",
        });
        if (fallbackRes.ok) {
          const json = await fallbackRes.json();
          if (json.data) {
            setSelectedMissingHabitant(json.data);
            setSelected(actor);
            return;
          }
        }
      } catch {
        // segue para overlay padrão
      }
    }
    setSelected(actor);
  };

  const handleEraseHabitantLine = async (lineId: string, reason?: string) => {
    if (!selectedMissingHabitant) return;
    try {
      const res = await fetch(
        `/api/systems/missing/campaigns/${campaignId}/habitants/${selectedMissingHabitant.id}/erase`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ lineId, reason }),
        },
      );
      if (res.ok) {
        const json = await res.json();
        const updated: MissingHabitant = json.data;
        setSelectedMissingHabitant(updated);
        void handleRosterChanged();
      }
    } catch {
      // resiliente
    }
  };

  const handleAddHabitantLine = async (text: string) => {
    if (!selectedMissingHabitant) return;
    try {
      const res = await fetch(
        `/api/systems/missing/campaigns/${campaignId}/habitants/${selectedMissingHabitant.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ addLine: text }),
        },
      );
      if (res.ok) {
        const json = await res.json();
        const updated: MissingHabitant = json.data;
        setSelectedMissingHabitant(updated);
        void handleRosterChanged();
      }
    } catch {
      // resiliente
    }
  };

  const handleUpdateHabitantEquipment = async (
    slot: 1 | 2 | 3,
    equipment: { name: string; notes?: string; status: EquipmentStatus },
  ) => {
    if (!selectedMissingHabitant) return;
    try {
      const res = await fetch(
        `/api/systems/missing/campaigns/${campaignId}/habitants/${selectedMissingHabitant.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            equipment: {
              slot,
              ...equipment,
            },
          }),
        },
      );
      if (res.ok) {
        const json = await res.json();
        const updated: MissingHabitant = json.data;
        setSelectedMissingHabitant(updated);
        void handleRosterChanged();
      }
    } catch {
      // resiliente
    }
  };

  const toActor = useCallback(
    (player: RosterPlayer): RosterActor => ({
      kind: "character",
      id: player.id,
      attributes: rulesEngine === "pf2e" ? player.attributes : undefined,
      name: player.name,
      imageUrl: player.imageUrl,
      level: player.level,
      xp: player.xp,
      hitPoints: player.hitPointsCurrent,
      hitPointsMax: player.hitPointsMax,
      manaPoints: player.manaPointsCurrent,
      manaPointsMax: player.manaPointsMax,
      conditions: player.conditions,
      status: player.status,
      system: player.system,
      origin: player.origin,
    }),
    [rulesEngine],
  );

  const actors = useMemo<RosterActor[]>(
    () => [
      ...roster.players.map(toActor),
      ...roster.npcs.map((npc) => ({
        kind: "npc" as const,
        id: npc.id,
        attributes: rulesEngine === "pf2e" ? npc.attributes : undefined,
        pf2eAc: rulesEngine === "pf2e" ? npc.pf2eStats?.ac : undefined,
        name: npc.name,
        imageUrl: npc.imageUrl,
        level: npc.level,
        xp: npc.xp,
        hitPoints: npc.hitPoints,
        hitPointsMax: npc.hitPointsMax,
        manaPoints: npc.manaPoints,
        manaPointsMax: npc.manaPointsMax,
        npcType: npc.npcType,
        xpReward: npc.xpReward,
      })),
    ],
    [roster.npcs, roster.players, rulesEngine, toActor],
  );

  const selectedWorld =
    worlds.find((w) => w.id === selectedWorldId) ??
    externalWorlds?.find((w) => w.id === selectedWorldId);
  const selectableWorlds = externalWorlds && externalWorlds.length > 0 ? externalWorlds : worlds;
  const isCarouselVisible =
    showRoster &&
    sceneMods.carousel !== "hidden" &&
    (sceneMods.carousel === "visible" || !isCarouselCollapsed);
  const currentCombatant =
    combatState?.active && combatState.combatants.length > 0
      ? (combatState.combatants[combatState.currentTurnIndex] ?? null)
      : null;
  const npcWorldIds = useMemo(
    () => new Map(roster.npcs.map((npc) => [npc.id, npc.worldId])),
    [roster.npcs],
  );
  const isActorVisible = useCallback(
    (actor: RosterActor) =>
      actor.kind === "character" ||
      !selectedWorldId ||
      npcWorldIds.get(actor.id) === selectedWorldId,
    [npcWorldIds, selectedWorldId],
  );
  const visibleActors = useMemo(() => actors.filter(isActorVisible), [actors, isActorVisible]);
  const visibleDeskActors = deskActors;
  const carouselActors = visibleDeskActors.length > 0 ? visibleDeskActors : visibleActors;

  useEffect(() => {
    const isDeskActor = deskActors.some(
      (actor) => actor.id === selected?.id && actor.kind === selected?.kind,
    );
    if (selected && !isDeskActor && !isActorVisible(selected)) {
      const clearSelection = window.setTimeout(() => setSelected(null), 0);
      return () => window.clearTimeout(clearSelection);
    }
  }, [deskActors, isActorVisible, selected]);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-[300px]">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        className={`mb-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b pb-1.5 shrink-0 text-xs ${
          isMissing ? "border-zinc-800" : "border-dominant-border"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-bold text-secondary-pure truncate">
            {isMissing ? "Dossiê de Campo" : "Mesa"}
            {!(externalWorlds && externalWorlds.length > 1 && onSelectWorld) && selectedWorld
              ? ` — ${selectedWorld.name}`
              : ""}
          </h2>

          {externalWorlds && externalWorlds.length > 1 && onSelectWorld && (
            <select
              aria-label="Selecionar mundo ativo"
              value={selectedWorldId}
              onChange={(e) => onSelectWorld(e.target.value)}
              className={`max-w-[180px] truncate rounded-md border px-2 py-0.5 text-xs font-medium outline-none focus:border-accent cursor-pointer ${
                isMissing
                  ? "border-zinc-700 bg-zinc-900 text-zinc-200 font-mono"
                  : "border-secondary-border bg-dominant-deep text-secondary-pure"
              }`}
            >
              {selectableWorlds.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}

          {/* Alternador de Vista Central: Canva / Mapa */}
          {(showCanvas || showMap) && (
            <div
              className={`flex shrink-0 items-center rounded-lg border p-0.5 text-xs ${
                isMissing
                  ? "border-zinc-700 bg-zinc-950"
                  : "border-secondary-border bg-dominant-deep"
              }`}
            >
              {showCanvas && (
                <button
                  type="button"
                  onClick={() => setActiveCenterView("canvas")}
                  className={`flex shrink-0 items-center whitespace-nowrap gap-1 rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    activeCenterView === "canvas"
                      ? isMissing
                        ? "bg-zinc-800 text-amber-300 font-mono"
                        : "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                  title={isMissing ? "Quadro de Pistas" : "Canva Infinito"}
                >
                  {isMissing ? (
                    <Pin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{isMissing ? "Quadro de Pistas" : "Canva"}</span>
                </button>
              )}
              {showMap && (
                <button
                  type="button"
                  onClick={() => setActiveCenterView("map")}
                  className={`flex shrink-0 items-center whitespace-nowrap gap-1 rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    activeCenterView === "map"
                      ? isMissing
                        ? "bg-zinc-800 text-amber-300 font-mono"
                        : "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                  title={isMissing ? "Mapa de Campo" : "Mapa do Mundo"}
                >
                  <MapIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{isMissing ? "Mapa de Campo" : "Mapa"}</span>
                </button>
              )}
            </div>
          )}

          {/* Status Socket WebSocket quando a Mesa está destacada em janela própria */}
          {isPoppedOut && (
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isConnected
                  ? "bg-emerald-950/80 text-emerald-400 border border-emerald-800"
                  : "bg-rose-950/80 text-rose-400 border border-rose-800"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${isConnected ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`}
              />
              {isConnected ? "Ao Vivo" : "Conectando..."}
            </span>
          )}

          {onTogglePopOut && (isPoppedOut || showRoster) && (
            <button
              type="button"
              onClick={onTogglePopOut}
              className={`flex shrink-0 items-center whitespace-nowrap gap-1 rounded-lg border px-2 py-0.5 text-xs font-semibold transition-colors cursor-pointer ${
                isMissing
                  ? "border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                  : "border-secondary-border bg-dominant-container text-secondary-offwhite hover:bg-dominant-dark hover:text-secondary-pure"
              }`}
              title={
                isPoppedOut ? "Reencaixar Mesa no painel principal" : "Destacar Mesa em nova janela"
              }
              aria-label={
                isPoppedOut ? "Reencaixar Mesa no painel principal" : "Destacar Mesa em nova janela"
              }
            >
              {isPoppedOut ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isPoppedOut ? "Reencaixar" : "Destacar"}</span>
            </button>
          )}
        </div>

        {/* Presença de Participantes (quando destacada) e contagem de atores */}
        <div className="flex items-center gap-2">
          {isPoppedOut && (
            <div className="flex items-center -space-x-1 overflow-hidden">
              {presenceList
                .filter((p) => p.online)
                .map((p) => (
                  <div
                    key={p.userId}
                    title={`${p.userName} (${p.role === "master" ? "Mestre" : "Jogador"})`}
                    className="relative"
                  >
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full border border-dominant-deep text-[10px] font-bold text-white ${
                        p.role === "master" ? "bg-accent" : "bg-blue-600"
                      }`}
                    >
                      {p.userName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full border-2 border-dominant-deep bg-emerald-500" />
                  </div>
                ))}
            </div>
          )}

          <span className="text-[11px] tabular-nums text-secondary-muted">
            {roster.players.length} J ·{" "}
            {visibleActors.filter((actor) => actor.kind === "npc").length} N
          </span>
        </div>
      </div>

      {error && (
        <div className="mb-1.5 rounded-lg border border-red-800 bg-red-900/30 p-1.5 text-xs text-red-300 shrink-0">
          {error}
        </div>
      )}

      {/* Contêiner Central: Canva Infinito ou Mapa do Mundo (fluido com flex-1) */}
      <div
        data-testid="mesa-canvas-container"
        className={`relative flex-1 min-h-[220px] overflow-hidden rounded-lg border mb-1.5 ${
          isMissing ? "border-zinc-800 bg-[#0a0b0d]" : "border-dominant-border bg-dominant-deep"
        }`}
      >
        {!showCanvas && !showMap ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-secondary-muted">
            <span>Canvas e mapa estão ocultos nas configurações.</span>
            {onResetConfig && (
              <button
                type="button"
                onClick={onResetConfig}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
              >
                Restaurar módulos
              </button>
            )}
          </div>
        ) : activeCenterView === "canvas" && showCanvas ? (
          selectedWorldId ? (
            <InfiniteCanvas campaignId={`${campaignId}-${selectedWorldId}`} />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-secondary-muted">
              Selecione um mundo para abrir o Canva.
            </div>
          )
        ) : selectedWorldId ? (
          <MapEditor
            key={`map-${selectedWorldId}`}
            worldId={selectedWorldId}
            mapUrl={selectedWorld?.mapUrl || null}
            isMissing={isMissing}
          />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-secondary-muted">
            Selecione um mundo para abrir o mapa.
          </div>
        )}
        <ResizeHandle
          direction="vertical"
          variant="edge-horizontal"
          onResize={(_, dy) => {
            if (isCarouselVisible) {
              carouselPanel.handleResize(0, -dy);
            }
          }}
          onReset={() => carouselPanel.reset()}
          title="Redimensionar área da mesa"
          data-testid="resize-canvas-panel"
        />
      </div>

      {/* Barra de Ações sobre o Carrossel (Combate/Encontros ou Registro Civil) */}
      {showRoster &&
        sceneMods.combatBar !== "hidden" &&
        (isMissing ? (
          <div className="mb-1 flex shrink-0 items-center justify-between rounded-t-lg bg-[#111215] px-3 py-2 border border-b-0 border-zinc-800 text-xs flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-bold text-zinc-400 tracking-wider">
                [ REGISTRO CIVIL // HABITANTES DA REGIÃO ]
              </span>
              <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                ({carouselActors.length} registrados)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleCarousel}
                className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-mono font-medium text-zinc-300 hover:bg-zinc-700 transition-colors cursor-pointer"
                title={isCarouselCollapsed ? "Expandir carrossel" : "Recolher carrossel"}
              >
                {isCarouselCollapsed ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Expandir</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Recolher</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-1 flex shrink-0 items-center justify-between rounded-t-lg bg-secondary-card px-3 py-2 border border-b-0 border-dominant-border text-xs flex-wrap gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {combatState?.active || activeEncounter ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500"></span>
                  </span>
                  <span className="font-bold text-red-400">
                    COMBATE ATIVO {activeEncounter ? `: ${activeEncounter.name}` : ""}{" "}
                    {combatState?.active ? `(Rodada ${combatState.round})` : ""}
                  </span>
                  {combatState?.active && currentCombatant && (
                    <div
                      data-testid="active-turn-banner"
                      className="inline-flex items-center gap-2 rounded-md border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] text-secondary-pure"
                    >
                      <span className="font-bold text-accent-hover truncate max-w-[140px]">
                        Turno: {currentCombatant.name}
                      </span>
                      <span className="text-secondary-muted tabular-nums">
                        Rodada {combatState.round}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums text-secondary-offwhite">
                        <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                          {[1, 2, 3].map((slot) => (
                            <span
                              key={slot}
                              className={`h-1.5 w-1.5 rounded-full ${
                                slot <= currentCombatant.actionsRemaining
                                  ? "bg-accent-vibrant"
                                  : "bg-dominant-dark"
                              }`}
                            />
                          ))}
                        </span>
                        <span>{currentCombatant.actionsRemaining}/3 ações</span>
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <span className="text-secondary-muted">Nenhum combate ativo</span>
              )}
              {activeScene === "combat" && !selectedWorldId && (
                <span data-testid="scene-combat-world-hint" className="text-[11px] text-amber-300">
                  Selecione um mundo para iniciar o encontro
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {combatState?.active ? (
                <>
                  {/* Controles RÁPIDOS de Turno para o Mestre */}
                  <button
                    type="button"
                    onClick={() => handleSpendAction(1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-accent/60 bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent-hover hover:bg-accent/25 transition-colors cursor-pointer"
                  >
                    <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Gastar 1 Ação</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextTurn}
                    className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1 text-xs font-bold text-white shadow hover:bg-accent-hover transition-colors cursor-pointer"
                  >
                    <span>Próximo Turno</span>
                    <SkipForward className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCombatTrackerModal(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-secondary-border bg-dominant-container px-2.5 py-1 text-xs font-semibold text-secondary-pure hover:bg-dominant-dark transition-colors cursor-pointer"
                  >
                    <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Detalhes</span>
                  </button>
                  {confirmEndCombat ? (
                    <div
                      className="inline-flex items-center gap-1"
                      data-testid="end-combat-confirm-group"
                    >
                      <button
                        type="button"
                        data-testid="confirm-end-combat-btn"
                        onClick={() => void handleEndEncounter()}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white shadow hover:bg-red-500 transition-colors cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Confirmar?</span>
                      </button>
                      <button
                        type="button"
                        data-testid="cancel-end-combat-btn"
                        onClick={() => setConfirmEndCombat(false)}
                        aria-label="Cancelar encerramento de combate"
                        title="Cancelar"
                        className="inline-flex items-center justify-center rounded-lg border border-secondary-border bg-dominant-container p-1 text-secondary-muted hover:text-secondary-pure transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="end-combat-btn"
                      onClick={() => setConfirmEndCombat(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-900/80 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-800 transition-colors cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Encerrar</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowEncounterModal(true)}
                    disabled={!selectedWorldId}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white shadow-md hover:bg-accent-vibrant disabled:opacity-50 transition cursor-pointer"
                  >
                    <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Iniciar Encontro (Combate)</span>
                  </button>

                  {/* Botão recolher/expandir movido para cá.
                      Nas cenas a matriz tem precedência: quando "visible" força o
                      carrossel, o colapso é ineficaz — não renderiza o toggle
                      (ferramenta exclusiva do estado Livre). */}
                  {sceneMods.carousel !== "visible" && (
                    <button
                      type="button"
                      onClick={toggleCarousel}
                      className="flex items-center gap-1 rounded-lg border border-secondary-border bg-dominant-container px-2.5 py-1.5 text-xs font-semibold text-secondary-offwhite hover:bg-dominant-dark hover:text-secondary-pure transition-colors cursor-pointer"
                      title={isCarouselCollapsed ? "Expandir carrossel" : "Recolher carrossel"}
                    >
                      {isCarouselCollapsed ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Expandir</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Recolher</span>
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}

      {/* Carrossel de personagens fixo na parte inferior */}
      {isCarouselVisible && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            setIsDragOver(false);
            handleDropActor(e);
          }}
          style={{ height: `${carouselPanel.height}px` }}
          className={`relative shrink-0 transition-[height] duration-150 rounded-b-lg border p-2 overflow-visible ${
            isMissing
              ? "border-zinc-800 bg-[#0d0e11]/80"
              : isDragOver
                ? "border-accent bg-accent/15"
                : "border-dominant-border bg-secondary-card/60"
          }`}
        >
          <CharacterCarousel
            actors={carouselActors}
            combatState={combatState}
            onSelect={handleSelectActor}
            onRemove={handleRemoveDeskActor}
            onQuickHpDelta={isMissing ? undefined : handleQuickHpDelta}
            busyActorId={busyActorId}
            isMissing={isMissing}
          />
          <ResizeHandle
            direction="vertical"
            variant="edge-horizontal"
            onResize={(_, dy) => carouselPanel.handleResize(0, dy)}
            onReset={() => carouselPanel.reset()}
            title="Redimensionar carrossel de personagens"
            data-testid="resize-carousel-panel"
          />
        </div>
      )}

      {selectedMissingHabitant ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[#0a0b0d] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Ficha de ${selectedMissingHabitant.name}`}
        >
          <MissingHabitantSheet
            habitant={selectedMissingHabitant}
            campaignId={campaignId}
            onClose={() => {
              setSelectedMissingHabitant(null);
              setSelected(null);
            }}
            onEraseLine={handleEraseHabitantLine}
            onAddLine={handleAddHabitantLine}
            onUpdateEquipment={handleUpdateHabitantEquipment}
          />
        </div>
      ) : (
        (() => {
          const activeSelected = selected
            ? (actors.find((a) => a.id === selected.id && a.kind === selected.kind) ?? selected)
            : null;
          return (
            activeSelected && (
              <ActorOverlay
                campaignId={campaignId}
                actor={activeSelected}
                rulesEngine={rulesEngine}
                onClose={() => setSelected(null)}
                onChanged={handleRosterChanged}
                combatState={combatState}
              />
            )
          );
        })()
      )}

      {!isMissing && showEncounterModal && selectedWorldId && (
        <EncounterModal
          campaignId={campaignId}
          worldId={selectedWorldId}
          actors={carouselActors}
          onClose={() => setShowEncounterModal(false)}
          onEncounterStarted={() => {
            void checkActiveEncounter();
          }}
        />
      )}

      {!isMissing && showCombatTrackerModal && (
        <CombatTrackerModal
          campaignId={campaignId}
          combatState={combatState}
          availableActors={carouselActors.map((a) => ({
            id: a.id,
            name: a.name,
            type: a.kind === "npc" ? "npc" : "character",
            vigor: (a as unknown as { attributes?: { vigor?: number } }).attributes?.vigor ?? 10,
            destreza:
              (a as unknown as { attributes?: { destreza?: number } }).attributes?.destreza ?? 10,
            pf2eAc: a.pf2eAc,
            level: a.level ?? 1,
            hpCurrent: a.hitPoints ?? 15,
            hpMax: a.hitPointsMax ?? 15,
            manaCurrent: Number.isFinite(a.manaPoints) ? Math.max(0, a.manaPoints) : undefined,
            manaMax: Number.isFinite(a.manaPointsMax) ? Math.max(0, a.manaPointsMax) : undefined,
            avatarUrl: a.imageUrl,
          }))}
          onClose={() => setShowCombatTrackerModal(false)}
        />
      )}
    </div>
  );
}
