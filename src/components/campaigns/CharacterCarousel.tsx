"use client";

import { useEffect, useRef } from "react";
import { X, Zap } from "lucide-react";
import type { RosterActor } from "@/components/campaigns/ActorOverlay";
import type { CombatSessionState } from "@/lib/engine";

type CharacterCarouselProps = {
  actors: RosterActor[];
  combatState?: CombatSessionState | null;
  onSelect: (actor: RosterActor) => void;
  onRemove?: (actorId: string, kind: string) => void;
  isMissing?: boolean;
};

export function CharacterCarousel({
  actors,
  combatState,
  onSelect,
  onRemove,
  isMissing = false,
}: CharacterCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeCardRef = useRef<HTMLDivElement>(null);

  // Ordena os atores se houver um combate ativo
  const sortedActors = [...actors];
  const activeCombatantId =
    combatState?.active && combatState.combatants.length > 0
      ? combatState.combatants[combatState.currentTurnIndex]?.id
      : null;

  if (combatState?.active && combatState.combatants.length > 0) {
    const combatantMap = new Map(combatState.combatants.map((c) => [c.id, c]));
    sortedActors.sort((a, b) => {
      const iniA = combatantMap.get(a.id)?.initiative ?? 0;
      const iniB = combatantMap.get(b.id)?.initiative ?? 0;
      return iniB - iniA;
    });
  }

  // Centraliza o card do combatente ativo suavemente quando o turno muda
  useEffect(() => {
    if (activeCardRef.current && scrollRef.current) {
      activeCardRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [activeCombatantId]);

  const scroll = (direction: "left" | "right") => {
    if (scrollRef.current) {
      const scrollAmount = 300;
      scrollRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth",
      });
    }
  };

  if (actors.length === 0) {
    return (
      <div
        className={`flex h-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-4 text-center ${
          isMissing ? "border-zinc-800 bg-[#0d0e11]/60" : "border-gray-800"
        }`}
      >
        <p
          className={`text-xs font-semibold ${isMissing ? "font-mono text-zinc-400" : "text-purple-400"}`}
        >
          {isMissing ? "📋 Nenhum Habitante Registrado" : "⚡ Mesa Vazia"}
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex h-full items-center">
      {sortedActors.length > 3 && (
        <button
          onClick={() => scroll("left")}
          className="absolute left-1 z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-800/90 text-lg text-white shadow-lg hover:bg-gray-700"
        >
          ‹
        </button>
      )}

      <div
        ref={scrollRef}
        className="flex items-center gap-4 overflow-x-auto px-6 scrollbar-hide w-full py-4"
        style={{ scrollbarWidth: "none" }}
      >
        {sortedActors.map((actor) => {
          const isCombatActive = Boolean(combatState?.active);
          const combatant = isCombatActive
            ? combatState?.combatants.find((c) => c.id === actor.id)
            : null;
          const isActiveTurn = isCombatActive && activeCombatantId === actor.id;

          const hpPercent = Math.min(
            100,
            Math.max(0, (actor.hitPoints / Math.max(actor.hitPointsMax, 1)) * 100),
          );
          const manaPercent = Math.min(
            100,
            Math.max(0, (actor.manaPoints / Math.max(actor.manaPointsMax, 1)) * 100),
          );

          return (
            <div
              key={`${actor.kind}-${actor.id}`}
              ref={isActiveTurn ? activeCardRef : null}
              className={`group relative shrink-0 transition-all duration-300 rounded-xl overflow-hidden border ${
                isMissing
                  ? "w-56 border-zinc-800 bg-[#121316] hover:border-amber-600/70"
                  : isActiveTurn
                    ? "w-60 border-accent bg-secondary-card ring-2 ring-accent z-10 shadow-[0_0_20px_var(--accent-glow)]"
                    : isCombatActive
                      ? "w-52 opacity-75 border-secondary-border bg-secondary-card/80 hover:opacity-100"
                      : "w-56 border-secondary-border bg-secondary-card hover:border-accent"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(actor)}
                className="w-full p-2.5 text-left cursor-pointer"
              >
                {/* Topo: Avatar + Nome/Badges + Meta */}
                <div className="flex items-center gap-2.5">
                  {actor.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={actor.imageUrl}
                      alt={actor.name}
                      className="h-10 w-10 shrink-0 rounded-lg object-cover border border-dominant-border"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-dominant-container border border-dominant-border text-sm font-bold text-secondary-muted">
                      {actor.name.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0 pr-5">
                      <p className="truncate text-xs font-bold text-secondary-pure">{actor.name}</p>
                      {isMissing ? (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-mono font-bold tracking-wider uppercase ${
                            actor.status === "missing"
                              ? "bg-red-950/90 text-red-400 border border-red-700/60"
                              : "bg-emerald-950/90 text-emerald-400 border border-emerald-700/60"
                          }`}
                        >
                          {actor.status === "missing" ? "DESAPARECIDO" : "ATIVO"}
                        </span>
                      ) : (
                        actor.kind === "npc" && (
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                              actor.npcType === "enemy"
                                ? "bg-rose-500/15 text-rose-400 border border-rose-500/40"
                                : "bg-dominant-container text-secondary-muted border border-dominant-border"
                            }`}
                          >
                            {actor.npcType === "enemy" ? "Inimigo" : "NPC"}
                          </span>
                        )
                      )}
                    </div>

                    {isMissing ? (
                      <p className="mt-0.5 text-[9px] font-mono text-zinc-400 truncate tracking-wide">
                        REGISTRO CIVIL
                      </p>
                    ) : (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold text-secondary-muted">
                          Nv {actor.level}
                        </span>
                        {combatant && (
                          <span className="rounded bg-accent/15 border border-accent/40 px-1 py-0.5 text-[9px] font-bold text-accent-hover">
                            Ini: {combatant.initiative}
                          </span>
                        )}
                        {combatant && (
                          <div className="flex items-center gap-0.5" aria-label="Ações restantes">
                            {[1, 2, 3].map((num) => (
                              <span
                                key={num}
                                className={`h-1.5 w-1.5 rounded-full ${
                                  num <= combatant.actionsRemaining
                                    ? "bg-accent-vibrant"
                                    : "bg-dominant-dark"
                                }`}
                              />
                            ))}
                          </div>
                        )}
                        {isActiveTurn && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-accent px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white animate-pulse">
                            <Zap size={10} className="fill-current" />
                            TURNO ATIVO
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Base: Barras compactas de HP e MP (MP apenas quando manaPointsMax > 0) */}
                {!isMissing && (
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-dominant-dark">
                        <div
                          className="h-full rounded-full bg-rose-500"
                          style={{ width: `${hpPercent}%` }}
                        />
                      </div>
                      <span className="shrink-0 text-[10px] tabular-nums text-secondary-muted">
                        HP {actor.hitPoints}/{actor.hitPointsMax}
                      </span>
                    </div>

                    {actor.manaPointsMax > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-dominant-dark">
                          <div
                            className="h-full rounded-full bg-blue-500"
                            style={{ width: `${manaPercent}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[10px] tabular-nums text-secondary-muted">
                          MP {actor.manaPoints}/{actor.manaPointsMax}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </button>

              {onRemove && !isCombatActive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(actor.id, actor.kind);
                  }}
                  className="absolute right-1.5 top-1.5 z-20 hidden h-5 w-5 items-center justify-center rounded border border-secondary-border bg-dominant-container text-secondary-muted hover:border-rose-500/60 hover:bg-rose-500/20 hover:text-rose-400 group-hover:flex cursor-pointer"
                  title={isMissing ? "Remover do dossiê" : "Remover da mesa"}
                  aria-label={isMissing ? "Remover do dossiê" : "Remover da mesa"}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {sortedActors.length > 3 && (
        <button
          onClick={() => scroll("right")}
          className="absolute right-1 z-20 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-800/90 text-lg text-white shadow-lg hover:bg-gray-700"
        >
          ›
        </button>
      )}
    </div>
  );
}
