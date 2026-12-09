"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, CassetteTape, Radiation, Shield, Swords } from "lucide-react";
import { PlayerHeader, PLAYER_HEADER_OFFSET_CLASS } from "@/components/player/PlayerHeader";
import { CharacterWizard } from "@/components/characters/CharacterWizard";
import { MissingHabitantCreateForm } from "@/components/systems/missing/MissingHabitantCreateForm";
import { FalloutCharacterWizard } from "@/components/systems/fallout";
import { Pf2eCharacterWizard } from "@/components/systems/pf2e";
import { Spinner } from "@/components/ui";

type SelectableSystem = "libmork" | "missing_zero" | "fallout_2d20" | "pf2e";

function NewCharacterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const systemParam = searchParams.get("system");
  const campaignId = searchParams.get("campaignId");

  const initialSystem = systemParam
    ? systemParam === "missing" || systemParam === "missing_zero"
      ? "missing_zero"
      : systemParam === "fallout" || systemParam === "fallout_2d20"
        ? "fallout_2d20"
        : systemParam === "pf2e" || systemParam === "pathfinder"
          ? "pf2e"
          : "libmork"
    : null;

  const [selectedSystem, setSelectedSystem] = useState<SelectableSystem | null>(initialSystem);

  const content =
    selectedSystem === "libmork" ? (
      <CharacterWizard />
    ) : selectedSystem === "missing_zero" ? (
      <MissingHabitantCreateForm
        campaignId={campaignId}
        onCancel={!systemParam ? () => setSelectedSystem(null) : undefined}
      />
    ) : selectedSystem === "fallout_2d20" ? (
      <div className="mx-auto w-full max-w-5xl py-6 px-4">
        <FalloutCharacterWizard
          campaignId={campaignId}
          onSuccess={() => router.push("/player")}
          onCancel={!systemParam ? () => setSelectedSystem(null) : undefined}
        />
      </div>
    ) : selectedSystem === "pf2e" ? (
      <div className="mx-auto w-full max-w-5xl py-6 px-4">
        <Pf2eCharacterWizard
          campaignId={campaignId}
          onSuccess={() => router.push("/player")}
          onCancel={!systemParam ? () => setSelectedSystem(null) : undefined}
        />
      </div>
    ) : (
      <div className="mx-auto w-full max-w-7xl px-4 py-6 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="mb-8 text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-secondary-pure tracking-tight">
            A qual sistema este personagem pertence?
          </h2>
          <p className="mt-2 text-sm text-secondary-muted">
            Escolha as regras e o estilo de jogo para iniciar a criação da sua ficha.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-4">
          {/* Card A: Libmork Clássico (d20) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedSystem("libmork")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedSystem("libmork");
              }
            }}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-secondary-border bg-secondary-card p-6 transition-all hover:border-accent hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-dominant-deep touch-manipulation"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-xs font-bold text-accent">
                  Fantasia Clássica
                </span>
                <Swords size={22} className="text-accent" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-secondary-pure group-hover:text-accent transition-colors">
                Libmork Clássico (d20)
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-secondary-muted">
                Crie seu herói com atributos clássicos (FOR, DES, CON, INT, SAB, CAR), raças e
                ancestralidades, classes customizadas, magias, perícias e progressão por níveis.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-secondary-border pt-4">
              <span className="text-xs font-medium text-secondary-muted">Wizard passo a passo</span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-accent group-hover:translate-x-1 transition-transform">
                Criar Personagem
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* Card B: MISSING — Edição ZERO (Horror Analógico) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedSystem("missing_zero")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedSystem("missing_zero");
              }
            }}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-zinc-800 bg-[#0e0f11] p-6 font-mono transition-all hover:border-rose-600 hover:bg-zinc-950 hover:shadow-[0_0_25px_rgba(225,29,72,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-dominant-deep touch-manipulation"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="rounded-full border border-rose-800/60 bg-rose-950/80 px-3 py-1 text-xs font-bold text-rose-300">
                  Horror Analógico
                </span>
                <CassetteTape size={22} className="text-rose-400" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-zinc-100 group-hover:text-rose-400 transition-colors">
                MISSING — Edição ZERO (Horror Analógico)
              </h3>
              <p className="mt-2 font-sans text-xs leading-relaxed text-zinc-400">
                Sistema minimalista baseado em dados d6. Crie um Habitante com registro pautado de
                memórias, slots de equipamento oficiais e mecânicas de esquecimento e desaparecimento.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-zinc-800/80 pt-4">
              <span className="text-xs font-medium text-zinc-500">Registro Pautado // 2d6</span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400 group-hover:translate-x-1 transition-transform">
                Criar Habitante
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* Card C: Fallout 2d20 (Sobrevivência Pós-Apocalíptica) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedSystem("fallout_2d20")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedSystem("fallout_2d20");
              }
            }}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#266db8] bg-[#072242] p-6 transition-all hover:border-[#ffc200] hover:bg-[#0c3260] hover:shadow-[0_0_25px_rgba(255,194,0,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-dominant-deep touch-manipulation"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="rounded-full border border-[#d49b00]/70 bg-[#0c3260] px-3 py-1 text-xs font-bold text-[#ffc200]">
                  Pós-Apocalíptico
                </span>
                <Radiation size={22} className="text-[#ffc200]" aria-hidden="true" />
              </div>
              <h3
                style={{ fontFamily: "var(--font-overseer), 'Overseer', sans-serif" }}
                className="text-2xl font-bold tracking-wide text-[#ffc200] group-hover:text-[#efdd6f] transition-colors"
              >
                Fallout 2d20 (Pip-Boy)
              </h3>
              <p className="mt-2 font-sans text-xs leading-relaxed text-[#b8d4f2]">
                Sistema oficial 2d20 da Modiphius. Distribua atributos S.P.E.C.I.A.L., escolha suas 3
                Tag Skills, gerencie radiação, membros e Action Points no Pip-Boy 3000.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#1f5d9e] pt-4">
              <span className="text-xs font-medium text-[#b8d4f2]">RobCo Pip-Boy // 2d20</span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#ffc200] group-hover:translate-x-1 transition-transform">
                Criar Sobrevivente
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* Card D: Pathfinder 2e (Fantasia Heroica) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedSystem("pf2e")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedSystem("pf2e");
              }
            }}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-secondary-border bg-secondary-card p-6 transition-all hover:border-accent hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-dominant-deep touch-manipulation"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-xs font-bold text-accent">
                  Fantasia Heroica
                </span>
                <Shield size={22} className="text-accent" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-secondary-pure group-hover:text-accent transition-colors">
                Pathfinder 2e
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-secondary-muted">
                Criação guiada em 4 passos: ancestralidade e herança, antecedente, classe e os 4
                aumentos livres de nível 1, com atributos canônicos e ranks de proficiência TEML.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-secondary-border pt-4">
              <span className="text-xs font-medium text-secondary-muted">Ancestralidade // d20 TEML</span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-accent group-hover:translate-x-1 transition-transform">
                Criar Personagem
                <ArrowRight size={14} aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>
    );

  return (
    <div className={PLAYER_HEADER_OFFSET_CLASS}>
      <PlayerHeader
        title="Novo Personagem"
        subtitle="Escolha o sistema ou configure sua ficha"
        backHref={selectedSystem && !systemParam ? undefined : "/player"}
        onBack={selectedSystem && !systemParam ? () => setSelectedSystem(null) : undefined}
        backAriaLabel={selectedSystem && !systemParam ? "Escolher outro sistema" : "Voltar ao Painel"}
      />
      {content}
    </div>
  );
}

export default function NewCharacterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[300px] items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <NewCharacterContent />
    </Suspense>
  );
}
