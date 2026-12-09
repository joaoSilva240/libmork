"use client";

import React from "react";

type CharacterHeroCardProps = {
  name: string;
  imageUrl: string | null;
  bannerUrl?: string | null;
  description: string | null;
  level: number;
  xp: number;
  xpToNextLevel?: number;
  raceName: string | null;
  className: string | null;
  hideNarrative?: boolean;
};

/**
 * Frente hero off-session compartilhada entre o hub do jogador e a
 * visualização pública (somente leitura).
 * Em mobile mantém card vertical imersivo; em desktop (`lg:`) evolui para
 * cabeçalho panorâmico com retrato sobreposto, identidade e barra de XP integrados.
 */
export function CharacterHeroCard({
  name,
  imageUrl,
  bannerUrl,
  description,
  level,
  xp,
  xpToNextLevel = 100,
  raceName,
  className,
  hideNarrative = false,
}: CharacterHeroCardProps) {
  const progress = xp % xpToNextLevel;

  return (
    <div
      data-testid="character-hero-card"
      className="overflow-hidden rounded-2xl border border-secondary-border bg-secondary-card shadow-md"
    >
      {/* Banner panorâmico */}
      {bannerUrl ? (
        <div className="relative h-32 w-full overflow-hidden sm:h-44 lg:h-52">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerUrl}
            alt="Banner do personagem"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-secondary-card via-secondary-card/30 to-transparent" />
        </div>
      ) : (
        <div className="hidden h-36 w-full bg-gradient-to-r from-accent/25 via-dominant-deep to-accent/15 lg:block" />
      )}

      {/* Faixa Hero: vertical no mobile, horizontal panorâmica no desktop */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:gap-7 lg:px-7 lg:pb-6">
        {/* Retrato hero com iluminação diegética */}
        <div className="relative flex justify-center bg-gradient-to-b from-accent/20 via-dominant-deep to-secondary-card px-4 pb-0 pt-8 lg:bg-none lg:px-0 lg:pt-0 lg:-mt-20">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-accent/15 via-transparent to-transparent lg:hidden" />
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={name}
              className="relative h-56 w-44 rounded-t-lg border-4 border-accent/40 object-cover shadow-xl md:h-64 md:w-52 lg:h-56 lg:w-44 lg:rounded-xl lg:border-secondary-card lg:ring-2 lg:ring-accent/50 lg:shadow-2xl"
            />
          ) : (
            <div className="relative flex h-56 w-44 items-center justify-center rounded-t-lg border-4 border-accent/40 bg-dominant-dark text-6xl font-black text-accent shadow-xl md:h-64 md:w-52 lg:h-56 lg:w-44 lg:rounded-xl lg:border-secondary-card lg:ring-2 lg:ring-accent/50 lg:shadow-2xl">
              {name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-4 p-5 lg:min-w-0 lg:p-0 lg:pt-4">
          {/* Identidade */}
          <div className="flex flex-col items-center gap-2 text-center lg:items-start lg:text-left">
            <h2 className="text-2xl font-black tracking-tight text-secondary-pure lg:text-3xl">
              {name}
            </h2>
            <div className="flex flex-wrap items-center justify-center gap-1.5 lg:justify-start">
              {raceName && (
                <span className="rounded-full bg-accent/20 px-2.5 py-0.5 text-[11px] font-bold text-accent">
                  {raceName}
                </span>
              )}
              {className && (
                <span className="rounded-full bg-dominant-container px-2.5 py-0.5 text-[11px] font-bold text-secondary-offwhite">
                  {className}
                </span>
              )}
              <span className="rounded-full bg-dominant-container px-2.5 py-0.5 text-[11px] font-bold text-secondary-muted">
                Nível {level}
              </span>
            </div>
          </div>

          {/* Progresso de XP */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-medium text-secondary-muted">
              <span>Progresso XP</span>
              <span className="font-semibold text-secondary-pure">
                {progress} / {xpToNextLevel} XP
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-dominant-container">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent-dark to-accent-vibrant transition-all duration-300"
                style={{ width: `${(progress / xpToNextLevel) * 100}%` }}
              />
            </div>
          </div>

          {/* Narrativa embutida (usada na visualização pública / importação) */}
          {!hideNarrative && (
            <div className="rounded-lg border border-secondary-border bg-secondary-input/40 p-3.5">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
                História
              </p>
              {description ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-secondary-offwhite">
                  {description}
                </p>
              ) : (
                <p className="text-sm italic text-secondary-muted">Sem biografia ainda.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
