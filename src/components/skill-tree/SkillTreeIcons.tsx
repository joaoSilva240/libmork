"use client";

import { useState } from "react";
import {
  Activity,
  Award,
  Axe,
  Ban,
  Bell,
  Bomb,
  BookMarked,
  BookOpen,
  Brain,
  Clock,
  CloudLightning,
  Cog,
  Compass,
  Cpu,
  Crosshair,
  Crown,
  Dices,
  Dna,
  Droplets,
  Dumbbell,
  Eye,
  EyeOff,
  Feather,
  FileSearch,
  Flag,
  Flame,
  FlaskConical,
  FlaskRound,
  Footprints,
  Gem,
  Ghost,
  GitBranch,
  Hammer,
  Hand,
  HandHeart,
  Heart,
  HeartHandshake,
  HeartPulse,
  Hourglass,
  Key,
  KeyRound,
  Layers,
  Leaf,
  Lock,
  MessageCircle,
  MessageSquareWarning,
  Minus,
  Moon,
  Mountain,
  Music,
  Music2,
  Orbit,
  PawPrint,
  Plus,
  Radio,
  RotateCcw,
  Scale,
  ScrollText,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldPlus,
  Skull,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Sword,
  Swords,
  Syringe,
  Target,
  Tornado,
  Trees,
  Unlock,
  Volume2,
  Wand2,
  Wind,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type {
  SkillAttributeKey,
  SkillNodeEffect,
  SkillRollScope,
  SkillStatKey,
} from "@/lib/skill-tree/types";

const ICON_REGISTRY: Record<string, LucideIcon> = {
  Sparkles,
  Swords,
  Sword,
  Shield,
  ShieldCheck,
  ShieldAlert,
  ShieldPlus,
  Flame,
  Zap,
  Heart,
  HeartPulse,
  HeartHandshake,
  HandHeart,
  Skull,
  Eye,
  EyeOff,
  Compass,
  Crosshair,
  Crown,
  BookOpen,
  BookMarked,
  FlaskConical,
  FlaskRound,
  Hammer,
  Feather,
  Moon,
  Sun,
  Wind,
  Mountain,
  Droplets,
  Snowflake,
  Leaf,
  Trees,
  Music,
  Music2,
  Ghost,
  Brain,
  Target,
  Footprints,
  Lock,
  Unlock,
  Wand2,
  Axe,
  Hand,
  Star,
  Stars: Sparkles,
  Gem,
  Key,
  KeyRound,
  Bell,
  Scale,
  Award,
  Layers,
  Orbit,
  GitBranch,
  Radio,
  Wrench,
  Cog,
  Cpu,
  Dna,
  Ban,
  RotateCcw,
  Plus,
  Minus,
  PawPrint,
  CloudLightning,
  Dumbbell,
  Dices,
  Clock,
  Hourglass,
  Search,
  FileSearch,
  Flag,
  ScrollText,
  Bomb,
  Syringe,
  Activity,
  Volume2,
  MessageCircle,
  MessageSquareWarning,
  Tornado,
};

/** Lista curada de ícones exibidos no seletor do Estúdio do Mestre. */
export const SKILL_TREE_ICON_NAMES = [
  "Sparkles",
  "Swords",
  "Sword",
  "Shield",
  "ShieldCheck",
  "ShieldAlert",
  "Flame",
  "Zap",
  "Heart",
  "HeartPulse",
  "Skull",
  "Eye",
  "EyeOff",
  "Compass",
  "Crosshair",
  "Crown",
  "BookOpen",
  "FlaskConical",
  "Hammer",
  "Feather",
  "Moon",
  "Sun",
  "Wind",
  "Mountain",
  "Droplets",
  "Snowflake",
  "Leaf",
  "Music",
  "Ghost",
  "Brain",
  "Target",
  "Footprints",
  "Wand2",
  "Axe",
  "Hand",
  "Star",
  "Gem",
  "Key",
  "Bell",
  "Scale",
  "Award",
  "Layers",
  "Orbit",
  "GitBranch",
  "Radio",
  "Wrench",
  "Dna",
  "PawPrint",
  "CloudLightning",
  "Hourglass",
] as const;

export function SkillTreeIcon({
  name,
  size = 18,
  className = "",
}: {
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const Icon = (name && ICON_REGISTRY[name]) || Sparkles;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

export function SkillTreeIconPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (nextIcon: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const normalized = filter.trim().toLowerCase();
  const visibleIcons = normalized
    ? SKILL_TREE_ICON_NAMES.filter((iconName) => iconName.toLowerCase().includes(normalized))
    : SKILL_TREE_ICON_NAMES;

  return (
    <div className="space-y-1.5">
      <input
        type="text"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filtrar ícone..."
        aria-label="Filtrar ícone da habilidade"
        className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-xs text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
      />
      <div
        className="grid max-h-36 grid-cols-7 gap-1 overflow-y-auto rounded-lg border border-dominant-border bg-dominant-deep/80 p-1.5"
        role="listbox"
        aria-label="Selecionar ícone"
      >
        {visibleIcons.map((iconName) => {
          const isSelected = value === iconName;
          return (
            <button
              key={iconName}
              type="button"
              role="option"
              aria-selected={isSelected}
              title={iconName}
              onClick={() => onChange(iconName)}
              className={`flex h-7 w-7 items-center justify-center rounded border transition-colors cursor-pointer ${
                isSelected
                  ? "border-accent bg-accent text-white"
                  : "border-transparent bg-secondary-card/70 text-secondary-muted hover:border-secondary-border hover:text-secondary-pure"
              }`}
            >
              <SkillTreeIcon name={iconName} size={14} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

const ATTRIBUTE_PT: Record<SkillAttributeKey, string> = {
  forca: "Força",
  destreza: "Destreza",
  vigor: "Vigor",
  inteligencia: "Inteligência",
  empatia: "Empatia",
  sorte: "Sorte",
};

const STAT_PT: Record<SkillStatKey, string> = {
  hp_max: "HP Máximo",
  mana_max: "Mana Máxima",
  block: "Bloqueio",
  armor_class: "CA",
  speed: "Deslocamento",
  extra_trained_skills: "Perícia Treinada Extra",
};

const ROLL_SCOPE_PT: Record<SkillRollScope, string> = {
  attack: "Ataque",
  damage: "Dano",
  skill: "Perícia",
  save: "Salvaguarda",
};

/** Formata qualquer `SkillNodeEffect` em rótulo legível em Português (Brasil). */
export function formatSkillEffectLabel(effect: SkillNodeEffect, rank = 1): string {
  switch (effect.type) {
    case "attribute_bonus": {
      const mult = effect.perRank === false ? 1 : Math.max(1, rank);
      const total = effect.value * mult;
      const sign = total >= 0 ? "+" : "";
      const suffix = effect.perRank !== false && rank === 1 ? " / rank" : "";
      return `${sign}${total} ${ATTRIBUTE_PT[effect.attribute] ?? effect.attribute}${suffix}`;
    }
    case "stat_bonus": {
      const mult = effect.perRank === false ? 1 : Math.max(1, rank);
      const total = effect.value * mult;
      const sign = total >= 0 ? "+" : "";
      const suffix = effect.perRank !== false && rank === 1 ? " / rank" : "";
      return `${sign}${total} ${STAT_PT[effect.stat] ?? effect.stat}${suffix}`;
    }
    case "grant_item":
      return `Item: ${effect.itemName}${
        effect.quantity && effect.quantity > 1 ? ` (x${effect.quantity})` : ""
      }`;
    case "spell_circle_unlock":
      return `Libera Magias até ${effect.maxCircle}º Círculo`;
    case "grant_skill":
      return `Concede Perícia: ${effect.skillName}`;
    case "grant_spell":
      return `Concede Magia: ${effect.spellName}`;
    case "grant_condition_immunity":
      return `Imunidade: ${effect.conditionName}`;
    case "roll_modifier":
      return `${effect.expression} ${ROLL_SCOPE_PT[effect.scope] ?? effect.scope} (${effect.label})`;
    case "narrative":
      return effect.summary;
  }
}
