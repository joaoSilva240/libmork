"use client";

import {
  ChevronDown,
  ChevronRight,
  Clock,
  DoorClosed,
  DoorOpen,
  Map as MapIcon,
  Settings,
  Store,
} from "lucide-react";
import type { Establishment, World } from "@/types";
import { modulesForScene, type ActiveScene } from "@/lib/scenes/sceneConfig";
import { sanitizeTimeOfDay, type WorldTimeOfDay } from "@/lib/worlds/worldTime";
import { WorldTimeSlider } from "./WorldTimeSlider";
import { EstablishmentAccordionCard } from "./EstablishmentAccordionCard";

type MasterWorldsPanelProps = {
  campaignId?: string;
  isMissing: boolean;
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

const ATMOSPHERE_OVERLAY: Record<WorldTimeOfDay, string> = {
  morning: "from-amber-950/90 via-dominant-deep/85 to-amber-900/55",
  afternoon: "from-dominant-deep/90 via-dominant-deep/80 to-sky-950/55",
  night: "from-indigo-950/95 via-dominant-deep/90 to-slate-950/80",
};

const ATMOSPHERE_CARD_BORDER: Record<WorldTimeOfDay, string> = {
  morning: "border-amber-500/40",
  afternoon: "border-accent/50",
  night: "border-indigo-500/50",
};

/**
 * Painel de Mundos & Cenas de Investigação do Escudo (aba "worlds" do
 * mediaPanel, issue #89 + Remodelagem Mundos Fase B).
 */
export function MasterWorldsPanel({
  campaignId,
  isMissing,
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
  isUpdatingTime = false,
  onChangeWorldTime,
  onSyncEstablishmentsSchedule,
  onBulkToggleEstablishments,
  className = "",
  activeScene = null,
}: MasterWorldsPanelProps) {
  const selectedWorldEstablishments = establishments;
  const activeWorld = worlds.find((w) => w.id === selectedWorldId) ?? worlds[0] ?? null;
  const activeTimeOfDay = sanitizeTimeOfDay(activeWorld?.timeOfDay);
  const openCount = selectedWorldEstablishments.filter((est) => est.isOpen).length;

  return (
    <div
      className={`relative h-full w-full overflow-y-auto p-2 ${
        isMissing ? "border-zinc-800 bg-[#0e0f12] font-mono" : "bg-secondary-card"
      } ${className}`}
    >
      <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-secondary-muted">
        {isMissing ? "Cenas / Locais de Investigação" : "Mundos"}
      </h3>

      {worldError && (
        <div className="mb-2 rounded-lg border border-red-800 bg-red-900/30 p-2 text-xs text-red-300">
          {worldError}
        </div>
      )}

      {worlds.length === 0 ? (
        <p className="mb-2 text-sm text-secondary-muted">
          {isMissing ? "Nenhum local de investigação criado ainda." : "Nenhum mundo criado ainda."}
        </p>
      ) : (
        <div className="mb-2 space-y-1.5">
          {/* Seletor compacto em pílulas quando há múltiplos mundos */}
          {worlds.length > 1 && (
            <div
              className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="group"
              aria-label={isMissing ? "Selecionar cena ativa" : "Selecionar mundo ativo"}
            >
              {worlds.map((world) => {
                const isSelected = activeWorld?.id === world.id;
                return (
                  <button
                    key={world.id}
                    type="button"
                    data-testid={`world-selector-pill-${world.id}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectWorld(world.id)}
                    className={`shrink-0 max-w-[140px] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? isMissing
                          ? "border-rose-500 bg-rose-950/70 text-rose-200"
                          : "border-accent bg-accent/20 text-accent-hover"
                        : isMissing
                          ? "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                          : "border-secondary-border bg-dominant-deep text-secondary-muted hover:text-secondary-pure"
                    }`}
                  >
                    {world.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Cartão Vivo do Mundo Ativo (compacto) */}
          {activeWorld && (
            <div
              data-testid="active-world-card"
              className={`relative overflow-hidden rounded-lg border p-2 bg-cover bg-center transition-colors ${
                isMissing
                  ? "border-rose-600/80 bg-rose-950/30 ring-1 ring-rose-500/40"
                  : `${ATMOSPHERE_CARD_BORDER[activeTimeOfDay]} bg-dominant-deep ring-1 ring-accent/30`
              }`}
              style={
                activeWorld.coverUrl
                  ? { backgroundImage: `url(${activeWorld.coverUrl})` }
                  : undefined
              }
            >
              {activeWorld.coverUrl ? (
                <div
                  className={`absolute inset-0 bg-gradient-to-br pointer-events-none ${
                    isMissing
                      ? "from-zinc-950/95 via-zinc-950/85 to-rose-950/70"
                      : ATMOSPHERE_OVERLAY[activeTimeOfDay]
                  }`}
                />
              ) : (
                !isMissing && (
                  <div
                    className={`absolute inset-0 bg-gradient-to-br opacity-45 pointer-events-none ${ATMOSPHERE_OVERLAY[activeTimeOfDay]}`}
                  />
                )
              )}

              <div className="relative z-10">
                <div className="flex items-center justify-between gap-1.5">
                  <h4 className="min-w-0 flex-1 text-xs font-bold text-secondary-pure truncate drop-shadow-xs">
                    {activeWorld.name}
                  </h4>

                  {selectedWorldId === activeWorld.id && (
                    <span className="sr-only">Selecionado</span>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    {activeWorld.mapUrl && (
                      <span
                        title="Possui mapa"
                        aria-label="Possui mapa"
                        className={`inline-flex items-center justify-center rounded border p-0.5 ${
                          isMissing
                            ? "border-rose-700/60 bg-rose-950/70 text-rose-300"
                            : "border-accent/40 bg-dominant-deep/75 text-accent-hover"
                        }`}
                      >
                        <MapIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </span>
                    )}

                    {!isMissing && selectedWorldEstablishments.length > 0 && (
                      <span
                        data-testid="world-establishments-open-count"
                        title={`${openCount} de ${selectedWorldEstablishments.length} abertos`}
                        className="inline-flex items-center gap-0.5 rounded-full border border-emerald-700/50 bg-emerald-950/70 px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-emerald-300"
                      >
                        <Store className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                        <span>
                          {openCount}/{selectedWorldEstablishments.length}
                        </span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenWorld(activeWorld);
                      }}
                      className={`rounded-md p-1 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isMissing
                          ? "bg-rose-800 hover:bg-rose-700 text-white"
                          : "bg-accent hover:bg-accent-hover text-white"
                      }`}
                      title="Abrir Detalhes do Local (NPCs, Encontros)"
                      aria-label={
                        isMissing
                          ? `Ver cena de ${activeWorld.name}`
                          : `Ver detalhes de ${activeWorld.name}`
                      }
                    >
                      <Settings size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {activeWorld.description && (
                  <p className="mt-0.5 text-[11px] text-secondary-offwhite/90 line-clamp-1 drop-shadow-xs">
                    {activeWorld.description}
                  </p>
                )}

                {!isMissing && onChangeWorldTime && (
                  <WorldTimeSlider
                    timeOfDay={activeTimeOfDay}
                    dayNumber={activeWorld.dayNumber ?? 1}
                    disabled={isUpdatingTime}
                    onChange={(nextPeriod, nextDay) =>
                      onChangeWorldTime(activeWorld.id, nextPeriod, nextDay)
                    }
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== Estabelecimentos do Mundo Selecionado (apenas regras padrão d20) ===== */}
      {!isMissing &&
        selectedWorldId &&
        modulesForScene(activeScene).establishments !== "hidden" && (
          <div className="rounded-lg border border-secondary-border bg-secondary-card p-2 mt-2">
            <button
              type="button"
              onClick={onToggleEstablishmentsExpanded}
              className="mb-1.5 flex w-full items-center justify-between font-semibold text-xs text-secondary-pure cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                {isEstablishmentsExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <Store className="h-3.5 w-3.5 shrink-0 text-accent-hover" aria-hidden="true" />
                <span>Estabelecimentos</span>
              </span>
              <span className="text-[10px] font-normal tabular-nums text-accent-hover">
                ({selectedWorldEstablishments.length})
              </span>
            </button>

            <div
              className={`grid transition-all duration-200 ${
                isEstablishmentsExpanded
                  ? "grid-rows-[1fr] opacity-100"
                  : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="overflow-hidden">
                {isEstablishmentsExpanded && (
                  <>
                    {selectedWorldEstablishments.length === 0 ? (
                      <p className="text-xs text-secondary-muted italic">
                        Nenhum estabelecimento neste mundo.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {(onSyncEstablishmentsSchedule || onBulkToggleEstablishments) && (
                          <div className="flex items-center justify-end gap-1">
                            {onSyncEstablishmentsSchedule && (
                              <button
                                type="button"
                                data-testid="establishments-sync-schedule"
                                disabled={isUpdatingTime}
                                onClick={onSyncEstablishmentsSchedule}
                                title="Aplicar horário cravado do período atual"
                                className="inline-flex items-center gap-1 rounded border border-secondary-border bg-dominant-deep px-2 py-0.5 text-[10px] font-semibold text-secondary-offwhite hover:border-accent hover:text-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>Auto</span>
                              </button>
                            )}
                            {onBulkToggleEstablishments && (
                              <>
                                <button
                                  type="button"
                                  data-testid="establishments-open-all"
                                  disabled={isUpdatingTime}
                                  onClick={() => onBulkToggleEstablishments(true)}
                                  title="Abrir todos os estabelecimentos"
                                  className="inline-flex items-center gap-1 rounded border border-emerald-800/70 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-900/70 disabled:opacity-50 transition-colors cursor-pointer"
                                >
                                  <DoorOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span>Abrir</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid="establishments-close-all"
                                  disabled={isUpdatingTime}
                                  onClick={() => onBulkToggleEstablishments(false)}
                                  title="Fechar todos os estabelecimentos"
                                  className="inline-flex items-center gap-1 rounded border border-secondary-border bg-dominant-container px-2 py-0.5 text-[10px] font-semibold text-secondary-muted hover:text-secondary-pure disabled:opacity-50 transition-colors cursor-pointer"
                                >
                                  <DoorClosed className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span>Fechar</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        <div className="space-y-1.5">
                          {selectedWorldEstablishments.map((est) => (
                            <EstablishmentAccordionCard
                              key={est.id}
                              establishment={est}
                              worldId={selectedWorldId}
                              campaignId={campaignId}
                              currentTimeOfDay={activeTimeOfDay}
                              onToggleOpen={onToggleEstablishment}
                              onUpdateEstablishment={onUpdateEstablishment}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
