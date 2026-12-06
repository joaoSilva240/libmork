"use client";

import { useState } from "react";
import { ArrowLeft, RefreshCw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { ATTRIBUTES } from "@/lib/utils/constants";
import type { Attribute } from "@/lib/utils/constants";

export type PromptCharacter = {
  name: string;
  description: string;
  raceId: string | null;
  classId: string | null;
  attributes: Record<Attribute, number>;
  skills: string[];
  spells: string[];
};

type GeneratedCharacter = PromptCharacter & {
  raceName: string | null;
  className: string | null;
  skillNames: string[];
  spellNames: string[];
  equipment: string[];
};

const INSPIRATIONS = [
  "Um anão ladino rabugento que fugiu das minas com uma adaga encantada",
  "Uma elfa estudiosa que busca magia antiga para salvar sua floresta",
  "Um guerreiro impulsivo que protege qualquer pessoa em perigo",
  "Uma curandeira gentil que esconde um passado como mercenária",
];

const ATTRIBUTE_LABELS: Record<Attribute, string> = {
  forca: "Força",
  destreza: "Destreza",
  vigor: "Vigor",
  inteligencia: "Inteligência",
  empatia: "Empatia",
  sorte: "Sorte",
};

export function CharacterPromptCreator({
  campaignId,
  onBack,
  onAdjust,
}: {
  campaignId: string | null;
  onBack: () => void;
  onAdjust: (character: PromptCharacter) => void;
}) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [generated, setGenerated] = useState<GeneratedCharacter | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(retry = false) {
    setIsGenerating(true);
    setError(null);
    try {
      const response = await fetch("/api/characters/generate-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ prompt, retry }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.error || "Não foi possível gerar a ficha. Tente novamente.");
        return;
      }
      setGenerated(result.data as GeneratedCharacter);
    } catch {
      setError("Não foi possível conectar à IA. Você pode continuar pela criação guiada.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function save() {
    if (!generated) return;
    setIsSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: generated.name,
        description: generated.description,
        attributes: generated.attributes,
      };
      if (generated.raceId) payload.raceId = generated.raceId;
      if (generated.classId) payload.classId = generated.classId;
      if (generated.skills.length) payload.skills = generated.skills;
      if (generated.spells.length) payload.spells = generated.spells;
      if (campaignId) payload.campaignId = campaignId;

      const response = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.errors?.[0]?.message || result.error || "Não foi possível salvar o personagem.");
        return;
      }
      router.push(`/player/characters/${result.data.id}`);
    } catch {
      setError("Erro de conexão ao salvar. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-5xl px-2 pb-10 sm:px-6">
      <div className="mb-6 flex items-center gap-3">
        <Button variant="secondary" onClick={onBack} className="gap-2">
          <ArrowLeft size={16} /> Voltar
        </Button>
        <div>
          <h2 className="text-2xl font-bold text-white">Criar com IA</h2>
          <p className="text-sm text-gray-400">Descreva seu herói; a IA monta uma ficha usando as opções do Libmork.</p>
        </div>
      </div>

      {!generated ? (
        <div className="rounded-2xl border border-purple-900/50 bg-gray-900/70 p-5 sm:p-8">
          <label htmlFor="character-prompt" className="mb-3 block text-sm font-semibold text-white">
            Como é o personagem que você imagina?
          </label>
          <textarea
            id="character-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value.slice(0, 1600))}
            maxLength={1600}
            rows={5}
            placeholder="Conte sobre a personalidade, história, talentos e desafios do personagem..."
            className="w-full resize-y rounded-xl border border-gray-700 bg-gray-950 p-4 text-white placeholder:text-gray-500 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
          />
          <div className="mt-1 text-right text-xs text-gray-500">{prompt.length}/1600</div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-gray-400">Inspirações</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {INSPIRATIONS.map((inspiration) => (
              <button
                key={inspiration}
                type="button"
                onClick={() => setPrompt(inspiration)}
                className="rounded-full border border-gray-700 bg-gray-800 px-3 py-2 text-left text-xs text-gray-200 transition hover:border-purple-500 hover:text-white"
              >
                {inspiration}
              </button>
            ))}
          </div>
          {error && <p role="alert" className="mt-5 rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button onClick={() => void generate()} isLoading={isGenerating} disabled={prompt.trim().length < 10} className="gap-2">
              <Sparkles size={16} /> Gerar personagem
            </Button>
            <span className="text-xs text-gray-500">A geração pode levar alguns instantes.</span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-purple-900/50 bg-gray-900/70 p-5 sm:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-purple-300">Prévia do personagem</p>
              <h3 className="mt-2 text-3xl font-bold text-white">{generated.name}</h3>
              <p className="mt-1 text-sm text-gray-300">{[generated.raceName, generated.className].filter(Boolean).join(" · ") || "Aventureiro"}</p>
            </div>
            <Button variant="secondary" onClick={() => void generate(true)} isLoading={isGenerating} className="gap-2">
              <RefreshCw size={16} /> Tentar novamente
            </Button>
          </div>
          <p className="whitespace-pre-line leading-relaxed text-gray-200">{generated.description}</p>

          <div className="mt-7 grid gap-6 md:grid-cols-2">
            <div>
              <h4 className="mb-3 text-sm font-semibold text-white">Atributos · {ATTRIBUTES.reduce((sum, attribute) => sum + generated.attributes[attribute], 0)} pontos</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ATTRIBUTES.map((attribute) => (
                  <div key={attribute} className="rounded-lg border border-gray-800 bg-gray-950/70 p-3">
                    <span className="block text-xs text-gray-400">{ATTRIBUTE_LABELS[attribute]}</span>
                    <span className="text-xl font-bold text-purple-200">{generated.attributes[attribute]}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 text-sm font-semibold text-white">Perícias treinadas</h4>
                <p className="text-sm text-gray-300">{generated.skillNames.join(", ") || "Nenhuma selecionada"}</p>
              </div>
              <div>
                <h4 className="mb-2 text-sm font-semibold text-white">Magias de 1º círculo</h4>
                <p className="text-sm text-gray-300">{generated.spellNames.join(", ") || "Nenhuma selecionada"}</p>
              </div>
              <div>
                <h4 className="mb-2 text-sm font-semibold text-white">Equipamento inicial</h4>
                <p className="text-sm text-gray-300">{generated.equipment.join(", ") || "Definido pela classe"}</p>
              </div>
            </div>
          </div>

          {error && <p role="alert" className="mt-5 rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
          <div className="mt-8 flex flex-wrap justify-end gap-3 border-t border-gray-800 pt-5">
            <Button variant="secondary" onClick={() => onAdjust(generated)}>Ajustar detalhes</Button>
            <Button onClick={() => void save()} isLoading={isSaving}>Salvar personagem</Button>
          </div>
        </div>
      )}
    </section>
  );
}
