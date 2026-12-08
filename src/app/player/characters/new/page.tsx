"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Radiation, Swords } from "lucide-react";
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
      <div className="mx-auto w-full max-w-6xl py-6 px-4">
        <div className="mb-8 text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-secondary-pure tracking-tight">
            A qual sistema este personagem pertence?
          </h2>
          <p className="mt-2 text-sm text-secondary-muted">
            Escolha as regras e o estilo de jogo para iniciar a criação da sua ficha.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
          {/* Card A: Libmork Clássico (d20) */}
          <div
            onClick={() => setSelectedSystem("libmork")}
            className="group relative cursor-pointer overflow-hidden rounded-2xl border border-gray-800 bg-gray-900/70 p-6 transition-all hover:border-purple-500 hover:bg-gray-900 hover:shadow-[0_0_25px_rgba(147,51,234,0.2)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="rounded-full bg-purple-950/80 border border-purple-800/60 px-3 py-1 text-xs font-bold text-purple-300">
                  Fantasia Clássica
                </span>
                <span className="text-2xl">⚔️</span>
              </div>
              <h2 className="text-xl font-bold text-white group-hover:text-purple-300 transition-colors">
                Libmork Clássico (d20)
              </h2>
              <p className="mt-2 text-xs text-gray-400 leading-relaxed">
                Crie seu herói com atributos clássicos (FOR, DES, CON, INT, SAB, CAR), raças e
                ancestralidades, classes customizadas, magias, perícias e progressão por níveis.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-gray-800/80 pt-4">
              <span className="text-xs text-gray-500 font-medium">Wizard passo a passo</span>
              <span className="text-xs font-bold text-purple-400 group-hover:translate-x-1 transition-transform">
                Criar Personagem →
              </span>
            </div>
          </div>

          {/* Card B: MISSING — Edição ZERO (Horror Analógico) */}
          <div
            onClick={() => setSelectedSystem("missing_zero")}
            className="group relative cursor-pointer overflow-hidden rounded-2xl border border-zinc-800 bg-[#0e0f11] p-6 transition-all hover:border-rose-600 hover:bg-zinc-950 hover:shadow-[0_0_25px_rgba(225,29,72,0.2)] flex flex-col justify-between font-mono"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="rounded-full bg-rose-950/80 border border-rose-800/60 px-3 py-1 text-xs font-bold text-rose-300">
                  Horror Analógico
                </span>
                <span className="text-2xl">📼</span>
              </div>
              <h2 className="text-xl font-bold text-zinc-100 group-hover:text-rose-400 transition-colors">
                MISSING — Edição ZERO (Horror Analógico)
              </h2>
              <p className="mt-2 text-xs text-zinc-400 leading-relaxed font-sans">
                Sistema minimalista baseado em dados d6. Crie um Habitante com registro pautado de
                memórias, slots de equipamento oficiais e mecânicas de esquecimento e desaparecimento.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-zinc-800/80 pt-4">
              <span className="text-xs text-zinc-500 font-medium">Registro Pautado // 2d6</span>
              <span className="text-xs font-bold text-rose-400 group-hover:translate-x-1 transition-transform">
                Criar Habitante →
              </span>
            </div>
          </div>

          {/* Card C: Fallout 2d20 (Sobrevivência Pós-Apocalíptica) */}
          <div
            onClick={() => setSelectedSystem("fallout_2d20")}
            className="group relative cursor-pointer overflow-hidden rounded-2xl border border-[#266db8] bg-[#072242] p-6 transition-all hover:border-[#ffc200] hover:bg-[#0c3260] hover:shadow-[0_0_25px_rgba(255,194,0,0.22)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="rounded-full bg-[#0c3260] border border-[#d49b00]/70 px-3 py-1 text-xs font-bold text-[#ffc200]">
                  Pós-Apocalíptico
                </span>
                <Radiation size={22} className="text-[#ffc200]" />
              </div>
              <h2
                style={{ fontFamily: "var(--font-overseer), 'Overseer', sans-serif" }}
                className="text-2xl tracking-wide font-bold text-[#ffc200] group-hover:text-[#efdd6f] transition-colors"
              >
                Fallout 2d20 (Pip-Boy)
              </h2>
              <p className="mt-2 text-xs text-[#b8d4f2] leading-relaxed font-sans">
                Sistema oficial 2d20 da Modiphius. Distribua atributos S.P.E.C.I.A.L., escolha suas 3
                Tag Skills, gerencie radiação, membros e Action Points no Pip-Boy 3000.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-[#1f5d9e] pt-4">
              <span className="text-xs text-[#b8d4f2] font-medium">RobCo Pip-Boy // 2d20</span>
              <span className="text-xs font-bold text-[#ffc200] group-hover:translate-x-1 transition-transform">
                Criar Sobrevivente →
              </span>
            </div>
          </div>

          {/* Card D: Pathfinder 2e (Fantasia Heroica) */}
          <div
            onClick={() => setSelectedSystem("pf2e")}
            className="group relative cursor-pointer overflow-hidden rounded-2xl border border-gray-800 bg-gray-900/70 p-6 transition-all hover:border-purple-500 hover:bg-gray-900 hover:shadow-[0_0_25px_rgba(147,51,234,0.2)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="rounded-full bg-purple-950/80 border border-purple-800/60 px-3 py-1 text-xs font-bold text-purple-300">
                  Fantasia Heroica
                </span>
                <Swords size={22} className="text-purple-400" />
              </div>
              <h2 className="text-xl font-bold text-white group-hover:text-purple-300 transition-colors">
                Pathfinder 2e
              </h2>
              <p className="mt-2 text-xs text-gray-400 leading-relaxed">
                Criação guiada em 4 passos: ancestralidade e herança, antecedente, classe e os 4
                aumentos livres de nível 1, com atributos canônicos e ranks de proficiência TEML.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-gray-800/80 pt-4">
              <span className="text-xs text-gray-500 font-medium">Ancestralidade // d20 TEML</span>
              <span className="text-xs font-bold text-purple-400 group-hover:translate-x-1 transition-transform">
                Criar Personagem →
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
