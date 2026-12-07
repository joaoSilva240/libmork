"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Coins, Minus, Moon, Store, Sun, Sunrise, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useSocket } from "@/context/SocketContext";
import {
  TIME_OF_DAY_META,
  computeEstablishmentPrice,
  getTrustMeta,
  sanitizeTimeOfDay,
  type TrustTone,
  type WorldTimeOfDay,
} from "@/lib/worlds/worldTime";

export interface MarketplaceOverlayProps {
  campaignId?: string;
  characterId?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  description?: string | null;
  contentType: string;
  priceGold: number;
  stock: number;
  establishmentName?: string;
  trustLevel?: number;
}

interface OpenEstablishmentEntry {
  id: string;
  name: string;
  worldId: string;
  trustLevel: number;
}

interface WorldTimeState {
  timeOfDay: WorldTimeOfDay;
  dayNumber?: number;
}

function renderTimeOfDayIcon(timeOfDay: WorldTimeOfDay, size = 12) {
  if (timeOfDay === "morning") {
    return <Sunrise size={size} aria-hidden="true" className="text-amber-400 shrink-0" />;
  }
  if (timeOfDay === "afternoon") {
    return <Sun size={size} aria-hidden="true" className="text-yellow-400 shrink-0" />;
  }
  return <Moon size={size} aria-hidden="true" className="text-indigo-300 shrink-0" />;
}

function getTrustBadgeClasses(tone: TrustTone): string {
  switch (tone) {
    case "allied":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    case "trusted":
      return "border-teal-500/40 bg-teal-500/15 text-teal-300";
    case "distrustful":
      return "border-amber-500/40 bg-amber-500/15 text-amber-300";
    case "hostile":
      return "border-rose-500/40 bg-rose-500/15 text-rose-300";
    default:
      return "border-dominant-border bg-dominant-surface text-secondary-muted";
  }
}

export function MarketplaceOverlay({ campaignId, characterId }: MarketplaceOverlayProps) {
  const { socket } = useSocket();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(true);
  const [openEstablishments, setOpenEstablishments] = useState<OpenEstablishmentEntry[]>([]);
  const [worldTime, setWorldTime] = useState<WorldTimeState | null>(null);
  const [catalog, setCatalog] = useState<InventoryItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [isBuying, setIsBuying] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Busca inicial de estabelecimentos abertos
  const checkOpenEstablishments = useCallback(async () => {
    if (!campaignId) return;
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/worlds`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        const worlds = data.data || [];
        const openEsts: OpenEstablishmentEntry[] = [];
        let activeWorldTime: WorldTimeState | null = null;
        let fallbackWorldTime: WorldTimeState | null = null;

        for (const world of worlds) {
          const parsedWorldTime: WorldTimeState | null = world.timeOfDay
            ? {
                timeOfDay: sanitizeTimeOfDay(world.timeOfDay),
                dayNumber: typeof world.dayNumber === "number" ? world.dayNumber : undefined,
              }
            : null;
          if (!fallbackWorldTime && parsedWorldTime) {
            fallbackWorldTime = parsedWorldTime;
          }

          const estRes = await fetch(`/api/worlds/${world.id}/establishments`, {
            credentials: "include",
          });
          if (estRes.ok) {
            const estData = await estRes.json();
            const estList = (estData.data || []).filter((e: { isOpen?: boolean }) => e.isOpen);
            if (estList.length > 0 && !activeWorldTime && parsedWorldTime) {
              activeWorldTime = parsedWorldTime;
            }
            for (const openEst of estList) {
              openEsts.push({
                id: openEst.id,
                name: openEst.name,
                worldId: world.id,
                trustLevel: typeof openEst.trustLevel === "number" ? openEst.trustLevel : 0,
              });
            }
          }
        }

        setWorldTime(activeWorldTime ?? fallbackWorldTime);
        if (openEsts.length > 0) {
          setOpenEstablishments(openEsts);
          setIsOpen(true);
        } else {
          setOpenEstablishments([]);
          setIsOpen(false);
        }
      }
    } catch {
      // Ignora erro inicial
    }
  }, [campaignId]);

  useEffect(() => {
    checkOpenEstablishments();
  }, [checkOpenEstablishments]);

  // Escuta WebSocket
  useEffect(() => {
    if (!socket || !campaignId) return;

    const handleStatus = (payload: {
      campaignId: string;
      establishment: { id: string; name: string; worldId?: string; trustLevel?: number };
      isOpen: boolean;
      trustLevel?: number;
    }) => {
      if (payload.campaignId === campaignId) {
        const resolvedTrust =
          typeof payload.trustLevel === "number"
            ? payload.trustLevel
            : typeof payload.establishment.trustLevel === "number"
              ? payload.establishment.trustLevel
              : undefined;

        setOpenEstablishments((prev) => {
          let updated: OpenEstablishmentEntry[];
          if (payload.isOpen) {
            const exists = prev.some((e) => e.id === payload.establishment.id);
            if (exists) {
              updated = prev.map((e) =>
                e.id === payload.establishment.id
                  ? {
                      ...e,
                      name: payload.establishment.name || e.name,
                      trustLevel: resolvedTrust ?? e.trustLevel,
                    }
                  : e,
              );
            } else {
              updated = [
                ...prev,
                {
                  id: payload.establishment.id,
                  name: payload.establishment.name,
                  worldId: payload.establishment.worldId || "",
                  trustLevel: resolvedTrust ?? 0,
                },
              ];
            }
          } else {
            updated = prev.filter((e) => e.id !== payload.establishment.id);
          }

          if (updated.length > 0) {
            setIsOpen(true);
          } else {
            setIsOpen(false);
          }

          return updated;
        });
      }
    };

    const handleWorldTimeUpdated = (payload: {
      campaignId: string;
      worldId?: string;
      timeOfDay?: WorldTimeOfDay;
      dayNumber?: number;
    }) => {
      if (payload.campaignId !== campaignId) return;
      if (payload.timeOfDay) {
        setWorldTime({
          timeOfDay: sanitizeTimeOfDay(payload.timeOfDay),
          dayNumber: typeof payload.dayNumber === "number" ? payload.dayNumber : undefined,
        });
      }
      void checkOpenEstablishments();
    };

    const handleInventoryUpdated = (payload: {
      campaignId: string;
      worldId?: string;
      establishmentId?: string;
    }) => {
      if (payload.campaignId !== campaignId) return;
      void checkOpenEstablishments();
    };

    socket.on("establishment-status-updated", handleStatus);
    socket.on("world-time-updated", handleWorldTimeUpdated);
    socket.on("establishment-inventory-updated", handleInventoryUpdated);
    return () => {
      socket.off("establishment-status-updated", handleStatus);
      socket.off("world-time-updated", handleWorldTimeUpdated);
      socket.off("establishment-inventory-updated", handleInventoryUpdated);
    };
  }, [socket, campaignId, checkOpenEstablishments]);

  // Carrega inventário de todos os estabelecimentos abertos
  useEffect(() => {
    if (openEstablishments.length === 0) {
      setCatalog([]);
      return;
    }

    let cancelled = false;

    async function loadCatalog() {
      setIsLoadingCatalog(true);
      try {
        const results = await Promise.all(
          openEstablishments.map(async (est) => {
            const res = await fetch(
              `/api/worlds/${est.worldId || "dummy"}/establishments/${est.id}/inventory`,
              { credentials: "include" },
            );
            if (res.ok) {
              const data = await res.json();
              const items: InventoryItem[] = (data.data || []).map((item: InventoryItem) => ({
                ...item,
                establishmentName: est.name,
                trustLevel: est.trustLevel,
              }));
              return items;
            }
            return [];
          }),
        );
        if (!cancelled) {
          setCatalog(results.flat());
        }
      } catch {
        // Ignora erro
      } finally {
        if (!cancelled) {
          setIsLoadingCatalog(false);
        }
      }
    }

    loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [openEstablishments]);

  const handleBuy = async (item: InventoryItem) => {
    if (!characterId || !campaignId) return;
    setIsBuying(item.id);
    setMessage(null);

    try {
      const res = await fetch(`/api/campaigns/${campaignId}/establishments/buy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ characterId, inventoryItemId: item.id }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || "Erro ao efetuar compra.", isError: true });
        return;
      }

      setCatalog((prev) =>
        prev.map((entry) =>
          entry.id === item.id && entry.stock > 0
            ? { ...entry, stock: entry.stock - 1 }
            : entry,
        ),
      );
      setMessage({ text: data.message || `Item "${item.name}" comprado!` });
    } catch {
      setMessage({ text: "Erro de conexão ao comprar.", isError: true });
    } finally {
      setIsBuying(null);
    }
  };

  if (!isOpen || openEstablishments.length === 0) return null;

  const getMarketTitle = () => {
    if (openEstablishments.length === 1) {
      return openEstablishments[0].name;
    }
    if (openEstablishments.length <= 3) {
      return openEstablishments.map((e) => e.name).join(", ");
    }
    return `Mercados (${openEstablishments.length})`;
  };

  const worldTimeBadge = worldTime ? (
    <span
      data-testid="marketplace-world-time"
      className="inline-flex items-center gap-1 rounded-full border border-dominant-border bg-dominant-deep/90 px-2 py-0.5 text-[10px] font-semibold text-secondary-muted shrink-0"
    >
      {renderTimeOfDayIcon(worldTime.timeOfDay, 11)}
      <span>{TIME_OF_DAY_META[worldTime.timeOfDay].label}</span>
      {typeof worldTime.dayNumber === "number" && (
        <span className="tabular-nums text-secondary-muted/80">• Dia {worldTime.dayNumber}</span>
      )}
    </span>
  ) : null;

  if (isMinimized) {
    return (
      <div className="fixed top-4 right-4 z-50">
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="border border-emerald-500/40 bg-secondary-card/95 text-xs text-secondary-pure px-3.5 py-1.5 rounded-full shadow-lg backdrop-blur-md hover:bg-dominant-surface transition-all flex items-center gap-2 cursor-pointer"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
          <Store size={13} aria-hidden="true" className="text-accent shrink-0" />
          <span>Mercado: {getMarketTitle()}</span>
          {worldTimeBadge}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed top-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-96 max-h-[85vh] z-50 flex flex-col rounded-2xl border border-dominant-border bg-secondary-card/95 p-4 shadow-2xl backdrop-blur-md text-secondary-pure animate-in fade-in slide-in-from-top-2">
      <div className="flex items-start justify-between gap-2 border-b border-dominant-border pb-2.5 mb-3 shrink-0">
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="font-bold text-sm text-accent flex items-center gap-1.5 truncate pr-1">
            <Store size={15} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{getMarketTitle()}</span>
            <span className="text-[10px] font-semibold text-emerald-400 shrink-0">(Aberto)</span>
          </h3>
          {worldTimeBadge}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="rounded-md p-1 text-secondary-muted hover:bg-dominant-surface hover:text-secondary-pure transition-colors cursor-pointer"
            title="Minimizar"
            aria-label="Minimizar"
          >
            <Minus size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="rounded-md p-1 text-secondary-muted hover:bg-dominant-surface hover:text-secondary-pure transition-colors cursor-pointer"
            title="Fechar"
            aria-label="Fechar"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`mb-3 rounded-lg border p-2 text-xs font-semibold shrink-0 ${
            message.isError
              ? "border-rose-500/40 bg-rose-950/60 text-rose-300"
              : "border-emerald-500/40 bg-emerald-950/60 text-emerald-300"
          }`}
        >
          {message.text}
        </div>
      )}

      {isLoadingCatalog ? (
        <div className="flex justify-center py-4">
          <Spinner size="sm" />
        </div>
      ) : catalog.length === 0 ? (
        <p className="text-xs text-secondary-muted py-2 italic text-center">
          Nenhum produto à venda no momento.
        </p>
      ) : (
        <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
          {catalog.map((item) => {
            const effectivePrice = computeEstablishmentPrice(item.priceGold, item.trustLevel ?? 0);
            const trustMeta = getTrustMeta(item.trustLevel ?? 0);
            const hasPriceModifier = effectivePrice !== item.priceGold;
            const percentSign = trustMeta.percentDelta > 0 ? "+" : "";

            return (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl border border-dominant-border bg-dominant-deep/85 p-2.5 text-xs gap-2"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {item.establishmentName && (
                      <span className="rounded bg-accent/15 border border-accent/30 px-1.5 py-0.5 text-[9px] font-bold text-accent shrink-0">
                        [{item.establishmentName}]
                      </span>
                    )}
                    <span className="font-bold text-secondary-pure truncate">{item.name}</span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-semibold tabular-nums">
                      <Coins size={12} aria-hidden="true" className="shrink-0" />
                      <span>{effectivePrice} Ouro</span>
                    </span>

                    {hasPriceModifier && (
                      <span className="text-[10px] text-secondary-muted line-through tabular-nums">
                        {item.priceGold}
                      </span>
                    )}

                    {trustMeta.clamped !== 0 && (
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold leading-none ${getTrustBadgeClasses(
                          trustMeta.tone,
                        )}`}
                      >
                        {trustMeta.label} ({percentSign}
                        {trustMeta.percentDelta}%)
                      </span>
                    )}

                    {item.stock > 0 && (
                      <span className="text-[10px] text-secondary-muted tabular-nums">
                        • {item.stock} disp.
                      </span>
                    )}

                    {item.stock === 0 && (
                      <span className="text-[10px] font-semibold text-rose-400">• Esgotado</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleBuy(item)}
                  disabled={isBuying === item.id || item.stock === 0}
                  className="rounded-lg bg-accent px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 shrink-0 transition-opacity cursor-pointer"
                >
                  {isBuying === item.id ? (
                    <Spinner size="sm" />
                  ) : item.stock === 0 ? (
                    "Esgotado"
                  ) : (
                    "Comprar"
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
