"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ATTRIBUTES,
  ATTRIBUTE_BASE_VALUE,
  ATTRIBUTE_FREE_POINTS,
  ATTRIBUTE_CREATION_TOTAL,
  SPELL_ACTION_COST_BY_CIRCLE,
} from "@/lib/utils/constants";
import type { Attribute } from "@/lib/utils/constants";
import { getDerivedStats, getModifier } from "@/lib/engine/attributes";
import { Button, Input, Spinner } from "@/components/ui";
import { Toast } from "@/components/ui/Toast";
import { generateUUID } from "@/lib/utils/uuid";
import { HeartAwakeningModal } from "@/components/characters/HeartAwakeningModal";
import type { HeartAwakeningResult } from "@/components/characters/HeartAwakeningModal";
import { CharacterPromptCreator } from "@/components/characters/CharacterPromptCreator";
import type { PromptCharacter } from "@/components/characters/CharacterPromptCreator";
import {
  useClassesQuery,
  useContentByTypeQuery,
  useRacesQuery,
} from "@/hooks/queries/useMetadataQueries";
import { LmAttributeIcon } from "@/components/assets";

// =============================================================================
// Types
// =============================================================================

type WizardData = {
  name: string;
  description: string;
  imageUrl: string | null;
  raceId: string | null;
  classId: string | null;
  attributes: Record<Attribute, number>;
  skills: string[];
  spells: string[];
  campaignId: string | null;
};

type RaceData = {
  id: string;
  name: string;
  description: string | null;
  speed: number;
  size: string;
  hitPointsBonus: number;
  attributeBonuses: Record<string, number>;
  languages: string[];
  traits: Array<{ name: string; description?: string }>;
  heritages: Array<{
    name: string;
    description?: string;
    hitPointsBonus?: number;
    attributeBonuses?: Partial<Record<Exclude<Attribute, "sorte">, number>>;
  }>;
  imageUrl: string | null;
};

type ClassData = {
  id: string;
  name: string;
  description: string | null;
  initialItems: Array<{
    item_id: string | null;
    name: string;
    quantity: number;
    description?: string;
    hitRoll?: string | null;
    damageRoll?: string | null;
  }>;
  proficiencies: { weapons?: string[]; armor?: string[]; languages?: string[]; tools?: string[] };
};

type SkillData = {
  id: string;
  name: string;
  description: string | null;
  keyAttribute: Attribute;
  rollExpression: string | null;
};

type SpellData = {
  id: string;
  name: string;
  circle: number;
  manaCost: number;
  description: string | null;
  useType: string;
};

// =============================================================================
// Constants
// =============================================================================

const STORAGE_KEY = "libmork_character_wizard_draft_v2";

const STEP_GLYPHS = ["A", "B", "C", "D", "E", "F", "G"];

const STEPS = [
  { label: "Básico", shortLabel: "Básico" },
  { label: "Raça", shortLabel: "Raça" },
  { label: "Classe", shortLabel: "Classe" },
  { label: "Atributos", shortLabel: "Atrib." },
  { label: "Perícias", shortLabel: "Perícias" },
  { label: "Magias", shortLabel: "Magias" },
  { label: "Revisão", shortLabel: "Revisar" },
] as const;

const ATTRIBUTE_LABELS: Record<Attribute, string> = {
  forca: "Força",
  destreza: "Destreza",
  vigor: "Vigor",
  inteligencia: "Inteligência",
  empatia: "Empatia",
  sorte: "Sorte",
};

const DEFAULT_ATTRIBUTES: Record<Attribute, number> = {
  forca: ATTRIBUTE_BASE_VALUE,
  destreza: ATTRIBUTE_BASE_VALUE,
  vigor: ATTRIBUTE_BASE_VALUE,
  inteligencia: ATTRIBUTE_BASE_VALUE,
  empatia: ATTRIBUTE_BASE_VALUE,
  sorte: ATTRIBUTE_BASE_VALUE,
};

// =============================================================================
// Race Image & Theme Utilities
// =============================================================================

function normalizeRaceName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getRaceThemeColors(raceName: string): { from: string; via: string; to: string } {
  const normalized = normalizeRaceName(raceName);

  const themeMap: Record<string, { from: string; via: string; to: string }> = {
    anao: { from: "#78350f", via: "#854d0e", to: "#431407" },
    dwarf: { from: "#78350f", via: "#854d0e", to: "#431407" },
    elfo: { from: "#064e3b", via: "#166534", to: "#042f2e" },
    elf: { from: "#064e3b", via: "#166534", to: "#042f2e" },
    gnomo: { from: "#4c1d95", via: "#6b21a8", to: "#4a044e" },
    gnome: { from: "#4c1d95", via: "#6b21a8", to: "#4a044e" },
    goblin: { from: "#365314", via: "#15803d", to: "#422006" },
    halfling: { from: "#9a3412", via: "#b45309", to: "#713f12" },
    pequenino: { from: "#9a3412", via: "#b45309", to: "#713f12" },
    humano: { from: "#1e293b", via: "#374151", to: "#18181b" },
    human: { from: "#1e293b", via: "#374151", to: "#18181b" },
    leshy: { from: "#14532d", via: "#065f46", to: "#1a2e05" },
    orc: { from: "#7f1d1d", via: "#9f1239", to: "#450a0a" },
    "meio-orc": { from: "#991b1b", via: "#44403c", to: "#1f2937" },
    "half-orc": { from: "#991b1b", via: "#44403c", to: "#1f2937" },
    catfolk: { from: "#92400e", via: "#c2410c", to: "#713f12" },
    "povo-gato": { from: "#92400e", via: "#c2410c", to: "#713f12" },
    kobold: { from: "#713f12", via: "#92400e", to: "#431407" },
    ratfolk: { from: "#292524", via: "#374151", to: "#1c1917" },
    "povo-rato": { from: "#292524", via: "#374151", to: "#1c1917" },
    tengu: { from: "#0c4a6e", via: "#1e40af", to: "#1e1b4b" },
    automaton: { from: "#164e63", via: "#115e59", to: "#1e3a5f" },
    automato: { from: "#164e63", via: "#115e59", to: "#1e3a5f" },
    fetchling: { from: "#111827", via: "#1e293b", to: "#0a0a0a" },
    dragonborn: { from: "#991b1b", via: "#c2410c", to: "#92400e" },
    draconato: { from: "#991b1b", via: "#c2410c", to: "#92400e" },
    "meio-elfo": { from: "#065f46", via: "#0f766e", to: "#14532d" },
    "half-elf": { from: "#065f46", via: "#0f766e", to: "#14532d" },
    tiefling: { from: "#881337", via: "#9f1239", to: "#581c87" },
  };

  return themeMap[normalized] ?? { from: "#1f2937", via: "#374151", to: "#111827" };
}

function getRaceBackgroundStyle(race: RaceData): React.CSSProperties {
  const colors = getRaceThemeColors(race.name);
  return {
    background: `linear-gradient(to bottom right, ${colors.from}, ${colors.via}, ${colors.to})`,
  };
}

function getSelectedRaceBackgroundStyle(race: RaceData): React.CSSProperties {
  const colors = getRaceThemeColors(race.name);
  return {
    background: `linear-gradient(to bottom right, ${colors.from}, ${colors.via}, ${colors.to})`,
    opacity: 0.15,
  };
}

function getImageUrl(race: RaceData): string | null {
  if (race.imageUrl && race.imageUrl.trim() !== "") return race.imageUrl;
  return null;
}

// Class theme colors by name
function getClassThemeColors(className: string): { from: string; via: string; to: string } {
  const normalized = normalizeRaceName(className); // reuse existing normalizer
  const themeMap: Record<string, { from: string; via: string; to: string }> = {
    guerreiro: { from: "#991b1b", via: "#b91c1c", to: "#7f1d1d" },
    warrior: { from: "#991b1b", via: "#b91c1c", to: "#7f1d1d" },
    fighter: { from: "#991b1b", via: "#b91c1c", to: "#7f1d1d" },
    mago: { from: "#1e3a8a", via: "#1d4ed8", to: "#1e1b4b" },
    wizard: { from: "#1e3a8a", via: "#1d4ed8", to: "#1e1b4b" },
    ladrao: { from: "#365314", via: "#4d7c0f", to: "#1a2e05" },
    rogue: { from: "#365314", via: "#4d7c0f", to: "#1a2e05" },
    clerigo: { from: "#713f12", via: "#ca8a04", to: "#78350f" },
    cleric: { from: "#713f12", via: "#ca8a04", to: "#78350f" },
    ranger: { from: "#064e3b", via: "#047857", to: "#022c22" },
    patrulheiro: { from: "#064e3b", via: "#047857", to: "#022c22" },
    bardo: { from: "#581c87", via: "#7c3aed", to: "#4c1d95" },
    bard: { from: "#581c87", via: "#7c3aed", to: "#4c1d95" },
    druida: { from: "#14532d", via: "#15803d", to: "#052e16" },
    druid: { from: "#14532d", via: "#15803d", to: "#052e16" },
    paladino: { from: "#78350f", via: "#d97706", to: "#451a03" },
    paladin: { from: "#78350f", via: "#d97706", to: "#451a03" },
    barbaro: { from: "#7f1d1d", via: "#dc2626", to: "#450a0a" },
    barbarian: { from: "#7f1d1d", via: "#dc2626", to: "#450a0a" },
    monge: { from: "#713f12", via: "#a16207", to: "#422006" },
    monk: { from: "#713f12", via: "#a16207", to: "#422006" },
    feiticeiro: { from: "#4c1d95", via: "#6d28d9", to: "#2e1065" },
    sorcerer: { from: "#4c1d95", via: "#6d28d9", to: "#2e1065" },
    bruxo: { from: "#1e1b4b", via: "#4338ca", to: "#0c0a2e" },
    warlock: { from: "#1e1b4b", via: "#4338ca", to: "#0c0a2e" },
    artifice: { from: "#164e63", via: "#0891b2", to: "#083344" },
    artificer: { from: "#164e63", via: "#0891b2", to: "#083344" },
  };
  return themeMap[normalized] ?? { from: "#1f2937", via: "#374151", to: "#111827" };
}

function getClassBackgroundStyle(name: string): React.CSSProperties {
  const colors = getClassThemeColors(name);
  return {
    background: `linear-gradient(to bottom right, ${colors.from}, ${colors.via}, ${colors.to})`,
  };
}

// Skill theme colors by keyAttribute
function getSkillThemeColors(keyAttribute: string): { from: string; via: string; to: string } {
  const attrMap: Record<string, { from: string; via: string; to: string }> = {
    forca: { from: "#991b1b", via: "#b91c1c", to: "#7f1d1d" },
    destreza: { from: "#065f46", via: "#059669", to: "#022c22" },
    vigor: { from: "#9a3412", via: "#c2410c", to: "#7c2d12" },
    inteligencia: { from: "#1e3a8a", via: "#2563eb", to: "#1e1b4b" },
    empatia: { from: "#581c87", via: "#7c3aed", to: "#4c1d95" },
    sorte: { from: "#854d0e", via: "#eab308", to: "#713f12" },
  };
  return attrMap[keyAttribute] ?? { from: "#1f2937", via: "#374151", to: "#111827" };
}

function getSkillBackgroundStyle(keyAttribute: string): React.CSSProperties {
  const colors = getSkillThemeColors(keyAttribute);
  return {
    background: `linear-gradient(to bottom right, ${colors.from}, ${colors.via}, ${colors.to})`,
  };
}

// Spell theme colors by circle
function getSpellThemeColors(circle: number): { from: string; via: string; to: string } {
  const circleMap: Record<number, { from: string; via: string; to: string }> = {
    1: { from: "#1e3a8a", via: "#3b82f6", to: "#1e1b4b" },
    2: { from: "#4c1d95", via: "#8b5cf6", to: "#2e1065" },
    3: { from: "#881337", via: "#e11d48", to: "#4c0519" },
    4: { from: "#78350f", via: "#f59e0b", to: "#451a03" },
    5: { from: "#064e3b", via: "#10b981", to: "#022c22" },
  };
  return circleMap[circle] ?? { from: "#1f2937", via: "#374151", to: "#111827" };
}

function getSpellBackgroundStyle(circle: number): React.CSSProperties {
  const colors = getSpellThemeColors(circle);
  return {
    background: `linear-gradient(to bottom right, ${colors.from}, ${colors.via}, ${colors.to})`,
  };
}

function getInitialWizardData(campaignId: string | null): WizardData {
  return {
    name: "",
    description: "",
    imageUrl: null,
    raceId: null,
    classId: null,
    attributes: { ...DEFAULT_ATTRIBUTES },
    skills: [],
    spells: [],
    campaignId,
  };
}

// =============================================================================
// Main Wizard Component
// =============================================================================

export function CharacterWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const campaignId = searchParams.get("campaignId");

  const [creationMode, setCreationMode] = useState<"choice" | "wizard" | "prompt">("choice");
  const [currentStep, setCurrentStep] = useState(0);
  const [wizardData, setWizardData] = useState<WizardData>(() => getInitialWizardData(campaignId));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toasts, setToasts] = useState<
    Array<{ id: string; message: string; type?: "error" | "success" | "info" | "warning" }>
  >([]);
  const [hydrated, setHydrated] = useState(false);
  const [showAwakeningModal, setShowAwakeningModal] = useState(false);
  const { data: classesResponse } = useClassesQuery();
  const { data: racesResponse } = useRacesQuery();
  const classes = classesResponse?.data ?? [];
  const races = racesResponse?.data ?? [];
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pendingImagePreview && pendingImagePreview.startsWith("blob:")) {
        URL.revokeObjectURL(pendingImagePreview);
      }
    };
  }, [pendingImagePreview]);

  const addToast = useCallback(
    (message: string, type: "error" | "success" | "info" | "warning" = "error") => {
      const id = generateUUID();
      setToasts((prev) => [...prev, { id, message, type }]);
    },
    [],
  );

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleAwakeningComplete = useCallback(
    (result: HeartAwakeningResult) => {
      let matchedClassId: string | null = null;
      if (result.suggestedClass) {
        const suggestedLower = result.suggestedClass.trim().toLowerCase();
        const foundClass = classes.find((c) => c.name.trim().toLowerCase() === suggestedLower);
        if (foundClass) {
          matchedClassId = foundClass.id;
        }
      }

      let matchedRaceId: string | null = null;
      if (result.suggestedRace) {
        const suggestedRaceLower = result.suggestedRace.trim().toLowerCase();
        const foundRace = races.find((r) => r.name.trim().toLowerCase() === suggestedRaceLower);
        if (foundRace) {
          matchedRaceId = foundRace.id;
        }
      }

      setWizardData((prev) => {
        let newDescription = prev.description;
        if (result.prophecy) {
          newDescription = prev.description
            ? `${prev.description}\n\n${result.prophecy}`
            : result.prophecy;
        }

        return {
          ...prev,
          attributes: { ...prev.attributes, ...result.attributes },
          description: newDescription,
          ...(matchedClassId ? { classId: matchedClassId } : {}),
          ...(matchedRaceId ? { raceId: matchedRaceId } : {}),
        };
      });

      addToast(
        "O ritual despertou o seu destino! Suas opções foram selecionadas e você avançou para a revisão final.",
        "info",
      );
      setCurrentStep(6);
      setShowAwakeningModal(false);
    },
    [classes, races, addToast],
  );

  // Clear legacy localStorage draft if present
  useEffect(() => {
    try {
      localStorage.removeItem("libmork_character_wizard_draft");
    } catch {
      // ignore
    }
  }, []);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WizardData>;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setWizardData((prev) => ({
          ...prev,
          ...parsed,
          campaignId: campaignId ?? parsed.campaignId ?? null,
        }));
      }
    } catch {
      // Ignore parse errors
    }
    setHydrated(true);
  }, [campaignId]);

  // Persist to localStorage on changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wizardData));
    } catch {
      // Ignore quota errors
    }
  }, [wizardData, hydrated]);

  const updateData = useCallback((partial: Partial<WizardData>) => {
    setWizardData((prev) => ({ ...prev, ...partial }));
  }, []);

  const validateStep = useCallback(
    (step: number): boolean => {
      switch (step) {
        case 0: // Básico
          if (!wizardData.name || wizardData.name.trim().length < 2) {
            addToast("Nome deve ter no mínimo 2 caracteres.", "warning");
            return false;
          }
          if (wizardData.name.length > 100) {
            addToast("Nome deve ter no máximo 100 caracteres.", "warning");
            return false;
          }
          return true;
        case 1: // Raça — opcional
          return true;
        case 2: // Classe — opcional
          return true;
        case 3: {
          // Atributos
          const sum = ATTRIBUTES.reduce((acc, attr) => acc + wizardData.attributes[attr], 0);
          if (sum !== ATTRIBUTE_CREATION_TOTAL) {
            addToast(
              `Distribua todos os pontos de atributo. Soma atual: ${sum}, esperado: ${ATTRIBUTE_CREATION_TOTAL}.`,
              "warning",
            );
            return false;
          }
          return true;
        }
        case 4: // Perícias
          return true;
        case 5: // Magias
          return true;
        case 6: // Revisão
          return true;
        default:
          return true;
      }
    },
    [wizardData, addToast],
  );

  const goNext = useCallback(() => {
    if (!validateStep(currentStep)) return;
    setCurrentStep((s) => Math.min(s + 1, STEPS.length - 1));
  }, [currentStep, validateStep]);

  const goBack = useCallback(() => {
    setCurrentStep((s) => Math.max(s - 1, 0));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!validateStep(currentStep)) return;
    setIsSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        name: wizardData.name.trim(),
        attributes: wizardData.attributes,
      };

      if (wizardData.description?.trim()) {
        payload.description = wizardData.description.trim().slice(0, 2000);
      }
      if (wizardData.imageUrl && wizardData.imageUrl.trim() !== "") {
        payload.imageUrl = wizardData.imageUrl;
      }
      if (wizardData.raceId) payload.raceId = wizardData.raceId;
      if (wizardData.classId) payload.classId = wizardData.classId;
      if (wizardData.campaignId) payload.campaignId = wizardData.campaignId;
      if (wizardData.skills.length > 0) payload.skills = wizardData.skills;
      if (wizardData.spells.length > 0) payload.spells = wizardData.spells;

      const response = await fetch("/api/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        const errorMessage = data.errors?.[0]?.message || data.error || "Erro ao criar personagem.";
        addToast(errorMessage, "error");
        return;
      }

      // Upload pending image if exists
      if (pendingImageFile && data.data?.id) {
        try {
          const formData = new FormData();
          formData.append("image", pendingImageFile);
          await fetch(`/api/characters/${data.data.id}/image`, {
            method: "POST",
            body: formData,
            credentials: "include",
          });
        } catch {
          // Image upload failure is non-critical, character was created
        }
      }

      // Limpar draft do localStorage
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }

      addToast("Personagem criado com sucesso!", "success");
      router.push(`/player/characters/${data.data.id}`);
    } catch {
      addToast("Erro de conexão. Tente novamente.", "error");
    } finally {
      setIsSubmitting(false);
    }
  }, [wizardData, currentStep, validateStep, addToast, router, pendingImageFile]);

  if (!hydrated) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (creationMode === "choice") {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-10">
        <div className="mb-8 text-center">
          <h2 className="text-3xl font-bold text-white">Criar personagem Libmork</h2>
          <p className="mt-2 text-gray-400">Escolha como deseja começar sua ficha.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setCreationMode("prompt")}
            className="rounded-2xl border border-purple-700/60 bg-purple-950/30 p-7 text-left transition hover:border-purple-400 hover:bg-purple-950/60"
          >
            <span className="text-3xl" aria-hidden="true">✨</span>
            <span className="mt-4 block text-xl font-bold text-white">Criar com IA</span>
            <span className="mt-2 block text-sm leading-relaxed text-gray-300">Descreva a ideia do personagem e receba uma ficha completa para revisar.</span>
          </button>
          <button
            type="button"
            onClick={() => setCreationMode("wizard")}
            className="rounded-2xl border border-gray-700 bg-gray-900/70 p-7 text-left transition hover:border-gray-400 hover:bg-gray-900"
          >
            <span className="text-3xl" aria-hidden="true">📜</span>
            <span className="mt-4 block text-xl font-bold text-white">Criação guiada</span>
            <span className="mt-2 block text-sm leading-relaxed text-gray-300">Monte cada parte da ficha manualmente nos sete passos do wizard tradicional.</span>
          </button>
        </div>
      </div>
    );
  }

  if (creationMode === "prompt") {
    return (
      <CharacterPromptCreator
        campaignId={campaignId}
        onBack={() => setCreationMode("choice")}
        onAdjust={(character: PromptCharacter) => {
          setWizardData({
            ...getInitialWizardData(campaignId),
            ...character,
            imageUrl: null,
            campaignId,
          });
          setCurrentStep(0);
          setCreationMode("wizard");
        }}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-2 sm:px-6 pb-8">
      {/* Toast Container */}
      {toasts.length > 0 && (
        <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2">
          {toasts.map((toast) => (
            <Toast
              key={toast.id}
              message={toast.message}
              type={toast.type}
              onClose={() => removeToast(toast.id)}
            />
          ))}
        </div>
      )}

      {/* Cabeçalho e Stepper Fixos no Topo */}
      <div className="sticky top-0 z-30 bg-gray-950/95 backdrop-blur-md pt-4 pb-3 border-b border-purple-900/30 mb-6">
        <h2 className="mb-4 text-2xl font-bold text-white font-serif">Criar Personagem</h2>
        <WizardStepper
          currentStep={currentStep}
          onStepClick={setCurrentStep}
          wizardData={wizardData}
          validateStep={validateStep}
        />
      </div>

      {/* Conteúdo com Rolagem Independente */}
      <div className="max-h-[calc(100vh-200px)] overflow-y-auto pr-1 pb-20">
        {/* Conteúdo da Etapa */}
        <div>
          {currentStep === 0 && (
            <WizardStepBasicInfo
              data={wizardData}
              updateData={updateData}
              onOpenAwakeningModal={() => setShowAwakeningModal(true)}
              pendingImagePreview={pendingImagePreview}
              onImageFileChange={(file: File | null) => {
                if (pendingImagePreview && pendingImagePreview.startsWith("blob:")) {
                  URL.revokeObjectURL(pendingImagePreview);
                }
                setPendingImageFile(file);
                if (file) {
                  setPendingImagePreview(URL.createObjectURL(file));
                  updateData({ imageUrl: null }); // clear URL when file selected
                } else {
                  setPendingImagePreview(null);
                }
              }}
            />
          )}
          {currentStep === 1 && <WizardStepRace data={wizardData} updateData={updateData} />}
          {currentStep === 2 && <WizardStepClass data={wizardData} updateData={updateData} />}
          {currentStep === 3 && <WizardStepAttributes data={wizardData} updateData={updateData} />}
          {currentStep === 4 && <WizardStepSkills data={wizardData} updateData={updateData} />}
          {currentStep === 5 && <WizardStepSpells data={wizardData} updateData={updateData} />}
          {currentStep === 6 && (
            <WizardStepReview data={wizardData} pendingImagePreview={pendingImagePreview} />
          )}
        </div>
      </div>

      {/* Barra de Navegação Fixa na Parte Inferior */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4"
        style={{ paddingBottom: `max(0.75rem, env(safe-area-inset-bottom, 0px))` }}
      >
        <div className="liquid-glass-dock pointer-events-auto flex w-full max-w-7xl items-center justify-between gap-4 rounded-full px-4 py-3 sm:px-8">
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

      {/* Heart Awakening Modal */}
      <HeartAwakeningModal
        isOpen={showAwakeningModal}
        onClose={() => setShowAwakeningModal(false)}
        onComplete={handleAwakeningComplete}
      />
    </div>
  );
}

// =============================================================================
// Stepper (7 passos)
// =============================================================================

function WizardStepper({
  currentStep,
  onStepClick,
  wizardData,
  validateStep,
}: {
  currentStep: number;
  onStepClick: (step: number) => void;
  wizardData: WizardData;
  validateStep: (step: number) => boolean;
}) {
  const activeStepRef = useRef<HTMLButtonElement | null>(null);

  const completedSteps = useMemo(() => {
    const completed = new Set<number>();
    if (wizardData.name.trim().length >= 2) completed.add(0);
    for (let i = 1; i <= 5; i++) {
      if (currentStep > i) completed.add(i);
    }
    return completed;
  }, [wizardData.name, currentStep]);

  useEffect(() => {
    if (activeStepRef.current) {
      activeStepRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [currentStep]);

  return (
    <div className="relative">
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-3 pt-1 scroll-smooth scrollbar-hide px-1 snap-x">
        {STEPS.map((step, idx) => {
          const isActive = idx === currentStep;
          const isCompleted = completedSteps.has(idx) && !isActive;

          return (
            <button
              key={idx}
              ref={isActive ? activeStepRef : null}
              type="button"
              onClick={() => {
                if (idx < currentStep) {
                  onStepClick(idx);
                } else if (idx > currentStep) {
                  let canAdvance = true;
                  for (let s = currentStep; s < idx; s++) {
                    if (!validateStep(s)) {
                      canAdvance = false;
                      break;
                    }
                  }
                  if (canAdvance) onStepClick(idx);
                }
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl px-3 py-2 transition-all duration-200 shrink-0 snap-center border ${
                isActive
                  ? "bg-purple-950/60 border-purple-500/80 shadow-[0_0_12px_rgba(168,85,247,0.25)]"
                  : isCompleted
                    ? "bg-gray-900/60 border-emerald-500/30 opacity-90 hover:opacity-100"
                    : "bg-gray-900/40 border-gray-800/80 opacity-60 hover:opacity-100"
              }`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-all duration-200 ${
                  isActive
                    ? "bg-purple-600 text-white shadow-[0_0_10px_rgba(168,85,247,0.5)]"
                    : isCompleted
                      ? "bg-emerald-600 text-white text-xs font-extrabold"
                      : "bg-gray-800 text-gray-400 border border-gray-700/80"
                }`}
              >
                {isCompleted ? (
                  "✓"
                ) : (
                  <span className="font-fantasy text-lg leading-none">{STEP_GLYPHS[idx]}</span>
                )}
              </span>
              <span
                className={`text-xs font-semibold whitespace-nowrap tracking-wide ${
                  isActive
                    ? "text-purple-300 font-bold"
                    : isCompleted
                      ? "text-emerald-400"
                      : "text-gray-400"
                }`}
              >
                {step.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// Step 0: Básico
// =============================================================================

function WizardStepBasicInfo({
  data,
  updateData,
  onOpenAwakeningModal,
  pendingImagePreview,
  onImageFileChange,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
  onOpenAwakeningModal: () => void;
  pendingImagePreview: string | null;
  onImageFileChange: (file: File | null) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-5 rounded-xl border border-gray-800 bg-gray-900/60 p-5 sm:p-6 shadow-xl backdrop-blur-sm">
      {/* Botão Místico Flutuante - O Despertar do Coração */}
      <div className="fixed bottom-6 right-6 z-50 group flex flex-col items-end pointer-events-auto [margin-bottom:env(safe-area-inset-bottom)] [margin-right:env(safe-area-inset-right)]">
        {/* Tooltip no hover para telas maiores */}
        <div className="pointer-events-none mb-2 hidden sm:group-hover:block whitespace-nowrap rounded-lg border border-purple-500/60 bg-purple-950/95 px-3 py-1.5 text-xs font-semibold text-purple-200 shadow-[0_0_15px_rgba(168,85,247,0.3)] backdrop-blur-md transition-all animate-fade-in">
          O Despertar do Coração (Criar com IA) ✨
        </div>
        <button
          type="button"
          onClick={onOpenAwakeningModal}
          className="relative h-14 w-14 sm:h-16 sm:w-16 flex items-center justify-center transition-all duration-300 hover:scale-110 hover:rotate-6 active:scale-95 cursor-pointer group shrink-0 drop-shadow-[0_0_15px_rgba(168,85,247,0.6)] focus:outline-none"
          aria-label="O Despertar do Coração (Criar com IA)"
        >
          {/* Glow pulsante místico com clip-path de D20 */}
          <div className="absolute inset-0 bg-purple-500/30 animate-pulse pointer-events-none [clip-path:polygon(50%_0%,93.3%_25%,93.3%_75%,50%_100%,6.7%_75%,6.7%_25%)]" />

          {/* SVG D20 (Icosaedro de RPG) */}
          <svg viewBox="0 0 100 100" className="w-full h-full relative z-10 overflow-visible">
            <defs>
              {/* Gradiente de fundo de cristal/gema mística roxa/indigo */}
              <linearGradient id="d20-bg-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b0764" />
                <stop offset="50%" stopColor="#581c87" />
                <stop offset="100%" stopColor="#1e1b4b" />
              </linearGradient>

              {/* Gradiente dourado místico para facetas e o número 20 */}
              <linearGradient id="d20-gold-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>

              {/* Reflexo cristalino superior */}
              <linearGradient id="d20-shine-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Hexágono Base / Silhueta do D20 */}
            <polygon
              points="50,4 92,26 92,74 50,96 8,74 8,26"
              fill="url(#d20-bg-gradient)"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />

            {/* Sombras e Reflexos 3D das Facetas de Cristal */}
            <polygon points="50,4 92,26 70,36" fill="rgba(236, 72, 153, 0.15)" />
            <polygon points="50,4 8,26 30,36" fill="rgba(192, 132, 252, 0.25)" />
            <polygon points="50,4 70,36 30,36" fill="url(#d20-shine-gradient)" />
            <polygon points="92,26 92,74 70,36" fill="rgba(126, 34, 206, 0.2)" />
            <polygon points="92,74 50,70 70,36" fill="rgba(88, 28, 135, 0.3)" />
            <polygon points="92,74 50,96 50,70" fill="rgba(58, 12, 115, 0.4)" />
            <polygon points="50,96 8,74 50,70" fill="rgba(46, 16, 101, 0.5)" />
            <polygon points="8,74 30,36 50,70" fill="rgba(88, 28, 135, 0.3)" />
            <polygon points="8,74 8,26 30,36" fill="rgba(126, 34, 206, 0.2)" />
            <polygon points="30,36 70,36 50,70" fill="rgba(168, 85, 247, 0.35)" />

            {/* Linhas Finas Douradas/Roxas das Facetas do D20 */}
            <polygon
              points="30,36 70,36 50,70"
              fill="none"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line
              x1="50"
              y1="4"
              x2="30"
              y2="36"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="50"
              y1="4"
              x2="70"
              y2="36"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="92"
              y1="26"
              x2="70"
              y2="36"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="92"
              y1="74"
              x2="70"
              y2="36"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="92"
              y1="74"
              x2="50"
              y2="70"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="50"
              y1="96"
              x2="50"
              y2="70"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="8"
              y1="74"
              x2="50"
              y2="70"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="8"
              y1="74"
              x2="30"
              y2="36"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
            <line
              x1="8"
              y1="26"
              x2="30"
              y2="36"
              stroke="url(#d20-gold-gradient)"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />

            {/* Número 20 Gravado no Centro */}
            <text
              x="50"
              y="49"
              textAnchor="middle"
              dominantBaseline="central"
              fill="url(#d20-gold-gradient)"
              className="font-black text-[20px] tracking-wider select-none font-serif"
              style={{
                filter: "drop-shadow(0px 1px 3px rgba(0, 0, 0, 0.9))",
              }}
            >
              20
            </text>

            {/* Detalhe místico pulsante no topo */}
            <circle cx="50" cy="30" r="1.5" fill="#fef08a" className="animate-pulse" />
          </svg>
        </button>
      </div>

      <div>
        <h3 className="text-lg font-bold text-white tracking-wide">Informações Básicas</h3>
        <p className="text-xs text-gray-400 mt-0.5">
          Defina o nome, histórico e imagem do seu herói.
        </p>
      </div>

      <Input
        label="Nome do Personagem *"
        name="wizard-name"
        type="text"
        value={data.name}
        onChange={(e) => updateData({ name: e.target.value })}
        required
        placeholder="Ex: Gandalf, Thorin, Lyra..."
        autoComplete="off"
        className="bg-gray-900/90 text-white border-gray-700/80 focus:border-purple-500"
      />

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-gray-300">
          Descrição / Background{" "}
          <span className="text-xs font-normal text-gray-400">(opcional)</span>
        </label>
        <div className="relative rounded-lg border border-gray-700/80 bg-gray-900/90 p-1.5 focus-within:border-purple-500 focus-within:ring-1 focus-within:ring-purple-500/50 transition-all">
          <textarea
            value={data.description}
            onChange={(e) => updateData({ description: e.target.value })}
            placeholder="Um breve histórico, personalidade ou aparência do herói..."
            rows={4}
            maxLength={500}
            className="w-full min-h-[120px] resize-y rounded-md bg-transparent p-2 text-sm text-white placeholder-gray-500 scrollbar-hide focus:outline-none"
          />
          <div className="flex justify-end pt-1 pb-0.5 px-2 border-t border-gray-800/80">
            <span className="text-[11px] font-medium text-gray-400">
              <span
                className={
                  data.description.length >= 480 ? "text-amber-400 font-bold" : "text-gray-400"
                }
              >
                {data.description.length}
              </span>
              /500 caracteres
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-gray-300">
          Imagem / Avatar <span className="text-xs font-normal text-gray-400">(opcional)</span>
        </label>
        <div className="flex items-center gap-4">
          {/* Preview */}
          {pendingImagePreview || data.imageUrl ? (
            <div className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingImagePreview || data.imageUrl!}
                alt="Preview"
                className="h-16 w-16 rounded-full border-2 border-purple-500 object-cover shadow-[0_0_10px_rgba(168,85,247,0.3)]"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
              <button
                type="button"
                onClick={() => {
                  onImageFileChange(null);
                  updateData({ imageUrl: null });
                }}
                className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] text-white hover:bg-red-500 transition-colors"
                aria-label="Remover imagem"
              >
                ✕
              </button>
            </div>
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-gray-700 bg-gray-900/50 text-gray-500 shrink-0">
              <span className="font-fantasy text-2xl">A</span>
            </div>
          )}

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                onImageFileChange(file);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-xs font-medium text-gray-300 hover:border-purple-500 hover:text-purple-300 transition-all"
            >
              {pendingImagePreview || data.imageUrl ? "Trocar imagem" : "Enviar imagem"}
            </button>
            <p className="mt-1 text-[10px] text-gray-500">JPG, PNG ou WEBP · máx. 5MB</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Step 1: Raça
// =============================================================================

function WizardStepRace({
  data,
  updateData,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
}) {
  const { data: racesResponse, isLoading } = useRacesQuery();
  const races = racesResponse?.data ?? [];
  const [search, setSearch] = useState("");

  const filteredRaces = useMemo(() => {
    if (!search.trim()) return races;
    const q = search.toLowerCase();
    return races.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)),
    );
  }, [races, search]);

  const selectedRace = useMemo(() => races.find((r) => r.id === data.raceId), [races, data.raceId]);

  return (
    <div className="relative overflow-hidden space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      {selectedRace && (
        <>
          {getImageUrl(selectedRace) ? (
            <div className="absolute inset-0 z-0 blur-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getImageUrl(selectedRace)!}
                alt=""
                className="h-full w-full object-cover"
                style={{ opacity: 0.15 }}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          ) : (
            <div
              className="absolute inset-0 z-0 blur-sm"
              style={getSelectedRaceBackgroundStyle(selectedRace)}
            />
          )}
        </>
      )}

      <div className="relative z-10">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-white">Escolha a Raça</h3>
            <p className="text-xs text-gray-400">
              A raça define traços, velocidade e bônus de vida inicial.
            </p>
          </div>
          {data.raceId && (
            <button
              type="button"
              onClick={() => updateData({ raceId: null })}
              className="text-xs text-purple-400 hover:underline"
            >
              Limpar seleção
            </button>
          )}
        </div>

        <input
          type="text"
          placeholder="Buscar raça por nome..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mt-4 w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
        />

        {isLoading ? (
          <div className="flex min-h-[150px] items-center justify-center mt-4">
            <Spinner size="md" />
          </div>
        ) : filteredRaces.length === 0 ? (
          <p className="text-xs text-gray-500 py-6 text-center mt-4">Nenhuma raça encontrada.</p>
        ) : (
          <div className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 mt-4">
            {filteredRaces.map((race) => {
              const isSelected = data.raceId === race.id;
              const raceImage = getImageUrl(race);
              return (
                <div
                  key={race.id}
                  onClick={() => updateData({ raceId: isSelected ? null : race.id })}
                  className={`relative overflow-hidden cursor-pointer rounded-xl border min-h-[140px] p-4 transition-all ${
                    isSelected
                      ? "border-purple-500 bg-purple-950/40 shadow-lg shadow-purple-950/50"
                      : "border-gray-800 bg-gray-900 hover:border-gray-700"
                  }`}
                >
                  {raceImage ? (
                    <div className="absolute inset-0 z-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={raceImage}
                        alt=""
                        className="h-full w-full object-cover"
                        style={{ opacity: 0.3 }}
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            "linear-gradient(to top, rgb(17 24 39), rgb(17 24 39 / 0.8), transparent)",
                        }}
                      />
                    </div>
                  ) : (
                    <div
                      className="absolute inset-0 z-0"
                      style={{ ...getRaceBackgroundStyle(race), opacity: 0.3 }}
                    />
                  )}

                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-bold text-white text-sm">{race.name}</h4>
                      {isSelected && (
                        <span className="rounded bg-purple-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Selecionada
                        </span>
                      )}
                    </div>

                    {race.description && (
                      <p className="mt-1 text-xs text-gray-400 line-clamp-2">{race.description}</p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                      {race.hitPointsBonus > 0 && (
                        <span className="rounded bg-red-950 border border-red-800/60 px-1.5 py-0.5 text-red-300 font-semibold">
                          +{race.hitPointsBonus} HP
                        </span>
                      )}
                      <span className="rounded bg-gray-800 px-1.5 py-0.5 text-gray-300">
                        Desloc: {race.speed}ft
                      </span>
                      <span className="rounded bg-gray-800 px-1.5 py-0.5 text-gray-300">
                        Tamanho: {race.size}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedRace && (
          <div className="mt-4 rounded-lg border border-purple-800/50 bg-purple-950/30 p-3 text-xs text-purple-200">
            <span className="font-bold text-purple-300">
              Bônus da Raça selecionada ({selectedRace.name}):
            </span>{" "}
            +{selectedRace.hitPointsBonus} HP base máximo.
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// Step 2: Classe
// =============================================================================

function WizardStepClass({
  data,
  updateData,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
}) {
  const { data: classesResponse, isLoading } = useClassesQuery();
  const classes = classesResponse?.data ?? [];
  const [search, setSearch] = useState("");

  const filteredClasses = useMemo(() => {
    if (!search.trim()) return classes;
    const q = search.toLowerCase();
    return classes.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q)),
    );
  }, [classes, search]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === data.classId),
    [classes, data.classId],
  );

  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Escolha a Classe</h3>
          <p className="text-xs text-gray-400">
            A classe determina seu treinamento em combate, magia e equipamentos iniciais.
          </p>
        </div>
        {data.classId && (
          <button
            type="button"
            onClick={() => updateData({ classId: null })}
            className="text-xs text-purple-400 hover:underline"
          >
            Limpar seleção
          </button>
        )}
      </div>

      <input
        type="text"
        placeholder="Buscar classe por nome..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
      />

      {isLoading ? (
        <div className="flex min-h-[150px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : filteredClasses.length === 0 ? (
        <p className="text-xs text-gray-500 py-6 text-center">Nenhuma classe cadastrada.</p>
      ) : (
        <div className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredClasses.map((cls) => {
            const isSelected = data.classId === cls.id;
            return (
              <div
                key={cls.id}
                onClick={() => updateData({ classId: isSelected ? null : cls.id })}
                className={`relative overflow-hidden cursor-pointer rounded-xl border p-4 transition-all ${
                  isSelected
                    ? "border-purple-500 bg-purple-950/40 shadow-lg shadow-purple-950/50"
                    : "border-gray-800 bg-gray-900 hover:border-gray-700"
                }`}
              >
                <div
                  className="absolute inset-0 z-0"
                  style={{ ...getClassBackgroundStyle(cls.name), opacity: 0.3 }}
                />
                <div className="relative z-10">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-white text-sm">{cls.name}</h4>
                    {isSelected && (
                      <span className="rounded bg-purple-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Selecionada
                      </span>
                    )}
                  </div>

                  {cls.description && (
                    <p className="mt-1 text-xs text-gray-400 line-clamp-2">{cls.description}</p>
                  )}

                  {cls.initialItems && cls.initialItems.length > 0 && (
                    <div className="mt-2 text-[10px] text-gray-400">
                      <span className="font-semibold text-purple-300">Equipamentos da classe:</span>{" "}
                      {cls.initialItems.map((i) => i.name).join(", ")}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedClass && (
        <div className="mt-4 rounded-lg border border-purple-800/50 bg-purple-950/30 p-3 text-xs text-purple-200">
          <span className="font-bold text-purple-300">
            Classe Selecionada: {selectedClass.name}
          </span>
          . Os itens iniciais desta classe serão concedidos automaticamente ao inventário!
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Step 3: Atributos
// =============================================================================

function WizardStepAttributes({
  data,
  updateData,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
}) {
  const spentPoints = useMemo(
    () => ATTRIBUTES.reduce((sum, attr) => sum + (data.attributes[attr] - ATTRIBUTE_BASE_VALUE), 0),
    [data.attributes],
  );

  const remainingPoints = ATTRIBUTE_FREE_POINTS - spentPoints;

  const handleIncrement = (attr: Attribute) => {
    if (remainingPoints <= 0) return;
    updateData({
      attributes: {
        ...data.attributes,
        [attr]: data.attributes[attr] + 1,
      },
    });
  };

  const handleDecrement = (attr: Attribute) => {
    if (data.attributes[attr] <= ATTRIBUTE_BASE_VALUE) return;
    updateData({
      attributes: {
        ...data.attributes,
        [attr]: data.attributes[attr] - 1,
      },
    });
  };

  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Distribuição de Atributos</h3>
          <p className="text-xs text-gray-400">
            Cada atributo começa em 8. Distribua os 8 pontos livres disponíveis.
          </p>
        </div>
        <span
          className={`text-xs font-bold rounded-lg px-2.5 py-1 ${
            remainingPoints === 0
              ? "bg-green-950 border border-green-800 text-green-400"
              : "bg-yellow-950 border border-yellow-800 text-yellow-400"
          }`}
        >
          {remainingPoints} ponto(s) restante(s)
        </span>
      </div>

      <div className="space-y-2.5">
        {ATTRIBUTES.map((attr) => {
          const val = data.attributes[attr];
          const mod = getModifier(val);
          return (
            <div
              key={attr}
              className="flex items-center justify-between rounded-xl border border-gray-800 bg-gray-900 px-4 py-3"
            >
              <div className="flex items-center gap-2.5">
                <LmAttributeIcon attribute={attr} size={28} className="shrink-0" />
                <div>
                  <span className="text-sm font-semibold text-white">{ATTRIBUTE_LABELS[attr]}</span>
                  <span className="ml-2 text-xs text-gray-400">
                    mod {mod >= 0 ? `+${mod}` : mod}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleDecrement(attr)}
                  disabled={val <= ATTRIBUTE_BASE_VALUE}
                  className="h-8 w-8 rounded-lg bg-gray-800 font-bold text-white hover:bg-gray-700 disabled:opacity-30"
                >
                  −
                </button>
                <span className="w-8 text-center font-bold text-base text-white">{val}</span>
                <button
                  type="button"
                  onClick={() => handleIncrement(attr)}
                  disabled={remainingPoints <= 0}
                  className="h-8 w-8 rounded-lg bg-gray-800 font-bold text-white hover:bg-gray-700 disabled:opacity-30"
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// Step 4: Perícias Treinadas (NOVO)
// =============================================================================

function WizardStepSkills({
  data,
  updateData,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
}) {
  const { data: skillsResponse, isLoading } = useContentByTypeQuery("skills");
  const skills = skillsResponse?.data ?? [];
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const ITEMS_PER_PAGE = 10;

  const filteredSkills = useMemo(() => {
    if (!search.trim()) return skills;
    const q = search.toLowerCase();
    return skills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q)),
    );
  }, [skills, search]);

  const totalPages = Math.ceil(filteredSkills.length / ITEMS_PER_PAGE) || 1;
  const currentPage = Math.min(page, totalPages);

  const paginatedSkills = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredSkills.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredSkills, currentPage]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
  };

  // Vagas de Perícia Treinada (Inteligência ÷ 2, arredondado para baixo)
  const baseSlots = Math.max(0, Math.floor(data.attributes.inteligencia / 2));
  // Mínimo de 1 slot garantido para o herói
  const maxSlots = Math.max(1, baseSlots);
  const selectedCount = data.skills.length;

  const toggleSkill = (skillId: string) => {
    if (data.skills.includes(skillId)) {
      updateData({ skills: data.skills.filter((id) => id !== skillId) });
    } else {
      if (selectedCount >= maxSlots) return;
      updateData({ skills: [...data.skills, skillId] });
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Perícias Treinadas</h3>
          <p className="text-xs text-gray-400">
            Sua Inteligência ({data.attributes.inteligencia}) concede vagas de Perícias Treinadas.
          </p>
        </div>

        <span
          className={`text-xs font-bold rounded-lg px-2.5 py-1 ${
            selectedCount === maxSlots
              ? "bg-green-950 border border-green-800 text-green-400"
              : "bg-purple-950 border border-purple-800 text-purple-300"
          }`}
        >
          {selectedCount} / {maxSlots} selecionada(s)
        </span>
      </div>

      <input
        type="text"
        placeholder="Buscar perícia por nome..."
        value={search}
        onChange={handleSearchChange}
        className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
      />

      {isLoading ? (
        <div className="flex min-h-[150px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : filteredSkills.length === 0 ? (
        <p className="text-xs text-gray-500 py-6 text-center">Nenhuma perícia encontrada.</p>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paginatedSkills.map((skill) => {
              const isSelected = data.skills.includes(skill.id);
              const isDisabled = !isSelected && selectedCount >= maxSlots;

              return (
                <div
                  key={skill.id}
                  onClick={() => !isDisabled && toggleSkill(skill.id)}
                  className={`relative overflow-hidden flex items-start gap-3 rounded-xl border p-3.5 transition-all ${
                    isDisabled
                      ? "opacity-40 cursor-not-allowed border-gray-800 bg-gray-950"
                      : "cursor-pointer"
                  } ${
                    isSelected
                      ? "border-purple-500 bg-purple-950/40 shadow-md shadow-purple-950/40"
                      : "border-gray-800 bg-gray-900 hover:border-gray-700"
                  }`}
                >
                  <div
                    className="absolute inset-0 z-0"
                    style={{ ...getSkillBackgroundStyle(skill.keyAttribute), opacity: 0.3 }}
                  />
                  <div className="relative z-10 flex items-start gap-3 w-full">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      disabled={isDisabled}
                      className="mt-1 h-4 w-4 rounded border-gray-700 bg-gray-900 text-purple-600 focus:ring-purple-500"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-white text-xs truncate">{skill.name}</h4>
                        <span className="rounded bg-purple-950/80 border border-purple-800/60 px-1.5 py-0.5 text-[9px] text-purple-300 font-bold uppercase">
                          {ATTRIBUTE_LABELS[skill.keyAttribute]}
                        </span>
                      </div>
                      {skill.description && (
                        <p className="mt-1 text-[11px] text-gray-400 line-clamp-2">
                          {skill.description}
                        </p>
                      )}
                      {skill.rollExpression && (
                        <span className="mt-1 inline-block text-[10px] text-purple-400 font-mono">
                          {skill.rollExpression}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-gray-800 pt-3 text-xs text-gray-400">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage <= 1}
              className="rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-white hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Anterior
            </button>
            <span>
              Página <strong className="text-white">{currentPage}</strong> de{" "}
              <strong className="text-white">{totalPages}</strong> ({filteredSkills.length}{" "}
              {filteredSkills.length === 1 ? "item" : "itens"})
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage >= totalPages}
              className="rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-white hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Próximo
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// =============================================================================
// Step 5: Magias & Habilidades
// =============================================================================

function WizardStepSpells({
  data,
  updateData,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
}) {
  const { data: spellsResponse, isLoading } = useContentByTypeQuery("spells");
  const spells = spellsResponse?.data ?? [];
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const ITEMS_PER_PAGE = 10;

  // No nível 1, apenas magias de Círculo 1
  const level1Spells = useMemo(() => spells.filter((s) => s.circle === 1), [spells]);

  const filteredSpells = useMemo(() => {
    if (!search.trim()) return level1Spells;
    const q = search.toLowerCase();
    return level1Spells.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q)),
    );
  }, [level1Spells, search]);

  const totalPages = Math.ceil(filteredSpells.length / ITEMS_PER_PAGE) || 1;
  const currentPage = Math.min(page, totalPages);

  const paginatedSpells = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredSpells.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredSpells, currentPage]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const maxSpells = 3;
  const selectedCount = data.spells.length;

  const toggleSpell = (spellId: string) => {
    if (data.spells.includes(spellId)) {
      updateData({ spells: data.spells.filter((id) => id !== spellId) });
    } else {
      if (selectedCount >= maxSpells) return;
      updateData({ spells: [...data.spells, spellId] });
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Magias & Habilidades (1º Círculo)</h3>
          <p className="text-xs text-gray-400">
            No Nível 1, escolha até {maxSpells} magias do 1º Círculo.
          </p>
        </div>

        <span
          className={`text-xs font-bold rounded-lg px-2.5 py-1 ${
            selectedCount === maxSpells
              ? "bg-green-950 border border-green-800 text-green-400"
              : "bg-purple-950 border border-purple-800 text-purple-300"
          }`}
        >
          {selectedCount} / {maxSpells} selecionada(s)
        </span>
      </div>

      <input
        type="text"
        placeholder="Buscar magia por nome..."
        value={search}
        onChange={handleSearchChange}
        className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
      />

      {isLoading ? (
        <div className="flex min-h-[150px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : filteredSpells.length === 0 ? (
        <p className="text-xs text-gray-500 py-6 text-center">
          Nenhuma magia de 1º Círculo encontrada.
        </p>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paginatedSpells.map((spell) => {
              const isSelected = data.spells.includes(spell.id);
              const isDisabled = !isSelected && selectedCount >= maxSpells;
              const actionCost = SPELL_ACTION_COST_BY_CIRCLE[spell.circle] ?? 1;

              return (
                <div
                  key={spell.id}
                  onClick={() => !isDisabled && toggleSpell(spell.id)}
                  className={`relative overflow-hidden flex items-start gap-3 rounded-xl border p-3.5 transition-all ${
                    isDisabled
                      ? "opacity-40 cursor-not-allowed border-gray-800 bg-gray-950"
                      : "cursor-pointer"
                  } ${
                    isSelected
                      ? "border-purple-500 bg-purple-950/40 shadow-md shadow-purple-950/40"
                      : "border-gray-800 bg-gray-900 hover:border-gray-700"
                  }`}
                >
                  <div
                    className="absolute inset-0 z-0"
                    style={{ ...getSpellBackgroundStyle(spell.circle), opacity: 0.3 }}
                  />
                  <div className="relative z-10 flex items-start gap-3 w-full">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      disabled={isDisabled}
                      className="mt-1 h-4 w-4 rounded border-gray-700 bg-gray-900 text-purple-600 focus:ring-purple-500"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-white text-xs truncate">{spell.name}</h4>
                        <span className="rounded bg-blue-950 border border-blue-800/60 px-1.5 py-0.5 text-[9px] text-blue-300 font-bold">
                          {spell.manaCost} MP
                        </span>
                      </div>

                      {spell.description && (
                        <p className="mt-1 text-[11px] text-gray-400 line-clamp-2">
                          {spell.description}
                        </p>
                      )}

                      <div className="mt-2 flex items-center gap-2 text-[10px] text-gray-400">
                        <span>⚡ {actionCost} ação(ões)</span>
                        {spell.useType && <span className="capitalize">• {spell.useType}</span>}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-gray-800 pt-3 text-xs text-gray-400">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage <= 1}
              className="rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-white hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Anterior
            </button>
            <span>
              Página <strong className="text-white">{currentPage}</strong> de{" "}
              <strong className="text-white">{totalPages}</strong> ({filteredSpells.length}{" "}
              {filteredSpells.length === 1 ? "item" : "itens"})
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage >= totalPages}
              className="rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-white hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Próximo
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// =============================================================================
// Step 6: Revisão & Confirmação
// =============================================================================

function WizardStepReview({
  data,
  pendingImagePreview,
}: {
  data: WizardData;
  pendingImagePreview?: string | null;
}) {
  const { data: racesResponse } = useRacesQuery();
  const { data: classesResponse } = useClassesQuery();
  const races = racesResponse?.data ?? [];
  const classes = classesResponse?.data ?? [];
  const selectedRace = races.find((race) => race.id === data.raceId);
  const selectedClass = classes.find((characterClass) => characterClass.id === data.classId);
  const raceName = selectedRace?.name ?? null;
  const className = selectedClass?.name ?? null;
  const initialItemsList = selectedClass?.initialItems ?? [];
  const raceHpBonus = selectedRace?.hitPointsBonus ?? 0;

  const derived = useMemo(() => getDerivedStats(data.attributes, 1), [data.attributes]);

  const totalHpMax = derived.hitPointsMax + raceHpBonus;

  return (
    <div className="space-y-4 rounded-xl border border-gray-800 bg-gray-900/60 p-5">
      <h3 className="text-lg font-semibold text-white">Revisão do Personagem</h3>
      <p className="text-xs text-gray-400">
        Confira todas as estatísticas e seleções antes de criar o herói.
      </p>

      {/* Resumo do Personagem */}
      <div className="flex items-center gap-4 rounded-xl border border-purple-900/60 bg-purple-950/30 p-4">
        {pendingImagePreview || data.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pendingImagePreview || data.imageUrl!}
            alt={data.name}
            className="h-16 w-16 rounded-full border-2 border-purple-500 object-cover shrink-0"
          />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-purple-500 bg-purple-900 text-xl font-bold text-white shrink-0">
            {data.name.slice(0, 2).toUpperCase() || "??"}
          </div>
        )}
        <div>
          <h4 className="text-xl font-bold text-white">{data.name || "Sem Nome"}</h4>
          <p className="text-xs text-purple-300">
            {raceName || "Sem Raça"} • {className || "Sem Classe"} • Nível 1
          </p>
          {data.description && (
            <p className="mt-1 text-xs text-gray-400 line-clamp-2">{data.description}</p>
          )}
        </div>
      </div>

      {/* Atributos e Estatísticas Derivadas */}
      <div className="grid gap-3 grid-cols-1 md:grid-cols-2">
        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <h5 className="mb-2 text-xs font-bold text-purple-400 uppercase tracking-wider">
            Atributos Principais
          </h5>
          <div className="space-y-1 text-xs">
            {ATTRIBUTES.map((attr) => {
              const val = data.attributes[attr];
              const mod = derived.modifiers[attr];
              return (
                <div key={attr} className="flex justify-between border-b border-gray-800/50 py-1">
                  <span className="flex items-center gap-2 text-gray-300">
                    <LmAttributeIcon attribute={attr} size={20} className="shrink-0" />
                    {ATTRIBUTE_LABELS[attr]}:
                  </span>
                  <span className="font-bold text-white">
                    {val} (mod {mod >= 0 ? `+${mod}` : mod})
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <h5 className="mb-2 text-xs font-bold text-purple-400 uppercase tracking-wider">
            Estatísticas Derivadas (Nível 1)
          </h5>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between border-b border-gray-800/50 py-1">
              <span className="text-gray-300">Vida Máxima (HP):</span>
              <span className="font-bold text-red-400">{totalHpMax} HP</span>
            </div>
            <div className="flex justify-between border-b border-gray-800/50 py-1">
              <span className="text-gray-300">Mana Máxima (MP):</span>
              <span className="font-bold text-blue-400">{derived.manaPointsMax} MP</span>
            </div>
            <div className="flex justify-between border-b border-gray-800/50 py-1">
              <span className="text-gray-300">Bloqueio Tático:</span>
              <span className="font-bold text-white">{derived.block}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-gray-300">Perícias Treinadas Selecionadas:</span>
              <span className="font-bold text-purple-300">{data.skills.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Itens Iniciais Concedidos pela Classe */}
      <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
        <h5 className="mb-2 text-xs font-bold text-purple-300 flex items-center gap-1.5">
          <span>🎒 Itens Iniciais da Classe (Concedidos Automáticos)</span>
        </h5>
        {initialItemsList.length === 0 ? (
          <p className="text-xs text-gray-500 italic">
            Nenhum item inicial padrão para a classe selecionada.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {initialItemsList.map((item, idx) => (
              <span
                key={idx}
                className="rounded-lg bg-purple-950/80 border border-purple-800/60 px-2.5 py-1 text-xs font-semibold text-purple-200"
              >
                {item.quantity}x {item.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
