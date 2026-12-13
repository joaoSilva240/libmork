"use client";

// =============================================================================
// Libmork — Sistema Pathfinder 2e: Assistente de Criação
// Passos: Ancestralidade & Herança → Antecedente → Classe → 4 Aumentos Livres
// =============================================================================

import React, { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AncestryPreviewDialog,
  attributeSummary,
} from "@/components/characters/AncestryPreviewDialog";
import { getAncestryBannerArt, getAncestryBannerStyle } from "@/lib/content/ancestry-banner-art";
import { BookOpen, GraduationCap, Plus, Shield, Sparkles, Swords } from "lucide-react";
import { PF2E_ATTRIBUTES } from "@/lib/utils/constants";
import type { Pf2eAttribute } from "@/lib/utils/constants";
import { PF2E_RACES } from "@/lib/content/pf2e-races";
import type { Pf2eRaceDefinition } from "@/lib/content/pf2e-races";
import { PF2E_CLASSES } from "@/lib/content/pf2e-classes";
import type { Pf2eClassDefinition } from "@/lib/content/pf2e-classes";
import { PF2E_BACKGROUNDS } from "@/lib/content/pf2e-backgrounds";
import type { Pf2eBackgroundDefinition } from "@/lib/content/pf2e-backgrounds";
import { buildAttributes } from "@/lib/engine/pf2e-character";
import { getPf2eModifier } from "@/lib/engine/pf2e-rules";
import { Button, Input } from "@/components/ui";

interface Pf2eCharacterWizardProps {
  campaignId?: string | null;
  onSuccess?: (character: unknown) => void;
  onCancel?: () => void;
}

type WizardData = {
  name: string;
  raceKey: string | null;
  heritageName: string | null;
  backgroundKey: string | null;
  classKey: string | null;
  ancestryBoosts: Pf2eAttribute[];
  freeBoosts: Pf2eAttribute[];
};

const STEPS = [
  { label: "Ancestralidade & Herança", shortLabel: "Ancestralidade" },
  { label: "Antecedente", shortLabel: "Antecedente" },
  { label: "Classe", shortLabel: "Classe" },
  { label: "Aumentos Livres", shortLabel: "Aumentos" },
] as const;

const STEP_ICONS = [Shield, BookOpen, Swords, Sparkles];

/** Quantidade de aumentos livres de nível 1. */
const FREE_BOOSTS = 4;

const ATTRIBUTE_LABELS: Record<Pf2eAttribute, string> = {
  strength: "Força",
  dexterity: "Destreza",
  constitution: "Constituição",
  intelligence: "Inteligência",
  wisdom: "Sabedoria",
  charisma: "Carisma",
};

const ATTRIBUTE_SHORT_LABELS: Record<Pf2eAttribute, string> = {
  strength: "FOR",
  dexterity: "DES",
  constitution: "CON",
  intelligence: "INT",
  wisdom: "SAB",
  charisma: "CAR",
};

/**
 * Os catálogos de conteúdo (raças, classes e antecedentes) referenciam atributos
 * pelas chaves do Libmork — aqui convertemos para as chaves canônicas do PF2e
 * usadas no payload de criação.
 */
const LIBMORK_TO_PF2E_ATTRIBUTE: Record<string, Pf2eAttribute> = {
  forca: "strength",
  destreza: "dexterity",
  vigor: "constitution",
  inteligencia: "intelligence",
  empatia: "wisdom",
  sorte: "charisma",
};

const INITIAL_DATA: WizardData = {
  name: "",
  raceKey: null,
  heritageName: null,
  backgroundKey: null,
  classKey: null,
  ancestryBoosts: [],
  freeBoosts: [],
};

function formatModifier(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function Pf2eCharacterWizard({
  campaignId = null,
  onSuccess,
  onCancel,
}: Pf2eCharacterWizardProps) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const [wizardData, setWizardData] = useState<WizardData>(INITIAL_DATA);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateData = useCallback((partial: Partial<WizardData>) => {
    setWizardData((prev) => ({ ...prev, ...partial }));
  }, []);

  const race = useMemo(
    () => PF2E_RACES.find((entry) => entry.key === wizardData.raceKey) ?? null,
    [wizardData.raceKey],
  );
  const background = useMemo(
    () => PF2E_BACKGROUNDS.find((entry) => entry.key === wizardData.backgroundKey) ?? null,
    [wizardData.backgroundKey],
  );
  const characterClass = useMemo(
    () => PF2E_CLASSES.find((entry) => entry.key === wizardData.classKey) ?? null,
    [wizardData.classKey],
  );

  const attributes = useMemo(() => buildAttributes(wizardData), [wizardData]);

  const handleRaceChange = useCallback(
    (key: string) => {
      const race = PF2E_RACES.find((r) => r.key === key);
      const ancestryBoosts = Object.entries(race?.attributeBonuses ?? {})
        .filter(([, value]) => value > 0)
        .slice(0, 2)
        .map(([name]) => LIBMORK_TO_PF2E_ATTRIBUTE[name]);
      updateData({ raceKey: key, heritageName: null, ancestryBoosts });
    },
    [updateData],
  );

  const toggleFreeBoost = useCallback((attribute: Pf2eAttribute) => {
    setWizardData((prev) => {
      if (prev.freeBoosts.includes(attribute)) {
        return { ...prev, freeBoosts: prev.freeBoosts.filter((entry) => entry !== attribute) };
      }
      if (prev.freeBoosts.length >= FREE_BOOSTS) return prev;
      return { ...prev, freeBoosts: [...prev.freeBoosts, attribute] };
    });
  }, []);

  const validateStep = useCallback(
    (step: number): boolean => {
      setError(null);
      switch (step) {
        case 0: {
          const name = wizardData.name.trim();
          if (name.length < 2) {
            setError("Nome deve ter no mínimo 2 caracteres.");
            return false;
          }
          if (name.length > 100) {
            setError("Nome deve ter no máximo 100 caracteres.");
            return false;
          }
          if (!race) {
            setError("Selecione uma ancestralidade.");
            return false;
          }
          if (!wizardData.heritageName) {
            setError("Selecione uma herança.");
            return false;
          }
          return true;
        }
        case 1: {
          if (!background) {
            setError("Selecione um antecedente.");
            return false;
          }
          return true;
        }
        case 2: {
          if (!characterClass) {
            setError("Selecione uma classe.");
            return false;
          }
          return true;
        }
        case 3: {
          if (wizardData.freeBoosts.length !== FREE_BOOSTS) {
            setError("Aplique os 4 aumentos livres em atributos diferentes.");
            return false;
          }
          return true;
        }
        default:
          return true;
      }
    },
    [
      wizardData.name,
      wizardData.heritageName,
      wizardData.freeBoosts.length,
      race,
      background,
      characterClass,
    ],
  );

  const goNext = useCallback(() => {
    if (!validateStep(currentStep)) return;
    setCurrentStep((step) => Math.min(step + 1, STEPS.length - 1));
  }, [currentStep, validateStep]);

  const goBack = useCallback(() => {
    setError(null);
    setCurrentStep((step) => Math.max(step - 1, 0));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!validateStep(currentStep)) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const payload: Record<string, unknown> = {
        name: wizardData.name.trim(),
        attributes,
        pf2e: {
          raceKey: wizardData.raceKey,
          heritageName: wizardData.heritageName,
          classKey: wizardData.classKey,
          backgroundKey: wizardData.backgroundKey,
          ancestryBoosts: wizardData.ancestryBoosts,
          freeBoosts: wizardData.freeBoosts,
        },
        description: [
          race ? `Ancestralidade: ${race.name}` : null,
          wizardData.heritageName ? `Herança: ${wizardData.heritageName}` : null,
          background ? `Antecedente: ${background.name}` : null,
          characterClass ? `Classe: ${characterClass.name}` : null,
        ]
          .filter(Boolean)
          .join(" • "),
      };
      if (campaignId) payload.campaignId = campaignId;

      const response = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.errors?.[0]?.message || data.error || "Falha ao criar personagem.");
      }

      if (onSuccess) {
        onSuccess(data.data);
      } else {
        router.push("/player");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro de conexão. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  }, [
    validateStep,
    currentStep,
    wizardData,
    attributes,
    race,
    background,
    characterClass,
    campaignId,
    onSuccess,
    router,
  ]);

  return (
    <div className="mx-auto w-full max-w-5xl px-2 sm:px-4 pb-28">
      {/* Cabeçalho e Stepper */}
      <div className="sticky top-0 z-30 bg-gray-950/95 backdrop-blur-md pt-4 pb-3 border-b border-purple-900/30 mb-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-[10px] uppercase tracking-widest text-purple-400">
              Pathfinder 2e — Nível 1
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-white font-serif">
              Novo Personagem — Pathfinder 2e
            </h2>
          </div>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel} className="text-xs">
              Cancelar
            </Button>
          )}
        </div>
        <WizardStepper
          currentStep={currentStep}
          onStepClick={(step) => {
            if (step <= currentStep || validateStep(currentStep)) {
              setError(null);
              setCurrentStep(step);
            }
          }}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-purple-500/60 bg-purple-950/40 px-3 py-2 text-xs text-purple-200"
        >
          {error}
        </div>
      )}

      <div className="space-y-4">
        {currentStep === 0 && (
          <StepAncestry
            data={wizardData}
            race={race}
            updateData={updateData}
            onRaceChange={handleRaceChange}
          />
        )}
        {currentStep === 1 && (
          <StepBackground
            selectedKey={wizardData.backgroundKey}
            onSelect={(key) => updateData({ backgroundKey: key })}
          />
        )}
        {currentStep === 2 && (
          <StepClass
            selectedKey={wizardData.classKey}
            onSelect={(key) => updateData({ classKey: key })}
          />
        )}
        {currentStep === 3 && (
          <StepFreeBoosts
            attributes={attributes}
            freeBoosts={wizardData.freeBoosts}
            onToggle={toggleFreeBoost}
            race={race}
            heritageName={wizardData.heritageName}
            background={background}
            characterClass={characterClass}
          />
        )}
      </div>

      {/* Barra de Navegação Inferior */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4"
        style={{ paddingBottom: `max(0.75rem, env(safe-area-inset-bottom, 0px))` }}
      >
        <div className="liquid-glass-dock pointer-events-auto flex w-full max-w-5xl items-center justify-between gap-4 rounded-full px-4 py-3 sm:px-8">
          <Button
            variant="secondary"
            onClick={goBack}
            disabled={currentStep === 0 || isSubmitting}
            className="min-w-[100px]"
          >
            Voltar
          </Button>

          {currentStep < STEPS.length - 1 ? (
            <Button onClick={goNext} disabled={isSubmitting} className="min-w-[100px]">
              Próximo
            </Button>
          ) : (
            <Button onClick={handleSubmit} isLoading={isSubmitting} className="min-w-[160px]">
              Criar Personagem
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Stepper
// =============================================================================

function WizardStepper({
  currentStep,
  onStepClick,
}: {
  currentStep: number;
  onStepClick: (step: number) => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-1 sm:gap-2" aria-label="Progresso da criação">
      {STEPS.map((step, idx) => {
        const Icon = STEP_ICONS[idx];
        const isActive = idx === currentStep;
        const isDone = idx < currentStep;
        return (
          <React.Fragment key={step.label}>
            {idx > 0 && (
              <div
                className={`h-px flex-1 min-w-2 ${
                  isDone || isActive ? "bg-purple-500/60" : "bg-gray-800"
                }`}
              />
            )}
            <button
              type="button"
              onClick={() => onStepClick(idx)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] sm:text-xs font-bold transition-colors cursor-pointer ${
                isActive
                  ? "border-purple-500 bg-purple-950/60 text-purple-200"
                  : isDone
                    ? "border-gray-700 bg-gray-900 text-gray-300 hover:border-purple-500"
                    : "border-gray-800 bg-gray-900/40 text-gray-500 hover:border-gray-700"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{step.label}</span>
              <span className="sm:hidden">{step.shortLabel}</span>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}

// =============================================================================
// Passo 1 — Ancestralidade & Herança
// =============================================================================

function StepAncestry({
  data,
  race,
  updateData,
  onRaceChange,
}: {
  data: WizardData;
  race: Pf2eRaceDefinition | null;
  updateData: (partial: Partial<WizardData>) => void;
  onRaceChange: (key: string) => void;
}) {
  const [preview, setPreview] = useState<Pf2eRaceDefinition | null>(null);

  return (
    <div className="space-y-5 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div>
        <h3 className="text-lg font-semibold text-white">Ancestralidade & Herança</h3>
        <p className="text-xs text-gray-400">
          Escolha o povo do personagem e a herança que define seus traços iniciais.
        </p>
      </div>

      <div>
        <label
          htmlFor="pf2e-wizard-name"
          className="mb-1 block text-sm font-medium text-secondary-muted"
        >
          Nome do Personagem
        </label>
        <Input
          id="pf2e-wizard-name"
          type="text"
          placeholder="Ex: Valeros"
          value={data.name}
          onChange={(event) => updateData({ name: event.target.value })}
        />
      </div>

      <div>
        <span className="mb-2 block text-xs font-bold uppercase text-gray-300">Ancestralidade</span>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
          role="radiogroup"
          aria-label="Ancestralidade do personagem"
        >
          {PF2E_RACES.map((entry) => {
            const isSelected = data.raceKey === entry.key;
            return (
              <button
                key={entry.key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={entry.name}
                onClick={() => setPreview(entry)}
                style={getAncestryBannerStyle("pf2e", entry.key)}
                className={`rounded-lg border p-3 text-left transition-all cursor-pointer ${
                  isSelected
                    ? "border-purple-500 bg-purple-950/50 shadow-[0_0_12px_var(--accent-glow)]"
                    : "border-gray-800 bg-gray-900 hover:border-gray-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-bold ${isSelected ? "text-purple-200" : "text-white"}`}
                  >
                    {entry.name}
                  </span>
                  <span className="text-[10px] font-semibold text-gray-400">
                    {entry.hitPointsBonus} PV • {entry.speed} ft
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
                  {entry.description}
                </p>
                <p className="mt-1.5 text-[10px] font-semibold text-purple-300">
                  {Object.entries(entry.attributeBonuses)
                    .map(
                      ([key, bonus]) =>
                        `${ATTRIBUTE_SHORT_LABELS[LIBMORK_TO_PF2E_ATTRIBUTE[key]] ?? key} ${
                          bonus >= 0 ? `+${bonus}` : bonus
                        }`,
                    )
                    .join(" • ")}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {preview && (
        <AncestryPreviewDialog
          kind="Ancestralidade"
          name={preview.name}
          image={getAncestryBannerArt("pf2e", preview.key)}
          description={preview.description}
          details={[
            { label: "Pontos de vida", value: String(preview.hitPointsBonus) },
            { label: "Deslocamento", value: `${preview.speed} ft` },
            { label: "Tamanho", value: preview.size },
            { label: "Idiomas", value: preview.languages.join(", ") },
            {
              label: "Atributos",
              value:
                attributeSummary(
                  preview.attributeBonuses,
                  (key) => ATTRIBUTE_SHORT_LABELS[LIBMORK_TO_PF2E_ATTRIBUTE[key]] ?? key,
                ) || "Sem ajustes fixos",
            },
          ]}
          sections={[
            { title: "Traços de ancestralidade", entries: preview.traits },
            { title: "Heranças disponíveis", entries: preview.heritages },
          ]}
          onCancel={() => setPreview(null)}
          onConfirm={() => {
            if (data.raceKey !== preview.key) onRaceChange(preview.key);
            setPreview(null);
          }}
        />
      )}

      {race && (
        <div>
          <fieldset className="mb-4 flex gap-3">
            <legend className="mb-2 text-sm">Dois aumentos de ancestralidade (+2 cada)</legend>
            {data.ancestryBoosts.map((value, index) => (
              <select
                key={index}
                aria-label={`Aumento de ancestralidade ${index + 1}`}
                className="min-w-0 flex-1 rounded-lg bg-gray-900 p-2 text-sm"
                value={value}
                onChange={(event) => {
                  const boosts = [...data.ancestryBoosts];
                  boosts[index] = event.target.value as Pf2eAttribute;
                  updateData({ ancestryBoosts: boosts });
                }}
              >
                {PF2E_ATTRIBUTES.map((attr) => (
                  <option
                    key={attr}
                    value={attr}
                    disabled={attr !== value && data.ancestryBoosts.includes(attr)}
                  >
                    {ATTRIBUTE_LABELS[attr]}
                  </option>
                ))}
              </select>
            ))}
          </fieldset>
          <span className="mb-2 block text-xs font-bold uppercase text-gray-300">Herança</span>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="Herança do personagem"
          >
            {race.heritages.map((heritage) => {
              const isSelected = data.heritageName === heritage.name;
              return (
                <button
                  key={heritage.name}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={heritage.name}
                  onClick={() => updateData({ heritageName: heritage.name })}
                  className={`rounded-lg border p-3 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-purple-500 bg-purple-950/50 shadow-[0_0_12px_var(--accent-glow)]"
                      : "border-gray-800 bg-gray-900 hover:border-gray-700"
                  }`}
                >
                  <span
                    className={`text-sm font-bold ${isSelected ? "text-purple-200" : "text-white"}`}
                  >
                    {heritage.name}
                  </span>
                  {heritage.description && (
                    <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
                      {heritage.description}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Passo 2 — Antecedente
// =============================================================================

function StepBackground({
  selectedKey,
  onSelect,
}: {
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div>
        <h3 className="text-lg font-semibold text-white">Antecedente</h3>
        <p className="text-xs text-gray-400">
          O histórico do personagem concede 2 aumentos de atributo e 1 perícia treinada.
        </p>
      </div>

      <div
        className="grid grid-cols-1 md:grid-cols-3 gap-2"
        role="radiogroup"
        aria-label="Antecedente do personagem"
      >
        {PF2E_BACKGROUNDS.map((entry) => {
          const isSelected = selectedKey === entry.key;
          return (
            <button
              key={entry.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={entry.name}
              onClick={() => onSelect(entry.key)}
              className={`rounded-lg border p-3 text-left transition-all cursor-pointer ${
                isSelected
                  ? "border-purple-500 bg-purple-950/50 shadow-[0_0_12px_var(--accent-glow)]"
                  : "border-gray-800 bg-gray-900 hover:border-gray-700"
              }`}
            >
              <span
                className={`text-sm font-bold ${isSelected ? "text-purple-200" : "text-white"}`}
              >
                {entry.name}
              </span>
              <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
                {entry.description}
              </p>
              <p className="mt-2 text-[10px] font-semibold text-purple-300">
                Boosts:{" "}
                {entry.attributeBoosts
                  .map((key) => ATTRIBUTE_LABELS[LIBMORK_TO_PF2E_ATTRIBUTE[key]] ?? key)
                  .join(" e ")}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-gray-300">
                Perícia: {entry.trainedSkill}
                {entry.lore ? ` • ${entry.lore}` : ""}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// Passo 3 — Classe
// =============================================================================

function StepClass({
  selectedKey,
  onSelect,
}: {
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div>
        <h3 className="text-lg font-semibold text-white">Classe</h3>
        <p className="text-xs text-gray-400">
          A classe define o atributo-chave, os pontos de vida por nível e as proficiências iniciais.
        </p>
      </div>

      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
        role="radiogroup"
        aria-label="Classe do personagem"
      >
        {PF2E_CLASSES.map((entry) => {
          const isSelected = selectedKey === entry.key;
          const keyAttribute = LIBMORK_TO_PF2E_ATTRIBUTE[entry.keyAttribute];
          return (
            <button
              key={entry.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={entry.name}
              onClick={() => onSelect(entry.key)}
              className={`rounded-lg border p-3 text-left transition-all cursor-pointer ${
                isSelected
                  ? "border-purple-500 bg-purple-950/50 shadow-[0_0_12px_var(--accent-glow)]"
                  : "border-gray-800 bg-gray-900 hover:border-gray-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${isSelected ? "text-purple-200" : "text-white"}`}
                >
                  {entry.name}
                </span>
                <GraduationCap className="h-4 w-4 text-purple-400" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
                {entry.description}
              </p>
              <p className="mt-2 text-[10px] font-semibold text-purple-300">
                Atributo-chave: {keyAttribute ? ATTRIBUTE_LABELS[keyAttribute] : entry.keyAttribute}{" "}
                • {entry.hpPerLevel} PV/nível
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// Passo 4 — 4 Aumentos Livres
// =============================================================================

function StepFreeBoosts({
  attributes,
  freeBoosts,
  onToggle,
  race,
  heritageName,
  background,
  characterClass,
}: {
  attributes: Record<Pf2eAttribute, number>;
  freeBoosts: Pf2eAttribute[];
  onToggle: (attribute: Pf2eAttribute) => void;
  race: Pf2eRaceDefinition | null;
  heritageName: string | null;
  background: Pf2eBackgroundDefinition | null;
  characterClass: Pf2eClassDefinition | null;
}) {
  const isComplete = freeBoosts.length === FREE_BOOSTS;

  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-white">Aumentos Livres</h3>
          <p className="text-xs text-gray-400">
            Distribua os 4 aumentos de nível 1 em atributos diferentes (+2 cada).
          </p>
        </div>
        <span
          className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
            isComplete
              ? "border border-emerald-800 bg-emerald-950 text-emerald-400"
              : "border border-purple-800 bg-purple-950 text-purple-300"
          }`}
        >
          {freeBoosts.length} / {FREE_BOOSTS} aumentos aplicados
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {PF2E_ATTRIBUTES.map((attribute) => {
          const isBoosted = freeBoosts.includes(attribute);
          const value = attributes[attribute];
          const modifier = getPf2eModifier(value);
          const isLocked = !isBoosted && freeBoosts.length >= FREE_BOOSTS;
          return (
            <div
              key={attribute}
              className={`rounded-lg border p-3 transition-all ${
                isBoosted
                  ? "border-purple-500 bg-purple-950/50 shadow-[0_0_12px_var(--accent-glow)]"
                  : "border-gray-800 bg-gray-900"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-gray-400">
                  {ATTRIBUTE_SHORT_LABELS[attribute]}
                </span>
                <span className="text-[10px] font-semibold text-gray-400">
                  mod {formatModifier(modifier)}
                </span>
              </div>
              <div className="my-1 text-2xl font-bold text-white">{value}</div>
              <div className="text-[11px] text-gray-400">{ATTRIBUTE_LABELS[attribute]}</div>
              <button
                type="button"
                aria-pressed={isBoosted}
                aria-label={`Aumentar ${ATTRIBUTE_LABELS[attribute]}`}
                disabled={isLocked}
                onClick={() => onToggle(attribute)}
                className={`mt-2 flex w-full items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-bold transition-all ${
                  isBoosted
                    ? "border-purple-500 bg-purple-600 text-white"
                    : "border-gray-700 bg-gray-800 text-gray-300 hover:border-purple-500"
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                {isBoosted ? "Aumento aplicado" : "Aplicar aumento"}
              </button>
            </div>
          );
        })}
      </div>

      <div className="rounded-lg border border-gray-800 bg-gray-900 p-3 text-xs text-gray-400">
        <p className="font-semibold text-gray-300">Resumo da ficha</p>
        <p className="mt-1">
          {race ? `${race.name}${heritageName ? ` (${heritageName})` : ""}` : "—"}
          {" • "}
          {background ? background.name : "—"}
          {" • "}
          {characterClass ? characterClass.name : "—"}
        </p>
      </div>
    </div>
  );
}
