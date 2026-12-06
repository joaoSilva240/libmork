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
import { ExternalLink, Minimize2 } from "lucide-react";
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
  const { isConnected, presenceList, joinCampaign, subscribeActorStatus, subscribeCombatState } =
    useSocket();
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

  const canvasPanel = useResizableLayout({
    storageKey: campaignId ? `libmork:campaign-canvas:${campaignId}` : undefined,
    initialHeight: 400,
    minHeight: 240,
    maxHeight: 720,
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
  }, [campaignId]);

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

    return () => {
      unsubscribeStatus();
    };
  }, [campaignId, joinCampaign, subscribeActorStatus, handleRosterChanged]);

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

  const { updateCombatState } = useSocket();

  const handleNextTurn = () => {
    if (!combatState || !combatState.active) return;
    const nextState = advanceCombatTurn(combatState);
    updateCombatState(nextState);
  };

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

  const toActor = (player: RosterPlayer): RosterActor => ({
    kind: "character",
    id: player.id,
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
  });

  const actors = useMemo<RosterActor[]>(
    () => [
      ...roster.players.map(toActor),
      ...roster.npcs.map((npc) => ({
        kind: "npc" as const,
        id: npc.id,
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
    [roster.npcs, roster.players],
  );

  const selectedWorld = worlds.find((w) => w.id === selectedWorldId);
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
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-gray-800 pb-1.5 shrink-0 text-xs">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-white truncate">
            {isMissing ? "Dossiê de Campo" : "Mesa"}
            {selectedWorld ? ` — ${selectedWorld.name}` : ""}
          </h2>

          {/* Alternador de Vista Central: Canva / Mapa */}
          {(showCanvas || showMap) && (
            <div className="flex shrink-0 items-center rounded-lg border border-gray-700 bg-gray-950 p-0.5 text-xs">
              {showCanvas && (
                <button
                  type="button"
                  onClick={() => setActiveCenterView("canvas")}
                  className={`flex shrink-0 items-center whitespace-nowrap gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
                    activeCenterView === "canvas"
                      ? isMissing
                        ? "bg-zinc-800 text-amber-300 font-mono"
                        : "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                  title={isMissing ? "Quadro de Pistas" : "Canva Infinito"}
                >
                  <span>{isMissing ? "📌" : "🎨"}</span>
                  <span>{isMissing ? "Quadro de Pistas" : "Canva"}</span>
                </button>
              )}
              {showMap && (
                <button
                  type="button"
                  onClick={() => setActiveCenterView("map")}
                  className={`flex shrink-0 items-center whitespace-nowrap gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
                    activeCenterView === "map"
                      ? isMissing
                        ? "bg-zinc-800 text-amber-300 font-mono"
                        : "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                  title={isMissing ? "Mapa de Campo" : "Mapa do Mundo"}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5"
                  >
                    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                    <line x1="9" y1="3" x2="9" y2="18" />
                    <line x1="15" y1="6" x2="15" y2="21" />
                  </svg>
                  <span>{isMissing ? "Mapa de Campo" : "Mapa"}</span>
                </button>
              )}
            </div>
          )}

          {/* Status Socket WebSocket em tempo real */}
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

          {onTogglePopOut && (isPoppedOut || showRoster) && (
            <button
              onClick={onTogglePopOut}
              className="flex shrink-0 items-center whitespace-nowrap gap-1 rounded-lg border border-gray-700 bg-gray-800 px-2 py-0.5 text-xs font-semibold text-gray-300 hover:bg-gray-700"
              title={
                isPoppedOut ? "Reencaixar Mesa no painel principal" : "Destacar Mesa em nova janela"
              }
              aria-label={
                isPoppedOut ? "Reencaixar Mesa no painel principal" : "Destacar Mesa em nova janela"
              }
            >
              {isPoppedOut ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" />
              )}
              <span>{isPoppedOut ? "Reencaixar" : "Destacar"}</span>
            </button>
          )}
        </div>

        {/* Presença de Participantes da Mesa (RF-026, D-37) */}
        <div className="flex items-center gap-2">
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
                    className={`flex h-6 w-6 items-center justify-center rounded-full border border-gray-900 text-[10px] font-bold text-white ${
                      p.role === "master" ? "bg-purple-700" : "bg-blue-600"
                    }`}
                  >
                    {p.userName.slice(0, 2).toUpperCase()}
                  </div>
                  <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full border-2 border-gray-950 bg-emerald-500" />
                </div>
              ))}
          </div>

          <span className="text-[11px] text-secondary-muted">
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

      {/* Contêiner Central: Canva Infinito ou Mapa do Mundo */}
      <div
        className="relative overflow-hidden rounded-lg border border-gray-800 bg-gray-950 mb-1.5"
        style={{ height: `${canvasPanel.height}px` }}
      >
        {!showCanvas && !showMap ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-gray-400">
            <span>Canvas e mapa estão ocultos nas configurações.</span>
            {onResetConfig && (
              <button
                type="button"
                onClick={onResetConfig}
                className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500"
              >
                Restaurar módulos
              </button>
            )}
          </div>
        ) : activeCenterView === "canvas" && showCanvas ? (
          selectedWorldId ? (
            <InfiniteCanvas campaignId={`${campaignId}-${selectedWorldId}`} />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-gray-400">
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
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-gray-400">
            Selecione um mundo para abrir o mapa.
          </div>
        )}
        <ResizeHandle
          direction="vertical"
          onResize={(_, dy) => canvasPanel.handleResize(0, dy)}
          title="Redimensionar área da mesa"
          data-testid="resize-canvas-panel"
        />
      </div>

      {/* Barra de Ações sobre o Carrossel (Combate/Encontros ou Registro Civil) */}
      {showRoster &&
        sceneMods.combatBar !== "hidden" &&
        (isMissing ? (
          <div className="mb-1 flex items-center justify-between rounded-t-lg bg-[#111215] px-3 py-2 border border-b-0 border-zinc-800 text-xs flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-bold text-zinc-400 tracking-wider">
                [ REGISTRO CIVIL // HABITANTES DA REGIÃO ]
              </span>
              <span className="font-mono text-[10px] text-zinc-500">
                ({carouselActors.length} registrados)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={toggleCarousel}
                className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-mono font-medium text-zinc-300 hover:bg-zinc-700 transition-colors"
                title={isCarouselCollapsed ? "Expandir carrossel" : "Recolher carrossel"}
              >
                {isCarouselCollapsed ? (
                  <>
                    <svg
                      className="h-3.5 w-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M5 15l7-7 7 7"
                      />
                    </svg>
                    <span>Expandir</span>
                  </>
                ) : (
                  <>
                    <svg
                      className="h-3.5 w-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                    <span>Recolher</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-1 flex items-center justify-between rounded-t-lg bg-gray-900 px-3 py-2 border border-b-0 border-gray-800 text-xs flex-wrap gap-2">
            <div className="flex items-center gap-3">
              {combatState?.active || activeEncounter ? (
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500"></span>
                  </span>
                  <span className="font-bold text-red-400">
                    COMBATE ATIVO {activeEncounter ? `: ${activeEncounter.name}` : ""}{" "}
                    {combatState?.active ? `(Rodada ${combatState.round})` : ""}
                  </span>
                </div>
              ) : (
                <span className="text-gray-400">Nenhum combate ativo</span>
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
                    onClick={() => handleSpendAction(1)}
                    className="rounded-lg border border-purple-600/60 bg-purple-950/60 px-2.5 py-1 text-xs font-bold text-purple-200 hover:bg-purple-900"
                  >
                    ⚡ Gastar 1 Ação
                  </button>
                  <button
                    onClick={handleNextTurn}
                    className="rounded-lg bg-purple-600 px-3 py-1 text-xs font-bold text-white shadow hover:bg-purple-500"
                  >
                    Próximo Turno ⏩
                  </button>
                  <button
                    onClick={() => setShowCombatTrackerModal(true)}
                    className="rounded-lg border border-gray-700 bg-gray-800 px-2.5 py-1 text-xs font-semibold text-gray-200 hover:bg-gray-700"
                  >
                    📋 Detalhes
                  </button>
                  <button
                    onClick={handleEndEncounter}
                    className="rounded-lg bg-red-900/80 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-800"
                  >
                    🏁 Encerrar
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setShowEncounterModal(true)}
                    disabled={!selectedWorldId}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white shadow-md hover:bg-accent-vibrant disabled:opacity-50 transition"
                  >
                    ⚔️ Iniciar Encontro (Combate)
                  </button>

                  {/* Botão recolher/expandir movido para cá.
                      Nas cenas a matriz tem precedência: quando "visible" força o
                      carrossel, o colapso é ineficaz — não renderiza o toggle
                      (ferramenta exclusiva do estado Livre). */}
                  {sceneMods.carousel !== "visible" && (
                    <button
                      onClick={toggleCarousel}
                      className="flex items-center gap-1 rounded-lg border border-gray-700 bg-gray-800 px-2.5 py-1.5 text-xs font-semibold text-gray-300 hover:bg-gray-700 transition-colors"
                      title={isCarouselCollapsed ? "Expandir carrossel" : "Recolher carrossel"}
                    >
                      {isCarouselCollapsed ? (
                        <>
                          <svg
                            className="h-3.5 w-3.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M5 15l7-7 7 7"
                            />
                          </svg>
                          <span>Expandir</span>
                        </>
                      ) : (
                        <>
                          <svg
                            className="h-3.5 w-3.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M19 9l-7 7-7-7"
                            />
                          </svg>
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
      {showRoster &&
        sceneMods.carousel !== "hidden" &&
        (sceneMods.carousel === "visible" || !isCarouselCollapsed) && (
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
            className={`relative transition-[height] duration-150 rounded-b-lg border p-2 overflow-visible ${
              isMissing
                ? "border-zinc-800 bg-[#0d0e11]/80"
                : isDragOver
                  ? "border-purple-500 bg-purple-950/40"
                  : "border-gray-800 bg-gray-900/50"
            }`}
          >
            <CharacterCarousel
              actors={carouselActors}
              combatState={combatState}
              onSelect={handleSelectActor}
              onRemove={handleRemoveDeskActor}
              isMissing={isMissing}
            />
            <ResizeHandle
              direction="vertical"
              onResize={(_, dy) => carouselPanel.handleResize(0, dy)}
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
