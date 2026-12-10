import type { CSSProperties } from "react";
import { getStaticAssetUrl } from "@/lib/storage/static-assets";

// Local, generated banner art for the character creation selectors.
// An unknown ancestry deliberately keeps the original card styling.
const commonFantasy = {
  dwarf: "anao",
  elf: "elfo",
  gnome: "gnomo",
  halfling: "halfling",
  human: "humano",
  orc: "orc",
} as const;

const libmork: Readonly<Record<string, string>> = {
  ...commonFantasy,
  anao: "anao",
  elfo: "elfo",
  gnomo: "gnomo",
  pequenino: "halfling",
  humano: "humano",
  tiefling: "tiefling",
  draconato: "draconato",
  draconico: "draconato",
  dragonborn: "draconato",
  aasimar: "aasimar",
  genasi: "genasi",
  golias: "golias",
  goliath: "golias",
  tabaxi: "tabaxi",
  catfolk: "tabaxi",
  "povo-gato": "tabaxi",
  lizardfolk: "povo-lagarto",
  "povo-lagarto": "povo-lagarto",
  kenku: "kenku",
  tengu: "kenku",
  aarakocra: "aarakocra",
  vampiro: "vampiro",
  vampire: "vampiro",
  licantropo: "licantropo",
  lycanthrope: "licantropo",
  espirito: "espirito",
  spirit: "espirito",
  feerico: "feerico",
  fey: "feerico",
  demonio: "demonio",
  demoniaco: "demonio",
  demon: "demonio",
  extraplanar: "extraplanar",
  construto: "construto",
  construct: "construto",
  automaton: "construto",
  automato: "construto",
};

const fallout: Readonly<Record<string, string>> = {
  wastelander: "humano",
  survivor: "humano-alternativa",
  ghoul: "ghoul",
  super_mutant: "super-mutante",
};

const pf2e: Readonly<Record<string, string>> = {
  ...commonFantasy,
  goblin: "goblin",
  leshy: "leshy",
  kobold: "kobold",
  ratfolk: "povo-rato",
  fetchling: "fetchling",
  catfolk: "tabaxi",
  tengu: "kenku",
  automaton: "construto",
};

const artBySystem = { libmork, fallout, pf2e };

export function getAncestryBannerArt(
  system: keyof typeof artBySystem,
  ancestry: string,
): string | undefined {
  const key = ancestry
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const catalog = artBySystem[system];
  const asset = Object.prototype.hasOwnProperty.call(catalog, key) ? catalog[key] : undefined;
  return asset ? getStaticAssetUrl(`/assets/ancestry-banners/${asset}.webp`) : undefined;
}

// Keep the character visible on the right without losing contrast behind text.
export function getAncestryBannerStyle(
  system: "fallout" | "pf2e",
  ancestry: string,
): CSSProperties | undefined {
  const banner = getAncestryBannerArt(system, ancestry);
  if (!banner) return undefined;

  return {
    backgroundImage: `linear-gradient(to right, rgb(8 10 14 / 0.98), rgb(8 10 14 / 0.88) 47%, rgb(8 10 14 / 0.45)), url("${banner}")`,
    backgroundSize: "cover",
    backgroundPosition: "right center",
  };
}
