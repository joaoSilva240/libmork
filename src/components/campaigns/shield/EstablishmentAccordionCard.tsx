"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Beer,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Hammer,
  Infinity as InfinityIcon,
  Lock,
  Minus,
  Moon,
  Plus,
  Sparkles,
  Store,
  Sun,
  Sunrise,
  Trash2,
} from "lucide-react";
import type { Establishment } from "@/types";
import { useSocket } from "@/context/SocketContext";
import {
  TIME_OF_DAY_META,
  TRUST_MAX,
  TRUST_MIN,
  WORLD_TIME_PERIODS,
  clampTrustLevel,
  computeEstablishmentPrice,
  getTrustMeta,
  sanitizeManualOverride,
  sanitizeOpenPeriods,
  type TrustTone,
  type WorldTimeOfDay,
} from "@/lib/worlds/worldTime";

export type EstablishmentInventoryItem = {
  id: string;
  establishmentId: string;
  contentType: string;
  contentId?: string | null;
  name: string;
  description?: string | null;
  priceGold: number;
  stock: number;
};

export type EstablishmentAccordionCardProps = {
  establishment: Establishment;
  worldId: string;
  campaignId?: string;
  currentTimeOfDay: WorldTimeOfDay;
  onToggleOpen: (est: Establishment) => void;
  onUpdateEstablishment?: (updated: Establishment) => void;
};

function useOptionalSocket() {
  try {
    return useSocket();
  } catch {
    return null;
  }
}

function EstablishmentIcon({ type, className }: { type?: string | null; className: string }) {
  const normalized = (type ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (
    normalized.includes("blacksmith") ||
    normalized.includes("ferreiro") ||
    normalized.includes("forja")
  ) {
    return <Hammer className={className} aria-hidden="true" />;
  }
  if (
    normalized.includes("tavern") ||
    normalized.includes("bar") ||
    normalized.includes("inn") ||
    normalized.includes("estalagem")
  ) {
    return <Beer className={className} aria-hidden="true" />;
  }
  if (
    normalized.includes("alchemy") ||
    normalized.includes("alquimia") ||
    normalized.includes("boticario") ||
    normalized.includes("potion")
  ) {
    return <FlaskConical className={className} aria-hidden="true" />;
  }
  if (
    normalized.includes("temple") ||
    normalized.includes("templo") ||
    normalized.includes("igreja") ||
    normalized.includes("hospital")
  ) {
    return <Sparkles className={className} aria-hidden="true" />;
  }
  if (
    normalized.includes("magic") ||
    normalized.includes("arcano") ||
    normalized.includes("biblioteca")
  ) {
    return <BookOpen className={className} aria-hidden="true" />;
  }
  return <Store className={className} aria-hidden="true" />;
}

const TRUST_TONE_BADGE: Record<TrustTone, string> = {
  hostile: "border-rose-700/70 bg-rose-950/70 text-rose-300",
  distrustful: "border-amber-700/70 bg-amber-950/70 text-amber-300",
  neutral: "border-secondary-border bg-dominant-container text-secondary-muted",
  trusted: "border-emerald-700/60 bg-emerald-950/60 text-emerald-300",
  allied: "border-emerald-500/70 bg-emerald-950/80 text-emerald-200",
};

const TRUST_STEPS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] as const;

const PERIOD_ICON = {
  morning: Sunrise,
  afternoon: Sun,
  night: Moon,
} as const;

const PERIOD_ACTIVE_STYLE: Record<WorldTimeOfDay, string> = {
  morning: "border-amber-400/70 bg-amber-500/20 text-amber-300",
  afternoon: "border-yellow-400/70 bg-yellow-500/20 text-yellow-300",
  night: "border-indigo-400/70 bg-indigo-500/25 text-indigo-200",
};

function formatTrustModifier(percentDelta: number): string {
  if (percentDelta < 0) return `${Math.abs(percentDelta)}% desc.`;
  if (percentDelta > 0) return `${percentDelta}% ágio`;
  return "0%";
}

export function EstablishmentAccordionCard({
  establishment,
  worldId,
  campaignId,
  currentTimeOfDay,
  onToggleOpen,
  onUpdateEstablishment,
}: EstablishmentAccordionCardProps) {
  const socketCtx = useOptionalSocket();
  const [isExpanded, setIsExpanded] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  // Estado da prateleira inline (lazy-load na 1ª expansão)
  const [inventory, setInventory] = useState<EstablishmentInventoryItem[]>([]);
  const [hasLoadedInventory, setHasLoadedInventory] = useState(false);
  const [isLoadingInventory, setIsLoadingInventory] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Mini-formulário inline de adicionar produto
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("10");
  const [newInfiniteStock, setNewInfiniteStock] = useState(true);
  const [newStock, setNewStock] = useState("3");
  const [newContentType, setNewContentType] = useState<"items" | "spells" | "skills">("items");
  const [isAddingItem, setIsAddingItem] = useState(false);

  const openPeriods = sanitizeOpenPeriods(establishment.openPeriods) ?? [];
  const manualOverride = sanitizeManualOverride(establishment.manualOverride);
  const trustLevel = clampTrustLevel(establishment.trustLevel ?? 0);
  const trustMeta = getTrustMeta(trustLevel);
  const isOpen = Boolean(establishment.isOpen);

  const emitInventoryUpdated = useCallback(() => {
    if (!campaignId) return;
    socketCtx?.socket?.emit("establishment-inventory-updated", {
      campaignId,
      worldId,
      establishmentId: establishment.id,
    });
  }, [campaignId, establishment.id, socketCtx, worldId]);

  const loadInventory = useCallback(async () => {
    setIsLoadingInventory(true);
    setInventoryError(null);
    try {
      const res = await fetch(
        `/api/worlds/${worldId}/establishments/${establishment.id}/inventory`,
        {
          credentials: "include",
        },
      );
      const json = await res.json();
      if (res.ok && Array.isArray(json.data)) {
        setInventory(json.data);
      } else {
        setInventoryError(json.error || "Erro ao carregar mercadorias");
      }
    } catch {
      setInventoryError("Erro de conexão ao carregar mercadorias.");
    } finally {
      setIsLoadingInventory(false);
      setHasLoadedInventory(true);
    }
  }, [establishment.id, worldId]);

  useEffect(() => {
    if (isExpanded && !hasLoadedInventory) {
      void loadInventory();
    }
  }, [hasLoadedInventory, isExpanded, loadInventory]);

  const patchEstablishment = async (payload: Record<string, unknown>, notifyInventory = false) => {
    setIsBusy(true);
    try {
      const res = await fetch(`/api/worlds/${worldId}/establishments/${establishment.id}/toggle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok && json.data) {
        onUpdateEstablishment?.(json.data as Establishment);
        if (notifyInventory) {
          emitInventoryUpdated();
        }
      }
    } catch {
      // resiliente
    } finally {
      setIsBusy(false);
    }
  };

  const handleTogglePeriod = (period: WorldTimeOfDay) => {
    const exists = openPeriods.includes(period);
    const nextSet = new Set<WorldTimeOfDay>(openPeriods);
    if (exists) {
      nextSet.delete(period);
    } else {
      nextSet.add(period);
    }
    const nextPeriods = WORLD_TIME_PERIODS.filter((p) => nextSet.has(p));
    void patchEstablishment({ openPeriods: nextPeriods, manualOverride: "auto" });
  };

  const handleResetOverride = () => {
    void patchEstablishment({ manualOverride: "auto" });
  };

  const handleTrustChange = (nextLevel: number) => {
    const clamped = clampTrustLevel(nextLevel);
    if (clamped === trustLevel) return;
    void patchEstablishment({ trustLevel: clamped }, true);
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    setIsAddingItem(true);
    setInventoryError(null);
    try {
      const stockValue = newInfiniteStock ? -1 : Math.max(0, Number(newStock) || 0);
      const priceValue = Math.max(0, Number(newPrice) || 0);

      const res = await fetch(
        `/api/worlds/${worldId}/establishments/${establishment.id}/inventory`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            name: trimmed,
            priceGold: priceValue,
            stock: stockValue,
            contentType: newContentType,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.data) {
        setInventoryError(json.error || "Erro ao adicionar produto");
        return;
      }

      setInventory((prev) => [json.data as EstablishmentInventoryItem, ...prev]);
      setNewName("");
      setNewPrice("10");
      setShowAddForm(false);
      emitInventoryUpdated();
    } catch {
      setInventoryError("Erro de conexão ao adicionar produto.");
    } finally {
      setIsAddingItem(false);
    }
  };

  const handleUpdateStock = async (item: EstablishmentInventoryItem, nextStock: number) => {
    const safeStock = nextStock < 0 ? -1 : Math.max(0, nextStock);
    setBusyItemId(item.id);
    setInventoryError(null);
    try {
      const res = await fetch(
        `/api/worlds/${worldId}/establishments/${establishment.id}/inventory/${item.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ stock: safeStock }),
        },
      );
      const json = await res.json();
      if (res.ok && json.data) {
        setInventory((prev) =>
          prev.map((inv) => (inv.id === item.id ? (json.data as EstablishmentInventoryItem) : inv)),
        );
        emitInventoryUpdated();
      } else {
        setInventoryError(json.error || "Erro ao atualizar estoque");
      }
    } catch {
      setInventoryError("Erro de conexão ao atualizar estoque.");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    setBusyItemId(itemId);
    setInventoryError(null);
    try {
      const res = await fetch(
        `/api/worlds/${worldId}/establishments/${establishment.id}/inventory/${itemId}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      if (res.ok) {
        setInventory((prev) => prev.filter((inv) => inv.id !== itemId));
        emitInventoryUpdated();
      } else {
        setInventoryError("Erro ao remover produto");
      }
    } catch {
      setInventoryError("Erro de conexão ao remover produto.");
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div
      data-testid={`est-card-${establishment.id}`}
      className={`rounded-lg border transition-colors ${
        isOpen
          ? "border-emerald-800/50 bg-dominant-deep"
          : "border-dominant-border bg-dominant-deep/80"
      }`}
    >
      {/* Camada 1: Cabeçalho compacto + Switch tátil (irmãos, sem aninhar <button>) */}
      <div className="p-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid={`est-expand-${establishment.id}`}
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer group"
          >
            {isExpanded ? (
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 text-secondary-muted group-hover:text-secondary-pure"
                aria-hidden="true"
              />
            ) : (
              <ChevronRight
                className="h-3.5 w-3.5 shrink-0 text-secondary-muted group-hover:text-secondary-pure"
                aria-hidden="true"
              />
            )}
            <EstablishmentIcon
              type={establishment.type}
              className={`h-3.5 w-3.5 shrink-0 ${
                isOpen ? "text-emerald-400" : "text-secondary-muted"
              }`}
            />
            <span className="truncate text-xs font-semibold text-secondary-pure group-hover:text-accent-hover">
              {establishment.name}
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isOpen}
            data-testid={`est-switch-${establishment.id}`}
            aria-label={`${isOpen ? "Fechar" : "Abrir"} ${establishment.name}`}
            title={isOpen ? "Aberto — clique para fechar" : "Fechado — clique para abrir"}
            onClick={() => onToggleOpen(establishment)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              isOpen
                ? "border-emerald-500/70 bg-emerald-600"
                : "border-secondary-border bg-dominant-container"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                isOpen ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {/* Linha 2 (Camada 1): 3 botões só-ícone de Horário clicáveis + Override + Confiança */}
        <div className="mt-1.5 flex items-center justify-between gap-1.5 pl-5 text-[10px]">
          <div className="flex items-center gap-1">
            <div
              className="inline-flex items-center gap-0.5"
              role="group"
              aria-label={`Horário de funcionamento de ${establishment.name}`}
            >
              {WORLD_TIME_PERIODS.map((period) => {
                const Icon = PERIOD_ICON[period];
                const label = TIME_OF_DAY_META[period].label;
                const active = openPeriods.includes(period);
                const isNow = period === currentTimeOfDay;
                const actionHint = active
                  ? `${label}: aberto — clique para fechar`
                  : `${label}: fechado — clique para abrir`;

                return (
                  <button
                    key={period}
                    type="button"
                    data-testid={`est-period-${establishment.id}-${period}`}
                    aria-pressed={active}
                    aria-label={actionHint}
                    title={actionHint}
                    disabled={isBusy}
                    onClick={() => handleTogglePeriod(period)}
                    className={`inline-flex h-5 w-6 items-center justify-center rounded border transition-colors disabled:opacity-50 cursor-pointer ${
                      active
                        ? `${PERIOD_ACTIVE_STYLE[period]} ${isNow ? "ring-1 ring-accent/60" : ""}`
                        : "border-secondary-border/60 bg-dominant-container/40 text-secondary-muted/45 hover:border-secondary-border hover:text-secondary-pure"
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {manualOverride !== "auto" && (
              <button
                type="button"
                data-testid={`est-reset-override-${establishment.id}`}
                disabled={isBusy}
                onClick={handleResetOverride}
                aria-label="Override manual — voltar ao horário automático"
                title="Override manual — clique para voltar ao horário automático"
                className="inline-flex h-5 items-center gap-0.5 rounded border border-amber-600/50 bg-amber-950/60 px-1 text-[9px] font-semibold text-amber-300 hover:bg-amber-900/70 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <span
                  data-testid={`est-manual-badge-${establishment.id}`}
                  className="inline-flex items-center"
                >
                  <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title="Expandir confiança e mercadorias"
            aria-label={`Expandir confiança e mercadorias de ${establishment.name}`}
            className="inline-flex items-center gap-1 shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
          >
            <span
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-semibold leading-none tabular-nums ${TRUST_TONE_BADGE[trustMeta.tone]}`}
            >
              {trustMeta.percentDelta === 0
                ? "0%"
                : `${trustMeta.percentDelta > 0 ? "+" : ""}${trustMeta.percentDelta}%`}
            </span>

            {hasLoadedInventory && (
              <span className="text-[10px] text-secondary-muted tabular-nums">
                · {inventory.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Camada 2: Corpo expandido com Legenda de Horário, Confiança e Mercadorias Inline */}
      {isExpanded && (
        <div
          data-testid={`est-body-${establishment.id}`}
          className="space-y-2.5 border-t border-dominant-border/80 bg-secondary-card/40 p-2 text-xs"
        >
          {/* Legenda compacta de horário */}
          <p className="text-[10px] text-secondary-muted">
            {openPeriods.length > 0
              ? `Abre: ${openPeriods.map((p) => TIME_OF_DAY_META[p].label).join(", ")}${
                  manualOverride !== "auto" ? " · Override manual" : ""
                }`
              : "Sem horário cravado — marque os ícones acima"}
          </p>

          {/* Seção 1: Termômetro de Confiança (-50% a +50%) */}
          <div className="space-y-1.5 border-t border-dominant-border/60 pt-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
                Confiança
              </span>
              <span
                data-testid={`est-trust-label-${establishment.id}`}
                className="text-[10px] font-semibold tabular-nums text-secondary-pure"
              >
                {trustMeta.label} · {formatTrustModifier(trustMeta.percentDelta)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid={`est-trust-dec-${establishment.id}`}
                disabled={isBusy || trustLevel <= TRUST_MIN}
                onClick={() => handleTrustChange(trustLevel - 1)}
                aria-label={`Reduzir confiança de ${establishment.name}`}
                className="shrink-0 rounded border border-secondary-border bg-dominant-deep px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-rose-300 hover:border-rose-500 disabled:opacity-40 cursor-pointer"
              >
                -10%
              </button>

              <div
                className="grid flex-1 grid-cols-11 gap-0.5"
                role="group"
                aria-label="Nível de confiança"
              >
                {TRUST_STEPS.map((step) => {
                  const isSelected = step === trustLevel;
                  const isFilled =
                    trustLevel === 0
                      ? step === 0
                      : trustLevel > 0
                        ? step > 0 && step <= trustLevel
                        : step < 0 && step >= trustLevel;

                  const barColor = isSelected
                    ? "bg-accent ring-1 ring-white/50"
                    : isFilled
                      ? trustLevel > 0
                        ? "bg-emerald-500/80"
                        : "bg-rose-500/80"
                      : "bg-dominant-container hover:bg-secondary-border";

                  return (
                    <button
                      key={step}
                      type="button"
                      data-testid={`est-trust-step-${establishment.id}-${step}`}
                      disabled={isBusy}
                      onClick={() => handleTrustChange(step)}
                      aria-label={`Definir confiança para ${step}`}
                      title={`Confiança ${step > 0 ? `+${step}` : step}`}
                      className={`h-3 rounded-xs transition-colors cursor-pointer disabled:opacity-50 ${barColor}`}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                data-testid={`est-trust-inc-${establishment.id}`}
                disabled={isBusy || trustLevel >= TRUST_MAX}
                onClick={() => handleTrustChange(trustLevel + 1)}
                aria-label={`Aumentar confiança de ${establishment.name}`}
                className="shrink-0 rounded border border-secondary-border bg-dominant-deep px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-300 hover:border-emerald-500 disabled:opacity-40 cursor-pointer"
              >
                +10%
              </button>
            </div>
          </div>

          {/* Seção 3: Prateleira de Mercadorias Inline */}
          <div className="space-y-1.5 border-t border-dominant-border/60 pt-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-secondary-muted tabular-nums">
                Mercadorias ({inventory.length})
              </span>
              <button
                type="button"
                data-testid={`est-add-item-toggle-${establishment.id}`}
                onClick={() => setShowAddForm((prev) => !prev)}
                className="inline-flex items-center gap-0.5 rounded border border-accent/50 bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-hover hover:bg-accent/25 transition-colors cursor-pointer"
              >
                <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Produto</span>
              </button>
            </div>

            {showAddForm && (
              <form
                data-testid={`est-add-item-form-${establishment.id}`}
                onSubmit={(e) => void handleAddItem(e)}
                className="space-y-1.5 rounded-lg border border-secondary-border bg-dominant-deep p-2"
              >
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome do produto..."
                  aria-label="Nome do produto"
                  className="w-full rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[11px] text-secondary-pure placeholder:text-secondary-muted outline-none focus:border-accent"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="Ouro"
                    aria-label="Preço em ouro"
                    className="w-full rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[11px] tabular-nums text-secondary-pure outline-none focus:border-accent"
                  />
                  <select
                    value={newContentType}
                    onChange={(e) =>
                      setNewContentType(e.target.value as "items" | "spells" | "skills")
                    }
                    aria-label="Tipo de produto"
                    className="w-full rounded border border-secondary-border bg-secondary-card px-1.5 py-1 text-[11px] text-secondary-pure outline-none focus:border-accent"
                  >
                    <option value="items">Item</option>
                    <option value="spells">Magia</option>
                    <option value="skills">Perícia</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1 text-[10px] text-secondary-offwhite cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newInfiniteStock}
                      onChange={(e) => setNewInfiniteStock(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-secondary-border accent-accent"
                    />
                    <InfinityIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Infinito</span>
                  </label>

                  {!newInfiniteStock && (
                    <input
                      type="number"
                      min={0}
                      value={newStock}
                      onChange={(e) => setNewStock(e.target.value)}
                      aria-label="Estoque"
                      className="w-16 rounded border border-secondary-border bg-secondary-card px-1.5 py-0.5 text-[11px] tabular-nums text-secondary-pure outline-none focus:border-accent"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={isAddingItem || !newName.trim()}
                    className="ml-auto rounded bg-accent px-2 py-1 text-[10px] font-bold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                  >
                    {isAddingItem ? "..." : "Adicionar"}
                  </button>
                </div>
              </form>
            )}

            {inventoryError && <p className="text-[10px] text-red-400">{inventoryError}</p>}

            {isLoadingInventory ? (
              <p className="text-[10px] text-secondary-muted">Carregando mercadorias...</p>
            ) : inventory.length === 0 ? (
              <p className="text-[10px] text-secondary-muted italic">
                Nenhuma mercadoria cadastrada.
              </p>
            ) : (
              <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                {inventory.map((item) => {
                  const basePrice = Number(item.priceGold) || 0;
                  const effectivePrice = computeEstablishmentPrice(basePrice, trustLevel);
                  const isInfinite = item.stock < 0;
                  const isOutOfStock = item.stock === 0;
                  const itemDisabled = busyItemId === item.id;

                  return (
                    <div
                      key={item.id}
                      data-testid={`est-item-${item.id}`}
                      className="flex items-center justify-between gap-1.5 rounded border border-dominant-border bg-dominant-deep px-2 py-1"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-[11px] font-medium text-secondary-pure">
                            {item.name}
                          </span>
                          {isOutOfStock && (
                            <span className="shrink-0 rounded bg-rose-950/80 border border-rose-700/60 px-1 py-0.2 text-[9px] font-bold text-rose-300">
                              Esgotado
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] tabular-nums">
                          {effectivePrice !== basePrice && (
                            <span
                              data-testid={`est-item-base-price-${item.id}`}
                              className="line-through text-secondary-muted"
                            >
                              {basePrice}g
                            </span>
                          )}
                          <span
                            data-testid={`est-item-final-price-${item.id}`}
                            className="font-bold text-amber-300"
                          >
                            {effectivePrice}g
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          data-testid={`est-item-stock-dec-${item.id}`}
                          disabled={itemDisabled || isInfinite || isOutOfStock}
                          onClick={() => void handleUpdateStock(item, item.stock - 1)}
                          aria-label={`Diminuir estoque de ${item.name}`}
                          className="rounded border border-secondary-border bg-secondary-card p-0.5 text-secondary-muted hover:text-secondary-pure disabled:opacity-30 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span
                          data-testid={`est-item-stock-val-${item.id}`}
                          className="min-w-[20px] text-center text-[10px] font-semibold tabular-nums text-secondary-pure"
                        >
                          {isInfinite ? (
                            <InfinityIcon
                              className="mx-auto h-3 w-3 text-accent-hover"
                              aria-hidden="true"
                            />
                          ) : (
                            item.stock
                          )}
                        </span>
                        <button
                          type="button"
                          data-testid={`est-item-stock-inc-${item.id}`}
                          disabled={itemDisabled}
                          onClick={() =>
                            void handleUpdateStock(item, isInfinite ? 1 : item.stock + 1)
                          }
                          aria-label={`Aumentar estoque de ${item.name}`}
                          className="rounded border border-secondary-border bg-secondary-card p-0.5 text-secondary-muted hover:text-secondary-pure disabled:opacity-30 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          data-testid={`est-item-stock-inf-${item.id}`}
                          disabled={itemDisabled}
                          onClick={() => void handleUpdateStock(item, isInfinite ? 1 : -1)}
                          aria-label={`Alternar estoque infinito de ${item.name}`}
                          title={
                            isInfinite
                              ? "Mudar para estoque limitado (1)"
                              : "Mudar para estoque infinito"
                          }
                          className={`rounded border p-0.5 transition-colors disabled:opacity-30 cursor-pointer ${
                            isInfinite
                              ? "border-accent bg-accent/20 text-accent-hover"
                              : "border-secondary-border bg-secondary-card text-secondary-muted hover:text-secondary-pure"
                          }`}
                        >
                          <InfinityIcon className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          data-testid={`est-item-delete-${item.id}`}
                          disabled={itemDisabled}
                          onClick={() => void handleDeleteItem(item.id)}
                          aria-label={`Remover ${item.name}`}
                          title="Remover produto"
                          className="rounded p-0.5 text-secondary-muted hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
