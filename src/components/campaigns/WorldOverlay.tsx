"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Check,
  Clock,
  Coins,
  Moon,
  Package,
  Sun,
  Sunrise,
  Trash2,
  X,
} from "lucide-react";
import type { Npc, Encounter, Establishment } from "@/types";
import type { InventoryItem } from "@/components/characters/MarketplaceOverlay";
import { Spinner } from "@/components/ui";
import { useSocket } from "@/context/SocketContext";
import {
  TIME_OF_DAY_META,
  TRUST_MAX,
  TRUST_MIN,
  WORLD_TIME_PERIODS,
  clampTrustLevel,
  computeEstablishmentPrice,
  defaultOpenPeriodsForType,
  getTrustMeta,
  sanitizeManualOverride,
  sanitizeOpenPeriods,
  type WorldTimeOfDay,
} from "@/lib/worlds/worldTime";

type WorldOverlayProps = {
  campaignId: string;
  worldId: string;
  worldName: string;
  onClose: () => void;
  onChanged?: () => void;
};

type WorldTab = "npcs" | "encounters" | "establishments";

export function WorldOverlay({
  campaignId,
  worldId,
  worldName,
  onClose,
  onChanged,
}: WorldOverlayProps) {
  const { socket } = useSocket();
  const [activeTab, setActiveTab] = useState<WorldTab>("npcs");
  const [npcs, setNpcs] = useState<Npc[]>([]);
  const [campaignNpcIds, setCampaignNpcIds] = useState<string[]>([]);
  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [establishments, setEstablishments] = useState<Establishment[]>([]);
  const [selectedEstablishment, setSelectedEstablishment] = useState<Establishment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNpc, setSelectedNpc] = useState<Npc | null>(null);
  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | null>(null);
  const [includeInCampaign, setIncludeInCampaign] = useState<Record<string, boolean>>({});

  const [selectedEstInventory, setSelectedEstInventory] = useState<InventoryItem[]>([]);

  // Importação da Biblioteca para o Mundo
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [libraryNpcs, setLibraryNpcs] = useState<Npc[]>([]);
  const [selectedSourceNpcId, setSelectedSourceNpcId] = useState("");
  const [importQuantity, setImportQuantity] = useState(1);
  const [isImporting, setIsImporting] = useState(false);

  const handleOpenLibraryModal = async () => {
    setShowLibraryModal(true);
    setError(null);
    try {
      const response = await fetch("/api/npcs", {
        credentials: "include",
      });
      const data = await response.json();
      if (response.ok && data.data) {
        setLibraryNpcs(data.data);
      }
    } catch {
      setError("Erro ao carregar biblioteca de NPCs.");
    }
  };

  const handleImportFromLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSourceNpcId) return;

    setIsImporting(true);
    setError(null);

    try {
      const response = await fetch(`/api/worlds/${worldId}/npcs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceNpcId: selectedSourceNpcId,
          quantity: importQuantity,
        }),
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Erro ao importar NPC para o mundo");
        return;
      }

      const importedList = Array.isArray(data.data) ? data.data : [data.data];
      setNpcs((prev) => [...prev, ...importedList]);
      setShowLibraryModal(false);
      setSelectedSourceNpcId("");
      setImportQuantity(1);
      onChanged?.();
    } catch {
      setError("Erro de conexão ao importar NPC.");
    } finally {
      setIsImporting(false);
    }
  };

  // Load NPCs and Campaign Included NPCs
  useEffect(() => {
    if (activeTab !== "npcs") return;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [worldNpcsRes, campaignNpcsRes] = await Promise.all([
          fetch(`/api/worlds/${worldId}/npcs`, { credentials: "include" }),
          fetch(`/api/campaigns/${campaignId}/npcs`, { credentials: "include" }),
        ]);

        const worldNpcsData = await worldNpcsRes.json();
        const campaignNpcsData = await campaignNpcsRes.json();

        if (worldNpcsRes.ok && worldNpcsData.data) {
          setNpcs(worldNpcsData.data);
        } else {
          setError(worldNpcsData.error || "Erro ao carregar NPCs do mundo");
        }

        if (campaignNpcsRes.ok && Array.isArray(campaignNpcsData.data)) {
          setCampaignNpcIds(campaignNpcsData.data.map((n: { id: string }) => n.id));
        }
      } catch {
        setError("Erro de conexão. Tente novamente.");
      } finally {
        setIsLoading(false);
      }
    };

    void load();
  }, [worldId, campaignId, activeTab]);

  // Load Encounters
  useEffect(() => {
    if (activeTab !== "encounters") return;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        let response = await fetch(`/api/campaigns/${campaignId}/worlds/${worldId}/encounters`, {
          credentials: "include",
        });
        let data = await response.json();

        if (!response.ok) {
          response = await fetch(`/api/worlds/${worldId}`, {
            credentials: "include",
          });
          data = await response.json();
          if (response.ok && data.data) {
            setEncounters(data.data.encounters || []);
            return;
          }
          setError(data.error || "Erro ao carregar encontros");
          return;
        }

        setEncounters(data.data);
      } catch {
        setError("Erro de conexão. Tente novamente.");
      } finally {
        setIsLoading(false);
      }
    };

    void load();
  }, [campaignId, worldId, activeTab]);

  // Load Establishments
  useEffect(() => {
    if (activeTab !== "establishments") return;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/worlds/${worldId}/establishments`, {
          credentials: "include",
        });
        const data = await response.json();

        if (response.ok && data.data) {
          setEstablishments(data.data);
        } else {
          // Fallback to world detail
          const resWorld = await fetch(`/api/worlds/${worldId}`, { credentials: "include" });
          const dataWorld = await resWorld.json();
          if (resWorld.ok && dataWorld.data) {
            setEstablishments(dataWorld.data.establishments || []);
          } else {
            setError(data.error || "Erro ao carregar estabelecimentos");
          }
        }
      } catch {
        setError("Erro de conexão. Tente novamente.");
      } finally {
        setIsLoading(false);
      }
    };

    void load();
  }, [worldId, activeTab]);

  // Load Selected Establishment Inventory
  useEffect(() => {
    if (!selectedEstablishment || !worldId) {
      setSelectedEstInventory([]);
      return;
    }

    const estId = selectedEstablishment.id;

    async function loadInventory() {
      try {
        const res = await fetch(`/api/worlds/${worldId}/establishments/${estId}/inventory`, {
          credentials: "include",
        });
        if (res.ok) {
          const data = await res.json();
          setSelectedEstInventory(data.data || []);
        }
      } catch {
        // ignora erro
      }
    }

    void loadInventory();
  }, [selectedEstablishment, worldId]);

  const toggleInclude = async (npcId: string, currentlyIncluded: boolean) => {
    setIncludeInCampaign((prev) => ({ ...prev, [npcId]: true }));

    try {
      if (currentlyIncluded) {
        const response = await fetch(`/api/campaigns/${campaignId}/npcs/${npcId}`, {
          method: "DELETE",
          credentials: "include",
        });

        if (!response.ok) {
          const data = await response.json();
          setError(data.error || "Erro ao remover NPC da campanha");
          setIncludeInCampaign((prev) => ({ ...prev, [npcId]: false }));
          return;
        }

        setCampaignNpcIds((prev) => prev.filter((id) => id !== npcId));
        onChanged?.();
      } else {
        const response = await fetch(`/api/campaigns/${campaignId}/npcs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ npcId }),
        });

        if (!response.ok) {
          const data = await response.json();
          setError(data.error || "Erro ao incluir NPC na campanha");
          setIncludeInCampaign((prev) => ({ ...prev, [npcId]: false }));
          return;
        }

        setCampaignNpcIds((prev) => [...prev, npcId]);
        onChanged?.();
      }
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setIncludeInCampaign((prev) => ({ ...prev, [npcId]: false }));
    }
  };

  const toggleEncounterActive = async (encounterId: string, currentlyActive: boolean) => {
    try {
      const response = await fetch(`/api/campaigns/${campaignId}/encounters/${encounterId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !currentlyActive }),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Erro ao atualizar encontro");
        return;
      }

      const result = await response.json();

      // Atualiza lista (apenas um pode estar ativo)
      setEncounters((prev) =>
        prev.map((enc) => ({
          ...enc,
          isActive: enc.id === encounterId ? result.data.isActive : false,
        })),
      );
    } catch {
      setError("Erro de conexão. Tente novamente.");
    }
  };

  const handleToggleEstablishment = async (est: Establishment) => {
    const nextIsOpen = !est.isOpen;
    const nextOverride = nextIsOpen ? "force_open" : "force_closed";
    try {
      const response = await fetch(`/api/worlds/${worldId}/establishments/${est.id}/toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isOpen: nextIsOpen, manualOverride: nextOverride }),
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Erro ao alternar status do estabelecimento");
        return;
      }

      const payload = await response.json().catch(() => null);
      const updatedEst: Establishment = payload?.data
        ? { ...est, ...payload.data }
        : { ...est, isOpen: nextIsOpen, manualOverride: nextOverride };

      setEstablishments((prev) => prev.map((item) => (item.id === est.id ? updatedEst : item)));
      if (selectedEstablishment?.id === est.id) {
        setSelectedEstablishment(updatedEst);
      }

      if (socket) {
        socket.emit("toggle-establishment", {
          campaignId,
          establishment: {
            id: est.id,
            name: est.name,
            worldId,
            trustLevel: updatedEst.trustLevel ?? 0,
          },
          isOpen: updatedEst.isOpen,
          trustLevel: updatedEst.trustLevel ?? 0,
        });
      }
    } catch {
      setError("Erro de conexão ao alternar estabelecimento.");
    }
  };

  const handleToggleOpenPeriod = async (est: Establishment, period: WorldTimeOfDay) => {
    if (!worldId) return;
    const currentPeriods = sanitizeOpenPeriods(est.openPeriods) ?? defaultOpenPeriodsForType(est.type);
    const hasPeriod = currentPeriods.includes(period);
    const nextPeriods = WORLD_TIME_PERIODS.filter((p) =>
      p === period ? !hasPeriod : currentPeriods.includes(p),
    );

    try {
      const response = await fetch(`/api/worlds/${worldId}/establishments/${est.id}/toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openPeriods: nextPeriods, manualOverride: "auto" }),
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Erro ao atualizar horários do estabelecimento.");
        return;
      }

      const payload = await response.json().catch(() => null);
      const updatedEst: Establishment = payload?.data
        ? { ...est, ...payload.data }
        : { ...est, openPeriods: nextPeriods, manualOverride: "auto" };

      setEstablishments((prev) => prev.map((item) => (item.id === est.id ? updatedEst : item)));
      if (selectedEstablishment?.id === est.id) {
        setSelectedEstablishment(updatedEst);
      }

      if (socket) {
        if (updatedEst.isOpen !== est.isOpen) {
          socket.emit("toggle-establishment", {
            campaignId,
            establishment: {
              id: est.id,
              name: est.name,
              worldId,
              trustLevel: updatedEst.trustLevel ?? 0,
            },
            isOpen: updatedEst.isOpen,
            trustLevel: updatedEst.trustLevel ?? 0,
          });
        }
        socket.emit("establishment-inventory-updated", {
          campaignId,
          worldId,
          establishmentId: est.id,
        });
      }
    } catch {
      setError("Erro de conexão ao atualizar horários.");
    }
  };

  const handleAdjustTrust = async (est: Establishment, delta: number) => {
    if (!worldId) return;
    const currentClamped = clampTrustLevel(est.trustLevel ?? 0);
    const newTrustLevel = clampTrustLevel(currentClamped + delta);
    if (newTrustLevel === currentClamped) return;

    try {
      const res = await fetch(`/api/worlds/${worldId}/establishments/${est.id}/toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trustLevel: newTrustLevel }),
        credentials: "include",
      });
      if (res.ok) {
        setEstablishments((prev) =>
          prev.map((item) => (item.id === est.id ? { ...item, trustLevel: newTrustLevel } : item)),
        );
        setSelectedEstablishment((prev) => (prev ? { ...prev, trustLevel: newTrustLevel } : null));

        if (socket) {
          socket.emit("toggle-establishment", {
            campaignId,
            establishment: { id: est.id, name: est.name, worldId, trustLevel: newTrustLevel },
            isOpen: est.isOpen,
            trustLevel: newTrustLevel,
          });
          socket.emit("establishment-inventory-updated", {
            campaignId,
            worldId,
            establishmentId: est.id,
          });
        }
      }
    } catch {
      setError("Erro ao ajustar confiança.");
    }
  };

  const handleDeleteInventoryItem = async (itemId: string) => {
    if (!worldId || !selectedEstablishment) return;
    if (!window.confirm("Remover este produto do estoque?")) return;

    try {
      const res = await fetch(
        `/api/worlds/${worldId}/establishments/${selectedEstablishment.id}/inventory/${itemId}`,
        { method: "DELETE", credentials: "include" },
      );

      if (res.ok) {
        setSelectedEstInventory((prev) => prev.filter((item) => item.id !== itemId));
        if (socket) {
          socket.emit("establishment-inventory-updated", {
            campaignId,
            worldId,
            establishmentId: selectedEstablishment.id,
          });
        }
      } else {
        setError("Erro ao remover produto.");
      }
    } catch {
      setError("Erro de conexão ao remover produto.");
    }
  };

  const filteredNpcs = npcs.filter((npc) =>
    npc.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const filteredEncounters = encounters.filter((enc) =>
    enc.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const filteredEstablishments = establishments.filter((est) =>
    est.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onClick={onClose}
    >
      <div
        className="flex h-[80vh] w-full max-w-4xl flex-col rounded-xl border border-gray-800 bg-gray-900 p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">{worldName}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            title="Fechar"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="mb-3 flex gap-2 border-b border-gray-800 pb-2">
          <button
            onClick={() => {
              setActiveTab("npcs");
              setSearchQuery("");
              setSelectedNpc(null);
              setSelectedEncounter(null);
              setSelectedEstablishment(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              activeTab === "npcs"
                ? "bg-purple-600 text-white"
                : "bg-gray-800 text-gray-300 hover:bg-gray-700"
            }`}
          >
            NPCs
          </button>
          <button
            onClick={() => {
              setActiveTab("encounters");
              setSearchQuery("");
              setSelectedNpc(null);
              setSelectedEncounter(null);
              setSelectedEstablishment(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              activeTab === "encounters"
                ? "bg-purple-600 text-white"
                : "bg-gray-800 text-gray-300 hover:bg-gray-700"
            }`}
          >
            Encontros
          </button>
          <button
            onClick={() => {
              setActiveTab("establishments");
              setSearchQuery("");
              setSelectedNpc(null);
              setSelectedEncounter(null);
              setSelectedEstablishment(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              activeTab === "establishments"
                ? "bg-purple-600 text-white"
                : "bg-gray-800 text-gray-300 hover:bg-gray-700"
            }`}
          >
            Estabelecimentos
          </button>
        </div>

        <div className="mb-3 flex items-center justify-between gap-2">
          <input
            type="text"
            placeholder={
              activeTab === "npcs"
                ? "Pesquisar NPCs..."
                : activeTab === "encounters"
                  ? "Pesquisar Encontros..."
                  : "Pesquisar Estabelecimentos..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-white focus:border-transparent focus:ring-2 focus:ring-purple-600"
          />

          {activeTab === "npcs" && (
            <button
              type="button"
              onClick={handleOpenLibraryModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-2 text-xs font-bold text-white hover:bg-purple-500 transition whitespace-nowrap shadow"
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>Puxar da Biblioteca</span>
            </button>
          )}
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-red-800 bg-red-900/30 p-2 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="flex flex-1 gap-3 overflow-hidden">
          {/* Lista */}
          <div className="w-1/2 overflow-y-auto rounded-lg border border-gray-800 bg-gray-950 p-2">
            {isLoading ? (
              <div className="flex items-center justify-center min-h-[200px]">
                <Spinner size="md" />
              </div>
            ) : activeTab === "npcs" ? (
              filteredNpcs.length === 0 ? (
                <p className="text-center text-sm text-gray-500">Nenhum NPC neste mundo ainda.</p>
              ) : (
                <div className="space-y-1">
                  {filteredNpcs.map((npc) => {
                    const isIncluded = campaignNpcIds.includes(npc.id);
                    const isBusy = includeInCampaign[npc.id] ?? false;

                    return (
                      <div
                        key={npc.id}
                        className={`flex items-center gap-2 rounded-lg border p-2 transition-colors ${
                          selectedNpc?.id === npc.id
                            ? "border-purple-600 bg-purple-900/20"
                            : "border-gray-800 bg-gray-900 hover:border-gray-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={() => toggleInclude(npc.id, isIncluded)}
                          disabled={isBusy}
                          className="h-4 w-4 accent-purple-600 disabled:opacity-50"
                          title={isIncluded ? "Remover da mesa" : "Incluir na mesa"}
                        />
                        <button
                          onClick={() => setSelectedNpc(npc)}
                          className="flex flex-1 items-center gap-2 text-left"
                        >
                          <span className="text-sm font-semibold text-white">{npc.name}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                              npc.npcType === "enemy"
                                ? "bg-red-900/80 text-red-200"
                                : "bg-gray-800 text-gray-300"
                            }`}
                          >
                            {npc.npcType === "enemy" ? "Inimigo" : "NPC"}
                          </span>
                          <span className="rounded bg-gray-800 px-1.5 py-0.5 text-xs text-gray-400">
                            Nv {npc.level}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )
            ) : activeTab === "encounters" ? (
              filteredEncounters.length === 0 ? (
                <p className="text-center text-sm text-gray-500">Nenhum encontro criado ainda.</p>
              ) : (
                <div className="space-y-1">
                  {filteredEncounters.map((encounter) => (
                    <div
                      key={encounter.id}
                      className={`flex items-center gap-2 rounded-lg border p-2 transition-colors ${
                        selectedEncounter?.id === encounter.id
                          ? "border-purple-600 bg-purple-900/20"
                          : "border-gray-800 bg-gray-900 hover:border-gray-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={encounter.isActive}
                        onChange={() => toggleEncounterActive(encounter.id, encounter.isActive)}
                        className="h-4 w-4 accent-purple-600"
                        title={encounter.isActive ? "Desativar" : "Ativar"}
                      />
                      <button
                        onClick={() => setSelectedEncounter(encounter)}
                        className="flex flex-1 items-center gap-2 text-left"
                      >
                        <span className="text-sm font-semibold text-white">{encounter.name}</span>
                        {encounter.isActive && (
                          <span className="rounded bg-green-900/80 px-1.5 py-0.5 text-xs font-semibold text-green-200">
                            Ativo
                          </span>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : filteredEstablishments.length === 0 ? (
              <p className="text-center text-sm text-gray-500">
                Nenhum estabelecimento cadastrado.
              </p>
            ) : (
              <div className="space-y-1">
                {filteredEstablishments.map((est) => {
                  const estPeriods =
                    sanitizeOpenPeriods(est.openPeriods) ?? defaultOpenPeriodsForType(est.type);
                  return (
                    <div
                      key={est.id}
                      className={`flex items-center justify-between rounded-lg border p-2 transition-colors ${
                        selectedEstablishment?.id === est.id
                          ? "border-purple-600 bg-purple-900/20"
                          : "border-gray-800 bg-gray-900 hover:border-gray-700"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedEstablishment(est)}
                        className="flex flex-1 flex-col gap-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-white truncate">
                            {est.name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-gray-400 shrink-0">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                est.isOpen ? "bg-emerald-500" : "bg-gray-500"
                              }`}
                            />
                            {est.isOpen ? "Aberto" : "Fechado"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {WORLD_TIME_PERIODS.map((period) => {
                            const active = estPeriods.includes(period);
                            return (
                              <span
                                key={period}
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                                  active
                                    ? "bg-purple-950/80 text-purple-300 border border-purple-700/70"
                                    : "bg-gray-800/70 text-gray-500 border border-gray-800"
                                }`}
                              >
                                {TIME_OF_DAY_META[period].shortLabel}
                              </span>
                            );
                          })}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleEstablishment(est)}
                        className={`ml-2 rounded px-2.5 py-1 text-xs font-bold transition-colors shrink-0 ${
                          est.isOpen
                            ? "bg-rose-950/80 text-rose-300 border border-rose-800 hover:bg-rose-900"
                            : "bg-emerald-950/80 text-emerald-300 border border-emerald-800 hover:bg-emerald-900"
                        }`}
                      >
                        {est.isOpen ? "Fechar" : "Abrir"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detalhes */}
          <div className="w-1/2 overflow-y-auto rounded-lg border border-gray-800 bg-gray-950 p-3">
            {activeTab === "npcs" && selectedNpc ? (
              <div>
                <div className="mb-3 flex items-center gap-2">
                  {selectedNpc.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={selectedNpc.imageUrl}
                      alt={selectedNpc.name}
                      className="h-20 w-20 rounded-lg border border-gray-700 object-cover"
                    />
                  )}
                  <div>
                    <h3 className="text-lg font-bold text-white">{selectedNpc.name}</h3>
                    <div className="flex gap-2 text-xs">
                      <span className="text-gray-400">Nível {selectedNpc.level}</span>
                      <span className="text-gray-400">•</span>
                      <span className="text-gray-400">XP Recompensa: {selectedNpc.xpReward}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="font-semibold text-gray-400">HP:</span>{" "}
                      <span className="text-white">
                        {selectedNpc.hitPoints}/{selectedNpc.hitPointsMax}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-gray-400">Mana:</span>{" "}
                      <span className="text-white">
                        {selectedNpc.manaPoints}/{selectedNpc.manaPointsMax}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-gray-400">Bloqueio:</span>{" "}
                      <span className="text-white">{selectedNpc.block}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-gray-400">XP Atual:</span>{" "}
                      <span className="text-white">{selectedNpc.xp}</span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <p className="mb-1 font-semibold text-gray-400">Atributos:</p>
                    <div className="grid grid-cols-2 gap-1 text-xs">
                      <div>Força: {selectedNpc.attributes.forca}</div>
                      <div>Vigor: {selectedNpc.attributes.vigor}</div>
                      <div>Destreza: {selectedNpc.attributes.destreza}</div>
                      <div>Inteligência: {selectedNpc.attributes.inteligencia}</div>
                      <div>Empatia: {selectedNpc.attributes.empatia}</div>
                    </div>
                  </div>
                </div>
              </div>
            ) : activeTab === "encounters" && selectedEncounter ? (
              <div>
                <h3 className="mb-3 text-lg font-bold text-white">{selectedEncounter.name}</h3>
                {selectedEncounter.description && (
                  <div className="mb-3">
                    <p className="text-sm font-semibold text-gray-400">Descrição:</p>
                    <p className="mt-1 text-sm text-gray-300">{selectedEncounter.description}</p>
                  </div>
                )}
                <div className="mb-3">
                  <p className="text-sm font-semibold text-gray-400">Status:</p>
                  <p className="mt-1 text-sm text-white">
                    {selectedEncounter.isActive ? "Ativo (em combate)" : "Inativo"}
                  </p>
                </div>
                <p className="text-xs text-gray-500">
                  Criado em {new Date(selectedEncounter.createdAt).toLocaleDateString("pt-BR")}
                </p>
              </div>
            ) : activeTab === "establishments" && selectedEstablishment ? (
              (() => {
                const selectedPeriods =
                  sanitizeOpenPeriods(selectedEstablishment.openPeriods) ??
                  defaultOpenPeriodsForType(selectedEstablishment.type);
                const selectedOverride = sanitizeManualOverride(
                  selectedEstablishment.manualOverride,
                );
                const trustMeta = getTrustMeta(selectedEstablishment.trustLevel ?? 0);

                return (
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-white truncate">
                        {selectedEstablishment.name}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-bold shrink-0 ${
                          selectedEstablishment.isOpen
                            ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                            : "bg-gray-800 text-gray-400 border border-gray-700"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            selectedEstablishment.isOpen ? "bg-emerald-500" : "bg-gray-500"
                          }`}
                        />
                        {selectedEstablishment.isOpen ? "Aberto" : "Fechado"}
                      </span>
                    </div>
                    <div className="space-y-3 text-sm">
                      <div>
                        <span className="font-semibold text-gray-400">Tipo:</span>{" "}
                        <span className="text-white capitalize">{selectedEstablishment.type}</span>
                      </div>
                      {selectedEstablishment.description && (
                        <div>
                          <span className="font-semibold text-gray-400 block mb-1">Descrição:</span>
                          <p className="text-xs text-gray-300 bg-gray-900 p-2.5 rounded-lg border border-gray-800">
                            {selectedEstablishment.description}
                          </p>
                        </div>
                      )}

                      {/* Seção de Horário de Funcionamento */}
                      <div className="pt-3 border-t border-gray-800">
                        <div className="flex items-center justify-between mb-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-gray-400 text-xs">
                            <Clock size={12} aria-hidden="true" />
                            <span>Horário de Funcionamento</span>
                          </span>
                          {selectedOverride !== "auto" && (
                            <span className="rounded bg-amber-950/80 border border-amber-700/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Override Manual
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {WORLD_TIME_PERIODS.map((period) => {
                            const active = selectedPeriods.includes(period);
                            return (
                              <button
                                key={period}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  handleToggleOpenPeriod(selectedEstablishment, period)
                                }
                                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? "border-purple-500 bg-purple-950/70 text-purple-200"
                                    : "border-gray-800 bg-gray-900 text-gray-400 hover:border-gray-700 hover:text-gray-200"
                                }`}
                              >
                                {period === "morning" ? (
                                  <Sunrise size={12} aria-hidden="true" className="text-amber-400" />
                                ) : period === "afternoon" ? (
                                  <Sun size={12} aria-hidden="true" className="text-yellow-400" />
                                ) : (
                                  <Moon size={12} aria-hidden="true" className="text-indigo-300" />
                                )}
                                <span>{TIME_OF_DAY_META[period].label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Seção de Controle de Confiança */}
                      <div className="pt-3 border-t border-gray-800">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-semibold text-gray-400 text-xs">
                            Nível de Confiança:
                          </span>
                          <span className="text-[11px] font-bold text-gray-300">
                            {trustMeta.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={trustMeta.clamped <= TRUST_MIN}
                            onClick={() => handleAdjustTrust(selectedEstablishment, -1)}
                            className="flex-1 rounded-lg border border-rose-800/80 bg-rose-950/40 px-2 py-1.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-900/60 disabled:opacity-40 cursor-pointer"
                          >
                            -10% (Desconfiança)
                          </button>
                          <div className="min-w-[120px] rounded-lg border border-gray-800 bg-gray-900 px-2 py-1.5 text-center text-xs font-bold text-white tabular-nums">
                            {trustMeta.percentDelta < 0
                              ? `${trustMeta.percentDelta}% (Desconto)`
                              : trustMeta.percentDelta > 0
                                ? `+${trustMeta.percentDelta}% (Ágio)`
                                : "0% (Neutro)"}
                          </div>
                          <button
                            type="button"
                            disabled={trustMeta.clamped >= TRUST_MAX}
                            onClick={() => handleAdjustTrust(selectedEstablishment, 1)}
                            className="flex-1 rounded-lg border border-emerald-800/80 bg-emerald-950/40 px-2 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-900/60 disabled:opacity-40 cursor-pointer"
                          >
                            +10% (Confiança)
                          </button>
                        </div>
                      </div>

                      {/* Seção de Produtos no Estoque */}
                      <div className="pt-3 border-t border-gray-800">
                        <h4 className="inline-flex items-center gap-1.5 font-semibold text-xs text-white mb-2">
                          <Package size={13} aria-hidden="true" className="text-purple-400" />
                          <span>Produtos no Estoque ({selectedEstInventory.length})</span>
                        </h4>

                        {selectedEstInventory.length === 0 ? (
                          <p className="text-xs text-gray-500 italic">
                            Nenhum produto cadastrado ainda.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {selectedEstInventory.map((item) => {
                              const effectivePrice = computeEstablishmentPrice(
                                item.priceGold,
                                selectedEstablishment.trustLevel ?? 0,
                              );
                              const hasModifier = effectivePrice !== item.priceGold;

                              return (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between rounded-lg border border-gray-800 bg-gray-950 p-2 text-xs"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="font-bold text-white truncate">{item.name}</p>
                                    <div className="flex items-center gap-2 text-[10px] text-gray-400 flex-wrap">
                                      <span className="capitalize">
                                        {item.contentType === "items"
                                          ? "Item"
                                          : item.contentType === "spells"
                                            ? "Magia"
                                            : "Habilidade"}
                                      </span>
                                      <span>•</span>
                                      <span className="inline-flex items-center gap-1 text-amber-400 font-semibold tabular-nums">
                                        <Coins size={11} aria-hidden="true" />
                                        <span>{effectivePrice} Ouro</span>
                                      </span>
                                      {hasModifier && (
                                        <span className="text-gray-500 line-through tabular-nums">
                                          {item.priceGold}
                                        </span>
                                      )}
                                      <span>•</span>
                                      <span className="tabular-nums">
                                        Estoque: {item.stock === -1 ? "Ilimitado" : item.stock}
                                      </span>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteInventoryItem(item.id)}
                                    className="ml-2 rounded p-1 text-red-400 hover:bg-red-950/60 hover:text-red-300 transition-colors cursor-pointer"
                                    title="Remover produto"
                                    aria-label="Remover produto"
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => handleToggleEstablishment(selectedEstablishment)}
                          className={`w-full rounded-lg py-2 text-xs font-bold transition-colors ${
                            selectedEstablishment.isOpen
                              ? "bg-rose-950 text-rose-300 border border-rose-800 hover:bg-rose-900"
                              : "bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900"
                          }`}
                        >
                          {selectedEstablishment.isOpen
                            ? "Fechar Estabelecimento"
                            : "Abrir Estabelecimento"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <p className="text-center text-sm text-gray-500">
                Selecione um item para ver os detalhes
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Modal de Seleção da Biblioteca de NPCs */}
      {showLibraryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-md rounded-2xl border border-purple-800 bg-gray-950 p-5 shadow-2xl space-y-4 text-gray-100">
            <div className="flex items-center justify-between border-b border-purple-900/60 pb-3">
              <h3 className="text-base font-bold text-purple-200">Importar NPCs da Biblioteca</h3>
              <button
                type="button"
                onClick={() => setShowLibraryModal(false)}
                aria-label="Fechar"
                title="Fechar"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {libraryNpcs.map((npcItem) => (
                <div
                  key={npcItem.id}
                  onClick={() => setSelectedSourceNpcId(npcItem.id)}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                    selectedSourceNpcId === npcItem.id
                      ? "border-purple-500 bg-purple-950/60 text-white"
                      : "border-gray-800 bg-gray-900/60 text-gray-300 hover:border-gray-700"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-gray-800 border border-gray-700 flex items-center justify-center text-xs font-bold overflow-hidden">
                      {npcItem.imageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={npcItem.imageUrl}
                          alt={npcItem.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        npcItem.name.charAt(0)
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold">{npcItem.name}</div>
                      <div className="text-[10px] text-gray-400">
                        {npcItem.npcType === "enemy" ? "Inimigo" : "Comum"} • HP:{" "}
                        {npcItem.hitPointsMax}
                      </div>
                    </div>
                  </div>

                  {selectedSourceNpcId === npcItem.id && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-purple-400">
                      <Check size={13} aria-hidden="true" />
                      <span>Selecionado</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={handleImportFromLibrary}
              className="space-y-4 pt-2 border-t border-gray-800"
            >
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">
                  Quantidade de Instâncias Independente
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={importQuantity}
                  onChange={(e) => setImportQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900 p-2.5 text-xs text-white"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowLibraryModal(false)}
                  className="w-1/2 rounded-xl border border-gray-800 bg-gray-900 py-2.5 text-xs font-semibold text-gray-300 hover:bg-gray-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!selectedSourceNpcId || isImporting}
                  className="w-1/2 rounded-xl bg-purple-600 py-2.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-50"
                >
                  {isImporting ? "Importando..." : `Adicionar ao Mundo (${importQuantity})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
