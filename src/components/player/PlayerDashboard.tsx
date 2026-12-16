"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Character, PlayerCampaign, PlayerCampaignDetails } from "@/types";
import type { MissingHabitant, EquipmentStatus } from "@/lib/systems/missing/types";
import type { FalloutCharacter } from "@/lib/systems/fallout/types";
import { getCharacterCreationHref, getCharacterNoun } from "@/lib/systems/rules-engine";
import { CharacterCard } from "@/components/characters/CharacterCard";
import { MissingHabitantCard } from "@/components/systems/missing/MissingHabitantCard";
import { MissingHabitantSheet } from "@/components/systems/missing/MissingHabitantSheet";
import { PipBoySheet } from "@/components/systems/fallout";
import { PlayerHeader, PLAYER_HEADER_OFFSET_CLASS, type PlayerNavTab } from "./PlayerHeader";
import { Spinner, Button } from "@/components/ui";
import { BottomNav } from "@/components/ui/BottomNav";
import { ToastContainer } from "@/components/ui/Toast";
import { LmDiceIcon } from "@/components/icons";
import {
  LmNavCampanhasIcon,
  LmNavConfiguracoesIcon,
  LmNavMeusPersonagensIcon,
  LmNavRiquezasIcon,
} from "@/components/assets";
import {
  CalendarDays,
  LayoutGrid,
  List,
  Plus,
  Radiation,
  Palette,
  SlidersHorizontal,
  Settings2,
  X,
} from "lucide-react";
import { PlayerCommunityHub } from "@/components/sessions/PlayerCommunityHub";
import { SessionInviteFeed } from "@/components/sessions/SessionInviteFeed";
import { Dice3DSettingsPanel } from "@/components/dice/Dice3DSettingsPanel";
import { MotionSettingsPanel } from "@/components/motion/MotionSettingsPanel";
import { WealthManager, type WealthData } from "@/components/player/WealthManager";
import { generateUUID } from "@/lib/utils/uuid";
import { useSocket } from "@/context/SocketContext";
import { JukeboxAudioBridge } from "@/components/audio/JukeboxAudioBridge";
import { PlayerAssetOverlay } from "@/components/campaigns/PlayerAssetOverlay";
import { ThemeConfigPanel } from "@/components/theme/ThemeConfigPanel";
import { useTheme } from "@/context/ThemeContext";
import { defaultPluginRegistry } from "@/lib/plugins/registry";
import { PluginSlotRenderer } from "@/components/plugins/PluginSlotRenderer";
import type { PluginCharacterRecord } from "@libmork/sdk";

function capitalizeNoun(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function isDynamicPluginSystem(systemId: string): boolean {
  const legacySystems = new Set<string>([
    "pf2e",
    "d20_mod",
    "dual_d20_sum",
    "missing_zero",
    "fallout_2d20",
  ]);
  return !legacySystems.has(systemId);
}

function normalizePluginCharacter(value: unknown): PluginCharacterRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as PluginCharacterRecord;
  const persisted = record.summary as unknown as {
    resources?: Array<{ key: string; label: string; current: number; max?: number; color?: string }>;
    conditions?: string[];
  };
  return {
    ...record,
    summary: {
      ...record.summary,
      resources: (persisted.resources ?? []).map((resource) => ({
        id: resource.key,
        label: resource.label,
        current: resource.current,
        max: resource.max,
        color: resource.color,
      })),
      conditions: (persisted.conditions ?? []).map((name, index) => ({
        id: `condition-${index + 1}`,
        name,
      })),
    },
  };
}

/**
 * Mapeia o nível de reputação (reputationLevel / trustLevel) para exatamente 0 a 4 pontos (dots):
 * - Valores no intervalo de 0 a 4 (escala padrão de 4 dots): clamp direto Math.min(4, Math.max(0, Math.round(level))).
 * - Valores de 5 a 10 (ex.: trustLevel de 0 a 10 do backend): normalizado para escala 0..4 via (level / 10) * 4.
 * - Valores acima de 10 (ex.: escala percentual 0..100): normalizado via (level / 100) * 4.
 * - Valores não-numéricos ou negativos são normalizados para 0 dots.
 */
function getReputationDots(reputationLevel: number): number {
  if (typeof reputationLevel !== "number" || isNaN(reputationLevel) || reputationLevel <= 0) {
    return 0;
  }
  if (reputationLevel <= 4) {
    return Math.min(4, Math.max(0, Math.round(reputationLevel)));
  }
  if (reputationLevel <= 10) {
    return Math.min(4, Math.max(0, Math.round((reputationLevel / 10) * 4)));
  }
  return Math.min(4, Math.max(0, Math.round((reputationLevel / 100) * 4)));
}

export function PlayerDashboard() {
  const {
    joinCampaign,
    leaveCampaign,
    sendSessionApply,
    subscribeSessionPublished,
    setCampaignDice3DSettings,
  } = useSocket();
  const [activeTab, setActiveTab] = useState<
    "characters" | "campaigns" | "community" | "wealth" | "settings"
  >("characters");
  const [campaignsView, setCampaignsView] = useState<"campanhas" | "sessoes">("sessoes");
  const [hasNewInvites, setHasNewInvites] = useState(false);
  const [communityFullscreen, setCommunityFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<"gallery" | "list">("gallery");
  const [displayName, setDisplayName] = useState("Jogador");
  const [userId, setUserId] = useState<string>("player-id");
  const [userName, setUserName] = useState<string>("Jogador");

  // Estado de Personagens
  const [characters, setCharacters] = useState<Character[]>([]);
  const [pluginCharacters, setPluginCharacters] = useState<PluginCharacterRecord[]>([]);
  const [missingHabitants, setMissingHabitants] = useState<MissingHabitant[]>([]);
  const [selectedHabitant, setSelectedHabitant] = useState<MissingHabitant | null>(null);
  const [falloutCharacters, setFalloutCharacters] = useState<FalloutCharacter[]>([]);
  const [selectedFalloutCharacter, setSelectedFalloutCharacter] = useState<FalloutCharacter | null>(
    null,
  );
  const [settingsSubTab, setSettingsSubTab] = useState<"themes_colors" | "fonts" | "ui_details" | "general">(
    "themes_colors",
  );
  const [isLoadingCharacters, setIsLoadingCharacters] = useState(true);
  const [charactersError, setCharactersError] = useState<string | null>(null);

  // Estado de Campanhas
  const [campaigns, setCampaigns] = useState<PlayerCampaign[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<PlayerCampaign | null>(null);
  const [isLoadingCampaigns, setIsLoadingCampaigns] = useState(true);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [campaignDetailsTab, setCampaignDetailsTab] = useState<"resumo" | "mundo">("resumo");
  const [campaignDetails, setCampaignDetails] = useState<PlayerCampaignDetails | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  // Estado de Tesouraria / Wealth
  const [wealthData, setWealthData] = useState<WealthData | null>(null);
  const [isLoadingWealth, setIsLoadingWealth] = useState(true);
  const [wealthError, setWealthError] = useState<string | null>(null);

  // Estado de Importação de Personagem / Habitante
  const [importingCampaignId, setImportingCampaignId] = useState<string | null>(null);
  const [importableCharacters, setImportableCharacters] = useState<Character[]>([]);
  const [importableHabitants, setImportableHabitants] = useState<MissingHabitant[]>([]);
  const [importableFalloutCharacters, setImportableFalloutCharacters] = useState<
    FalloutCharacter[]
  >([]);
  const [importablePluginCharacters, setImportablePluginCharacters] = useState<PluginCharacterRecord[]>([]);
  const [isLoadingImport, setIsLoadingImport] = useState(false);
  const [importSearch, setImportSearch] = useState("");

  // Toasts
  const [toasts, setToasts] = useState<
    Array<{ id: string; message: string; type?: "error" | "success" | "info" | "warning" }>
  >([]);
  const addToast = (message: string, type: "error" | "success" | "info" | "warning" = "info") => {
    setToasts((prev) => [...prev, { id: generateUUID(), message, type }]);
  };

  // Deep-link: /player?tab=<aba>&campaign=<id>
  const searchParams = useSearchParams();
  const deepLinkAppliedRef = useRef(false);

  useEffect(() => {
    const tabParam = searchParams?.get("tab");
    const viewParam = searchParams?.get("view");
    if (viewParam === "sessoes") setCampaignsView("sessoes");
    if (
      tabParam === "characters" ||
      tabParam === "campaigns" ||
      tabParam === "community" ||
      tabParam === "wealth" ||
      tabParam === "settings"
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab(tabParam);
    }
    // Aplicado apenas uma vez na montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    const campaignParam = searchParams?.get("campaign");
    if (!campaignParam || campaigns.length === 0) return;
    const found = campaigns.find((c) => c.id === campaignParam);
    if (!found) return;
    deepLinkAppliedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveTab("campaigns");
    setSelectedCampaign(found);
  }, [campaigns, searchParams]);

  useEffect(() => {
    const offPublished = subscribeSessionPublished(() => {
      setHasNewInvites(true);
    });
    return () => {
      offPublished();
    };
  }, [subscribeSessionPublished]);

  const handleSessionApplied = (campaignId: string, sessionId: string) => {
    sendSessionApply({ campaignId, sessionId });
    addToast("Candidatura enviada!", "success");
  };

  const loadCharacters = async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch("/api/characters", {
        credentials: "include",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
          await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(
            () => {},
          );
          window.location.href = "/login";
          return;
        }

        setCharactersError(data.error || "Erro ao carregar personagens");
        setIsLoadingCharacters(false);
        return;
      }

      const data = await response.json();
      setCharacters(data.data || []);
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (err instanceof Error && err.name === "AbortError") {
        setCharactersError("Tempo esgotado. Verifique sua conexão.");
      } else {
        setCharactersError("Erro de conexão. Tente novamente.");
      }
    } finally {
      setIsLoadingCharacters(false);
    }
  };

  const loadCampaigns = async () => {
    try {
      const response = await fetch("/api/player/campaigns", {
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setCampaignsError(data.error || "Erro ao carregar campanhas");
        return;
      }

      const data = await response.json();
      const updatedCampaigns: PlayerCampaign[] = data.data || [];
      setCampaigns(updatedCampaigns);
      updatedCampaigns.forEach((camp) => {
        setCampaignDice3DSettings?.(camp.id, {
          dice3dPlayersEnabled: camp.dice3dPlayersEnabled ?? true,
          dice3dMasterEnabled: camp.dice3dMasterEnabled ?? true,
        });
      });
      setSelectedCampaign((prevSelected) => {
        if (!prevSelected) return null;
        return updatedCampaigns.find((c) => c.id === prevSelected.id) || null;
      });
    } catch {
      setCampaignsError("Erro de conexão ao carregar campanhas.");
    } finally {
      setIsLoadingCampaigns(false);
    }
  };

  const loadMissingHabitants = async () => {
    try {
      const response = await fetch("/api/systems/missing/habitants", {
        credentials: "include",
      });
      if (!response.ok) {
        setMissingHabitants([]);
        return;
      }
      const data = await response.json().catch(() => ({}));
      setMissingHabitants(data.data || []);
    } catch {
      setMissingHabitants([]);
    }
  };

  const loadFalloutCharacters = async () => {
    try {
      const response = await fetch("/api/systems/fallout/characters", {
        credentials: "include",
      });
      if (!response.ok) {
        setFalloutCharacters([]);
        return;
      }
      const data = await response.json().catch(() => ({}));
      setFalloutCharacters(data.data || []);
    } catch {
      setFalloutCharacters([]);
    }
  };

  const loadPluginCharacters = async () => {
    const plugins = defaultPluginRegistry.listPlugins();
    const results = await Promise.all(
      plugins.map(async (plugin) => {
        try {
          const response = await fetch(
            `/api/plugins/${encodeURIComponent(plugin.manifest.id)}/characters`,
            { credentials: "include" },
          );
          if (!response.ok) return [];
          const result = await response.json().catch(() => null);
          const records: unknown = result?.data;
          return Array.isArray(records)
            ? (records as unknown[])
                .map((record) => normalizePluginCharacter(record))
                .filter((record): record is PluginCharacterRecord => record !== null)
            : [];
        } catch {
          return [];
        }
      }),
    );
    setPluginCharacters(results.flat());
  };

  const loadWealth = async () => {
    try {
      const response = await fetch("/api/player/wealth", {
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setWealthError(data.error || "Erro ao carregar tesouraria");
        return;
      }

      const data = await response.json();
      setWealthData(data.data || null);
    } catch {
      setWealthError("Erro de conexão ao carregar tesouraria.");
    } finally {
      setIsLoadingWealth(false);
    }
  };

  useEffect(() => {
    void loadCharacters();
    void loadMissingHabitants();
    void loadFalloutCharacters();
    void loadPluginCharacters();
    void loadCampaigns();
    void loadWealth();
    void loadPlayerName();
  }, []);

  useEffect(
    () =>
      defaultPluginRegistry.subscribeRegistry(() => {
        void loadPluginCharacters();
      }),
    [],
  );

  useEffect(() => {
    if (!selectedCampaign) {
      setCampaignDetailsTab("resumo");
      setCampaignDetails(null);
      return;
    }
    setCampaignDetailsTab("resumo");
    setCampaignDetails(null);

    let isMounted = true;
    setIsLoadingDetails(true);
    fetch(`/api/player/campaigns/${selectedCampaign.id}/details`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data && data.success) {
          setCampaignDetails(data.data);
          setCampaignDice3DSettings?.(selectedCampaign.id, {
            dice3dPlayersEnabled: data.data.dice3dPlayersEnabled ?? true,
            dice3dMasterEnabled: data.data.dice3dMasterEnabled ?? true,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setIsLoadingDetails(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedCampaign?.id]);

  useEffect(() => {
    if (!selectedCampaign) return;

    // Join campaign room (Issue #60 — sincronização de áudio)
    joinCampaign({
      campaignId: selectedCampaign.id,
      user: { id: userId, name: userName },
      role: "player",
    });

    return () => {
      leaveCampaign(selectedCampaign.id);
    };
  }, [selectedCampaign?.id, joinCampaign, leaveCampaign, userId, userName]);

  const loadPlayerName = async () => {
    try {
      const response = await fetch("/api/auth/me", {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        if (data.data?.displayName) {
          setDisplayName(data.data.displayName);
          setUserName(data.data.displayName);
        }
        if (data.data?.id) {
          setUserId(data.data.id);
        }
      }
    } catch {
      // Fallback silencioso para "Jogador"
    }
  };

  const refreshWealth = async () => {
    try {
      const response = await fetch("/api/player/wealth", {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        setWealthData(data.data || null);
      }
    } catch {
      // ignore
    }
  };

  function handleOpenImportModal(
    campaignId: string,
    campaignCharacters: PlayerCampaign["characters"],
  ) {
    const targetCampaign =
      (selectedCampaign?.id === campaignId ? selectedCampaign : null) ||
      campaigns.find((c) => c.id === campaignId);

    const isMissing = targetCampaign?.rulesEngine === "missing_zero";
    const isFallout = targetCampaign?.rulesEngine === "fallout_2d20";

    if (isMissing) {
      const available = missingHabitants.filter((h) => h.campaignId !== campaignId);

      if (available.length === 0) {
        addToast("Você não tem habitantes para importar", "info");
        return;
      }

      setImportableHabitants(available);
      setImportableCharacters([]);
      setImportableFalloutCharacters([]);
      setImportingCampaignId(campaignId);
      setImportSearch("");
      return;
    }

    if (isFallout) {
      const available = falloutCharacters.filter((fc) => fc.campaignId !== campaignId);

      if (available.length === 0) {
        addToast("Você não tem sobreviventes para importar", "info");
        return;
      }

      setImportableFalloutCharacters(available);
      setImportableCharacters([]);
      setImportableHabitants([]);
      setImportingCampaignId(campaignId);
      setImportSearch("");
      return;
    }

    const systemId = targetCampaign?.rulesEngine ?? "";
    const plugin = isDynamicPluginSystem(systemId) ? defaultPluginRegistry.getPlugin(systemId) : undefined;
    if (isDynamicPluginSystem(systemId)) {
      if (!plugin) {
        addToast("Instale ou habilite o plugin da campanha para importar fichas deste sistema.", "warning");
        return;
      }
      const linkedIds = new Set((targetCampaign?.pluginCharacters ?? []).map((c) => c.id));
      const available = pluginCharacters.filter(
        (character) => character.systemId === plugin.manifest.id && !linkedIds.has(character.id),
      );
      if (available.length === 0) {
        addToast("Você não tem fichas deste sistema para importar", "info");
        return;
      }
      setImportablePluginCharacters(available);
      setImportableCharacters([]);
      setImportableHabitants([]);
      setImportableFalloutCharacters([]);
      setImportingCampaignId(campaignId);
      setImportSearch("");
      return;
    }

    const linkedIds = new Set(campaignCharacters.map((c) => c.id));
    const available = characters.filter((c) => !linkedIds.has(c.id));

    if (available.length === 0) {
      addToast("Você não tem personagens para importar", "info");
      return;
    }

    setImportableCharacters(available);
    setImportableHabitants([]);
    setImportableFalloutCharacters([]);
    setImportingCampaignId(campaignId);
    setImportSearch("");
  }

  async function handleImportCharacter(characterId: string) {
    if (!importingCampaignId) return;

    setIsLoadingImport(true);
    try {
      const targetCampaign =
        (selectedCampaign?.id === importingCampaignId ? selectedCampaign : null) ||
        campaigns.find((c) => c.id === importingCampaignId);
      const noun = getCharacterNoun(targetCampaign?.rulesEngine ?? "");
      const nounCapitalized = noun.singular.charAt(0).toUpperCase() + noun.singular.slice(1);

      const response = await fetch(`/api/campaigns/${importingCampaignId}/import-character`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterId,
          systemId: targetCampaign && defaultPluginRegistry.hasPlugin(targetCampaign.rulesEngine)
            ? targetCampaign.rulesEngine
            : undefined,
        }),
      });

      if (response.status === 201) {
        addToast(`${nounCapitalized} vinculado com sucesso!`, "success");

        // Recarregar campanhas e as fichas de cada sistema
        await Promise.all([loadCampaigns(), loadMissingHabitants(), loadFalloutCharacters(), loadPluginCharacters()]);

        setImportingCampaignId(null);
        setImportableCharacters([]);
        setImportableHabitants([]);
        setImportableFalloutCharacters([]);
        setImportablePluginCharacters([]);
        return;
      }

      if (response.status === 409) {
        addToast(`Este ${noun.singular} já está nesta campanha`, "warning");
        return;
      }

      const data = await response.json().catch(() => ({}));
      addToast(data.error || `Erro ao importar ${noun.singular}`, "error");
    } catch {
      addToast("Erro de conexão. Tente novamente.", "error");
    } finally {
      setIsLoadingImport(false);
    }
  }

  const handleEraseHabitantLine = async (lineId: string, reason?: string) => {
    if (!selectedHabitant) return;
    try {
      const res = await fetch(`/api/systems/missing/habitants/${selectedHabitant.id}/erase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ lineId, reason }),
      });
      if (res.ok) {
        const json = await res.json();
        const updated: MissingHabitant = json.data;
        setSelectedHabitant(updated);
        setMissingHabitants((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
        setSelectedCampaign((prev) => {
          if (!prev || !prev.habitants) return prev;
          return {
            ...prev,
            habitants: prev.habitants.map((h) => (h.id === updated.id ? updated : h)),
          };
        });
      } else {
        const errData = await res.json().catch(() => ({}));
        addToast(errData.error || "Erro ao rasurar linha", "error");
      }
    } catch {
      addToast("Erro de conexão ao rasurar linha", "error");
    }
  };

  const handleAddHabitantLine = async (text: string) => {
    if (!selectedHabitant) return;
    try {
      const res = await fetch(`/api/systems/missing/habitants/${selectedHabitant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ addLine: text }),
      });
      if (res.ok) {
        const json = await res.json();
        const updated: MissingHabitant = json.data;
        setSelectedHabitant(updated);
        setMissingHabitants((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
        setSelectedCampaign((prev) => {
          if (!prev || !prev.habitants) return prev;
          return {
            ...prev,
            habitants: prev.habitants.map((h) => (h.id === updated.id ? updated : h)),
          };
        });
      } else {
        const errData = await res.json().catch(() => ({}));
        addToast(errData.error || "Erro ao adicionar linha", "error");
      }
    } catch {
      addToast("Erro de conexão ao adicionar linha", "error");
    }
  };

  const handleUpdateHabitantEquipment = async (
    slot: 1 | 2 | 3,
    equipment: { name: string; notes?: string; status: EquipmentStatus },
  ) => {
    if (!selectedHabitant) return;
    try {
      const res = await fetch(`/api/systems/missing/habitants/${selectedHabitant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          equipment: {
            slot,
            ...equipment,
          },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const updated: MissingHabitant = json.data;
        setSelectedHabitant(updated);
        setMissingHabitants((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
        setSelectedCampaign((prev) => {
          if (!prev || !prev.habitants) return prev;
          return {
            ...prev,
            habitants: prev.habitants.map((h) => (h.id === updated.id ? updated : h)),
          };
        });
      } else {
        const errData = await res.json().catch(() => ({}));
        addToast(errData.error || "Erro ao atualizar equipamento", "error");
      }
    } catch {
      addToast("Erro de conexão ao atualizar equipamento", "error");
    }
  };

  const handleUpdateFalloutCharacter = async (patch: Partial<FalloutCharacter>) => {
    if (!selectedFalloutCharacter) return;
    try {
      const res = await fetch(`/api/systems/fallout/characters/${selectedFalloutCharacter.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const json = await res.json();
        const updated: FalloutCharacter = json.data;
        setSelectedFalloutCharacter(updated);
        setFalloutCharacters((prev) => prev.map((fc) => (fc.id === updated.id ? updated : fc)));
      } else {
        const errData = await res.json().catch(() => ({}));
        addToast(errData.error || "Erro ao atualizar personagem", "error");
      }
    } catch {
      addToast("Erro de conexão ao atualizar personagem", "error");
    }
  };

  const filteredImportableCharacters = importableCharacters.filter((c) =>
    c.name.toLowerCase().includes(importSearch.toLowerCase()),
  );

  const filteredImportableHabitants = importableHabitants.filter((h) =>
    h.name.toLowerCase().includes(importSearch.toLowerCase()),
  );

  const filteredImportableFalloutCharacters = importableFalloutCharacters.filter((fc) =>
    fc.name.toLowerCase().includes(importSearch.toLowerCase()),
  );
  const filteredImportablePluginCharacters = importablePluginCharacters.filter((character) =>
    character.summary.name.toLowerCase().includes(importSearch.toLowerCase()),
  );

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedCampaign(null);
        setImportingCampaignId(null);
        setImportableCharacters([]);
        setImportableHabitants([]);
        setImportableFalloutCharacters([]);
        setImportablePluginCharacters([]);
        setSelectedHabitant(null);
        setSelectedFalloutCharacter(null);
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  const isCommunityFullscreen = activeTab === "community" && communityFullscreen;

  return (
    <div
      className={
        activeTab === "community"
          ? isCommunityFullscreen
            ? ""
            : PLAYER_HEADER_OFFSET_CLASS
          : `${activeTab === "settings" ? "pt-[calc(8.25rem+env(safe-area-inset-top,0px))]" : PLAYER_HEADER_OFFSET_CLASS} pb-[calc(6rem+env(safe-area-inset-bottom,0px))]`
      }
    >
      {!isCommunityFullscreen && (
        <PlayerHeader
          title={displayName}
          subtitle="Gerencie seus heróis e campanhas"
          onSelectPlayerTab={(tab: PlayerNavTab) => {
            setActiveTab(tab);
            if (tab === "community") {
              setCommunityFullscreen(false);
            }
          }}
          subBar={
            activeTab === "settings" ? (
              <div className="border-t border-secondary-border bg-secondary-card/95 backdrop-blur-md px-4 py-2">
                <div className="mx-auto max-w-md">
                  <nav
                    className="grid grid-cols-3 gap-2"
                    role="tablist"
                    aria-label="Configurações do Tema e Interface"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={settingsSubTab === "themes_colors"}
                      onClick={() => setSettingsSubTab("themes_colors")}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer touch-manipulation ${
                        settingsSubTab === "themes_colors"
                          ? "bg-accent text-white shadow-sm ring-1 ring-accent"
                          : "text-secondary-muted hover:text-secondary-pure hover:bg-dominant-container/50"
                      }`}
                    >
                      <Palette size={14} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">Temas & Tipografia</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={settingsSubTab === "ui_details"}
                      onClick={() => setSettingsSubTab("ui_details")}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer touch-manipulation ${
                        settingsSubTab === "ui_details"
                          ? "bg-accent text-white shadow-sm ring-1 ring-accent"
                          : "text-secondary-muted hover:text-secondary-pure hover:bg-dominant-container/50"
                      }`}
                    >
                      <SlidersHorizontal size={14} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">Detalhes</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={settingsSubTab === "general"}
                      onClick={() => setSettingsSubTab("general")}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer touch-manipulation ${
                        settingsSubTab === "general"
                          ? "bg-accent text-white shadow-sm ring-1 ring-accent"
                          : "text-secondary-muted hover:text-secondary-pure hover:bg-dominant-container/50"
                      }`}
                    >
                      <Settings2 size={14} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">Geral</span>
                    </button>
                  </nav>
                </div>
              </div>
            ) : undefined
          }
        />
      )}

      {activeTab === "characters" && (
        <Link
          href="/player/characters/new"
          aria-label="Novo Personagem"
          className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] right-4 z-30 flex min-h-[44px] items-center gap-2 rounded-full border border-accent/60 bg-accent px-4 py-2.5 text-sm font-bold text-white shadow-lg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-dominant-deep touch-manipulation sm:right-6 sm:px-5 sm:py-3"
        >
          <Plus size={16} aria-hidden="true" />
          <span>Novo Personagem</span>
        </Link>
      )}

      <div className="mx-auto w-full max-w-7xl px-4 space-y-6">
        {/* Conteúdo da Aba 1: Meus Personagens */}
        {activeTab === "characters" && (
          <div className="motion-page">
            {isLoadingCharacters ? (
              <div className="flex min-h-[300px] items-center justify-center py-12">
                <Spinner size="lg" />
              </div>
            ) : charactersError ? (
              <div className="rounded-lg border border-accent-vibrant/40 bg-accent-dark/30 p-4 text-secondary-pure">
                {charactersError}
              </div>
            ) : characters.length === 0 &&
              missingHabitants.length === 0 &&
              falloutCharacters.length === 0 ? (
              <div className="rounded-xl border border-secondary-border bg-secondary-card/60 py-16 text-center">
                <p className="mb-4 text-secondary-muted">Você ainda não tem personagens.</p>
                <Link href="/player/characters/new">
                  <Button variant="primary" className="min-h-[44px] px-6 py-3 font-semibold">
                    + Criar Personagem
                  </Button>
                </Link>
              </div>
            ) : (
              <div>
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h2 className="text-xl sm:text-2xl font-bold text-secondary-pure">
                    Meus Personagens
                  </h2>
                  <div
                    className="flex shrink-0 rounded-lg border border-secondary-border bg-secondary-card p-1"
                    role="group"
                    aria-label="Modo de visualização"
                  >
                    <button
                      type="button"
                      aria-label="Visualizar como galeria"
                      aria-pressed={viewMode === "gallery"}
                      onClick={() => setViewMode("gallery")}
                      className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md p-2 transition-colors cursor-pointer touch-manipulation ${
                        viewMode === "gallery"
                          ? "bg-accent text-white"
                          : "text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure"
                      }`}
                    >
                      <LayoutGrid className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Visualizar como lista"
                      aria-pressed={viewMode === "list"}
                      onClick={() => setViewMode("list")}
                      className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md p-2 transition-colors cursor-pointer touch-manipulation ${
                        viewMode === "list"
                          ? "bg-accent text-white"
                          : "text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure"
                      }`}
                    >
                      <List className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div
                  key={viewMode}
                  className={
                    viewMode === "gallery"
                      ? "motion-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                      : "motion-stagger grid grid-cols-1 gap-2.5 lg:grid-cols-2"
                  }
                >
                  {characters.map((character) =>
                    viewMode === "gallery" ? (
                      <CharacterCard key={character.id} character={character} />
                    ) : (
                      <Link
                        key={character.id}
                        href={`/player/characters/${character.id}`}
                        aria-label={`Ver ficha de ${character.name}`}
                        className="flex items-center gap-3 rounded-xl border border-secondary-border bg-secondary-card p-3 transition-colors hover:border-accent"
                      >
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full ring-2 ring-accent">
                          {character.imageUrl ? (
                            <img
                              src={character.imageUrl}
                              alt={character.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-accent-glow text-accent-vibrant [data-theme-mode=light]:bg-accent/20 [data-theme-mode=light]:text-accent-dark font-bold">
                              {character.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <span className="min-w-0 flex-1 truncate font-semibold text-secondary-pure">
                          {character.name}
                        </span>
                        <span className="max-w-[48%] shrink-0 truncate rounded border border-accent/40 bg-accent/15 px-2 py-1 text-xs font-semibold text-accent-dark [data-theme-mode=dark]:border-accent-vibrant/50 [data-theme-mode=dark]:bg-accent-dark/90 [data-theme-mode=dark]:text-white">
                          Nv. {character.level}
                          {character.className ? ` · ${character.className}` : ""}
                        </span>
                      </Link>
                    ),
                  )}
                  {pluginCharacters.map((character) => (
                    <PluginSlotRenderer
                      key={`${character.systemId}:${character.id}`}
                      systemId={character.systemId}
                      slot="character.card"
                      componentProps={{
                        character,
                        compact: viewMode === "list",
                        onOpen: (characterId: string) =>
                          (window.location.href = `/player/characters/${characterId}/sheet`),
                      }}
                      fallback={
                        <Link
                          href={`/player/characters/${character.id}/sheet`}
                          className="rounded-xl border border-secondary-border bg-secondary-card p-4"
                        >
                          <span className="font-semibold text-secondary-pure">
                            {character.summary.name}
                          </span>
                          <span className="mt-1 block text-xs text-secondary-muted">
                            {defaultPluginRegistry.getPlugin(character.systemId)?.manifest.name ??
                              "Sistema indisponível"}
                          </span>
                          {character.summary.subtitle && (
                            <span className="mt-1 block text-xs text-secondary-muted">
                              {character.summary.subtitle}
                            </span>
                          )}
                        </Link>
                      }
                    />
                  ))}
                  {missingHabitants.map((habitant) => (
                    <MissingHabitantCard
                      key={habitant.id}
                      habitant={habitant}
                      compact={viewMode === "list"}
                      onOpen={(h) => setSelectedHabitant(h)}
                    />
                  ))}
                  {falloutCharacters.map((fc) =>
                    viewMode === "gallery" ? (
                      <button
                        key={fc.id}
                        type="button"
                        onClick={() => setSelectedFalloutCharacter(fc)}
                        aria-label={`Abrir Pip-Boy de ${fc.name}`}
                        className="group relative overflow-hidden rounded-xl border border-emerald-800/60 bg-[#0b120e] p-4 text-left transition-all hover:border-emerald-500 hover:shadow-[0_0_20px_rgba(16,185,129,0.15)]"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span
                            style={{ fontFamily: "var(--font-overseer), 'Overseer', sans-serif" }}
                            className="rounded-full border border-[#ffc200]/80 bg-[#0c3260] px-2.5 py-0.5 text-xs font-bold tracking-wider text-[#ffc200]"
                          >
                            FALLOUT 2d20
                          </span>
                          <Radiation size={16} className="text-[#ffc200]" />
                        </div>
                        <h3 className="truncate font-mono text-sm font-bold text-emerald-300 group-hover:text-emerald-200">
                          {fc.name}
                        </h3>
                        <p className="mt-1 truncate text-xs text-emerald-600">
                          Nv. {fc.level} · {fc.origin}
                        </p>
                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-emerald-950">
                          <div
                            className="h-full bg-emerald-500"
                            style={{
                              width: `${Math.min(100, Math.round((fc.hpCurrent / Math.max(1, fc.hpMax)) * 100))}%`,
                            }}
                          />
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-emerald-600">
                          HP {fc.hpCurrent}/{fc.hpMax}
                        </p>
                      </button>
                    ) : (
                      <button
                        key={fc.id}
                        type="button"
                        onClick={() => setSelectedFalloutCharacter(fc)}
                        aria-label={`Abrir Pip-Boy de ${fc.name}`}
                        className="flex items-center gap-3 rounded-xl border border-emerald-800/60 bg-[#0b120e] p-3 text-left transition-colors hover:border-emerald-500"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-950 ring-2 ring-emerald-700">
                          <Radiation size={18} className="text-[#ffc200]" aria-hidden="true" />
                        </div>
                        <span className="min-w-0 flex-1 truncate font-mono font-semibold text-emerald-300">
                          {fc.name}
                        </span>
                        <span className="max-w-[48%] shrink-0 truncate rounded border border-emerald-700/50 bg-emerald-950/70 px-2 py-1 font-mono text-xs font-semibold text-emerald-400">
                          Nv. {fc.level} · {fc.origin}
                        </span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Conteúdo da Aba 2: Campanhas */}
        {activeTab === "campaigns" && (
          <div className="motion-page">
            <div
              className="mb-4 flex items-center gap-2"
              role="tablist"
              aria-label="Campanhas e sessões"
            >
              <button
                type="button"
                role="tab"
                aria-selected={campaignsView === "sessoes"}
                data-testid="campaigns-view-sessions"
                onClick={() => {
                  setCampaignsView("sessoes");
                  setHasNewInvites(false);
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer touch-manipulation ${
                  campaignsView === "sessoes"
                    ? "bg-accent text-white shadow-sm ring-1 ring-accent"
                    : "text-secondary-muted hover:text-secondary-pure hover:bg-dominant-container/50"
                }`}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Sessões
                {hasNewInvites && campaignsView !== "sessoes" && (
                  <span className="h-2 w-2 rounded-full bg-accent-vibrant" />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={campaignsView === "campanhas"}
                data-testid="campaigns-view-campanhas"
                onClick={() => setCampaignsView("campanhas")}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer touch-manipulation ${
                  campaignsView === "campanhas"
                    ? "bg-accent text-white shadow-sm ring-1 ring-accent"
                    : "text-secondary-muted hover:text-secondary-pure hover:bg-dominant-container/50"
                }`}
              >
                <LmDiceIcon className="h-4 w-4" />
                Minhas Campanhas
              </button>
            </div>

            {campaignsView === "sessoes" ? (
              <SessionInviteFeed
                currentUserId={userId}
                onApplied={handleSessionApplied}
                initialSessionId={searchParams?.get("session") ?? undefined}
              />
            ) : (
              <>
                {isLoadingCampaigns ? (
                  <div className="flex min-h-[300px] items-center justify-center py-12">
                    <Spinner size="lg" />
                  </div>
                ) : campaignsError ? (
                  <div className="rounded-lg border border-accent-vibrant/40 bg-accent-dark/30 p-4 text-secondary-pure">
                    {campaignsError}
                  </div>
                ) : campaigns.length === 0 ? (
                  <div className="rounded-xl border border-secondary-border bg-secondary-card/60 py-16 text-center">
                    <p className="text-base text-secondary-muted">
                      Você ainda não foi convidado para nenhuma campanha.
                    </p>
                    <p className="mt-2 text-xs text-secondary-muted/80">
                      Peça ao seu Mestre para convidar o seu usuário pelo Escudo do Mestre.
                    </p>
                  </div>
                ) : (
                  <div className="motion-stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {campaigns.map((campaign) => (
                      <div
                        key={campaign.id}
                        className="motion-lift group relative overflow-hidden flex flex-col justify-between rounded-xl border border-secondary-border bg-secondary-card p-5 transition-all hover:border-accent hover:shadow-[0_0_20px_rgba(147,51,234,0.25)] cursor-pointer"
                        style={
                          campaign.coverImageUrl
                            ? {
                                backgroundImage: `url(${campaign.coverImageUrl})`,
                                backgroundSize: "cover",
                                backgroundPosition: "center",
                              }
                            : undefined
                        }
                        onClick={() => setSelectedCampaign(campaign)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedCampaign(campaign);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label={`Ver detalhes da campanha ${campaign.name}`}
                      >
                        {campaign.coverImageUrl && (
                          <div className="absolute inset-0 bg-gradient-to-t from-gray-950 via-gray-950/85 to-gray-950/65 group-hover:via-gray-950/75 transition-colors pointer-events-none" />
                        )}

                        <div className="relative z-10 flex flex-col justify-between h-full space-y-3">
                          <div>
                            {/* Topo do Card: Nome e Tags no canto superior direito (PvP + Mapa) */}
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-lg font-bold text-secondary-pure drop-shadow-md group-hover:text-purple-200 transition-colors truncate">
                                {campaign.name}
                              </h3>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {campaign.pvpEnabled && (
                                  <span className="rounded bg-accent-dark/90 border border-accent-vibrant/50 px-2 py-0.5 text-[10px] font-semibold text-secondary-pure drop-shadow">
                                    PvP
                                  </span>
                                )}
                                {campaign.worldMapUrl && (
                                  <span className="rounded-full bg-emerald-950/90 border border-emerald-700/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 drop-shadow">
                                    🗺️ Mapa
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Mestre */}
                            <p className="mt-1 text-xs text-gray-300 drop-shadow-sm">
                              Mestre:{" "}
                              <span className="font-medium text-white">
                                {campaign.master.displayName}
                              </span>
                            </p>

                            {/* Tags de Regras */}
                            <div className="mt-3 flex flex-wrap gap-2 text-xs text-secondary-muted">
                              <span className="inline-flex items-center gap-1 rounded bg-dominant-dark/90 border border-dominant-border px-2 py-1 text-white text-[11px] drop-shadow-sm">
                                {campaign.rulesEngine === "d20_mod" ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src="/DD-Logo.png"
                                    alt="D&D"
                                    className="h-4 w-auto object-contain inline-block"
                                  />
                                ) : campaign.rulesEngine === "pf2e" ? (
                                  "Pathfinder 2e"
                                ) : campaign.rulesEngine === "missing_zero" ? (
                                  <span className="text-red-300 font-semibold font-mono">
                                    MISSING — Edição ZERO
                                  </span>
                                ) : campaign.rulesEngine === "fallout_2d20" ? (
                                  <span
                                    style={{
                                      fontFamily: "var(--font-overseer), 'Overseer', sans-serif",
                                    }}
                                    className="inline-flex items-center rounded border border-[#ffc200]/75 bg-[#0c3260] px-2 py-0.5 text-xs font-bold tracking-wider text-[#ffc200]"
                                  >
                                    Fallout 2d20
                                  </span>
                                ) : (
                                  "2d20 somado"
                                )}
                              </span>
                            </div>
                          </div>

                          {/* Personagens da Campanha (Avatar Stack) */}
                          <div className="border-t border-secondary-border/60 pt-3">
                            {(() => {
                              const rosterItems =
                                campaign.roster && campaign.roster.length > 0
                                  ? campaign.roster
                                  : campaign.characters.map((c) => ({
                                      id: c.id,
                                      name: c.name,
                                      imageUrl: c.imageUrl,
                                      isMine: true,
                                    }));

                              if (rosterItems.length === 0) {
                                return (
                                  <div className="flex items-center gap-2 py-1 text-xs text-gray-500">
                                    <span className="inline-block h-2 w-2 rounded-full bg-gray-700" />
                                    <span>Nenhum personagem vinculado</span>
                                  </div>
                                );
                              }

                              // Ordenar: primeiro os do jogador (isMine === true), depois os outros
                              const sortedRoster = [...rosterItems].sort((a, b) => {
                                if (a.isMine === b.isMine) return 0;
                                return a.isMine ? -1 : 1;
                              });

                              const maxVisible = 5;
                              const visibleChars = sortedRoster.slice(0, maxVisible);
                              const overflowCount = sortedRoster.length - maxVisible;

                              return (
                                <div className="flex items-center">
                                  <div className="flex items-center -space-x-2">
                                    {visibleChars.map((char) => (
                                      <div
                                        key={char.id}
                                        title={`${char.name}${char.isMine ? " (Seu personagem)" : ""}`}
                                        className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-transform hover:scale-110 hover:z-30 ${
                                          char.isMine
                                            ? "ring-2 ring-purple-500 z-20 shadow-md"
                                            : "ring-2 ring-gray-900 z-10"
                                        }`}
                                      >
                                        {char.imageUrl ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={char.imageUrl}
                                            alt={char.name}
                                            className="h-full w-full rounded-full object-cover"
                                          />
                                        ) : (
                                          <div
                                            className={`flex h-full w-full items-center justify-center rounded-full uppercase ${
                                              char.isMine
                                                ? "bg-purple-950 text-purple-200 border border-purple-600/60"
                                                : "bg-gray-800 text-gray-300 border border-gray-700"
                                            }`}
                                          >
                                            {char.name.charAt(0) || "?"}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                    {overflowCount > 0 && (
                                      <div
                                        title={`+${overflowCount} outros personagens`}
                                        className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-800 text-[11px] font-bold text-gray-300 ring-2 ring-gray-900 z-0"
                                      >
                                        +{overflowCount}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Conteúdo da Aba: Comunidade / Chat / Calendário */}
        {activeTab === "community" && (
          <div
            className={`motion-page -mx-4 sm:mx-0 ${
              isCommunityFullscreen
                ? "h-[100dvh] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
                : "h-[calc(100dvh-5.25rem-env(safe-area-inset-top,0px))]"
            }`}
          >
            <PlayerCommunityHub
              currentUser={{ id: userId, displayName: userName }}
              isFullscreen={communityFullscreen}
              onToggleFullscreen={() => setCommunityFullscreen((v) => !v)}
            />
          </div>
        )}

        {/* Conteúdo da Aba 3: Tesouraria (Wealth) */}
        {activeTab === "wealth" && (
          <div className="motion-page">
            <WealthManager
              initialData={wealthData}
              isLoading={isLoadingWealth}
              error={wealthError}
              onRefresh={refreshWealth}
              onShowToast={addToast}
            />
          </div>
        )}

        {activeTab === "settings" && (
          <div className="motion-page mx-auto max-w-5xl space-y-6 pb-24">
            <ThemeConfigPanel
              activeSubTab={settingsSubTab}
              onSubTabChange={setSettingsSubTab}
              hideSubTabsBar={true}
            />
            {settingsSubTab === "ui_details" && (
              <>
                <MotionSettingsPanel />
                <Dice3DSettingsPanel />
              </>
            )}
          </div>
        )}

        <ToastContainer
          toasts={toasts}
          onRemove={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />

        {activeTab !== "community" && (
          <BottomNav
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as typeof activeTab)}
            tabs={[
              {
                id: "characters",
                label: "Meus Personagens",
                icon: <LmNavMeusPersonagensIcon className="h-6 w-6" />,
              },
              {
                id: "campaigns",
                label: "Campanhas",
                icon: <LmNavCampanhasIcon className="h-6 w-6" />,
              },
              {
                id: "wealth",
                label: "Tesouraria",
                icon: <LmNavRiquezasIcon className="h-6 w-6" />,
              },
              {
                id: "settings",
                label: "Configurações",
                icon: <LmNavConfiguracoesIcon className="h-6 w-6" />,
              },
            ]}
          />
        )}

        {/* Overlay de Detalhes da Campanha */}
        {selectedCampaign !== null &&
          importingCampaignId === null &&
          (() => {
            const isMissing = selectedCampaign.rulesEngine === "missing_zero";
            const isFallout = selectedCampaign.rulesEngine === "fallout_2d20";
            const campaignSurvivors = isFallout
              ? falloutCharacters.filter((fc) => fc.campaignId === selectedCampaign.id)
              : [];
            const campaignHabitants: MissingHabitant[] = isMissing
              ? selectedCampaign.habitants && selectedCampaign.habitants.length > 0
                ? selectedCampaign.habitants
                : missingHabitants.filter((h) => h.campaignId === selectedCampaign.id).length > 0
                  ? missingHabitants.filter((h) => h.campaignId === selectedCampaign.id)
                  : selectedCampaign.characters.map((c) => ({
                      id: c.id,
                      campaignId: selectedCampaign.id,
                      ownerId: "",
                      name: c.name,
                      status: (c.hitPointsCurrent > 0 ? "active" : "missing") as
                        "active" | "missing",
                      lines: [],
                      equipments: [
                        {
                          id: "1",
                          slot: 1 as const,
                          name: "",
                          notes: "",
                          status: "active" as const,
                        },
                        {
                          id: "2",
                          slot: 2 as const,
                          name: "",
                          notes: "",
                          status: "active" as const,
                        },
                        {
                          id: "3",
                          slot: 3 as const,
                          name: "",
                          notes: "",
                          status: "active" as const,
                        },
                      ],
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                    }))
              : [];

            const hasAliveCharacter = isMissing
              ? campaignHabitants.length > 0
                ? campaignHabitants.some((h) => h.status === "active")
                : selectedCampaign.characters.some((c) => c.hitPointsCurrent > 0)
              : isDynamicPluginSystem(selectedCampaign.rulesEngine)
                ? (selectedCampaign.pluginCharacters ?? []).length > 0
                : selectedCampaign.characters.some((char) => char.hitPointsCurrent > 0);

            return (
              <div
                className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-4"
                onClick={() => setSelectedCampaign(null)}
                role="presentation"
              >
                <div
                  className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-xl border border-secondary-border bg-secondary-card text-secondary-pure shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="campaign-details-title"
                >
                  {/* Botão Fechar flutuante */}
                  <button
                    type="button"
                    aria-label="Fechar"
                    onClick={() => setSelectedCampaign(null)}
                    className="absolute top-3 right-3 z-30 inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-secondary-border bg-dominant-container/85 p-2 text-secondary-muted backdrop-blur-md transition-colors hover:bg-dominant-container hover:text-secondary-pure cursor-pointer touch-manipulation"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>

                  {/* Banner Hero com a imagem da campanha */}
                  {selectedCampaign.coverImageUrl && (
                    <div className="relative h-40 sm:h-48 w-full overflow-hidden border-b border-secondary-border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selectedCampaign.coverImageUrl}
                        alt={selectedCampaign.name}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-secondary-card via-secondary-card/60 to-transparent" />
                    </div>
                  )}

                  <div className="space-y-5 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
                    {/* Jukebox de áudio sincronizada (Issue #60) */}
                    <JukeboxAudioBridge campaignId={selectedCampaign.id} />

                    {/* Topo do Modal: Badges e Informações da Campanha */}
                    <div className="pr-10">
                      <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                        {/* Regras */}
                        {selectedCampaign.rulesEngine === "d20_mod" ? (
                          <span className="inline-flex items-center gap-1 rounded bg-dominant-dark/90 border border-dominant-border px-2 py-0.5 text-white text-[11px] font-medium drop-shadow-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/DD-Logo.png"
                              alt="D&D"
                              className="h-3.5 w-auto object-contain inline-block"
                            />
                          </span>
                        ) : selectedCampaign.rulesEngine === "pf2e" ? (
                          "Pathfinder 2e"
                        ) : selectedCampaign.rulesEngine === "missing_zero" ? (
                          <span className="inline-flex items-center gap-1 rounded bg-red-950/90 border border-red-900/60 px-2.5 py-0.5 text-red-300 text-[11px] font-semibold tracking-wider font-mono drop-shadow-sm">
                            MISSING — Edição ZERO
                          </span>
                        ) : selectedCampaign.rulesEngine === "fallout_2d20" ? (
                          <span
                            style={{ fontFamily: "var(--font-overseer), 'Overseer', sans-serif" }}
                            className="inline-flex items-center gap-1 rounded bg-[#0c3260] border border-[#ffc200]/80 px-2.5 py-0.5 text-[#ffc200] text-xs font-bold tracking-wider drop-shadow-sm"
                          >
                            Fallout 2d20
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-dominant-dark/90 border border-dominant-border px-2 py-0.5 text-white text-[11px] font-medium drop-shadow-sm">
                            2d20 somado
                          </span>
                        )}

                        {/* PvP */}
                        {selectedCampaign.pvpEnabled && (
                          <span className="rounded bg-accent-dark/90 border border-accent-vibrant/50 px-2 py-0.5 text-[10px] font-semibold text-secondary-pure drop-shadow">
                            PvP Habilitado
                          </span>
                        )}

                        {/* Mapa */}
                        {selectedCampaign.worldMapUrl && (
                          <a
                            href={selectedCampaign.worldMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-950/90 border border-emerald-700/60 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300 drop-shadow hover:bg-emerald-900 transition-colors"
                          >
                            🗺️ Mapa Mundi
                          </a>
                        )}
                      </div>

                      <h2
                        id="campaign-details-title"
                        className="text-2xl font-bold text-secondary-pure leading-tight"
                      >
                        {selectedCampaign.name}
                      </h2>
                      <p className="mt-1 text-sm text-secondary-muted">
                        Mestre:{" "}
                        <span className="font-medium text-secondary-pure">
                          {selectedCampaign.master.displayName}
                        </span>
                      </p>
                    </div>

                    <div
                      className="flex gap-2 border-b border-secondary-border"
                      role="tablist"
                      aria-label="Detalhes da campanha"
                    >
                      {(
                        [
                          ["resumo", "Resumo"],
                          ["mundo", "Mundo"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={campaignDetailsTab === id}
                          onClick={() => setCampaignDetailsTab(id)}
                          className={`border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${campaignDetailsTab === id ? "border-accent text-accent-vibrant [data-theme-mode=light]:text-accent-primary" : "border-transparent text-secondary-muted hover:text-secondary-pure"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {campaignDetailsTab === "resumo" ? (
                      <>
                        {/* Detalhes / Descrição */}
                        <div className="rounded-lg border border-secondary-border bg-dominant-container/40 p-4">
                          <h3 className="text-sm font-semibold text-accent-vibrant [data-theme-mode=light]:text-accent-primary">
                            Detalhes da Campanha
                          </h3>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-secondary-offwhite leading-relaxed">
                            {selectedCampaign.description || "Nenhuma descrição fornecida."}
                          </p>
                        </div>

                        {/* Meus Personagens / Habitantes nesta campanha */}
                        <div>
                          <h3 className="text-sm font-semibold text-accent-vibrant [data-theme-mode=light]:text-accent-primary mb-2.5">
                            {isMissing
                              ? "Meus Habitantes nesta campanha"
                            : isFallout
                                ? "Meus Sobreviventes nesta campanha"
                              : isDynamicPluginSystem(selectedCampaign.rulesEngine)
                                  ? `Minhas fichas de ${defaultPluginRegistry.getPlugin(selectedCampaign.rulesEngine)?.manifest.name ?? selectedCampaign.rulesEngine}`
                                  : "Meus Personagens nesta campanha"}
                          </h3>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {isMissing ? (
                              campaignHabitants.length === 0 ? (
                                <p className="col-span-full text-sm text-secondary-muted">
                                  Nenhum habitante nesta campanha.
                                </p>
                              ) : (
                                campaignHabitants.map((habitant) => {
                                  const isDisappeared =
                                    habitant.status === "missing" ||
                                    (habitant.lines.length > 0 &&
                                      habitant.lines.every((l) => l.isErased));
                                  const totalLines = habitant.lines.length;
                                  const activeLines = habitant.lines.filter(
                                    (l) => !l.isErased,
                                  ).length;
                                  const initials =
                                    habitant.name
                                      .split(" ")
                                      .map((w) => w[0])
                                      .filter(Boolean)
                                      .slice(0, 2)
                                      .join("")
                                      .toUpperCase() || "H";

                                  return (
                                    <div
                                      key={habitant.id}
                                      className="flex flex-col justify-between gap-3 rounded-xl border border-secondary-border bg-dominant-deep/70 p-3.5 font-mono shadow-sm transition-colors hover:border-accent/40"
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-dominant-container border border-secondary-border text-secondary-pure font-bold text-sm select-none">
                                          {initials}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <p className="font-semibold text-secondary-pure text-sm truncate">
                                              {habitant.name}
                                            </p>
                                            {isDisappeared ? (
                                              <span className="rounded bg-red-950 text-red-500 border border-red-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                                                Desaparecido
                                              </span>
                                            ) : (
                                              <span className="rounded bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                                                Ativo
                                              </span>
                                            )}
                                            <span className="rounded bg-red-950/70 border border-red-800/50 px-2 py-0.5 text-[10px] font-medium text-red-300">
                                              MISSING — Edição ZERO
                                            </span>
                                          </div>
                                          <div className="mt-1 text-xs text-secondary-muted">
                                            <span>
                                              {activeLines} / {totalLines} linhas de memórias
                                              legíveis
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex items-center justify-end border-t border-secondary-border pt-2">
                                        <Button
                                          variant="secondary"
                                          className="min-h-[38px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-semibold"
                                          onClick={() => setSelectedHabitant(habitant)}
                                        >
                                          Abrir Ficha
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })
                              )
                            ) : isFallout ? (
                              campaignSurvivors.length === 0 ? (
                                <p className="col-span-full text-sm text-secondary-muted">
                                  Nenhum sobrevivente nesta campanha.
                                </p>
                              ) : (
                                campaignSurvivors.map((survivor) => {
                                  const initials =
                                    survivor.name
                                      .split(" ")
                                      .map((w) => w[0])
                                      .filter(Boolean)
                                      .slice(0, 2)
                                      .join("")
                                      .toUpperCase() || "S";

                                  return (
                                    <div
                                      key={survivor.id}
                                      className="flex flex-col justify-between gap-3 rounded-xl border border-secondary-border bg-dominant-deep/70 p-3.5 font-mono shadow-sm transition-colors hover:border-emerald-500/50"
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-950 border border-emerald-700/60 text-emerald-300 font-bold text-sm select-none">
                                          {initials}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <p className="font-semibold text-secondary-pure text-sm truncate">
                                              {survivor.name}
                                            </p>
                                            <span className="inline-flex items-center gap-1 rounded bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                                              <Radiation size={10} aria-hidden="true" />
                                              {survivor.origin.replace(/_/g, " ")}
                                            </span>
                                          </div>
                                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                                            <span className="rounded bg-accent-glow border border-accent/40 px-2 py-0.5 text-[11px] font-medium text-accent-vibrant [data-theme-mode=light]:text-accent-primary">
                                              Nível {survivor.level}
                                            </span>
                                            <span className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 [data-theme-mode=dark]:border-red-800/50 [data-theme-mode=dark]:bg-red-950/60 [data-theme-mode=dark]:text-red-300">
                                              HP {survivor.hpCurrent}/{survivor.hpMax}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex items-center justify-end border-t border-secondary-border pt-2">
                                        <Button
                                          variant="secondary"
                                          className="min-h-[38px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-semibold"
                                          onClick={() => setSelectedFalloutCharacter(survivor)}
                                        >
                                          Abrir Pip-Boy
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })
                              )
                            ) : defaultPluginRegistry.hasPlugin(selectedCampaign.rulesEngine) ? (
                              (selectedCampaign.pluginCharacters ?? []).length === 0 ? (
                                <p className="col-span-full text-sm text-secondary-muted">Nenhuma ficha vinculada.</p>
                              ) : (
                                selectedCampaign.pluginCharacters?.map((character) => (
                                  <Link
                                    key={character.id}
                                    href={`/player/characters/${character.id}/sheet`}
                                    className="flex items-center justify-between gap-3 rounded-xl border border-secondary-border bg-dominant-deep/70 p-3.5 transition-colors hover:border-accent/50"
                                  >
                                    <span className="min-w-0 truncate font-semibold text-secondary-pure">{character.summary.name}</span>
                                    <span className="shrink-0 text-xs text-secondary-muted">Abrir ficha</span>
                                  </Link>
                                ))
                              )
                            ) : selectedCampaign.characters.length === 0 ? (
                              <p className="col-span-full text-sm text-secondary-muted">
                                Nenhum personagem nesta campanha.
                              </p>
                            ) : (
                              selectedCampaign.characters.map((char) => (
                                <div
                                  key={char.id}
                                  className="flex flex-col justify-between gap-3 rounded-xl border border-secondary-border bg-dominant-deep/70 p-3.5 transition-colors hover:border-accent/40 shadow-sm"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="relative h-11 w-11 shrink-0">
                                      {char.imageUrl ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                          src={char.imageUrl}
                                          alt={char.name}
                                          className="h-full w-full rounded-full object-cover ring-2 ring-accent shadow-md"
                                        />
                                      ) : (
                                        <div className="flex h-full w-full items-center justify-center rounded-full bg-accent-glow text-accent-vibrant [data-theme-mode=light]:text-accent-primary font-bold text-base uppercase ring-2 ring-accent shadow-md">
                                          {char.name.charAt(0).toUpperCase()}
                                        </div>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="font-semibold text-secondary-pure text-sm truncate">
                                        {char.name}
                                      </p>
                                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                                        <span className="rounded bg-accent-glow border border-accent/40 px-2 py-0.5 text-[11px] font-medium text-accent-vibrant [data-theme-mode=light]:text-accent-primary">
                                          Nível {char.level}
                                        </span>
                                        <span className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 [data-theme-mode=dark]:border-red-800/50 [data-theme-mode=dark]:bg-red-950/60 [data-theme-mode=dark]:text-red-300">
                                          HP {char.hitPointsCurrent}/{char.hitPointsMax}
                                        </span>
                                        <span className="rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 [data-theme-mode=dark]:border-blue-800/50 [data-theme-mode=dark]:bg-blue-950/60 [data-theme-mode=dark]:text-blue-300">
                                          Mana {char.manaPointsCurrent}/{char.manaPointsMax}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center justify-end border-t border-secondary-border pt-2">
                                    <Link
                                      href={`/player/characters/${char.id}`}
                                      onClick={() => setSelectedCampaign(null)}
                                    >
                                      <Button
                                        variant="secondary"
                                        className="min-h-[38px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-semibold"
                                      >
                                        Abrir Ficha
                                      </Button>
                                    </Link>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </>
                    ) : campaignDetailsTab === "mundo" ? (
                      <div className="space-y-4">
                        {isLoadingDetails ? (
                          <div className="flex items-center justify-center py-8">
                            <Spinner size="md" />
                          </div>
                        ) : !campaignDetails ? (
                          <p className="text-sm text-gray-500 text-center py-4">
                            Erro ao carregar dados do mundo
                          </p>
                        ) : (
                          <>
                            {/* NPCs */}
                            <div>
                              <h3 className="text-sm font-semibold text-accent-vibrant [data-theme-mode=light]:text-accent-primary mb-2">
                                👥 NPCs
                              </h3>
                              {campaignDetails.npcs.length === 0 ? (
                                <p className="text-xs text-secondary-muted">
                                  Nenhum NPC disponível
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {campaignDetails.npcs.map((npc) => (
                                    <div
                                      key={npc.id}
                                      className="flex items-center gap-2.5 rounded-lg border border-secondary-border bg-dominant-deep/50 px-3 py-2"
                                    >
                                      {npc.imageUrl ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                          src={npc.imageUrl}
                                          alt={npc.name}
                                          className="h-8 w-8 rounded-full object-cover shrink-0"
                                        />
                                      ) : (
                                        <div className="h-8 w-8 rounded-full bg-dominant-container flex items-center justify-center text-xs font-bold text-secondary-muted shrink-0">
                                          {npc.name.charAt(0).toUpperCase()}
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <p className="text-sm font-medium text-secondary-pure truncate">
                                          {npc.name}
                                        </p>
                                        <p className="text-xs text-secondary-muted">
                                          {npc.npcType} • Nível {npc.level}
                                        </p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Mundos e Estabelecimentos Unificados */}
                            <div>
                              <h3 className="text-sm font-semibold text-accent-vibrant [data-theme-mode=light]:text-accent-primary mb-2">
                                🌍 Mundos
                              </h3>
                              {campaignDetails.worlds.length === 0 ? (
                                <p className="text-xs text-gray-500">Nenhum mundo disponível</p>
                              ) : (
                                <div className="grid gap-2 sm:grid-cols-2">
                                  {campaignDetails.worlds.map((world) => {
                                    // Filtrar estabelecimentos deste mundo
                                    const worldEstablishments =
                                      campaignDetails.establishments.filter(
                                        (est) => est.worldId === world.id,
                                      );

                                    return (
                                      <div
                                        key={world.id}
                                        className="relative overflow-hidden rounded-lg border border-secondary-border bg-dominant-deep/80 min-h-[6.5rem] flex flex-col justify-end p-3"
                                      >
                                        {/* Arte de fundo com overlay */}
                                        {world.coverUrl && (
                                          <>
                                            <div
                                              className="absolute inset-0 bg-cover bg-center"
                                              style={{ backgroundImage: `url(${world.coverUrl})` }}
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/70 to-black/30" />
                                          </>
                                        )}

                                        {/* Conteúdo sobreposto */}
                                        <div className="relative z-10 flex flex-col gap-1.5">
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                              <p
                                                className={`truncate text-sm font-bold ${
                                                  world.coverUrl
                                                    ? "text-white drop-shadow-md"
                                                    : "text-secondary-pure"
                                                }`}
                                              >
                                                {world.name}
                                              </p>
                                              {world.description && (
                                                <p
                                                  className={`truncate text-xs ${
                                                    world.coverUrl
                                                      ? "text-gray-200 drop-shadow"
                                                      : "text-secondary-muted"
                                                  }`}
                                                >
                                                  {world.description}
                                                </p>
                                              )}
                                            </div>

                                            {/* Círculos de estabelecimentos */}
                                            {worldEstablishments.length > 0 ? (
                                              <div
                                                className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end max-w-[50%]"
                                                aria-label={`Estabelecimentos de ${world.name}`}
                                              >
                                                {worldEstablishments.map((est) => {
                                                  const activeDots = getReputationDots(
                                                    est.reputationLevel,
                                                  );
                                                  const dotsArray = [0, 1, 2, 3];

                                                  return (
                                                    <div
                                                      key={est.id}
                                                      className="relative inline-flex items-center justify-center shrink-0 cursor-default"
                                                      role="img"
                                                      title={`${est.name} (${est.type}) - Reputação: ${activeDots}/4 (${est.reputationLevel})`}
                                                      aria-label={`${est.name}, ${est.type}, Reputação nível ${est.reputationLevel} (${activeDots} de 4 segmentos)`}
                                                    >
                                                      {/* SVG com círculo e perímetro contínuo dividido em 4 arcos */}
                                                      <svg
                                                        width="30"
                                                        height="30"
                                                        viewBox="0 0 30 30"
                                                        className="drop-shadow-md"
                                                      >
                                                        {dotsArray.map((segmentIndex) => {
                                                          const gap = 4;
                                                          const startAngle =
                                                            -90 + segmentIndex * 90 + gap / 2;
                                                          const endAngle =
                                                            -90 + (segmentIndex + 1) * 90 - gap / 2;
                                                          const radius = 12.5;
                                                          const toPoint = (angle: number) => {
                                                            const radians = angle * (Math.PI / 180);
                                                            return {
                                                              x: 15 + radius * Math.cos(radians),
                                                              y: 15 + radius * Math.sin(radians),
                                                            };
                                                          };
                                                          const start = toPoint(startAngle);
                                                          const end = toPoint(endAngle);
                                                          const isActive =
                                                            segmentIndex < activeDots;

                                                          return (
                                                            <path
                                                              key={segmentIndex}
                                                              data-reputation-segment={segmentIndex}
                                                              data-active={
                                                                isActive ? "true" : "false"
                                                              }
                                                              d={`M ${start.x} ${start.y} A ${radius} ${radius} 0 0 1 ${end.x} ${end.y}`}
                                                              fill="none"
                                                              stroke={
                                                                isActive
                                                                  ? "var(--accent-vibrant, #c084fc)"
                                                                  : "var(--secondary-border, #374151)"
                                                              }
                                                              strokeWidth="2"
                                                              strokeLinecap="round"
                                                              opacity={isActive ? 1 : 0.7}
                                                            />
                                                          );
                                                        })}

                                                        {/* Círculo central representativo do estabelecimento */}
                                                        <circle
                                                          cx="15"
                                                          cy="15"
                                                          r="9"
                                                          fill="var(--secondary-card, #18181b)"
                                                          stroke="var(--secondary-border, #374151)"
                                                          strokeWidth="1"
                                                        />

                                                        {/* Inicial representativa do estabelecimento */}
                                                        <text
                                                          x="15"
                                                          y="15"
                                                          textAnchor="middle"
                                                          dominantBaseline="central"
                                                          fontSize="9.5"
                                                          fontWeight="700"
                                                          fill="var(--secondary-pure, #f3f4f6)"
                                                        >
                                                          {est.name.charAt(0).toUpperCase()}
                                                        </text>
                                                      </svg>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            ) : (
                                              <span className="text-[10px] text-secondary-muted italic bg-dominant-container/60 px-1.5 py-0.5 rounded border border-secondary-border shrink-0 self-center">
                                                Nenhum estabelecimento
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    ) : null}

                    {campaignDetailsTab === "resumo" && !hasAliveCharacter && (
                      <div className="space-y-2 border-t border-secondary-border pt-4">
                        {isDynamicPluginSystem(selectedCampaign.rulesEngine) ? (
                          defaultPluginRegistry.getPluginSlot(selectedCampaign.rulesEngine, "character.creator") ? (
                            <Link href={`/player/characters/new?system=${encodeURIComponent(selectedCampaign.rulesEngine)}&campaignId=${encodeURIComponent(selectedCampaign.id)}`} className="block">
                              <Button variant="primary" className="w-full justify-center">{`+ Criar ${capitalizeNoun(getCharacterNoun(selectedCampaign.rulesEngine).singular)} nesta Campanha`}</Button>
                            </Link>
                          ) : (
                            <p className="rounded-lg border border-secondary-border p-3 text-sm text-secondary-muted">Instale ou habilite o plugin deste sistema para criar fichas.</p>
                          )
                        ) : (
                          <Link href={getCharacterCreationHref(selectedCampaign.rulesEngine, selectedCampaign.id)} className="block">
                            <Button variant="primary" className="w-full justify-center">{`+ Criar ${capitalizeNoun(getCharacterNoun(selectedCampaign.rulesEngine).singular)} nesta Campanha`}</Button>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenImportModal(selectedCampaign.id, selectedCampaign.characters)
                          }
                          className="w-full rounded-xl border border-accent/40 bg-accent-glow py-2 text-sm font-semibold text-accent-vibrant [data-theme-mode=light]:text-accent-primary hover:bg-accent/20 transition-colors"
                        >
                          {`↩ Importar ${capitalizeNoun(getCharacterNoun(selectedCampaign.rulesEngine).singular)} Existente`}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Modal de Importação de Personagem / Habitante */}
        {importingCampaignId !== null &&
          (() => {
            const importingCampaign =
              (selectedCampaign?.id === importingCampaignId ? selectedCampaign : null) ||
              campaigns.find((c) => c.id === importingCampaignId);
            const isImportingMissing = importingCampaign?.rulesEngine === "missing_zero";
            const isImportingFallout = importingCampaign?.rulesEngine === "fallout_2d20";
            const importNoun = getCharacterNoun(importingCampaign?.rulesEngine ?? "");
            const importTitle = `Importar ${importNoun.singular.charAt(0).toUpperCase() + importNoun.singular.slice(1)}`;

            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                onClick={() => {
                  setImportingCampaignId(null);
                  setImportableCharacters([]);
                  setImportableHabitants([]);
                  setImportableFalloutCharacters([]);
                  setImportablePluginCharacters([]);
                  setImportSearch("");
                }}
                role="presentation"
              >
                <div
                  className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-secondary-border bg-secondary-card p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-secondary-pure shadow-2xl sm:p-5"
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                >
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-secondary-pure">{importTitle}</h2>
                    <button
                      type="button"
                      aria-label="Fechar"
                      onClick={() => {
                        setImportingCampaignId(null);
                        setImportableCharacters([]);
                        setImportableHabitants([]);
                        setImportableFalloutCharacters([]);
                        setImportablePluginCharacters([]);
                        setImportSearch("");
                      }}
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg p-2 text-secondary-muted transition-colors hover:bg-dominant-container hover:text-secondary-pure cursor-pointer touch-manipulation"
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Buscar por nome..."
                    value={importSearch}
                    onChange={(e) => setImportSearch(e.target.value)}
                    className="mb-4 w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-2 text-sm text-secondary-pure placeholder-secondary-muted outline-none focus:border-accent"
                  />

                  {isImportingMissing ? (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {filteredImportableHabitants.length === 0 ? (
                        <p className="py-4 text-center text-sm text-secondary-muted">
                          Nenhum habitante encontrado
                        </p>
                      ) : (
                        filteredImportableHabitants.map((habitant) => {
                          const isDisappeared =
                            habitant.status === "missing" ||
                            (habitant.lines.length > 0 && habitant.lines.every((l) => l.isErased));
                          const readableLines = habitant.lines.filter((l) => !l.isErased).length;
                          const initials =
                            habitant.name
                              .split(" ")
                              .map((w) => w[0])
                              .filter(Boolean)
                              .slice(0, 2)
                              .join("")
                              .toUpperCase() || "H";

                          return (
                            <div
                              key={habitant.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#121316] p-2.5 font-mono shadow-xs"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-xs select-none">
                                  {initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="truncate text-xs font-semibold text-zinc-100">
                                      {habitant.name}
                                    </p>
                                    {isDisappeared ? (
                                      <span className="rounded bg-red-950 text-red-500 border border-red-800 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                                        Desaparecido
                                      </span>
                                    ) : (
                                      <span className="rounded bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                                        Ativo
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-zinc-400">
                                    {readableLines} linhas
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isLoadingImport}
                                onClick={() => handleImportCharacter(habitant.id)}
                                className="min-h-[38px] sm:min-h-[40px] shrink-0 rounded-lg border border-red-900/60 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-900/60 transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
                              >
                                {isLoadingImport ? "…" : "Vincular"}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : isImportingFallout ? (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {filteredImportableFalloutCharacters.length === 0 ? (
                        <p className="py-4 text-center text-sm text-emerald-700">
                          Nenhum sobrevivente encontrado
                        </p>
                      ) : (
                        filteredImportableFalloutCharacters.map((fc) => {
                          const initials =
                            fc.name
                              .split(" ")
                              .map((w) => w[0])
                              .filter(Boolean)
                              .slice(0, 2)
                              .join("")
                              .toUpperCase() || "S";

                          return (
                            <div
                              key={fc.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/60 bg-[#0b120e] p-2.5 font-mono shadow-xs"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-950 border border-emerald-700/60 text-emerald-300 font-bold text-xs select-none">
                                  {initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="truncate text-xs font-semibold text-emerald-100">
                                      {fc.name}
                                    </p>
                                    <span className="inline-flex items-center gap-1 rounded bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                                      <Radiation size={10} aria-hidden="true" />
                                      {fc.origin.replace(/_/g, " ")}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-emerald-600">
                                    Nível {fc.level} · PV:{" "}
                                    <span className="text-emerald-300 font-medium">
                                      {fc.hpCurrent}/{fc.hpMax}
                                    </span>
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isLoadingImport}
                                onClick={() => handleImportCharacter(fc.id)}
                                className="min-h-[38px] sm:min-h-[40px] shrink-0 rounded-lg border border-emerald-700/60 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/60 transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
                              >
                                {isLoadingImport ? "…" : "Vincular"}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : isDynamicPluginSystem(importingCampaign?.rulesEngine ?? "") ? (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {filteredImportablePluginCharacters.length === 0 ? (
                        <p className="py-4 text-center text-sm text-secondary-muted">Nenhuma ficha encontrada</p>
                      ) : filteredImportablePluginCharacters.map((character) => (
                        <div key={character.id} className="flex items-center justify-between gap-3 rounded-lg border border-secondary-border bg-dominant-deep p-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-secondary-pure">{character.summary.name}</p>
                            {character.summary.subtitle && <p className="truncate text-[11px] text-secondary-muted">{character.summary.subtitle}</p>}
                          </div>
                          <button type="button" disabled={isLoadingImport} onClick={() => handleImportCharacter(character.id)} className="min-h-[38px] shrink-0 rounded-lg border border-accent/40 bg-accent-glow px-3 py-1.5 text-xs font-semibold text-accent-vibrant disabled:opacity-50">
                            {isLoadingImport ? "…" : "Vincular"}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {filteredImportableCharacters.length === 0 ? (
                        <p className="py-4 text-center text-sm text-secondary-muted">
                          Nenhum personagem encontrado
                        </p>
                      ) : (
                        filteredImportableCharacters.map((char) => (
                          <div
                            key={char.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-secondary-border bg-dominant-deep p-2.5"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                              {char.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={char.imageUrl}
                                  alt={char.name}
                                  className="h-9 w-9 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-glow text-accent-vibrant [data-theme-mode=light]:text-accent-primary font-bold text-xs shrink-0 border border-accent/40">
                                  {char.name.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-secondary-pure">
                                  {char.name}
                                </p>
                                <p className="text-[11px] text-secondary-muted">
                                  Nível {char.level} · HP:{" "}
                                  <span className="text-red-400 font-medium">
                                    {char.hitPointsCurrent}/{char.hitPointsMax}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isLoadingImport}
                              onClick={() => handleImportCharacter(char.id)}
                              className="min-h-[38px] sm:min-h-[40px] shrink-0 rounded-lg border border-accent/40 bg-accent-glow px-3 py-1.5 text-xs font-semibold text-accent-vibrant [data-theme-mode=light]:text-accent-primary hover:bg-accent/20 transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
                            >
                              {isLoadingImport ? "…" : "Vincular"}
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        {/* Modal / Overlay em Tela Cheia da Ficha de Habitante de MISSING */}
        {selectedHabitant !== null && (
          <div
            className="fixed inset-0 z-50 flex flex-col bg-[#0a0b0d] overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={`Ficha de ${selectedHabitant.name}`}
          >
            <MissingHabitantSheet
              habitant={selectedHabitant}
              campaignId={selectedHabitant.campaignId || undefined}
              onClose={() => setSelectedHabitant(null)}
              onEraseLine={handleEraseHabitantLine}
              onAddLine={handleAddHabitantLine}
              onUpdateEquipment={handleUpdateHabitantEquipment}
            />
          </div>
        )}

        {/* Modal / Overlay em Tela Cheia do Pip-Boy (Fallout 2d20) */}
        {selectedFalloutCharacter !== null && (
          <div
            className="fixed inset-0 z-50 flex flex-col bg-[#050a07] overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={`Pip-Boy de ${selectedFalloutCharacter.name}`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-emerald-900/60 bg-[#0b120e] px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))]">
              <span className="truncate font-mono text-xs font-bold tracking-widest text-emerald-400">
                ROBCO INDUSTRIES (TM) TERMLINK — PIP-BOY 3000
              </span>
              <button
                type="button"
                onClick={() => setSelectedFalloutCharacter(null)}
                aria-label="Fechar Pip-Boy"
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-md border border-emerald-800/60 px-3 py-1 font-mono text-xs font-bold text-emerald-400 transition-colors hover:bg-emerald-900/40 cursor-pointer touch-manipulation"
              >
                <X size={14} aria-hidden="true" />
                Fechar
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <PipBoySheet
                character={selectedFalloutCharacter}
                onUpdateCharacter={handleUpdateFalloutCharacter}
                onLuckSpent={(luckPointsCurrent) => {
                  setSelectedFalloutCharacter((prev) =>
                    prev ? { ...prev, luckPointsCurrent } : prev,
                  );
                  setFalloutCharacters((prev) =>
                    prev.map((fc) =>
                      fc.id === selectedFalloutCharacter.id ? { ...fc, luckPointsCurrent } : fc,
                    ),
                  );
                }}
              />
            </div>
          </div>
        )}

        {/* Handout / Asset Compartilhado pelo Mestre (Issue #61) */}
        <PlayerAssetOverlay />
      </div>
    </div>
  );
}
