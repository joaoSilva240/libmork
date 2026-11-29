"use client";

// =============================================================================
// Libmork — Escudo do Mestre: card de recursos do Fallout 2d20
// AP da Equipe, AP do Supervisor e Radiação em uma aba do painel de mídia.
// =============================================================================

import { useState } from "react";
import {
  Biohazard,
  ChevronDown,
  Minus,
  Plus,
  Radiation,
  ShieldAlert,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { RadiationConditionChip } from "@/components/systems/fallout/RadiationConditionChip";
import { useFalloutAP } from "@/hooks/useFalloutAP";
import { RADIATION_STEPS, useFalloutRadiation } from "@/hooks/useFalloutRadiation";
import { getCharacterRadiation, isRadiationImmune } from "@/lib/systems/fallout/rules";
import { FALLOUT_ORIGIN_CONFIGS } from "@/lib/systems/fallout/origins";

type MasterFalloutPanelProps = {
  campaignId: string;
  className?: string;
};

const STEP_BUTTON =
  "flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-bold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

export function MasterFalloutPanel({ campaignId, className = "" }: MasterFalloutPanelProps) {
  const ap = useFalloutAP(campaignId);
  const rad = useFalloutRadiation(campaignId);
  const [targetsOpen, setTargetsOpen] = useState(true);

  return (
    <div
      data-testid="fallout-shield-panel"
      className={`relative h-full w-full overflow-hidden bg-dominant-deep text-secondary-pure font-mono ${className}`}
    >
      <div className="relative h-full w-full space-y-2.5 overflow-y-auto p-3 text-xs">
        <div className="flex items-center justify-between gap-2 border-b border-dominant-border pb-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-secondary-pure">
            <Radiation size={14} className="text-accent-vibrant" />
            Recursos 2d20
          </span>
          <span className="shrink-0 rounded border border-accent/50 bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent-hover">
            Vault-Tec
          </span>
        </div>

        {/* AP da Equipe */}
        <section
          data-testid="fallout-ap-card"
          className="rounded-lg border border-accent/40 bg-secondary-card p-2.5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-accent-hover">
              <Zap size={12} className="fill-current text-accent-vibrant" />
              AP Equipe
            </span>
            <span
              data-testid="card-party-ap"
              className="text-base font-bold leading-none text-secondary-pure"
            >
              {ap.partyAP}
              <span className="text-[11px] text-secondary-muted">/{ap.maxAP}</span>
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-1"
              aria-label={`Pontos de Ação da equipe: ${ap.partyAP} de ${ap.maxAP}`}
            >
              {Array.from({ length: ap.maxAP }).map((_, i) => (
                <span
                  key={i}
                  className={`h-3 w-3 rounded-full border transition-all ${
                    i < ap.partyAP
                      ? "border-accent-vibrant bg-accent-vibrant shadow-[0_0_8px_var(--accent-glow)]"
                      : "border-secondary-border bg-dominant-dark"
                  }`}
                />
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={ap.partyAP <= 0 || ap.isUpdating}
                onClick={() => void ap.updateAP(-1, 0)}
                title="Gastar 1 AP da Equipe"
                aria-label="Gastar 1 AP da Equipe"
                className="flex h-6 w-6 items-center justify-center rounded border border-secondary-border bg-dominant-container text-secondary-pure hover:border-accent hover:text-accent-vibrant cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                disabled={ap.partyAP >= ap.maxAP || ap.isUpdating}
                onClick={() => void ap.updateAP(1, 0)}
                title="Adicionar 1 AP à Equipe"
                aria-label="Adicionar 1 AP à Equipe"
                className="flex h-6 w-6 items-center justify-center rounded border border-secondary-border bg-dominant-container text-secondary-pure hover:border-accent hover:text-accent-vibrant cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus size={12} />
              </button>
            </div>
          </div>
        </section>

        {/* AP do Supervisor */}
        <section
          data-testid="fallout-overseer-card"
          className="rounded-lg border border-secondary-border bg-secondary-card p-2.5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-secondary-offwhite">
              <ShieldAlert size={12} className="text-rose-400" />
              AP Supervisor
            </span>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={ap.overseerAP <= 0 || ap.isUpdating}
                onClick={() => void ap.updateAP(0, -1)}
                title="Gastar 1 AP do Supervisor"
                aria-label="Gastar 1 AP do Supervisor"
                className="flex h-6 w-6 items-center justify-center rounded border border-secondary-border bg-dominant-container text-secondary-pure hover:border-rose-400/70 hover:text-rose-400 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Minus size={12} />
              </button>
              <span
                data-testid="card-overseer-ap"
                className="min-w-[1.5rem] text-center text-base font-bold leading-none text-secondary-pure"
              >
                {ap.overseerAP}
              </span>
              <button
                type="button"
                disabled={ap.isUpdating}
                onClick={() => void ap.updateAP(0, 1)}
                title="Adicionar 1 AP ao Supervisor"
                aria-label="Adicionar 1 AP ao Supervisor"
                className="flex h-6 w-6 items-center justify-center rounded border border-secondary-border bg-dominant-container text-secondary-pure hover:border-rose-400/70 hover:text-rose-400 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus size={12} />
              </button>
            </div>
          </div>
        </section>

        {/* Radiação */}
        <section
          data-testid="fallout-radiation-card"
          className="rounded-lg border border-secondary-border bg-secondary-card p-2.5 text-secondary-offwhite shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-secondary-pure">
              <Biohazard size={12} className="text-accent-vibrant" />
              Radiação
            </span>
            <span className="shrink-0 text-[10px] font-bold text-secondary-muted">
              {rad.selectedCount}/{rad.vulnerable.length} alvos
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <span className="text-[9px] uppercase tracking-wider text-secondary-muted">Média</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-dominant-border bg-dominant-dark">
              <div
                className="h-full bg-rose-500 transition-all duration-300"
                style={{ width: `${rad.averagePercent}%` }}
              />
            </div>
            <span className="text-[10px] font-bold text-secondary-pure">{rad.averagePercent}%</span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-1.5">
            <div
              role="group"
              aria-label="Intensidade do pulso"
              className="flex items-center gap-0.5 rounded border border-dominant-border bg-dominant-dark p-0.5"
            >
              {RADIATION_STEPS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => rad.setStep(value)}
                  aria-pressed={rad.step === value}
                  aria-label={`Pulso de ${value} RAD`}
                  title={`Aplicar ${value} RAD por clique`}
                  className={`cursor-pointer rounded px-1.5 py-1 text-[10px] font-bold transition-colors ${
                    rad.step === value
                      ? "bg-accent-dark text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={rad.selectedCount === 0 || rad.isApplying}
                onClick={() => void rad.applyDelta(-1)}
                title={`Remover ${rad.step} RAD (RadAway)`}
                aria-label={`Reduzir ${rad.step} de radiação`}
                className={`${STEP_BUTTON} h-7 px-2.5 border-emerald-500/40 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25`}
              >
                <Minus size={12} />
                <span>{rad.step}</span>
              </button>
              <button
                type="button"
                disabled={rad.selectedCount === 0 || rad.isApplying}
                onClick={() => void rad.applyDelta(1)}
                title={`Aplicar ${rad.step} RAD`}
                aria-label={`Aumentar ${rad.step} de radiação`}
                className={`${STEP_BUTTON} h-7 px-2.5 border-rose-500/40 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25`}
              >
                <Plus size={12} />
                <span>{rad.step}</span>
              </button>
            </div>
          </div>

          <div className="mt-2 rounded border border-dominant-border bg-dominant-dark/70">
            <div className="flex items-center justify-between gap-1 border-b border-dominant-border px-1.5 py-1">
              <button
                type="button"
                onClick={() => {
                  if (!targetsOpen) void rad.reloadRoster();
                  setTargetsOpen((prev) => !prev);
                }}
                aria-expanded={targetsOpen}
                aria-controls="fallout-radiation-targets"
                className="flex cursor-pointer items-center gap-1 py-0.5 text-[10px] font-bold uppercase tracking-wider text-secondary-offwhite transition-colors hover:text-secondary-pure"
              >
                <Users size={11} />
                Alvos
                <ChevronDown
                  size={11}
                  className={`transition-transform ${targetsOpen ? "rotate-180" : ""}`}
                />
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={rad.selectAll}
                  className="cursor-pointer rounded border border-secondary-border bg-dominant-container px-1.5 py-0.5 text-[9px] font-bold text-secondary-offwhite transition-colors hover:border-accent hover:text-secondary-pure"
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={rad.clearSelection}
                  className="cursor-pointer rounded border border-secondary-border bg-dominant-container px-1.5 py-0.5 text-[9px] font-bold text-secondary-offwhite transition-colors hover:border-accent hover:text-secondary-pure"
                >
                  Limpar
                </button>
              </div>
            </div>

            {targetsOpen &&
              (rad.isLoading ? (
                <p className="px-2 py-3 text-center text-[10px] italic text-secondary-muted">
                  Carregando sobreviventes…
                </p>
              ) : rad.targets.length === 0 ? (
                <p className="px-2 py-3 text-center text-[10px] italic text-secondary-muted">
                  Nenhum sobrevivente vinculado a esta campanha.
                </p>
              ) : (
                <ul
                  id="fallout-radiation-targets"
                  className="max-h-52 space-y-1 overflow-y-auto p-1.5"
                >
                  {rad.targets.map((target) => {
                    const immune = isRadiationImmune(target.origin);
                    const condition = getCharacterRadiation(target);
                    const checked = rad.selectedIds.includes(target.id);

                    return (
                      <li key={target.id}>
                        <label
                          className={`flex items-start gap-1.5 rounded border px-1.5 py-1 transition-colors ${
                            immune
                              ? "border-emerald-500/30 bg-emerald-500/10 opacity-80"
                              : checked
                                ? "cursor-pointer border-accent/60 bg-accent/10"
                                : "cursor-pointer border-dominant-border bg-secondary-card/80 hover:border-secondary-border"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked && !immune}
                            disabled={immune}
                            onChange={() => rad.toggleTarget(target.id)}
                            aria-label={`Selecionar ${target.name}`}
                            className="mt-0.5 accent-accent disabled:cursor-not-allowed"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1">
                              <span className="truncate text-[11px] font-bold text-secondary-pure">
                                {target.name}
                              </span>
                              {immune ? (
                                <span className="flex shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase text-emerald-400">
                                  <ShieldCheck size={9} />
                                  Imune
                                </span>
                              ) : (
                                <span className="shrink-0 text-[10px] font-bold text-secondary-offwhite">
                                  {condition.radiation} RAD
                                </span>
                              )}
                            </span>
                            {immune ? (
                              <span className="mt-0.5 block truncate text-[9px] text-secondary-muted">
                                {FALLOUT_ORIGIN_CONFIGS[target.origin]?.label ?? target.origin}
                              </span>
                            ) : (
                              <span className="mt-0.5 flex items-center justify-between gap-1">
                                <RadiationConditionChip condition={condition} />
                                <span className="shrink-0 text-[9px] text-secondary-muted">
                                  PV {target.hpCurrent}/{condition.effectiveMaxHp}
                                </span>
                              </span>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ))}
          </div>

          {rad.feedback && (
            <p
              data-testid="radiation-feedback"
              role="status"
              className={`mt-2 rounded border px-2 py-1 text-[10px] font-semibold ${
                rad.feedback.tone === "ok"
                  ? "border-accent/50 bg-accent/15 text-secondary-pure"
                  : "border-rose-500/50 bg-rose-500/15 text-rose-400"
              }`}
            >
              {rad.feedback.text}
            </p>
          )}
        </section>

        {ap.error && (
          <p
            data-testid="fallout-ap-error"
            role="status"
            className="rounded border border-rose-500/50 bg-rose-500/15 px-2 py-1 text-[10px] font-semibold text-rose-400"
          >
            {ap.error}
          </p>
        )}
      </div>
    </div>
  );
}
