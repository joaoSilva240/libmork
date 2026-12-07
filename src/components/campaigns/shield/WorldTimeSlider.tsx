"use client";

import { ChevronRight, Moon, Sun, Sunrise } from "lucide-react";
import {
  TIME_OF_DAY_META,
  WORLD_TIME_PERIODS,
  nextTimeOfDay,
  type WorldTimeOfDay,
} from "@/lib/worlds/worldTime";

export type WorldTimeSliderProps = {
  timeOfDay: WorldTimeOfDay;
  dayNumber?: number;
  disabled?: boolean;
  onChange: (next: WorldTimeOfDay, nextDayNumber?: number) => void;
};

const PERIOD_ICON = {
  morning: Sunrise,
  afternoon: Sun,
  night: Moon,
} as const;

const PERIOD_ACTIVE_CLASSES: Record<WorldTimeOfDay, string> = {
  morning: "border-amber-400/70 bg-amber-500/20 text-amber-300 shadow-xs",
  afternoon: "border-yellow-400/70 bg-yellow-500/20 text-yellow-300 shadow-xs",
  night: "border-indigo-400/70 bg-indigo-500/25 text-indigo-200 shadow-xs",
};

/**
 * Controle atmosférico ultra-compacto (Manhã / Dia / Noite) só-ícones,
 * projetado para a coluna de gestão do Escudo (240px–380px).
 */
export function WorldTimeSlider({
  timeOfDay,
  dayNumber = 1,
  disabled = false,
  onChange,
}: WorldTimeSliderProps) {
  const safeDay = Math.max(1, dayNumber);
  const meta = TIME_OF_DAY_META[timeOfDay];

  const handleRangeChange = (rawIndex: number) => {
    const nextPeriod = WORLD_TIME_PERIODS[rawIndex] ?? "morning";
    if (nextPeriod !== timeOfDay) {
      onChange(nextPeriod, safeDay);
    }
  };

  const handleAdvance = () => {
    const { next, dayDelta } = nextTimeOfDay(timeOfDay);
    onChange(next, safeDay + dayDelta);
  };

  return (
    <div
      data-testid="world-time-control"
      className="mt-1.5 rounded-md border border-dominant-border/80 bg-dominant-deep/80 px-2 py-1.5 backdrop-blur-xs space-y-1"
    >
      {/* Linha 1: 3 ícones de período + Dia N + botão avançar só-ícone */}
      <div className="flex items-center justify-between gap-1.5">
        <div
          className="flex items-center gap-1"
          role="group"
          aria-label="Selecionar período do dia"
        >
          {WORLD_TIME_PERIODS.map((period) => {
            const item = TIME_OF_DAY_META[period];
            const Icon = PERIOD_ICON[period];
            const isActive = period === timeOfDay;

            return (
              <button
                key={period}
                type="button"
                data-testid={`world-time-btn-${period}`}
                aria-pressed={isActive}
                aria-label={item.label}
                title={item.label}
                disabled={disabled}
                onClick={() => {
                  if (period !== timeOfDay) onChange(period, safeDay);
                }}
                className={`inline-flex h-6 w-7 items-center justify-center rounded border transition-colors disabled:opacity-50 cursor-pointer ${
                  isActive
                    ? PERIOD_ACTIVE_CLASSES[period]
                    : "border-transparent bg-secondary-card/60 text-secondary-muted hover:border-secondary-border hover:text-secondary-pure"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span
            data-testid="world-day-badge"
            className="rounded border border-secondary-border bg-secondary-card px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-secondary-muted"
          >
            Dia {safeDay}
          </span>

          <button
            type="button"
            data-testid="world-time-advance"
            disabled={disabled}
            onClick={handleAdvance}
            aria-label="Avançar período do dia"
            title="Avançar período"
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-secondary-border bg-dominant-container text-secondary-pure hover:border-accent hover:text-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Linha 2: Slider tátil fino com gradiente atmosférico */}
      <div className="relative flex items-center py-0.5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-gradient-to-r from-amber-500/80 via-yellow-300/75 to-indigo-500/85"
        />
        <input
          type="range"
          min={0}
          max={2}
          step={1}
          value={meta.index}
          disabled={disabled}
          data-testid="world-time-slider"
          aria-label="Período do dia"
          onChange={(e) => handleRangeChange(Number(e.target.value))}
          className="relative z-10 h-1.5 w-full cursor-pointer appearance-none bg-transparent accent-accent disabled:cursor-not-allowed disabled:opacity-50"
        />
      </div>
    </div>
  );
}
