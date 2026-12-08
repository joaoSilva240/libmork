"use client";

import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import {
  Backpack,
  ChevronDown,
  ChevronUp,
  Flame,
  GitBranch,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import type { Character, RpgRace } from "@/types";
import { queryKeys } from "@/lib/client/queryKeys";
import type { AggregatedSkillTreeEffects } from "@/lib/skill-tree/types";
import { ATTRIBUTES } from "@/lib/utils/constants";
import type { Attribute } from "@/lib/utils/constants";
import { getActiveHeritageMovementSize, getDerivedStats } from "@/lib/engine/attributes";
import { useRaceDetailsQuery } from "@/hooks/queries/useCharacterContentQueries";
import { rollD20WithModifier } from "@/lib/engine/dice";
import { ShareLink } from "@/components/characters/ShareLink";
import { ImageUpload } from "@/components/characters/ImageUpload";
import { CharacterContent } from "@/components/characters/CharacterContent";
import {
  CharacterSkillTreeTab,
  type ActivatedSkillAbilityResult,
} from "@/components/skill-tree/CharacterSkillTreeTab";
import { SkillTreeIcon } from "@/components/skill-tree/SkillTreeIcons";
import { Pf2eSheetDefense } from "@/components/characters/Pf2eSheetDefense";
import { Pf2eSheetSkills } from "@/components/characters/Pf2eSheetSkills";
import {
  Pf2eSheetWeapons,
  type Pf2eAttackRollPayload,
  type Pf2eWeaponRow,
} from "@/components/characters/Pf2eSheetWeapons";
import { NfcManager } from "@/components/characters/NfcManager";
import { RestPopover } from "@/components/characters/RestPopover";
import { calculateRest, REST_OPTIONS, type RestType } from "@/lib/engine/rest";
import { ToastContainer } from "@/components/ui/Toast";
import { generateUUID } from "@/lib/utils/uuid";
import { Spinner } from "@/components/ui";
import { CurrencyPouch } from "@/components/characters/CurrencyPouch";
import type { CoinsBalance } from "@/lib/validators/character";
import { StatusFilledIcon, SkillsFilledIcon } from "@/components/ui/Icons";
import { PlayerHeader, PLAYER_HEADER_OFFSET_CLASS } from "@/components/player/PlayerHeader";
import { LmInventoryIcon, LmLogoutIcon, LmSettingsIcon } from "@/components/icons";
import { LmAttributeIcon } from "@/components/assets";
import { BottomNav } from "@/components/ui/BottomNav";
import {
  useSocket,
  DICE_ROLL_LOADING_DELAY,
  type DefenseReactionRequestPayload,
  type DuelInviteRequestPayload,
} from "@/context/SocketContext";
import { d20s, showDice3D } from "@/lib/dice3d";
import { DefenseReactionModal } from "@/components/combat/DefenseReactionModal";
import { DeathSaveModal } from "@/components/combat/DeathSaveModal";
import { PlayerTurnOverlay } from "@/components/combat/PlayerTurnOverlay";
import { ShadowPointsModal } from "@/components/characters/ShadowPointsModal";
import { DuelInviteModal } from "@/components/combat/DuelInviteModal";
import { DuelIncomingInviteModal } from "@/components/combat/DuelIncomingInviteModal";
import { DuelArenaModal } from "@/components/combat/DuelArenaModal";
import { MarketplaceOverlay } from "@/components/characters/MarketplaceOverlay";
import { PlayerAssetOverlay } from "@/components/campaigns/PlayerAssetOverlay";
import type { CombatSessionState } from "@/lib/engine";
import type { DuelSessionState } from "@/lib/engine/duel";
import { createDuelSession, startDuelSession } from "@/lib/engine/duel";
import { applyHpChange, spendCombatActions } from "@/lib/engine";

type TabType = "status" | "skills" | "inventory";

type LiveWorldInfo = {
  id: string;
  name: string;
  coverUrl: string | null;
};

type CampaignLiveState = {
  masterOnline: boolean;
  activeWorld: LiveWorldInfo | null;
};

const ATTRIBUTE_LABELS: Record<Attribute, string> = {
  forca: "Força",
  destreza: "Destreza",
  vigor: "Vigor",
  inteligencia: "Inteligência",
  empatia: "Empatia",
  sorte: "Sorte",
};

export function CharacterDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    socket,
    updateActorStatus,
    rollDice,
    isConnected,
    joinCampaign,
    subscribeInitiativeRequest,
    subscribeDefenseRequest,
    subscribeCombatState,
    subscribeActorStatus,
    subscribeDuelInvite,
    subscribeDuelResponse,
    subscribeDuelState,
    subscribeDuelFinish,
    respondDefenseReaction,
    updateCombatState,
    updateDuelState,
    setCampaignDice3DSettings,
  } = useSocket();

  const [character, setCharacter] = useState<Character | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>("status");
  const [showSettingsOverlay, setShowSettingsOverlay] = useState(false);
  const [isStatusCardCollapsed, setIsStatusCardCollapsed] = useState(false);
  const [campaignLiveStates, setCampaignLiveStates] = useState<
    Record<string, CampaignLiveState>
  >({});
  const [inventorySubTab, setInventorySubTab] = useState<"backpack" | "skill-tree">("backpack");
  const [availableSkillPoints, setAvailableSkillPoints] = useState(0);
  const [skillTreeEffects, setSkillTreeEffects] = useState<AggregatedSkillTreeEffects | null>(null);
  const [activeRollModifierKeys, setActiveRollModifierKeys] = useState<string[]>([]);
  const [activatingStatusNodeId, setActivatingStatusNodeId] = useState<string | null>(null);
  const [skillTreeRefreshNonce, setSkillTreeRefreshNonce] = useState(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [showSkillsToast, setShowSkillsToast] = useState(false);
  const [isResting, setIsResting] = useState(false);
  const [isSavingCoins, setIsSavingCoins] = useState(false);
  const [toasts, setToasts] = useState<
    Array<{ id: string; message: string; type?: "error" | "success" | "info" | "warning" }>
  >([]);

  const handleCoinsChange = async (newCoins: CoinsBalance) => {
    if (!character) return;
    setIsSavingCoins(true);
    // Otimista
    setCharacter((prev) => (prev ? { ...prev, coins: newCoins } : prev));
    try {
      const res = await fetch(`/api/characters/${character.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ coins: newCoins }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.data) {
          setCharacter(data.data);
        }
      } else {
        setError("Erro ao salvar moedas do personagem.");
      }
    } catch {
      setError("Erro de conexão ao atualizar moedas.");
    } finally {
      setIsSavingCoins(false);
    }
  };

  const addToast = (message: string, type: "error" | "success" | "info" | "warning" = "info") => {
    setToasts((prev) => [...prev, { id: generateUUID(), message, type }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Combate & Interações ao vivo
  const [combatState, setCombatState] = useState<CombatSessionState | null>(null);
  const [showInitiativeModal, setShowInitiativeModal] = useState(false);
  const [manualInitiative, setManualInitiative] = useState("");
  const [defenseRequestPayload, setDefenseRequestPayload] =
    useState<DefenseReactionRequestPayload | null>(null);
  const [campaignRulesEngine, setCampaignRulesEngine] = useState<string | null>(null);

  // Pontos de Sombra (RF-045, D-26)
  const [showShadowModal, setShowShadowModal] = useState(false);
  const [userShadowPoints, setUserShadowPoints] = useState(0);

  // Duelo P2P (RF-069, D-45)
  const [showDuelInviteModal, setShowDuelInviteModal] = useState(false);
  const [incomingDuelInvite, setIncomingDuelInvite] = useState<DuelInviteRequestPayload | null>(
    null,
  );
  const [activeDuelState, setActiveDuelState] = useState<DuelSessionState | null>(null);

  // Rolagem de Dados
  const [activeRollResult, setActiveRollResult] = useState<{
    title: string;
    formula: string;
    result: number;
    detail: string;
  } | null>(null);
  const [isRollingDice, setIsRollingDice] = useState(false);

  const characterRef = useRef<Character | null>(null);
  const combatStateRef = useRef<CombatSessionState | null>(null);
  const combatRevisionRef = useRef(0);
  const syncCharacterFromCombatState = (state: CombatSessionState) => {
    const current = characterRef.current;
    if (!current) return;
    const self = state.combatants.find(
      (combatant) =>
        combatant.id === current.id ||
        combatant.characterId === current.id ||
        combatant.npcId === current.id,
    );
    if (!self) return;
    setCharacter((prev) =>
      prev
        ? {
            ...prev,
            hitPointsCurrent: self.hpCurrent,
            hitPointsMax: self.hpMax,
            ...(self.manaCurrent == null ? {} : { manaPointsCurrent: self.manaCurrent }),
            ...(self.manaMax == null ? {} : { manaPointsMax: self.manaMax }),
          }
        : prev,
    );
  };
  useEffect(() => {
    characterRef.current = character;
  }, [character]);

  useEffect(() => {
    combatStateRef.current = combatState;
  }, [combatState]);

  useEffect(() => {
    if (typeof window === "undefined" || !character?.id) return;
    try {
      const dismissed = localStorage.getItem(`libmork_dismissed_skills_toast_${character.id}`);
      if (!dismissed) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setShowSkillsToast(true);
      }
      const savedCollapsed = localStorage.getItem(`libmork_status_card_collapsed_${character.id}`);
      setIsStatusCardCollapsed(savedCollapsed === "true");
    } catch {
      // Silencia erro de localStorage indisponível/bloqueado
    }
  }, [character?.id]);

  // Fecha overlay de configurações com tecla Escape
  useEffect(() => {
    if (!showSettingsOverlay) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSettingsOverlay(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showSettingsOverlay]);

  const handleToggleStatusCardCollapsed = () => {
    setIsStatusCardCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined" && character?.id) {
        try {
          localStorage.setItem(`libmork_status_card_collapsed_${character.id}`, String(next));
        } catch {
          // Silencia erro de localStorage
        }
      }
      return next;
    });
  };

  useEffect(() => {
    let cancelled = false;

    async function loadCharacter() {
      try {
        const response = await fetch(`/api/characters/${params.id}`, {
          credentials: "include",
        });
        const data = await response.json();

        if (cancelled) return;

        if (!response.ok) {
          setError(data.error || "Erro ao carregar personagem");
          return;
        }

        setCharacter(data.data);

        // Buscar Pontos de Sombra do Usuário
        const meRes = await fetch("/api/auth/me", {
          credentials: "include",
        });
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.user?.shadowPoints !== undefined) {
            setUserShadowPoints(meData.user.shadowPoints);
          }
        }
      } catch {
        if (!cancelled) {
          setError("Erro de conexão. Tente novamente.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadCharacter();

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  // Buscar itens do inventário para calcular peso
  const { data: inventoryItems } = useQuery({
    queryKey: ["character-items", character?.id],
    queryFn: async () => {
      if (!character?.id) return [];
      const res = await fetch(`/api/characters/${character.id}/content/items`, {
        credentials: "include",
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.data) ? data.data : [];
    },
    enabled: !!character?.id,
  });

  const raceDetailsQuery = useRaceDetailsQuery(character?.raceId, {
    enabled: Boolean(character?.raceId),
  });

  // Calcular peso total carregado
  const totalWeight = (Array.isArray(inventoryItems) ? inventoryItems : []).reduce(
    (sum: number, item: any) => {
      const weight = item.content?.weight || item.content?.sourceData?.weight || 0;
      const quantity = item.junction?.quantity || 1;
      return sum + (parseFloat(weight) || 0) * quantity;
    },
    0,
  );

  // Busca pontos disponíveis e resumo de efeitos da Árvore de Habilidades para toda a ficha
  useEffect(() => {
    if (!character?.id || !character.classId) {
      setAvailableSkillPoints(0);
      setSkillTreeEffects(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/characters/${character.id}/skill-tree`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.success) return;
        if (json.data?.state) {
          const st = json.data.state;
          const remaining = Math.max(0, (st.totalPoints ?? 0) - (st.committedSpentPoints ?? 0));
          setAvailableSkillPoints(remaining);
        }
        setSkillTreeEffects(json.data?.effectsSummary ?? null);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    character?.id,
    character?.classId,
    character?.level,
    character?.bonusSkillPoints,
    skillTreeRefreshNonce,
  ]);

  // Invalida queries de conteúdo da ficha para refletir imediatamente grants (itens/perícias/magias)
  const invalidateCharacterContentQueries = useCallback(() => {
    const charId = characterRef.current?.id;
    if (!charId) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.characterContent.all(charId) });
    void queryClient.invalidateQueries({ queryKey: ["character-items", charId] });
    setSkillTreeRefreshNonce((prev) => prev + 1);
  }, [queryClient]);

  // Escuta evento Socket.IO de atualização da Árvore de Habilidades (Respec / +1 Ponto do Mestre)
  useEffect(() => {
    if (!socket || !character?.id) return;

    const handleSkillTreeUpdated = (payload: { characterId?: string; campaignId?: string }) => {
      const current = characterRef.current;
      if (!current) return;
      if (payload.characterId && payload.characterId !== current.id) return;

      invalidateCharacterContentQueries();
      fetch(`/api/characters/${current.id}`, { credentials: "include" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json?.success && json.data) {
            setCharacter(json.data);
          }
        })
        .catch(() => {});
    };

    socket.on("skill-tree-updated", handleSkillTreeUpdated);
    return () => {
      socket.off("skill-tree-updated", handleSkillTreeUpdated);
    };
  }, [socket, character?.id, invalidateCharacterContentQueries]);

  // Observa presença do mestre e mundo ativo em TODAS as campanhas do personagem
  const watchedCampaignIdsKey = useMemo(() => {
    const ids = new Set<string>();
    for (const ctx of character?.campaignContexts ?? []) {
      if (ctx.campaignId) ids.add(ctx.campaignId);
    }
    if (character?.campaignId) ids.add(character.campaignId);
    return Array.from(ids).join(",");
  }, [character?.campaignContexts, character?.campaignId]);

  useEffect(() => {
    if (!socket || !watchedCampaignIdsKey) return;
    const campaignIds = watchedCampaignIdsKey.split(",").filter(Boolean);
    if (campaignIds.length === 0) return;

    const handleContextsState = (payload: {
      states?: Array<{
        campaignId: string;
        masterOnline?: boolean;
        activeWorld?: LiveWorldInfo | null;
      }>;
    }) => {
      if (!Array.isArray(payload?.states)) return;
      setCampaignLiveStates((prev) => {
        const next = { ...prev };
        for (const st of payload.states!) {
          if (!st?.campaignId) continue;
          next[st.campaignId] = {
            masterOnline: Boolean(st.masterOnline),
            activeWorld: st.activeWorld ?? prev[st.campaignId]?.activeWorld ?? null,
          };
        }
        return next;
      });
    };

    const handleMasterStatus = (payload: { campaignId?: string; masterOnline?: boolean }) => {
      if (!payload?.campaignId) return;
      setCampaignLiveStates((prev) => ({
        ...prev,
        [payload.campaignId!]: {
          masterOnline: Boolean(payload.masterOnline),
          activeWorld: prev[payload.campaignId!]?.activeWorld ?? null,
        },
      }));
    };

    const handleWorldChange = (payload: {
      campaignId?: string;
      world?: LiveWorldInfo | null;
    }) => {
      if (!payload?.campaignId) return;
      setCampaignLiveStates((prev) => ({
        ...prev,
        [payload.campaignId!]: {
          masterOnline: prev[payload.campaignId!]?.masterOnline ?? false,
          activeWorld: payload.world ?? null,
        },
      }));
    };

    const handlePresenceUpdate = (payload: {
      campaignId?: string;
      presence?: Array<{ role?: string; online?: boolean }>;
    }) => {
      if (!payload?.campaignId || !Array.isArray(payload.presence)) return;
      const masterOnline = payload.presence.some(
        (entry) => entry.role === "master" && entry.online === true,
      );
      setCampaignLiveStates((prev) => ({
        ...prev,
        [payload.campaignId!]: {
          masterOnline,
          activeWorld: prev[payload.campaignId!]?.activeWorld ?? null,
        },
      }));
    };

    socket.on("campaign:contexts-state", handleContextsState);
    socket.on("campaign:master-status", handleMasterStatus);
    socket.on("campaign:world-state", handleWorldChange);
    socket.on("campaign:world-selected", handleWorldChange);
    socket.on("presence-update", handlePresenceUpdate);

    if (isConnected) {
      socket.emit("campaign:watch-contexts", { campaignIds });
    }

    return () => {
      socket.off("campaign:contexts-state", handleContextsState);
      socket.off("campaign:master-status", handleMasterStatus);
      socket.off("campaign:world-state", handleWorldChange);
      socket.off("campaign:world-selected", handleWorldChange);
      socket.off("presence-update", handlePresenceUpdate);
    };
  }, [socket, isConnected, watchedCampaignIdsKey]);

  // Resolve campanha efetiva (prioridade multi-campanha: mestre online -> mundo ativo -> campaignId padrão)
  const effectiveCampaignContext = useMemo(() => {
    const contexts = character?.campaignContexts ?? [];
    if (contexts.length === 0) return null;

    const withOnlineMaster = contexts.find(
      (ctx) => campaignLiveStates[ctx.campaignId]?.masterOnline === true,
    );
    if (withOnlineMaster) return withOnlineMaster;

    const withLiveWorld = contexts.find(
      (ctx) => campaignLiveStates[ctx.campaignId]?.activeWorld != null,
    );
    if (withLiveWorld) return withLiveWorld;

    if (character?.campaignId) {
      const matching = contexts.find((ctx) => ctx.campaignId === character.campaignId);
      if (matching) return matching;
    }

    return contexts[0];
  }, [character?.campaignContexts, character?.campaignId, campaignLiveStates]);

  const effectiveCampaignId = effectiveCampaignContext?.campaignId ?? character?.campaignId ?? null;

  const activeWorld = useMemo<LiveWorldInfo | null>(() => {
    if (effectiveCampaignId && campaignLiveStates[effectiveCampaignId]?.activeWorld) {
      return campaignLiveStates[effectiveCampaignId].activeWorld;
    }
    const fallbackWorld = effectiveCampaignContext?.worlds?.[0];
    if (fallbackWorld) {
      return {
        id: fallbackWorld.id,
        name: fallbackWorld.name,
        coverUrl: fallbackWorld.coverUrl ?? null,
      };
    }
    return null;
  }, [effectiveCampaignId, campaignLiveStates, effectiveCampaignContext]);

  const headerTitle =
    activeWorld?.name || effectiveCampaignContext?.campaignName || "Libmork — Jogador";
  const headerCoverUrl = activeWorld?.coverUrl || null;

  // Sincronizar configurações de dados 3D da campanha associada (Issue #74)
  useEffect(() => {
    if (!effectiveCampaignId) return;

    const campObj = (
      character as unknown as {
        campaign?: { dice3dPlayersEnabled?: boolean; dice3dMasterEnabled?: boolean };
      }
    )?.campaign;
    if (
      campObj &&
      (campObj.dice3dPlayersEnabled !== undefined || campObj.dice3dMasterEnabled !== undefined)
    ) {
      setCampaignDice3DSettings?.(effectiveCampaignId, {
        dice3dPlayersEnabled: campObj.dice3dPlayersEnabled ?? true,
        dice3dMasterEnabled: campObj.dice3dMasterEnabled ?? true,
      });
    }

    let isMounted = true;
    fetch(`/api/player/campaigns/${effectiveCampaignId}/details`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data && data.success && data.data) {
          setCampaignDice3DSettings?.(effectiveCampaignId, {
            dice3dPlayersEnabled: data.data.dice3dPlayersEnabled ?? true,
            dice3dMasterEnabled: data.data.dice3dMasterEnabled ?? true,
          });
          setCampaignRulesEngine(data.data.rulesEngine ?? null);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [effectiveCampaignId, setCampaignDice3DSettings]);

  useEffect(() => {
    if (!character?.id) return;

    joinCampaign({
      campaignId: effectiveCampaignId ?? "",
      user: { id: character.id, name: character.name },
      actorId: character.id,
      role: "player",
    });

    const unsubInit = subscribeInitiativeRequest(() => {
      setShowInitiativeModal(true);
    });

    const unsubDefense = subscribeDefenseRequest((payload) => {
      if (characterRef.current && payload.targetId === characterRef.current.id) {
        setDefenseRequestPayload(payload);
      }
    });

    const unsubCombat = subscribeCombatState((state) => {
      if (state.campaignId !== characterRef.current?.campaignId) return;
      if ((state.revision ?? 0) < combatRevisionRef.current) return;
      combatRevisionRef.current = state.revision ?? combatRevisionRef.current;
      setCombatState(state);
      syncCharacterFromCombatState(state);
    });

    const unsubActorStatus = subscribeActorStatus((payload) => {
      const current = characterRef.current;
      if (!current || payload.campaignId !== current.campaignId || payload.actorId !== current.id)
        return;
      setCharacter((prev) =>
        prev
          ? {
              ...prev,
              ...(payload.currentHp === undefined
                ? {}
                : {
                    hitPointsCurrent: Math.max(
                      0,
                      Math.min(payload.maxHp ?? prev.hitPointsMax, payload.currentHp),
                    ),
                  }),
              ...(payload.maxHp === undefined ? {} : { hitPointsMax: Math.max(0, payload.maxHp) }),
              ...(payload.currentMana === undefined
                ? {}
                : {
                    manaPointsCurrent: Math.max(
                      0,
                      Math.min(payload.maxMana ?? prev.manaPointsMax, payload.currentMana),
                    ),
                  }),
              ...(payload.maxMana === undefined
                ? {}
                : { manaPointsMax: Math.max(0, payload.maxMana) }),
            }
          : prev,
      );

      const combat = combatStateRef.current;
      if (combat && combat.active) {
        const combatant = combat.combatants.find(
          (c) => c.id === current.id || c.characterId === current.id,
        );
        if (combatant) {
          const nextHp =
            payload.currentHp !== undefined
              ? Math.max(0, Math.min(payload.maxHp ?? combatant.hpMax, payload.currentHp))
              : combatant.hpCurrent;
          const nextHpMax =
            payload.maxHp !== undefined ? Math.max(0, payload.maxHp) : combatant.hpMax;
          const nextMana =
            payload.currentMana !== undefined
              ? Math.max(
                  0,
                  Math.min(payload.maxMana ?? combatant.manaMax ?? 0, payload.currentMana),
                )
              : combatant.manaCurrent;
          const nextManaMax =
            payload.maxMana !== undefined ? Math.max(0, payload.maxMana) : combatant.manaMax;

          const updatedCombatants = combat.combatants.map((c) => {
            if (c.id === combatant.id) {
              return {
                ...c,
                hpCurrent: nextHp,
                hpMax: nextHpMax,
                manaCurrent: nextMana,
                manaMax: nextManaMax,
                isFallen: nextHp <= 0 && !c.isDead,
              };
            }
            return c;
          });

          const nextRevision = (combat.revision ?? 0) + 1;
          combatRevisionRef.current = nextRevision;

          const nextState = {
            ...combat,
            combatants: updatedCombatants,
            revision: nextRevision,
            updatedAt: Date.now(),
          };

          setCombatState(nextState);
          updateCombatState(nextState);
        }
      }

      void fetch(`/api/campaigns/${current.campaignId}/actors/${current.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(payload.currentHp === undefined ? {} : { hitPointsCurrent: payload.currentHp }),
          ...(payload.currentMana === undefined ? {} : { manaPointsCurrent: payload.currentMana }),
          reason: "atualização de combate",
        }),
        credentials: "include",
      });
    });

    const unsubDuelInvite = subscribeDuelInvite((payload) => {
      if (characterRef.current && payload.targetCharacterId === characterRef.current.id) {
        setIncomingDuelInvite(payload);
      }
    });

    const unsubDuelResponse = subscribeDuelResponse((payload) => {
      if (
        characterRef.current &&
        payload.challengerId === characterRef.current.id &&
        payload.accepted
      ) {
        const char = characterRef.current;
        const newDuel = createDuelSession(payload.campaignId, payload.permanentResults, [
          {
            id: char.id,
            characterId: char.id,
            name: char.name,
            avatarUrl: char.imageUrl,
            initiative: Math.floor(Math.random() * 20) + 1,
            hpCurrent: char.hitPointsCurrent,
            hpMax: char.hitPointsMax,
            manaCurrent: char.manaPointsCurrent,
            manaMax: char.manaPointsMax,
            vigor: char.attributes.vigor,
            destreza: char.attributes.destreza,
            level: char.level,
            originalHp: char.hitPointsCurrent,
            originalMana: char.manaPointsMax,
          },
        ]);
        const started = startDuelSession(newDuel);
        setActiveDuelState(started);
        updateDuelState(started);
      }
    });

    const unsubDuelState = subscribeDuelState((state) => {
      if (
        characterRef.current &&
        state.participants.some((p) => p.characterId === characterRef.current?.id)
      ) {
        setActiveDuelState(state);
      }
    });

    const unsubDuelFinish = subscribeDuelFinish(() => {
      setActiveDuelState((prev) => (prev ? { ...prev, status: "finished" } : null));
    });

    return () => {
      unsubInit();
      unsubDefense();
      unsubCombat();
      unsubActorStatus();
      unsubDuelInvite();
      unsubDuelResponse();
      unsubDuelState();
      unsubDuelFinish();
    };
  }, [
    character?.id,
    character?.name,
    effectiveCampaignId,
    joinCampaign,
    subscribeInitiativeRequest,
    subscribeDefenseRequest,
    subscribeCombatState,
    subscribeActorStatus,
    subscribeDuelInvite,
    subscribeDuelResponse,
    subscribeDuelState,
    subscribeDuelFinish,
    updateDuelState,
  ]);

  const handleDelete = async () => {
    if (!window.confirm("Tem certeza que deseja excluir este personagem?")) {
      return;
    }

    setIsDeleting(true);
    try {
      const response = await fetch(`/api/characters/${params.id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Erro ao excluir personagem");
        setIsDeleting(false);
        return;
      }

      router.push("/player");
    } catch {
      setError("Erro de conexão. Tente novamente.");
      setIsDeleting(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) throw new Error("logout failed");
      router.push("/login");
      router.refresh();
    } catch {
      setError("Não foi possível encerrar a sessão.");
      setIsLoggingOut(false);
    }
  };

  const handleRespondDefense = async (
    reaction: "dodge" | "block",
    details: string,
    damageTaken: number,
  ) => {
    if (!character || !defenseRequestPayload) return;

    const currentTarget = combatState?.combatants.find(
      (combatant) => combatant.id === character.id,
    );
    const updatedTarget = currentTarget ? applyHpChange(currentTarget, -damageTaken) : null;
    if (updatedTarget && combatState) {
      const nextState = {
        ...combatState,
        combatants: combatState.combatants.map((combatant) =>
          combatant.id === updatedTarget.id ? updatedTarget : combatant,
        ),
        pendingReaction: null,
      };
      // O estado realtime é a fonte da verdade; persiste o mesmo resultado uma vez.
      updateCombatState(nextState);
      setCharacter((prev) =>
        prev ? { ...prev, hitPointsCurrent: updatedTarget.hpCurrent } : prev,
      );
      try {
        const response = await fetch(
          `/api/campaigns/${character.campaignId}/actors/${character.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              hitPointsCurrent: updatedTarget.hpCurrent,
              reason: "reação defensiva",
            }),
            credentials: "include",
          },
        );
        if (!response.ok) setError("HP atualizado em tempo real, mas a persistência falhou.");
      } catch {
        setError("HP atualizado em tempo real, mas a persistência falhou.");
      }
      updateActorStatus({
        campaignId: character.campaignId ?? "",
        actorId: character.id,
        currentHp: updatedTarget.hpCurrent,
      });
    }

    rollDice({
      campaignId: defenseRequestPayload.campaignId,
      actorId: character.id,
      actorName: character.name,
      rollType: "defesa",
      formula: reaction === "dodge" ? "Esquiva (Estática)" : "Bloqueio (Mitigação)",
      result: damageTaken,
      diceDetail: details,
      senderRole: "player",
    });

    respondDefenseReaction({
      campaignId: defenseRequestPayload.campaignId,
      reactionId: defenseRequestPayload.id,
      targetId: character.id,
      reaction,
    });

    setDefenseRequestPayload(null);
  };

  const handleCombatStateChange = (state: CombatSessionState) => {
    if (state.campaignId !== character?.campaignId) return;
    syncCharacterFromCombatState(state);
    setCombatState(state);
    updateCombatState(state);
  };

  const handleActorStatusChange = (actor: {
    characterId?: string;
    npcId?: string;
    id: string;
    hpCurrent: number;
    hpMax: number;
    manaCurrent?: number;
    manaMax?: number;
  }) => {
    if (
      actor.characterId !== character?.id &&
      actor.npcId !== character?.id &&
      actor.id !== character?.id
    )
      return;
    setCharacter((prev) =>
      prev
        ? {
            ...prev,
            hitPointsCurrent: actor.hpCurrent,
            hitPointsMax: actor.hpMax,
            ...(actor.manaCurrent == null ? {} : { manaPointsCurrent: actor.manaCurrent }),
            ...(actor.manaMax == null ? {} : { manaPointsMax: actor.manaMax }),
          }
        : prev,
    );
  };

  const handleActionResult = (result: {
    title: string;
    formula: string;
    result: number;
    detail: string;
  }) => {
    setActiveRollResult(result);
  };

  const handleSendInitiative = (val?: number) => {
    if (!character) return;

    setIsRollingDice(true);

    setTimeout(() => {
      const finalVal = val ?? (Number(manualInitiative) || Math.floor(Math.random() * 20) + 1);

      rollDice({
        campaignId: character.campaignId ?? "",
        actorId: character.id,
        actorName: character.name,
        rollType: "iniciativa",
        formula: "1d20 + Iniciativa",
        result: finalVal,
        diceDetail: `Rolou ${finalVal} para Iniciativa`,
        senderRole: "player",
        rolledDice: d20s(finalVal),
      });

      setShowInitiativeModal(false);
      setManualInitiative("");
      setIsRollingDice(false);
    }, DICE_ROLL_LOADING_DELAY);
  };

  const handlePhoenixRebirth = async (newLevel: number, newHpMax: number, newManaMax: number) => {
    if (!character) return;
    try {
      const res = await fetch(`/api/characters/${character.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: newLevel,
          hitPointsMax: newHpMax,
          hitPointsCurrent: Math.floor(newHpMax * 0.5),
          manaPointsMax: newManaMax,
          manaPointsCurrent: Math.floor(newManaMax * 0.5),
        }),
        credentials: "include",
      });

      if (res.ok) {
        const updated = await res.json();
        setCharacter(updated.data);
      }
    } catch {
      setError("Erro ao processar Renascimento Fênix.");
    }
  };

  const handlePermanentDeath = async (shadowPoints: number) => {
    if (!character) return;
    alert(
      `Personagem finalizado com Morte Definitiva. Você recebeu ${shadowPoints} Pontos de Sombra!`,
    );
    router.push("/player");
  };

  const presentActivatedSkillRoll = (result: ActivatedSkillAbilityResult) => {
    const currentChar = characterRef.current;
    const attack = result.rollResult?.attack;
    const damage = result.rollResult?.damage;
    const generic = result.rollResult?.roll;

    const allDice = [
      ...(attack?.rolledDice ?? []),
      ...(damage?.rolledDice ?? []),
      ...(generic?.rolledDice ?? []),
    ];
    if (allDice.length > 0) {
      showDice3D(allDice);
    }

    if (attack?.valid || damage?.valid || generic?.valid) {
      const primaryTotal = attack?.valid
        ? attack.total
        : damage?.valid
          ? damage.total
          : (generic?.total ?? 0);
      const formulaParts = [
        attack?.valid ? `Atq: ${attack.formula}` : null,
        damage?.valid
          ? `Dano: ${damage.formula}${result.damageType ? ` (${result.damageType})` : ""}`
          : null,
        generic?.valid ? generic.formula : null,
      ].filter(Boolean);
      const detailParts = [
        attack?.valid ? `Ataque: ${attack.detail}` : null,
        damage?.valid
          ? `Dano${result.damageType ? ` ${result.damageType}` : ""}: ${damage.detail}`
          : null,
        generic?.valid ? generic.detail : null,
        result.manaCost > 0 ? `-${result.manaCost} Mana` : null,
        typeof result.usesRemaining === "number" && typeof result.usesPerRest === "number"
          ? `Usos: ${result.usesRemaining}/${result.usesPerRest}`
          : null,
      ].filter(Boolean);

      const formula = formulaParts.join(" · ") || result.nodeName;
      const detail = detailParts.join(" | ");

      setActiveRollResult({
        title: result.nodeName,
        formula,
        result: primaryTotal,
        detail,
      });

      if (currentChar?.campaignId) {
        rollDice({
          campaignId: currentChar.campaignId,
          actorId: currentChar.id,
          actorName: currentChar.name,
          rollType: `Habilidade: ${result.nodeName}`,
          formula,
          result: primaryTotal,
          diceDetail: detail,
          senderRole: "player",
          rolledDice: allDice,
        });
      }
      return;
    }

    const usesPart =
      typeof result.usesRemaining === "number" && typeof result.usesPerRest === "number"
        ? ` (${result.usesRemaining}/${result.usesPerRest} usos)`
        : "";
    addToast(
      `${result.nodeName} ativada!${result.manaCost > 0 ? ` (-${result.manaCost} Mana)` : ""}${usesPart}`,
      "success",
    );
  };

  const handleActivateStatusAbility = async (nodeId: string) => {
    if (!character || activatingStatusNodeId) return;
    setActivatingStatusNodeId(nodeId);
    try {
      const res = await fetch(`/api/characters/${character.id}/skill-tree/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          nodeId,
          campaignId: character.campaignId ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        addToast(json.error || "Não foi possível ativar habilidade.", "error");
        return;
      }

      const payload = json.data;
      if (typeof payload.manaPointsCurrent === "number") {
        setCharacter((prev) =>
          prev ? { ...prev, manaPointsCurrent: payload.manaPointsCurrent } : prev,
        );
      }
      if (typeof payload.usesRemaining === "number") {
        setSkillTreeEffects((prev) =>
          prev
            ? {
                ...prev,
                activeAbilities: prev.activeAbilities.map((ab) =>
                  ab.nodeId === nodeId ? { ...ab, usesRemaining: payload.usesRemaining } : ab,
                ),
              }
            : prev,
        );
      }

      const targetAbility = skillTreeEffects?.activeAbilities.find((a) => a.nodeId === nodeId);
      presentActivatedSkillRoll({
        nodeId,
        nodeName: payload.nodeName ?? targetAbility?.name ?? "Habilidade",
        activationType: targetAbility?.activationType ?? "active",
        manaCost: payload.manaCost ?? 0,
        manaPointsCurrent:
          typeof payload.manaPointsCurrent === "number"
            ? payload.manaPointsCurrent
            : character.manaPointsCurrent,
        usesRemaining: payload.usesRemaining ?? null,
        usesPerRest: payload.usesPerRest ?? null,
        attackExpression: payload.attackExpression ?? null,
        damageExpression: payload.damageExpression ?? null,
        damageType: payload.damageType ?? null,
        rollExpression: payload.rollExpression ?? null,
        rollResult: payload.rollResult ?? null,
      });

      if (character.campaignId && socket) {
        socket.emit("skill-tree-updated", {
          campaignId: character.campaignId,
          characterId: character.id,
          action: "activate",
          summary: payload.nodeName,
          log: payload.log ?? null,
        });
      }
    } catch {
      addToast("Erro de conexão ao ativar habilidade.", "error");
    } finally {
      setActivatingStatusNodeId(null);
    }
  };

  const handleRest = async (restType: RestType) => {
    if (!character || isResting) return;

    const result = calculateRest({
      currentHp: character.hitPointsCurrent,
      maxHp: character.hitPointsMax,
      currentMana: character.manaPointsCurrent,
      maxMana: character.manaPointsMax,
      vigor: character.attributes?.vigor ?? 10,
      restType,
    });

    const hasDepletedSkillAbilities = Boolean(
      skillTreeEffects?.activeAbilities.some((ab) => {
        const maxUses = ab.resourceConfig.usesPerRest ?? 0;
        return (
          maxUses > 0 &&
          ab.usesRemaining !== null &&
          ab.usesRemaining !== undefined &&
          ab.usesRemaining < maxUses
        );
      }),
    );

    if (result.hpRecovered === 0 && result.manaRecovered === 0 && !hasDepletedSkillAbilities) {
      addToast("Você já está com a vida e a mana totalmente recuperadas!", "info");
      return;
    }

    const prevHp = character.hitPointsCurrent;
    const prevMana = character.manaPointsCurrent;

    // Atualização otimista imediata no estado local
    setCharacter((prev) =>
      prev
        ? {
            ...prev,
            hitPointsCurrent: result.newHp,
            manaPointsCurrent: result.newMana,
          }
        : prev,
    );

    setIsResting(true);

    try {
      const patchPayload: Record<string, unknown> = {
        hitPointsCurrent: result.newHp,
        manaPointsCurrent: result.newMana,
      };
      if (character.classId) {
        patchPayload.restType = restType;
      }

      const response = await fetch(`/api/characters/${character.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchPayload),
        credentials: "include",
      });

      if (!response.ok) {
        // Rollback se a requisição falhar
        setCharacter((prev) =>
          prev
            ? {
                ...prev,
                hitPointsCurrent: prevHp,
                manaPointsCurrent: prevMana,
              }
            : prev,
        );
        addToast("Falha ao salvar descanso. Tente novamente.", "error");
        return;
      }

      let resetAbilitiesCount = 0;
      try {
        const responseJson = await response.json();
        if (typeof responseJson?.resetAbilitiesCount === "number") {
          resetAbilitiesCount = responseJson.resetAbilitiesCount;
        }
      } catch {
        // Corpo opcional
      }

      if (character.classId) {
        setSkillTreeRefreshNonce((prev) => prev + 1);
      }

      // Sincronizar status em tempo real via socket / campanha se aplicável
      if (character.campaignId) {
        updateActorStatus({
          campaignId: character.campaignId,
          actorId: character.id,
          currentHp: result.newHp,
          maxHp: character.hitPointsMax,
          currentMana: result.newMana,
          maxMana: character.manaPointsMax,
        });

        if (combatState?.active) {
          const myCombatant = combatState.combatants.find(
            (c) => c.id === character.id || c.characterId === character.id,
          );
          if (myCombatant) {
            const nextSession: CombatSessionState = {
              ...combatState,
              combatants: combatState.combatants.map((c) =>
                c.id === myCombatant.id
                  ? {
                      ...c,
                      hpCurrent: result.newHp,
                      manaCurrent: result.newMana,
                    }
                  : c,
              ),
            };
            updateCombatState(nextSession);
          }
        }
      }

      const resetSuffix =
        resetAbilitiesCount > 0
          ? ` · ${resetAbilitiesCount} habilidade(s) recarregada(s).`
          : ".";
      addToast(
        `${REST_OPTIONS[restType].label}: recuperados +${result.hpRecovered} HP e +${result.manaRecovered} MP${resetSuffix}`,
        "success",
      );
    } catch {
      // Rollback se ocorrer erro de conexão
      setCharacter((prev) =>
        prev
          ? {
              ...prev,
              hitPointsCurrent: prevHp,
              manaPointsCurrent: prevMana,
            }
          : prev,
      );
      addToast("Falha ao salvar descanso. Tente novamente.", "error");
    } finally {
      setIsResting(false);
    }
  };

  const isCombatActive = Boolean(combatState?.active && combatState.combatants.length > 0);
  const myCombatant =
    isCombatActive && character
      ? combatState?.combatants.find((c) => c.id === character.id || c.characterId === character.id)
      : null;
  const currentCombatant = isCombatActive
    ? combatState?.combatants[combatState.currentTurnIndex]
    : null;

  // Bloqueio de turno: se o combate está ativo, o personagem está nele e NÃO é a vez dele
  const isTurnLocked = Boolean(
    isCombatActive && myCombatant && currentCombatant && currentCombatant.id !== myCombatant.id,
  );

  const handleRollAttribute = (attr: Attribute) => {
    if (!character) return;

    if (isTurnLocked) {
      alert("🔒 Fora do seu turno");
      return;
    }

    // Set loading state and roll after 3 seconds
    setIsRollingDice(true);

    const stats = getDerivedStats(character.attributes, character.level);
    const baseMod = stats.modifiers[attr];
    const activeTreeModifiers = (skillTreeEffects?.rollModifiers ?? []).filter((rm, idx) =>
      activeRollModifierKeys.includes(`${rm.sourceNodeId}:${rm.scope}:${idx}`),
    );
    const extraNumericTreeBonus = activeTreeModifiers.reduce((sum, rm) => {
      const trimmed = rm.expression.trim();
      return /^[+-]?\d+$/.test(trimmed) ? sum + Number(trimmed) : sum;
    }, 0);
    const mod = baseMod + extraNumericTreeBonus;
    const luckMod = stats.modifiers.sorte;
    const rollRes = rollD20WithModifier(mod, luckMod);
    showDice3D(d20s(rollRes.die));

    setTimeout(() => {
      const total = rollRes.total;
      const label = ATTRIBUTE_LABELS[attr];
      const luckDetail =
        rollRes.luckActivated && rollRes.luckRoll
          ? ` [Sorte: ${rollRes.luckRoll.original} → ${rollRes.luckRoll.final}]`
          : "";
      const treeBonusLabel =
        activeTreeModifiers.length > 0
          ? ` + Árvore (${activeTreeModifiers.map((m) => `${m.label} ${m.expression}`).join(", ")})`
          : "";
      const formula = `1d20 + ${label} (${baseMod >= 0 ? `+${baseMod}` : baseMod})${treeBonusLabel}`;
      const detail = `Dado [${rollRes.luckRoll?.original ?? rollRes.die}]${luckDetail} ${mod >= 0 ? `+ ${mod}` : `- ${Math.abs(mod)}`} = ${total}`;

      setActiveRollResult({
        title: `Teste de ${label}`,
        formula,
        result: total,
        detail,
      });

      rollDice({
        campaignId: character.campaignId ?? "",
        actorId: character.id,
        actorName: character.name,
        rollType: `Atributo: ${label}`,
        formula,
        result: total,
        diceDetail: detail,
        isManual: false,
        senderRole: "player",
        rolledDice: d20s(rollRes.die),
      });

      // Dedução automática de ação de combate se for o turno do personagem (RF-040, RF-062)
      if (combatState?.active && combatState.combatants.length > 0) {
        const current = combatState.combatants[combatState.currentTurnIndex];
        if (current && (current.id === character.id || current.characterId === character.id)) {
          const spent = spendCombatActions(combatState, current.id, 1);
          if (spent.success) {
            updateCombatState(spent.session);
          }
        }
      }

      setIsRollingDice(false);
    }, DICE_ROLL_LOADING_DELAY);
  };

  const handlePf2eWeaponRoll = (payload: Pf2eAttackRollPayload) => {
    if (!character) return;

    const sign = payload.bonus >= 0 ? "+" : "-";
    const formula = `1d20 ${sign} ${Math.abs(payload.bonus)}`;
    const detail = `Dado [${payload.die}] ${sign} ${Math.abs(payload.bonus)} = ${payload.total}`;

    showDice3D(d20s(payload.die));
    setActiveRollResult({
      title: `${payload.weaponName} — ${payload.attackIndex + 1}º ataque`,
      formula,
      result: payload.total,
      detail,
    });

    rollDice({
      campaignId: character.campaignId ?? "",
      actorId: character.id,
      actorName: character.name,
      rollType: `Ataque: ${payload.weaponName}`,
      formula,
      result: payload.total,
      diceDetail: detail,
      senderRole: "player",
      rolledDice: d20s(payload.die),
    });
  };

  const handleDismissSkillsToast = () => {
    setShowSkillsToast(false);
    if (typeof window !== "undefined" && character?.id) {
      try {
        localStorage.setItem(`libmork_dismissed_skills_toast_${character.id}`, "true");
      } catch {
        // Silencia erro de escrita no localStorage
      }
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-[400px] flex-col space-y-3">
        <Spinner size="xl" />
        <p className="text-xs text-gray-400 font-medium">Carregando ficha...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md p-4">
        <div className="rounded-2xl border border-red-900/60 bg-red-950/40 p-4 text-center text-sm text-red-300">
          <p className="font-bold mb-1">Erro de Carregamento</p>
          <p>{error}</p>
          <Link
            href="/player"
            className="mt-3 inline-block text-xs font-semibold text-purple-400 underline"
          >
            Voltar para Personagens
          </Link>
        </div>
      </div>
    );
  }

  if (!character) {
    return null;
  }

  const stats = getDerivedStats(character.attributes, character.level);
  const effectiveBlock =
    typeof character.block === "number" ? character.block : stats.block;
  const treeArmorClassBonus = skillTreeEffects?.statBonuses.armor_class ?? 0;
  const treeSpeedBonus = skillTreeEffects?.statBonuses.speed ?? 0;
  const treeExtraTrainedSkills = skillTreeEffects?.statBonuses.extra_trained_skills ?? 0;
  const treeSaveBonus = (skillTreeEffects?.rollModifiers ?? [])
    .filter((rm) => rm.scope === "save" && /^[+-]?\d+$/.test(rm.expression.trim()))
    .reduce((sum, rm) => sum + Number(rm.expression.trim()), 0);
  const raceData = raceDetailsQuery.data?.data as RpgRace | undefined;
  const movementSize = raceData
    ? getActiveHeritageMovementSize(raceData, character.activeHeritages ?? [])
    : { speed: 0, size: "" };
  const totalSpeed = movementSize.speed + treeSpeedBonus;
  const movementLabel = raceData
    ? `${totalSpeed}m`
    : treeSpeedBonus > 0
      ? `+${treeSpeedBonus}m`
      : "—";
  const sizeLabel = raceData && movementSize.size ? movementSize.size : "—";
  const hpPercent = Math.min(
    100,
    Math.max(0, (character.hitPointsCurrent / Math.max(character.hitPointsMax, 1)) * 100),
  );
  const isPf2eCampaign = campaignRulesEngine === "pf2e";
  const inventoryRows: Pf2eWeaponRow[] = Array.isArray(inventoryItems) ? inventoryItems : [];

  return (
    <div
      className={`relative mx-auto min-h-screen max-w-md bg-gray-950 text-gray-100 ${PLAYER_HEADER_OFFSET_CLASS} pb-[calc(6rem+env(safe-area-inset-bottom))] shadow-2xl font-sans`}
    >
      {/* Cabeçalho Unificado do Jogador — Reativo à Capa e Nome do Mundo Ativo */}
      <PlayerHeader
        testId="character-sheet-header"
        title={headerTitle}
        titleTestId="character-header-title"
        subtitle={
          effectiveCampaignContext?.campaignName &&
          effectiveCampaignContext.campaignName !== headerTitle
            ? effectiveCampaignContext.campaignName
            : "Ficha do Personagem"
        }
        backHref={`/player/characters/${params.id}`}
        backAriaLabel="Voltar para o hub do personagem"
        backTitle={`Voltar para o hub do personagem — ${headerTitle}`}
        backgroundImageUrl={headerCoverUrl}
        backgroundImageTestId="character-header-world-cover"
        actions={
          <>
            <span
              aria-label={isConnected ? "Conectado à mesa" : "Desconectado da mesa"}
              title={isConnected ? "Conectado à mesa" : "Desconectado da mesa"}
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${isConnected ? "bg-emerald-400" : "bg-red-500"}`}
            />
            <button
              type="button"
              data-testid="toggle-status-card-btn"
              aria-expanded={!isStatusCardCollapsed}
              aria-label={
                isStatusCardCollapsed
                  ? "Mostrar resumo do personagem"
                  : "Ocultar resumo do personagem"
              }
              title={
                isStatusCardCollapsed
                  ? "Mostrar resumo do personagem"
                  : "Ocultar resumo do personagem"
              }
              onClick={handleToggleStatusCardCollapsed}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                headerCoverUrl
                  ? "border-white/15 bg-black/40 text-gray-200 hover:bg-black/60 hover:text-white"
                  : "border-secondary-border bg-dominant-container/70 text-secondary-pure hover:bg-dominant-container"
              }`}
            >
              {isStatusCardCollapsed ? (
                <ChevronDown size={16} aria-hidden="true" />
              ) : (
                <ChevronUp size={16} aria-hidden="true" />
              )}
            </button>
          </>
        }
        trailingActions={
          <button
            type="button"
            data-testid="character-header-settings-btn"
            aria-label="Configurações"
            title="Configurações"
            onClick={() => setShowSettingsOverlay(true)}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              headerCoverUrl
                ? "border-white/15 bg-black/40 text-gray-200 hover:bg-black/60 hover:text-white"
                : "border-secondary-border bg-dominant-container/70 text-secondary-pure hover:bg-dominant-container"
            }`}
          >
            <LmSettingsIcon className="h-4 w-4" aria-hidden={true} />
          </button>
        }
      />

      {/* Banner de Combate Ativo */}
      {combatState?.active && combatState.combatants.length > 0 && (
        <div className="relative z-30 bg-purple-950/80 border-b border-purple-800/60 px-4 py-2 text-xs flex items-center justify-between">
          <span className="font-bold text-purple-300 flex items-center gap-1.5">
            ⚔️ Combate Rodada {combatState.round}
          </span>
          <span className="text-gray-300">
            Turno:{" "}
            <strong className="text-white">
              {combatState.combatants[combatState.currentTurnIndex]?.name}
            </strong>
          </span>
        </div>
      )}

      {/* Main Tab Content */}
      <main className="p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] space-y-4 min-h-[calc(100vh-120px)] flex flex-col">
        {isTurnLocked && (
          <div className="flex items-center justify-center gap-1.5 rounded-full border border-amber-800/60 bg-amber-950/40 px-3 py-1 text-xs font-bold text-amber-300 shadow-sm w-fit mx-auto">
            🔒 <span>Turno de {currentCombatant?.name}</span>
          </div>
        )}

        {/* Loading Spinner for Dice Roll */}
        {isRollingDice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-purple-600/50 bg-gray-900 p-6 text-center shadow-2xl animate-in fade-in">
              <Spinner size="md" />
              <p className="mt-3 text-xs text-purple-300 font-medium">Rolando dados...</p>
            </div>
          </div>
        )}

        {/* Modal de Resultado de Rolagem de Dados */}
        {activeRollResult && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setActiveRollResult(null)}
          >
            <div
              className="w-full max-w-xs rounded-2xl border border-secondary-border bg-secondary-card p-5 text-center shadow-2xl animate-in fade-in zoom-in"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="text-sm font-bold text-secondary-pure">{activeRollResult.title}</h4>
              <p className="text-xs text-accent-vibrant [data-theme-mode=light]:text-accent-dark font-semibold mb-3">
                {activeRollResult.formula}
              </p>
              <div className="my-2 rounded-xl bg-accent-glow border border-accent/40 [data-theme-mode=light]:bg-accent/15 [data-theme-mode=light]:border-accent/30 py-4">
                <span className="text-4xl font-black text-accent-vibrant [data-theme-mode=light]:text-accent-dark">
                  {activeRollResult.result}
                </span>
              </div>
              <p className="text-[11px] text-secondary-muted mb-4">{activeRollResult.detail}</p>
              <button
                onClick={() => setActiveRollResult(null)}
                className="w-full rounded-xl bg-accent py-2 text-xs font-bold text-white hover:bg-accent-hover transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

        {/* Header Hero Card com Síntese de Status (100% retrátil pelo cabeçalho) */}
        {!isStatusCardCollapsed && (
        <div
          className={`sticky ${isCombatActive ? "top-[calc(7.5rem+env(safe-area-inset-top,0px))]" : "top-[calc(5.25rem+env(safe-area-inset-top,0px))]"} z-30 overflow-hidden rounded-2xl border border-secondary-border bg-secondary-card/95 backdrop-blur-md p-3.5 shadow-xl space-y-2.5 transition-all`}
          data-testid="character-status-summary"
        >
          <div className="flex items-center gap-3.5">
            {character.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={character.imageUrl}
                alt={character.name}
                className="h-20 w-20 shrink-0 rounded-2xl border-2 border-purple-600/60 object-cover shadow-md"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-2 border-purple-700/60 bg-purple-950/60 text-2xl font-black text-purple-300">
                {character.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 overflow-hidden">
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]">
                  <span className="inline-block rounded-md bg-purple-950/80 px-2 py-0.5 text-[10px] font-bold text-purple-300 border border-purple-800/60">
                    Nível {character.level}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 rounded-md bg-gray-900/90 px-2 py-0.5 text-[10px] font-bold text-gray-200 border border-gray-800"
                    title="Bloqueio: mitigação tática com Vigor + Árvore de Habilidades"
                  >
                    <span className="text-gray-400 font-semibold">Bloqueio</span>
                    <span className="text-white font-black">{effectiveBlock}</span>
                  </span>
                  {!isPf2eCampaign && treeArmorClassBonus > 0 && (
                    <span
                      data-testid="character-hero-ac-bonus"
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-700/60 bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200"
                      title={`Bônus de CA da Árvore de Habilidades: +${treeArmorClassBonus}`}
                    >
                      <Shield size={10} className="text-emerald-400" aria-hidden="true" />
                      <span>CA +{treeArmorClassBonus}</span>
                    </span>
                  )}
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-gray-800 bg-gray-900/90 px-1.5 py-0.5 text-[10px] font-bold text-gray-200"
                    title={`Deslocamento: ${movementLabel}`}
                    aria-label={`Deslocamento ${movementLabel}`}
                  >
                    <span className="text-gray-400 font-semibold">Desloc.</span>
                    <span className="text-white font-black">{movementLabel}</span>
                  </span>
                  <span
                    className="inline-flex max-w-[6.5rem] shrink-0 items-center gap-1 rounded-md border border-gray-800 bg-gray-900/90 px-1.5 py-0.5 text-[10px] font-bold text-gray-200"
                    title={`Tamanho: ${sizeLabel}`}
                    aria-label={`Tamanho ${sizeLabel}`}
                  >
                    <span className="text-gray-400 font-semibold">Tamanho</span>
                    <span className="truncate text-white font-black">{sizeLabel}</span>
                  </span>
                </div>
                <div className="shrink-0">
                  <RestPopover
                    currentHp={character.hitPointsCurrent}
                    maxHp={character.hitPointsMax}
                    currentMana={character.manaPointsCurrent}
                    maxMana={character.manaPointsMax}
                    vigor={character.attributes?.vigor ?? 10}
                    onSelectRest={handleRest}
                    disabled={isResting}
                  />
                </div>
              </div>

              <h2 className="mt-1 truncate text-lg font-bold text-secondary-pure tracking-tight">
                {character.name}
              </h2>
              <p className="text-[11px] text-secondary-muted">{character.xp} XP total</p>
            </div>
          </div>

          {/* Barras de Status: Vida, Mana e XP */}
          <div className="space-y-1.5 border-t border-gray-800/80 pt-2">
            {/* Vida (HP) */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] font-medium leading-none">
                <span className="font-bold text-red-400 uppercase tracking-wider">Vida (HP)</span>
                <span className="text-red-300 font-semibold">
                  {character.hitPointsCurrent} / {character.hitPointsMax}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-gray-900">
                <div
                  className="h-full bg-red-500 transition-all duration-300"
                  style={{ width: `${hpPercent}%` }}
                />
              </div>
            </div>

            {/* Mana (MP) */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] font-medium leading-none">
                <span className="font-bold text-blue-400 uppercase tracking-wider">Mana (MP)</span>
                <span className="text-blue-300 font-semibold">
                  {character.manaPointsCurrent} / {character.manaPointsMax}
                </span>
              </div>
              <div
                className="flex h-1.5 w-full items-center gap-0.5 overflow-hidden"
                role="progressbar"
                aria-valuenow={character.manaPointsCurrent}
                aria-valuemin={0}
                aria-valuemax={character.manaPointsMax}
                aria-label="Pontos de Mana"
                data-testid="mana-bar-segmented"
              >
                {Math.max(0, Math.floor(character.manaPointsMax || 0)) > 0 ? (
                  Array.from(
                    { length: Math.max(0, Math.floor(character.manaPointsMax || 0)) },
                    (_, index) => {
                      const isFilled =
                        index <
                        Math.max(
                          0,
                          Math.min(character.manaPointsMax, character.manaPointsCurrent || 0),
                        );
                      return (
                        <div
                          key={index}
                          data-testid="mana-segment"
                          data-filled={isFilled ? "true" : "false"}
                          className={`h-full flex-1 rounded-sm transition-all duration-200 ${
                            isFilled
                              ? "bg-blue-500 shadow-[0_0_3px_rgba(59,130,246,0.6)]"
                              : "bg-gray-900 border border-gray-800/80"
                          }`}
                          title={`Mana ${index + 1}/${character.manaPointsMax}: ${isFilled ? "Ativo" : "Gasto"}`}
                        />
                      );
                    },
                  )
                ) : (
                  <div className="h-full w-full rounded-sm bg-gray-900 border border-gray-800/80" />
                )}
              </div>
            </div>

            {/* Progresso XP */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-gray-400 font-medium leading-none">
                <span>Progresso XP</span>
                <span>{character.xp % 100} / 100 XP</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-gray-800">
                <div
                  className="h-full bg-gradient-to-r from-purple-600 to-blue-500 transition-all duration-300"
                  style={{ width: `${character.xp % 100}%` }}
                />
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Topo da ficha PF2e: CA, Percepção e Salvaguardas */}
        {isPf2eCampaign && (
          <Pf2eSheetDefense
            rulesEngine={campaignRulesEngine}
            attributes={character.attributes}
            level={character.level}
            armorClassBonus={treeArmorClassBonus}
            saveBonus={treeSaveBonus}
          />
        )}

        {/* TAB 1: STATUS */}
        {activeTab === "status" && (
          <div className="space-y-4 animate-in fade-in duration-200 flex-1 flex flex-col">
            {/* Atributos do Personagem com Rolagem Instantânea */}
            <div className="rounded-2xl border border-secondary-border bg-secondary-card p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-muted">
                  Atributos Principais
                </h3>
                <span className="text-[10px] text-accent-vibrant [data-theme-mode=light]:text-accent-dark font-medium">
                  Toque para rolar d20
                </span>
              </div>

              <div className="space-y-2">
                {ATTRIBUTES.map((attr) => {
                  const mod = stats.modifiers[attr];
                  const value = character.attributes[attr];
                  return (
                    <button
                      key={attr}
                      onClick={() => handleRollAttribute(attr)}
                      disabled={isTurnLocked || isRollingDice}
                      className={`flex w-full items-center justify-between rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5 transition-all ${
                        isTurnLocked || isRollingDice
                          ? "opacity-50 cursor-not-allowed border-secondary-border bg-dominant-deep/40"
                          : "hover:border-accent/60 hover:bg-accent-glow/20 active:scale-[0.99]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <LmAttributeIcon attribute={attr} size={28} className="shrink-0" />
                        <span className="text-xs font-semibold text-secondary-pure">
                          {ATTRIBUTE_LABELS[attr]}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-secondary-pure">{value}</span>
                        <span
                          className={`min-w-8 rounded-md py-0.5 px-1.5 text-center text-xs font-black ${
                            mod >= 0
                              ? "border border-emerald-300 bg-emerald-50 text-emerald-800 [data-theme-mode=dark]:border-emerald-800/60 [data-theme-mode=dark]:bg-emerald-950 [data-theme-mode=dark]:text-emerald-400"
                              : "border border-rose-300 bg-rose-50 text-rose-800 [data-theme-mode=dark]:border-rose-800/60 [data-theme-mode=dark]:bg-rose-950 [data-theme-mode=dark]:text-rose-400"
                          }`}
                        >
                          {mod >= 0 ? `+${mod}` : mod}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Chips toggleáveis de Modificadores de Rolagem da Árvore */}
              {skillTreeEffects && skillTreeEffects.rollModifiers.length > 0 && (
                <div
                  data-testid="status-skill-tree-roll-modifiers"
                  className="mt-3 border-t border-secondary-border/60 pt-2.5 space-y-1.5"
                >
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
                    <Sparkles size={11} className="text-accent" aria-hidden="true" />
                    <span>Bônus de Rolagem (Árvore)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {skillTreeEffects.rollModifiers.map((rm, idx) => {
                      const modKey = `${rm.sourceNodeId}:${rm.scope}:${idx}`;
                      const isActive = activeRollModifierKeys.includes(modKey);
                      return (
                        <button
                          key={modKey}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() =>
                            setActiveRollModifierKeys((prev) =>
                              prev.includes(modKey)
                                ? prev.filter((k) => k !== modKey)
                                : [...prev, modKey],
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                            isActive
                              ? "border-accent bg-accent text-white"
                              : "border-secondary-border bg-dominant-deep text-secondary-offwhite hover:border-accent/60"
                          }`}
                          title={`Toque para ${isActive ? "desativar" : "aplicar"} nas rolagens de atributo`}
                        >
                          <span>{rm.label}</span>
                          <span className="font-bold">{rm.expression}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Habilidades Ativas & Reações da Árvore (acesso direto na aba Status) */}
            {skillTreeEffects && skillTreeEffects.activeAbilities.length > 0 && (
              <div
                data-testid="status-skill-tree-active-abilities"
                className="rounded-2xl border border-secondary-border bg-secondary-card p-4 shadow-sm space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-secondary-muted">
                    <Zap size={13} className="text-amber-400" aria-hidden="true" />
                    <span>Habilidades Ativas de Classe</span>
                  </h3>
                  <span className="text-[10px] font-semibold text-secondary-muted">
                    {skillTreeEffects.activeAbilities.length} desbloqueada(s)
                  </span>
                </div>

                <div className="space-y-2">
                  {skillTreeEffects.activeAbilities.map((ability) => {
                    const manaCost = ability.resourceConfig.manaCost ?? 0;
                    const usesPerRest = ability.resourceConfig.usesPerRest ?? 0;
                    const remainingUses =
                      usesPerRest > 0
                        ? ability.usesRemaining !== null && ability.usesRemaining !== undefined
                          ? ability.usesRemaining
                          : usesPerRest
                        : null;
                    const isOutOfUses = usesPerRest > 0 && remainingUses === 0;
                    const isOutOfMana = manaCost > 0 && character.manaPointsCurrent < manaCost;
                    const formulaText = [
                      ability.resourceConfig.attackExpression
                        ? `Atq ${ability.resourceConfig.attackExpression}`
                        : null,
                      ability.resourceConfig.damageExpression
                        ? `Dano ${ability.resourceConfig.damageExpression}`
                        : null,
                      !ability.resourceConfig.attackExpression &&
                      !ability.resourceConfig.damageExpression &&
                      ability.resourceConfig.rollExpression
                        ? ability.resourceConfig.rollExpression
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <div
                        key={ability.nodeId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-secondary-border bg-dominant-deep/70 p-2.5"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <div
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-secondary-card"
                            style={{ borderColor: ability.branchColor }}
                          >
                            <SkillTreeIcon
                              name={ability.icon}
                              size={15}
                              className="text-secondary-pure"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-secondary-pure truncate">
                                {ability.name}
                              </span>
                              <span className="rounded bg-accent/20 px-1.5 py-0.2 text-[9px] font-semibold text-accent-hover">
                                {ability.activationType === "reaction" ? "Reação" : "Ativa"}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-secondary-muted">
                              {manaCost > 0 && (
                                <span className={isOutOfMana ? "text-rose-400" : "text-sky-300"}>
                                  {manaCost} Mana
                                </span>
                              )}
                              {formulaText && (
                                <span className="text-amber-300">{formulaText}</span>
                              )}
                              {usesPerRest > 0 && remainingUses !== null && (
                                <span
                                  className={
                                    isOutOfUses
                                      ? "font-semibold text-rose-400"
                                      : "text-emerald-300"
                                  }
                                >
                                  {remainingUses}/{usesPerRest} usos
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`status-skill-activate-${ability.nodeId}`}
                          disabled={
                            isTurnLocked ||
                            activatingStatusNodeId === ability.nodeId ||
                            isOutOfUses ||
                            isOutOfMana
                          }
                          onClick={() => void handleActivateStatusAbility(ability.nodeId)}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Flame size={12} aria-hidden="true" />
                          <span>
                            {activatingStatusNodeId === ability.nodeId
                              ? "..."
                              : isOutOfUses
                                ? "Sem usos"
                                : isOutOfMana
                                  ? "Sem mana"
                                  : "Ativar"}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Armas com os 3 ataques e penalidade de ataque múltiplo (MAP) */}
            {isPf2eCampaign && (
              <Pf2eSheetWeapons
                rows={inventoryRows}
                level={character.level}
                attributes={character.attributes}
                onRollAttack={handlePf2eWeaponRoll}
              />
            )}
          </div>
        )}

        {/* TAB 2: PERÍCIAS */}
        {activeTab === "skills" && (
          <div className="space-y-4 animate-in fade-in duration-200 flex-1 flex flex-col">
            {showSkillsToast && (
              <div className="fixed top-16 left-4 right-4 z-50 mx-auto max-w-md animate-in fade-in slide-in-from-top-2 duration-300">
                <div className="flex items-start justify-between gap-3 rounded-2xl border border-purple-600/70 bg-gray-900/95 p-3.5 shadow-2xl backdrop-blur-md">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="text-base leading-none mt-0.5" aria-hidden="true">
                      💡
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                        Perícias & Treinamento
                      </h4>
                      <p className="mt-0.5 text-xs text-gray-300 leading-snug">
                        Slots de perícias treinadas disponíveis por Inteligência:{" "}
                        <span className="font-bold text-purple-400">
                          {stats.trainedSkillSlots + treeExtraTrainedSkills}
                        </span>
                        {treeExtraTrainedSkills > 0 && (
                          <span className="ml-1 text-[11px] text-emerald-300">
                            (+{treeExtraTrainedSkills} da Árvore)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissSkillsToast}
                    aria-label="Fechar e não mostrar novamente"
                    title="Fechar e não mostrar novamente"
                    className="shrink-0 rounded-lg p-1 text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
                  >
                    <span className="text-xs font-bold leading-none block px-1.5 py-0.5">✕</span>
                  </button>
                </div>
              </div>
            )}

            {/* Perícias com proficiência TEML (Pathfinder 2e) */}
            {isPf2eCampaign && (
              <Pf2eSheetSkills characterId={character.id} level={character.level} />
            )}

            {/* Gerenciador completo de Perícias */}
            <CharacterContent
              characterId={character.id}
              characterClassId={character.classId}
              characterRaceId={character.raceId}
              characterLevel={character.level}
              characterActiveHeritages={character.activeHeritages ?? []}
              onCharacterUpdate={(updated) =>
                setCharacter((prev) => (prev ? { ...prev, ...updated } : prev))
              }
              characterAttributeModifiers={stats.modifiers}
              campaignId={character.campaignId}
              characterManaCurrent={character.manaPointsCurrent}
              characterManaMax={character.manaPointsMax}
              characterHpCurrent={character.hitPointsCurrent}
              characterHpMax={character.hitPointsMax}
              combatState={combatState}
              onCombatStateChange={handleCombatStateChange}
              onActorStatusChange={handleActorStatusChange}
              onActionResult={handleActionResult}
              combatants={combatState?.combatants ?? []}
              defaultType="skills"
              allowedTypes={["skills"]}
              rulesEngine={campaignRulesEngine}
              isTurnLocked={isTurnLocked}
              onStartRolling={() => setIsRollingDice(true)}
              onEndRolling={() => setIsRollingDice(false)}
              onPersistActorStatus={async (actor, hp, mana) => {
                if (
                  actor.characterId !== character.id &&
                  actor.id !== character.id &&
                  actor.type !== "npc" &&
                  !actor.npcId
                )
                  return;
                const response = await fetch(
                  `/api/campaigns/${character.campaignId}/actors/${actor.id}`,
                  {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      hitPointsCurrent: hp,
                      ...(mana == null ? {} : { manaPointsCurrent: mana }),
                      reason: "combate",
                    }),
                  },
                );
                if (!response.ok)
                  setError("Estado atualizado em tempo real, mas a persistência falhou.");
              }}
            />
          </div>
        )}

        {/* TAB 3: INVENTÁRIO */}
        {activeTab === "inventory" && (
          <div
            className={`animate-in fade-in duration-200 flex-1 flex flex-col ${
              inventorySubTab === "skill-tree" ? "space-y-2.5 sm:space-y-4" : "space-y-4"
            }`}
          >
            {/* Sub-abas do Inventário: Mochila & Poderes | Árvore de Habilidades */}
            <div
              className="grid grid-cols-2 gap-1 rounded-xl border border-dominant-border bg-secondary-card p-1"
              role="tablist"
              aria-label="Sub-abas do inventário"
            >
              <button
                type="button"
                role="tab"
                data-testid="inventory-subtab-backpack"
                aria-selected={inventorySubTab === "backpack"}
                onClick={() => setInventorySubTab("backpack")}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-bold transition-colors sm:px-3 cursor-pointer ${
                  inventorySubTab === "backpack"
                    ? "bg-accent text-white shadow-xs"
                    : "text-secondary-muted hover:text-secondary-pure"
                }`}
              >
                <Backpack size={14} className="shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Mochila</span>
                <span className="hidden sm:inline">Mochila &amp; Poderes</span>
              </button>

              <button
                type="button"
                role="tab"
                data-testid="inventory-subtab-skill-tree"
                aria-selected={inventorySubTab === "skill-tree"}
                onClick={() => setInventorySubTab("skill-tree")}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-bold transition-colors sm:px-3 cursor-pointer ${
                  inventorySubTab === "skill-tree"
                    ? "bg-accent text-white shadow-xs"
                    : "text-secondary-muted hover:text-secondary-pure"
                }`}
              >
                <GitBranch size={14} className="shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Árvore</span>
                <span className="hidden sm:inline">Árvore de Habilidades</span>
                {availableSkillPoints > 0 && (
                  <span
                    data-testid="inventory-subtab-skill-points-badge"
                    className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-extrabold leading-none text-slate-950 animate-pulse tabular-nums"
                  >
                    {availableSkillPoints}
                  </span>
                )}
              </button>
            </div>

            {inventorySubTab === "skill-tree" ? (
              <CharacterSkillTreeTab
                characterId={character.id}
                characterLevel={character.level}
                campaignId={effectiveCampaignId}
                refreshNonce={skillTreeRefreshNonce}
                expandedHeight={isStatusCardCollapsed}
                onCharacterUpdate={(updated) =>
                  setCharacter((prev) => (prev ? { ...prev, ...updated } : prev))
                }
                onAvailablePointsChange={setAvailableSkillPoints}
                onAbilityActivated={presentActivatedSkillRoll}
                onTreeCommitted={invalidateCharacterContentQueries}
              />
            ) : (
              <>
                {/* Widget de Moedas (Issue #35) */}
                <CurrencyPouch
                  characterId={character.id}
                  coins={
                    character.coins || { bronze: 0, prata: 0, ouro: 0, platina: 0, diamante: 0 }
                  }
                  onChange={handleCoinsChange}
                  isLoading={isSavingCoins}
                />

                {/* Indicador de Peso Carregado */}
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-800/50 bg-gray-900/40 text-xs">
                  <span className="text-gray-500 font-semibold">⚖️ Peso:</span>
                  <span className="text-amber-400 font-bold">{totalWeight.toFixed(1)} kg</span>
                </div>

                {/* Conteúdo da Ficha (Itens, Magias, Habilidades, Condições) */}
                <CharacterContent
                  characterId={character.id}
                  characterClassId={character.classId}
                  characterRaceId={character.raceId}
                  characterLevel={character.level}
                  characterActiveHeritages={character.activeHeritages ?? []}
                  onCharacterUpdate={(updated) =>
                    setCharacter((prev) => (prev ? { ...prev, ...updated } : prev))
                  }
                  characterAttributeModifiers={stats.modifiers}
                  campaignId={character.campaignId}
                  characterManaCurrent={character.manaPointsCurrent}
                  characterManaMax={character.manaPointsMax}
                  characterHpCurrent={character.hitPointsCurrent}
                  characterHpMax={character.hitPointsMax}
                  combatState={combatState}
                  onCombatStateChange={handleCombatStateChange}
                  onActorStatusChange={handleActorStatusChange}
                  onActionResult={handleActionResult}
                  combatants={combatState?.combatants ?? []}
                  defaultType="items"
                  allowedTypes={["items", "spells", "conditions"]}
                  rulesEngine={campaignRulesEngine}
                  skillTreeImmunities={
                    skillTreeEffects?.conditionImmunities.map((c) => c.conditionName) ?? []
                  }
                  skillTreeMaxSpellCircle={skillTreeEffects?.maxSpellCircleUnlocked ?? 0}
                  isTurnLocked={isTurnLocked}
                  onStartRolling={() => setIsRollingDice(true)}
                  onEndRolling={() => setIsRollingDice(false)}
                  onPersistActorStatus={async (actor, hp, mana) => {
                    if (
                      actor.characterId !== character.id &&
                      actor.id !== character.id &&
                      actor.type !== "npc" &&
                      !actor.npcId
                    )
                      return;
                    const response = await fetch(
                      `/api/campaigns/${character.campaignId}/actors/${actor.id}`,
                      {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          hitPointsCurrent: hp,
                          ...(mana == null ? {} : { manaPointsCurrent: mana }),
                          reason: "combate",
                        }),
                      },
                    );
                    if (!response.ok)
                      setError("Estado atualizado em tempo real, mas a persistência falhou.");
                  }}
                />
              </>
            )}
          </div>
        )}

      </main>

      {/* Overlay de Configurações da Ficha (aberto pelo botão na extrema direita do cabeçalho) */}
      {showSettingsOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Configurações da ficha"
          data-testid="character-settings-overlay"
          onClick={() => setShowSettingsOverlay(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border-t border-secondary-border bg-secondary-card shadow-2xl sm:rounded-2xl sm:border"
          >
            <div className="flex items-center justify-between border-b border-secondary-border px-4 py-3">
              <div className="flex items-center gap-2">
                <LmSettingsIcon className="h-4 w-4 text-accent" aria-hidden={true} />
                <h3 className="text-xs font-bold uppercase tracking-wider text-secondary-pure">
                  Gerenciamento da Ficha
                </h3>
              </div>
              <button
                type="button"
                data-testid="character-settings-close-btn"
                onClick={() => setShowSettingsOverlay(false)}
                aria-label="Fechar configurações"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-secondary-border bg-dominant-deep text-secondary-muted hover:text-secondary-pure cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="flex flex-col gap-2 border-b border-secondary-border/80 pb-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsOverlay(false);
                    setShowDuelInviteModal(true);
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-800/80 bg-rose-950/40 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                >
                  <Swords size={14} aria-hidden="true" />
                  <span>Duelo P2P</span>
                </button>
                {userShadowPoints > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsOverlay(false);
                      setShowShadowModal(true);
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-purple-800/80 bg-purple-950/40 py-2.5 text-xs font-bold text-purple-300 hover:bg-purple-900/60 cursor-pointer"
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Gastar Sombra ({userShadowPoints})</span>
                  </button>
                )}
              </div>

              {/* Upload de Foto */}
              <details className="rounded-xl border border-secondary-border bg-dominant-deep/60 p-3">
                <summary className="cursor-pointer py-1.5 text-sm font-semibold text-secondary-pure">
                  Avatar
                </summary>
                <div className="mt-3 space-y-3">
                  <p className="mb-2 text-xs font-medium text-secondary-muted">
                    Imagem do Personagem
                  </p>
                  <ImageUpload
                    characterId={character.id}
                    currentImageUrl={character.imageUrl}
                    characterName={character.name}
                    onUploaded={(imageUrl) =>
                      setCharacter((prev) => (prev ? { ...prev, imageUrl } : prev))
                    }
                  />
                </div>
              </details>

              {/* Links Públicos de Compartilhamento */}
              <details className="rounded-xl border border-secondary-border bg-dominant-deep/60 p-3">
                <summary className="cursor-pointer py-1.5 text-sm font-semibold text-secondary-pure">
                  Compartilhar
                </summary>
                <div className="mt-3 space-y-3">
                  <ShareLink characterId={character.id} />
                </div>
              </details>

              {/* Associação de Etiquetas NFC */}
              <details className="rounded-xl border border-secondary-border bg-dominant-deep/60 p-3">
                <summary className="cursor-pointer py-1.5 text-sm font-semibold text-secondary-pure">
                  NFC
                </summary>
                <div className="mt-3 space-y-3">
                  <NfcManager characterId={character.id} />
                </div>
              </details>

              {/* Navegação e Exclusão do Personagem */}
              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsOverlay(false);
                    router.push("/player");
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-secondary-border bg-dominant-deep py-2.5 text-xs font-bold text-secondary-pure hover:border-accent cursor-pointer"
                  title="Voltar para a Frente do Jogador"
                  aria-label="Voltar para a Frente do Jogador"
                >
                  <LmLogoutIcon className="h-4 w-4 text-secondary-offwhite" />
                  <span>Voltar para a Frente do Jogador</span>
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-800/80 bg-red-950/40 py-2.5 text-xs font-bold text-red-300 hover:bg-red-900/60 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>{isDeleting ? "Excluindo Ficha..." : "Excluir Personagem"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Overlay Compacto de Turno do Jogador (apenas em combate ativo) */}
      {combatState && character && (
        <PlayerTurnOverlay combatState={combatState} characterId={character.id} />
      )}

      <BottomNav
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as TabType)}
        tabs={[
          {
            id: "status",
            label: "Status",
            icon: <StatusFilledIcon className="h-6 w-6" />,
          },
          {
            id: "skills",
            label: "Perícias",
            icon: <SkillsFilledIcon className="h-6 w-6" />,
          },
          {
            id: "inventory",
            label: "Inventário",
            icon: (
              <span className="relative inline-flex">
                <LmInventoryIcon className="h-6 w-6" />
                {availableSkillPoints > 0 && (
                  <span
                    data-testid="bottom-nav-skill-points-dot"
                    title={`${availableSkillPoints} ponto(s) na Árvore de Habilidades`}
                    className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-amber-500 px-0.5 text-[9px] font-extrabold leading-none text-slate-950 ring-1 ring-dominant-deep animate-pulse"
                  >
                    {availableSkillPoints}
                  </span>
                )}
              </span>
            ),
          },
        ]}
      />

      {/* Modais de Fase 5 — Pontos de Sombra e Duelo P2P */}
      {character && (
        <>
          <ShadowPointsModal
            characterId={character.id}
            campaignId={character.campaignId ?? ""}
            userShadowPoints={userShadowPoints}
            isOpen={showShadowModal}
            onClose={() => setShowShadowModal(false)}
            onSuccess={(addedBonus) => {
              alert(`Bônus +2 de Pontos de Sombra ativado no alvo: ${addedBonus.target}`);
            }}
          />

          <DuelInviteModal
            campaignId={character.campaignId ?? ""}
            challengerId={character.id}
            challengerName={character.name}
            roster={[{ id: character.id, name: character.name }]}
            isOpen={showDuelInviteModal}
            onClose={() => setShowDuelInviteModal(false)}
          />

          <DuelIncomingInviteModal
            invite={incomingDuelInvite}
            onRespond={() => setIncomingDuelInvite(null)}
          />

          <DuelArenaModal
            duelState={activeDuelState}
            myCharacterId={character.id}
            isOpen={Boolean(activeDuelState)}
            onClose={() => setActiveDuelState(null)}
          />
        </>
      )}

      {character && character.campaignId && (
        <MarketplaceOverlay campaignId={character.campaignId} characterId={character.id} />
      )}

      {/* Pop-up Requisitado pelo Mestre: Rolar Iniciativa (RF-039) */}
      {showInitiativeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
          <div className="flex w-full max-w-xs flex-col rounded-3xl border border-purple-600 bg-gray-950 p-6 text-center shadow-2xl space-y-4">
            <span className="text-4xl">⚔️</span>
            <h3 className="text-lg font-bold text-white">REQUISITADO PELO MESTRE</h3>
            <p className="text-xs text-purple-300">
              Role seu teste de Iniciativa para a rodada de combate!
            </p>

            <div className="space-y-2">
              <button
                onClick={() => {
                  const mod = Math.floor(((character?.attributes?.destreza ?? 10) - 10) / 2);
                  const die = Math.floor(Math.random() * 20) + 1;
                  showDice3D(d20s(die));
                  handleSendInitiative(die + mod);
                }}
                className="w-full rounded-2xl bg-purple-600 py-3 text-sm font-bold text-white shadow-lg hover:bg-purple-500"
              >
                🎲 Rolar Digitalmente (1d20 + Mod)
              </button>

              <div className="flex items-center gap-2 pt-2 border-t border-gray-800">
                <input
                  type="number"
                  placeholder="Ou digite o dado físico..."
                  value={manualInitiative}
                  onChange={(e) => setManualInitiative(e.target.value)}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900 px-3 py-2 text-center text-xs text-white"
                />
                <button
                  onClick={() => handleSendInitiative()}
                  disabled={!manualInitiative}
                  className="rounded-xl bg-purple-900 px-3 py-2 text-xs font-bold text-purple-200 disabled:opacity-40"
                >
                  Enviar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Reação Defensiva quando Atacado (RF-066) */}
      {defenseRequestPayload && character && (
        <DefenseReactionModal
          requestPayload={defenseRequestPayload}
          targetVigor={character.attributes.vigor}
          targetDestreza={character.attributes.destreza}
          targetLevel={character.level}
          rulesEngine={campaignRulesEngine}
          onRespond={handleRespondDefense}
          onClose={() => setDefenseRequestPayload(null)}
        />
      )}

      {/* Overlay de Morte / Caveira a 0 HP (RF-042, RF-043, RF-044) */}
      {character && character.hitPointsCurrent <= 0 && (
        <DeathSaveModal
          characterName={character.name}
          level={character.level}
          vigor={character.attributes.vigor}
          inteligencia={character.attributes.inteligencia}
          rulesEngine={campaignRulesEngine}
          onRollDeathSave={(_success, _die, _dc, details) => {
            rollDice({
              campaignId: character.campaignId ?? "",
              actorId: character.id,
              actorName: character.name,
              rollType: "salvaguarda_morte",
              formula: "1d20 seco",
              result: _die,
              diceDetail: details,
              senderRole: "player",
              rolledDice: d20s(_die),
            });
          }}
          onPhoenixRebirth={handlePhoenixRebirth}
          onPermanentDeath={handlePermanentDeath}
        />
      )}

      {/* Toast Container para notificações de descanso e ações */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {/* Handout / Asset Compartilhado pelo Mestre (Issue #61) */}
      <PlayerAssetOverlay />
    </div>
  );
}
