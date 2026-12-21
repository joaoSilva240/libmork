"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AncestryPreviewDialog,
  attributeSummary,
} from "@/components/characters/AncestryPreviewDialog";
import { getAncestryBannerArt } from "@/lib/content/ancestry-banner-art";
import { Backpack, Check, Link2, Minus, Plus, Sparkles, Upload, X, Zap } from "lucide-react";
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
import { CharacterAICreationOverlay } from "@/components/characters/CharacterAICreationOverlay";
import type {
  AICreationDraft,
  AICreationPreview,
} from "@/components/characters/CharacterAICreationOverlay";
import {
  useClassesQuery,
  useContentByTypeQuery,
  useRacesQuery,
} from "@/hooks/queries/useMetadataQueries";
import { LmAttributeIcon } from "@/components/assets";
import { isValidMediaUrl } from "@/lib/validators/media-url";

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
  return race.imageUrl?.trim() || getAncestryBannerArt("libmork", race.name) || null;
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

  const [currentStep, setCurrentStep] = useState(0);
  const [wizardData, setWizardData] = useState<WizardData>(() => getInitialWizardData(campaignId));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toasts, setToasts] = useState<
    Array<{ id: string; message: string; type?: "error" | "success" | "info" | "warning" }>
  >([]);
  const [hydrated, setHydrated] = useState(false);
  const [isAICreationOpen, setIsAICreationOpen] = useState(false);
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
          if (wizardData.imageUrl && !isValidMediaUrl(wizardData.imageUrl)) {
            addToast(
              "Link de imagem inválido. Use http(s):// ou um caminho /api/uploads/...",
              "warning",
            );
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

  return (
    <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]">
      {/* Toast Container */}
      {toasts.length > 0 && (
        <div className="fixed top-[calc(5.25rem+env(safe-area-inset-top,0px))] right-4 z-[9999] flex flex-col gap-2">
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

      {/* Cabeçalho e Stepper Fixos abaixo do PlayerHeader */}
      <div className="sticky top-[calc(4.75rem+env(safe-area-inset-top,0px))] z-20 mb-6 border-b border-secondary-border bg-dominant-deep/95 pt-3 pb-3 backdrop-blur-md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-secondary-pure">
            Criar Personagem
          </h2>
          <Button
            onClick={() => setIsAICreationOpen(true)}
            className="min-h-[40px] gap-2 touch-manipulation"
          >
            <Sparkles size={16} aria-hidden="true" /> Conversar com a IA
          </Button>
        </div>
        <WizardStepper
          currentStep={currentStep}
          onStepClick={setCurrentStep}
          wizardData={wizardData}
          validateStep={validateStep}
        />
      </div>

      {/* Conteúdo da Etapa em fluxo natural (sem scroll duplo) */}
      <div className="space-y-4">
        {currentStep === 0 && (
          <WizardStepBasicInfo
            data={wizardData}
            updateData={updateData}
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

      {/* Barra de Navegação Fixa na Parte Inferior */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4"
        style={{ paddingBottom: `max(0.75rem, env(safe-area-inset-bottom, 0px))` }}
      >
        <div className="liquid-glass-dock pointer-events-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-full px-4 py-2.5 sm:px-6">
          <Button
            variant="secondary"
            onClick={goBack}
            disabled={currentStep === 0 || isSubmitting}
            className="min-h-[44px] min-w-[100px] touch-manipulation"
          >
            Voltar
          </Button>

          {currentStep < STEPS.length - 1 ? (
            <Button
              onClick={goNext}
              disabled={isSubmitting}
              className="min-h-[44px] min-w-[100px] touch-manipulation"
            >
              Próximo
            </Button>
          ) : (
            <Button
              onClick={handleSubmit}
              isLoading={isSubmitting}
              className="min-h-[44px] min-w-[150px] touch-manipulation"
            >
              Criar Personagem
            </Button>
          )}
        </div>
      </div>

      {isAICreationOpen && (
        <CharacterAICreationOverlay
          draft={wizardData}
          onClose={() => setIsAICreationOpen(false)}
          onAcceptSuggestion={(suggestion: AICreationDraft) => {
            setWizardData((current) => ({
              ...current,
              ...suggestion,
              attributes: suggestion.attributes
                ? { ...current.attributes, ...suggestion.attributes }
                : current.attributes,
            }));
          }}
          onApplyPreview={(preview: AICreationPreview) => {
            setWizardData((current) => ({
              ...current,
              name: preview.name,
              description: preview.description,
              raceId: preview.raceId,
              classId: preview.classId,
              attributes: preview.attributes,
              skills: preview.skills,
              spells: preview.spells,
            }));
            setCurrentStep(6);
            setIsAICreationOpen(false);
          }}
        />
      )}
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
    activeStepRef.current?.scrollIntoView?.({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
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
              className={`flex min-h-[44px] flex-col items-center gap-1.5 rounded-xl border px-3 py-2 transition-all duration-200 shrink-0 snap-center cursor-pointer touch-manipulation ${
                isActive
                  ? "border-accent bg-accent/15 shadow-sm"
                  : isCompleted
                    ? "border-emerald-500/40 bg-secondary-card opacity-95 hover:opacity-100"
                    : "border-secondary-border bg-secondary-card/60 opacity-75 hover:opacity-100"
              }`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-all duration-200 ${
                  isActive
                    ? "bg-accent text-white shadow-sm"
                    : isCompleted
                      ? "bg-emerald-600 text-white"
                      : "border border-secondary-border bg-dominant-container text-secondary-muted"
                }`}
              >
                {isCompleted ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <span aria-hidden="true" className="font-fantasy text-lg leading-none">
                    {STEP_GLYPHS[idx]}
                  </span>
                )}
              </span>
              <span
                className={`text-xs font-semibold whitespace-nowrap tracking-wide ${
                  isActive
                    ? "font-bold text-accent"
                    : isCompleted
                      ? "text-emerald-500"
                      : "text-secondary-muted"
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
  pendingImagePreview,
  onImageFileChange,
}: {
  data: WizardData;
  updateData: (partial: Partial<WizardData>) => void;
  pendingImagePreview: string | null;
  onImageFileChange: (file: File | null) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarMode, setAvatarMode] = useState<"url" | "upload">(data.imageUrl ? "url" : "upload");
  const [urlTouched, setUrlTouched] = useState(false);
  return (
    <div className="mx-auto max-w-3xl space-y-5 rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-6 shadow-md">
      <div>
        <h3 className="text-lg font-bold text-secondary-pure tracking-wide">Informações Básicas</h3>
        <p className="mt-0.5 text-xs text-secondary-muted">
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
        className="border-secondary-border bg-secondary-input text-secondary-pure focus:border-accent"
      />

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-secondary-pure">
          Descrição / Background{" "}
          <span className="text-xs font-normal text-secondary-muted">(opcional)</span>
        </label>
        <div className="relative rounded-lg border border-secondary-border bg-secondary-input p-1.5 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/50 transition-all">
          <textarea
            value={data.description}
            onChange={(e) => updateData({ description: e.target.value })}
            placeholder="Um breve histórico, personalidade ou aparência do herói..."
            rows={4}
            maxLength={500}
            className="w-full min-h-[120px] resize-y rounded-md bg-transparent p-2 text-sm text-secondary-pure placeholder:text-secondary-muted/70 scrollbar-hide focus:outline-none"
          />
          <div className="flex justify-end border-t border-secondary-border px-2 pt-1 pb-0.5">
            <span className="text-[11px] font-medium text-secondary-muted">
              <span
                className={
                  data.description.length >= 480
                    ? "text-amber-500 font-bold"
                    : "text-secondary-muted"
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
        <div className="flex items-center justify-between gap-2">
          <label className="block text-sm font-medium text-secondary-pure">
            Imagem / Avatar{" "}
            <span className="text-xs font-normal text-secondary-muted">(opcional)</span>
          </label>
          <div className="inline-flex rounded-lg border border-secondary-border bg-dominant-deep p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setAvatarMode("url")}
              aria-pressed={avatarMode === "url"}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                avatarMode === "url"
                  ? "bg-accent text-white"
                  : "text-secondary-muted hover:text-secondary-pure"
              }`}
            >
              <Link2 className="h-3 w-3" aria-hidden="true" />
              <span>Link</span>
            </button>
            <button
              type="button"
              onClick={() => setAvatarMode("upload")}
              aria-pressed={avatarMode === "upload"}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                avatarMode === "upload"
                  ? "bg-accent text-white"
                  : "text-secondary-muted hover:text-secondary-pure"
              }`}
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>Arquivo</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {/* Preview */}
          {pendingImagePreview || data.imageUrl ? (
            <div className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingImagePreview || data.imageUrl!}
                alt="Preview"
                className="h-16 w-16 rounded-full border-2 border-accent object-cover shadow-md"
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
                className="absolute -top-1.5 -right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-red-600 text-white shadow-sm hover:bg-red-500 transition-colors cursor-pointer touch-manipulation"
                aria-label="Remover imagem"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-secondary-border bg-dominant-container/50 text-secondary-muted">
              <span className="font-fantasy text-2xl">A</span>
            </div>
          )}

          {avatarMode === "upload" ? (
            <div key="avatar-upload">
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
                className="min-h-[40px] rounded-lg border border-secondary-border bg-dominant-container px-3.5 py-2 text-xs font-semibold text-secondary-pure hover:border-accent hover:text-accent transition-all cursor-pointer touch-manipulation"
              >
                {pendingImagePreview || data.imageUrl ? "Trocar imagem" : "Enviar imagem"}
              </button>
              <p className="mt-1 text-[10px] text-secondary-muted">JPG, PNG ou WEBP · máx. 5MB</p>
            </div>
          ) : (
            <div key="avatar-url" className="min-w-0 flex-1">
              <input
                type="url"
                aria-label="Link da imagem do avatar"
                placeholder="https://exemplo.com/retrato.jpg"
                value={data.imageUrl ?? ""}
                onBlur={() => setUrlTouched(true)}
                onChange={(e) => {
                  const url = e.target.value;
                  if (url) onImageFileChange(null);
                  updateData({ imageUrl: url || null });
                }}
                className="min-h-[40px] w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2 font-mono text-xs text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
              />
              <p
                className={`mt-1 text-[10px] ${
                  urlTouched && data.imageUrl && !isValidMediaUrl(data.imageUrl)
                    ? "text-red-400"
                    : "text-secondary-muted"
                }`}
              >
                {urlTouched && data.imageUrl && !isValidMediaUrl(data.imageUrl)
                  ? "Use http(s):// ou um caminho /api/uploads/..."
                  : "Aceita http(s):// ou /api/uploads/..."}
              </p>
            </div>
          )}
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
  const [previewRace, setPreviewRace] = useState<RaceData | null>(null);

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
    <div className="relative space-y-4 overflow-hidden rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-5">
      {selectedRace && (
        <>
          {getImageUrl(selectedRace) ? (
            <div className="absolute inset-0 z-0 blur-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getImageUrl(selectedRace)!}
                alt=""
                className="h-full w-full object-cover object-right"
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-secondary-pure">Escolha a Raça</h3>
            <p className="text-xs text-secondary-muted">
              A raça define traços, velocidade e bônus de vida inicial.
            </p>
          </div>
          {data.raceId && (
            <button
              type="button"
              onClick={() => updateData({ raceId: null })}
              className="min-h-[36px] rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:underline cursor-pointer"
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
          className="mt-4 w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2.5 text-sm text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
        />

        {isLoading ? (
          <div className="mt-4 flex min-h-[150px] items-center justify-center">
            <Spinner size="md" />
          </div>
        ) : filteredRaces.length === 0 ? (
          <p className="mt-4 py-6 text-center text-xs text-secondary-muted">
            Nenhuma raça encontrada.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredRaces.map((race) => {
              const isSelected = data.raceId === race.id;
              const raceImage = getImageUrl(race);
              return (
                <div
                  key={race.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-haspopup="dialog"
                  onClick={() => setPreviewRace(race)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setPreviewRace(race);
                    }
                  }}
                  className={`relative min-h-[140px] cursor-pointer overflow-hidden rounded-xl border p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent touch-manipulation ${
                    isSelected
                      ? "border-accent bg-accent/15 shadow-md"
                      : "border-secondary-border bg-dominant-deep/70 hover:border-accent/60"
                  }`}
                >
                  {raceImage ? (
                    <div className="absolute inset-0 z-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={raceImage}
                        alt=""
                        className="h-full w-full object-cover object-right"
                        style={{ opacity: 0.4 }}
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            "linear-gradient(to top, rgb(17 24 39 / 0.85), rgb(17 24 39 / 0.5), transparent)",
                        }}
                      />
                    </div>
                  ) : (
                    <div
                      className="absolute inset-0 z-0"
                      style={{ ...getRaceBackgroundStyle(race), opacity: 0.25 }}
                    />
                  )}

                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-secondary-pure">{race.name}</h4>
                      {isSelected && (
                        <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Selecionada
                        </span>
                      )}
                    </div>

                    {race.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-secondary-muted">
                        {race.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                      {race.hitPointsBonus > 0 && (
                        <span className="rounded border border-red-800/60 bg-red-950 px-1.5 py-0.5 font-semibold text-red-300">
                          +{race.hitPointsBonus} HP
                        </span>
                      )}
                      <span className="rounded bg-dominant-container px-1.5 py-0.5 text-secondary-offwhite">
                        Desloc: {race.speed}ft
                      </span>
                      <span className="rounded bg-dominant-container px-1.5 py-0.5 text-secondary-offwhite">
                        Tamanho: {race.size}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {previewRace && (
          <AncestryPreviewDialog
            kind="Raça"
            name={previewRace.name}
            image={getImageUrl(previewRace)}
            description={previewRace.description}
            details={[
              { label: "Pontos de vida", value: String(previewRace.hitPointsBonus) },
              { label: "Deslocamento", value: `${previewRace.speed} ft` },
              { label: "Tamanho", value: previewRace.size },
              ...(previewRace.languages.length
                ? [{ label: "Idiomas", value: previewRace.languages.join(", ") }]
                : []),
              ...(Object.keys(previewRace.attributeBonuses).length
                ? [
                    {
                      label: "Atributos",
                      value: attributeSummary(
                        previewRace.attributeBonuses,
                        (key) => ATTRIBUTE_LABELS[key as Attribute] ?? key,
                      ),
                    },
                  ]
                : []),
            ]}
            sections={[
              { title: "Traços raciais", entries: previewRace.traits },
              { title: "Heranças", entries: previewRace.heritages },
            ]}
            onCancel={() => setPreviewRace(null)}
            onConfirm={() => {
              updateData({ raceId: previewRace.id });
              setPreviewRace(null);
            }}
          />
        )}

        {selectedRace && (
          <div className="mt-4 rounded-lg border border-accent/40 bg-accent/10 p-3 text-xs text-secondary-pure">
            <span className="font-bold text-accent">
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
    <div className="space-y-4 rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-secondary-pure">Escolha a Classe</h3>
          <p className="text-xs text-secondary-muted">
            A classe determina seu treinamento em combate, magia e equipamentos iniciais.
          </p>
        </div>
        {data.classId && (
          <button
            type="button"
            onClick={() => updateData({ classId: null })}
            className="min-h-[36px] rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:underline cursor-pointer"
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
        className="w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2.5 text-sm text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
      />

      {isLoading ? (
        <div className="flex min-h-[150px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : filteredClasses.length === 0 ? (
        <p className="py-6 text-center text-xs text-secondary-muted">Nenhuma classe cadastrada.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredClasses.map((cls) => {
            const isSelected = data.classId === cls.id;
            return (
              <div
                key={cls.id}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onClick={() => updateData({ classId: isSelected ? null : cls.id })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    updateData({ classId: isSelected ? null : cls.id });
                  }
                }}
                className={`relative cursor-pointer overflow-hidden rounded-xl border p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent touch-manipulation ${
                  isSelected
                    ? "border-accent bg-accent/15 shadow-md"
                    : "border-secondary-border bg-dominant-deep/70 hover:border-accent/60"
                }`}
              >
                <div
                  className="absolute inset-0 z-0"
                  style={{ ...getClassBackgroundStyle(cls.name), opacity: 0.25 }}
                />
                <div className="relative z-10">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-secondary-pure">{cls.name}</h4>
                    {isSelected && (
                      <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Selecionada
                      </span>
                    )}
                  </div>

                  {cls.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-secondary-muted">
                      {cls.description}
                    </p>
                  )}

                  {cls.initialItems && cls.initialItems.length > 0 && (
                    <div className="mt-2 text-[10px] text-secondary-muted">
                      <span className="font-semibold text-accent">Equipamentos da classe:</span>{" "}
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
        <div className="mt-4 rounded-lg border border-accent/40 bg-accent/10 p-3 text-xs text-secondary-pure">
          <span className="font-bold text-accent">Classe Selecionada: {selectedClass.name}</span>.
          Os itens iniciais desta classe serão concedidos automaticamente ao inventário!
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
    <div className="space-y-4 rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-secondary-pure">Distribuição de Atributos</h3>
          <p className="text-xs text-secondary-muted">
            Cada atributo começa em 8. Distribua os 8 pontos livres disponíveis.
          </p>
        </div>
        <span
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
            remainingPoints === 0
              ? "border-emerald-600/50 bg-emerald-500/15 text-emerald-500"
              : "border-amber-600/50 bg-amber-500/15 text-amber-500"
          }`}
        >
          {remainingPoints} ponto(s) restante(s)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {ATTRIBUTES.map((attr) => {
          const val = data.attributes[attr];
          const mod = getModifier(val);
          return (
            <div
              key={attr}
              className="flex items-center justify-between gap-2 rounded-xl border border-secondary-border bg-dominant-deep/70 px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <LmAttributeIcon attribute={attr} size={28} className="shrink-0" />
                <div className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-secondary-pure">
                    {ATTRIBUTE_LABELS[attr]}
                  </span>
                  <span className="text-xs text-secondary-muted">
                    mod {mod >= 0 ? `+${mod}` : mod}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <button
                  type="button"
                  aria-label={`Diminuir ${ATTRIBUTE_LABELS[attr]}`}
                  onClick={() => handleDecrement(attr)}
                  disabled={val <= ATTRIBUTE_BASE_VALUE}
                  className="inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-lg border border-secondary-border bg-dominant-container text-secondary-pure hover:border-accent/60 hover:bg-dominant-container/80 disabled:opacity-30 cursor-pointer touch-manipulation"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-8 text-center text-base font-bold text-secondary-pure">
                  {val}
                </span>
                <button
                  type="button"
                  aria-label={`Aumentar ${ATTRIBUTE_LABELS[attr]}`}
                  onClick={() => handleIncrement(attr)}
                  disabled={remainingPoints <= 0}
                  className="inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-lg border border-secondary-border bg-dominant-container text-secondary-pure hover:border-accent/60 hover:bg-dominant-container/80 disabled:opacity-30 cursor-pointer touch-manipulation"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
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
    <div className="space-y-4 rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-secondary-pure">Perícias Treinadas</h3>
          <p className="text-xs text-secondary-muted">
            Sua Inteligência ({data.attributes.inteligencia}) concede vagas de Perícias Treinadas.
          </p>
        </div>

        <span
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
            selectedCount === maxSlots
              ? "border-emerald-600/50 bg-emerald-500/15 text-emerald-500"
              : "border-accent/40 bg-accent/15 text-accent"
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
        className="w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2.5 text-sm text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
      />

      {isLoading ? (
        <div className="flex min-h-[150px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : filteredSkills.length === 0 ? (
        <p className="py-6 text-center text-xs text-secondary-muted">Nenhuma perícia encontrada.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paginatedSkills.map((skill) => {
              const isSelected = data.skills.includes(skill.id);
              const isDisabled = !isSelected && selectedCount >= maxSlots;

              return (
                <div
                  key={skill.id}
                  role="button"
                  tabIndex={isDisabled ? -1 : 0}
                  aria-pressed={isSelected}
                  aria-disabled={isDisabled}
                  onClick={() => !isDisabled && toggleSkill(skill.id)}
                  onKeyDown={(e) => {
                    if (!isDisabled && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      toggleSkill(skill.id);
                    }
                  }}
                  className={`relative flex items-start gap-3 overflow-hidden rounded-xl border p-3.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent touch-manipulation ${
                    isDisabled
                      ? "cursor-not-allowed border-secondary-border bg-dominant-deep/40 opacity-40"
                      : "cursor-pointer"
                  } ${
                    isSelected
                      ? "border-accent bg-accent/15 shadow-sm"
                      : "border-secondary-border bg-dominant-deep/70 hover:border-accent/60"
                  }`}
                >
                  <div
                    className="absolute inset-0 z-0"
                    style={{ ...getSkillBackgroundStyle(skill.keyAttribute), opacity: 0.25 }}
                  />
                  <div className="relative z-10 flex w-full items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      disabled={isDisabled}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="mt-1 h-4 w-4 rounded border-secondary-border bg-secondary-input text-accent focus:ring-accent"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-xs font-bold text-secondary-pure">
                          {skill.name}
                        </h4>
                        <span className="shrink-0 rounded border border-accent/40 bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                          {ATTRIBUTE_LABELS[skill.keyAttribute]}
                        </span>
                      </div>
                      {skill.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-secondary-muted">
                          {skill.description}
                        </p>
                      )}
                      {skill.rollExpression && (
                        <span className="mt-1 inline-block font-mono text-[10px] text-accent">
                          {skill.rollExpression}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-secondary-border pt-3 text-xs text-secondary-muted">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage <= 1}
              className="min-h-[40px] rounded-lg border border-secondary-border bg-dominant-container px-3.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer touch-manipulation"
            >
              Anterior
            </button>
            <span>
              Página <strong className="text-secondary-pure">{currentPage}</strong> de{" "}
              <strong className="text-secondary-pure">{totalPages}</strong> ({filteredSkills.length}{" "}
              {filteredSkills.length === 1 ? "item" : "itens"})
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage >= totalPages}
              className="min-h-[40px] rounded-lg border border-secondary-border bg-dominant-container px-3.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer touch-manipulation"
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
    <div className="space-y-4 rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-secondary-pure">
            Magias & Habilidades (1º Círculo)
          </h3>
          <p className="text-xs text-secondary-muted">
            No Nível 1, escolha até {maxSpells} magias do 1º Círculo.
          </p>
        </div>

        <span
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
            selectedCount === maxSpells
              ? "border-emerald-600/50 bg-emerald-500/15 text-emerald-500"
              : "border-accent/40 bg-accent/15 text-accent"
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
        className="w-full rounded-lg border border-secondary-border bg-secondary-input px-3 py-2.5 text-sm text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
      />

      {isLoading ? (
        <div className="flex min-h-[150px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : filteredSpells.length === 0 ? (
        <p className="py-6 text-center text-xs text-secondary-muted">
          Nenhuma magia de 1º Círculo encontrada.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paginatedSpells.map((spell) => {
              const isSelected = data.spells.includes(spell.id);
              const isDisabled = !isSelected && selectedCount >= maxSpells;
              const actionCost = SPELL_ACTION_COST_BY_CIRCLE[spell.circle] ?? 1;

              return (
                <div
                  key={spell.id}
                  role="button"
                  tabIndex={isDisabled ? -1 : 0}
                  aria-pressed={isSelected}
                  aria-disabled={isDisabled}
                  onClick={() => !isDisabled && toggleSpell(spell.id)}
                  onKeyDown={(e) => {
                    if (!isDisabled && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      toggleSpell(spell.id);
                    }
                  }}
                  className={`relative flex items-start gap-3 overflow-hidden rounded-xl border p-3.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent touch-manipulation ${
                    isDisabled
                      ? "cursor-not-allowed border-secondary-border bg-dominant-deep/40 opacity-40"
                      : "cursor-pointer"
                  } ${
                    isSelected
                      ? "border-accent bg-accent/15 shadow-sm"
                      : "border-secondary-border bg-dominant-deep/70 hover:border-accent/60"
                  }`}
                >
                  <div
                    className="absolute inset-0 z-0"
                    style={{ ...getSpellBackgroundStyle(spell.circle), opacity: 0.25 }}
                  />
                  <div className="relative z-10 flex w-full items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      disabled={isDisabled}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="mt-1 h-4 w-4 rounded border-secondary-border bg-secondary-input text-accent focus:ring-accent"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-xs font-bold text-secondary-pure">
                          {spell.name}
                        </h4>
                        <span className="shrink-0 rounded border border-blue-700/60 bg-blue-950 px-1.5 py-0.5 text-[9px] font-bold text-blue-300">
                          {spell.manaCost} MP
                        </span>
                      </div>

                      {spell.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-secondary-muted">
                          {spell.description}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-secondary-muted">
                        <span className="inline-flex items-center gap-1">
                          <Zap className="h-3 w-3 text-amber-500" aria-hidden="true" />
                          {actionCost} ação(ões)
                        </span>
                        {spell.useType && <span className="capitalize">• {spell.useType}</span>}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-secondary-border pt-3 text-xs text-secondary-muted">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage <= 1}
              className="min-h-[40px] rounded-lg border border-secondary-border bg-dominant-container px-3.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer touch-manipulation"
            >
              Anterior
            </button>
            <span>
              Página <strong className="text-secondary-pure">{currentPage}</strong> de{" "}
              <strong className="text-secondary-pure">{totalPages}</strong> ({filteredSpells.length}{" "}
              {filteredSpells.length === 1 ? "item" : "itens"})
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage >= totalPages}
              className="min-h-[40px] rounded-lg border border-secondary-border bg-dominant-container px-3.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer touch-manipulation"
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
    <div className="space-y-4 rounded-xl border border-secondary-border bg-secondary-card p-4 sm:p-5">
      <div>
        <h3 className="text-lg font-semibold text-secondary-pure">Revisão do Personagem</h3>
        <p className="text-xs text-secondary-muted">
          Confira todas as estatísticas e seleções antes de criar o herói.
        </p>
      </div>

      {/* Resumo do Personagem */}
      <div className="flex items-center gap-4 rounded-xl border border-accent/40 bg-accent/10 p-4">
        {pendingImagePreview || data.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pendingImagePreview || data.imageUrl!}
            alt={data.name}
            className="h-16 w-16 shrink-0 rounded-full border-2 border-accent object-cover"
          />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-accent bg-accent/20 text-xl font-bold text-secondary-pure">
            {data.name.slice(0, 2).toUpperCase() || "??"}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-xl font-bold text-secondary-pure">
            {data.name || "Sem Nome"}
          </h4>
          <p className="text-xs font-medium text-accent">
            {raceName || "Sem Raça"} • {className || "Sem Classe"} • Nível 1
          </p>
          {data.description && (
            <p className="mt-1 line-clamp-2 text-xs text-secondary-muted">{data.description}</p>
          )}
        </div>
      </div>

      {/* Atributos e Estatísticas Derivadas */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-4">
          <h5 className="mb-2 text-xs font-bold uppercase tracking-wider text-accent">
            Atributos Principais
          </h5>
          <div className="space-y-1 text-xs">
            {ATTRIBUTES.map((attr) => {
              const val = data.attributes[attr];
              const mod = derived.modifiers[attr];
              return (
                <div
                  key={attr}
                  className="flex justify-between border-b border-secondary-border/50 py-1.5"
                >
                  <span className="flex items-center gap-2 text-secondary-offwhite">
                    <LmAttributeIcon attribute={attr} size={20} className="shrink-0" />
                    {ATTRIBUTE_LABELS[attr]}:
                  </span>
                  <span className="font-bold text-secondary-pure">
                    {val} (mod {mod >= 0 ? `+${mod}` : mod})
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-4">
          <h5 className="mb-2 text-xs font-bold uppercase tracking-wider text-accent">
            Estatísticas Derivadas (Nível 1)
          </h5>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between border-b border-secondary-border/50 py-1.5">
              <span className="text-secondary-offwhite">Vida Máxima (HP):</span>
              <span className="font-bold text-red-500">{totalHpMax} HP</span>
            </div>
            <div className="flex justify-between border-b border-secondary-border/50 py-1.5">
              <span className="text-secondary-offwhite">Mana Máxima (MP):</span>
              <span className="font-bold text-blue-500">{derived.manaPointsMax} MP</span>
            </div>
            <div className="flex justify-between border-b border-secondary-border/50 py-1.5">
              <span className="text-secondary-offwhite">Bloqueio Tático:</span>
              <span className="font-bold text-secondary-pure">{derived.block}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-secondary-offwhite">Perícias Treinadas Selecionadas:</span>
              <span className="font-bold text-accent">{data.skills.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Itens Iniciais Concedidos pela Classe */}
      <div className="rounded-xl border border-secondary-border bg-dominant-deep/70 p-4">
        <h5 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-accent">
          <Backpack className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Itens Iniciais da Classe (Concedidos Automáticos)</span>
        </h5>
        {initialItemsList.length === 0 ? (
          <p className="text-xs italic text-secondary-muted">
            Nenhum item inicial padrão para a classe selecionada.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {initialItemsList.map((item, idx) => (
              <span
                key={idx}
                className="rounded-lg border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-secondary-pure"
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
