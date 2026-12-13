import { PF2E_RACES } from "@/lib/content/pf2e-races";
import { PF2E_BACKGROUNDS } from "@/lib/content/pf2e-backgrounds";
import { PF2E_CLASSES } from "@/lib/content/pf2e-classes";
import {
  PF2E_ATTRIBUTES,
  type Pf2eAttribute,
  type Pf2eProficiencyRank,
  type Attribute,
} from "@/lib/utils/constants";
import { PF2E_TO_LIBMORK_ATTRIBUTE, type AttributeMap } from "./attributes";
import { pf2eSystem } from "./systems/pf2eSystem";

export type Pf2eBuild = {
  raceKey: string;
  heritageName: string;
  backgroundKey: string;
  classKey: string;
  ancestryBoosts: Pf2eAttribute[];
  freeBoosts: Pf2eAttribute[];
};
export type Pf2eProfile = Partial<Pf2eBuild> & { ranks: Record<string, Pf2eProficiencyRank> };

export const skillAttributes: Record<string, Attribute> = {
  Acrobacia: "destreza",
  Arcanismo: "inteligencia",
  Atletismo: "forca",
  Conhecimento: "inteligencia",
  Diplomacia: "sorte",
  Enganação: "sorte",
  Furtividade: "destreza",
  Intimidação: "sorte",
  Ladroagem: "destreza",
  Medicina: "empatia",
  Natureza: "empatia",
  Ocultismo: "inteligencia",
  Ofício: "inteligencia",
  Performance: "sorte",
  Religião: "empatia",
  Sociedade: "inteligencia",
  Sobrevivência: "empatia",
};

// Perícias iniciais e especializações de nível 1. As demais defesas começam treinadas.
const training: Record<string, [string, string]> = {
  alchemist: ["Ofício", "fortitude reflex"],
  barbarian: ["Atletismo", "perception fortitude will"],
  bard: ["Performance", "perception will"],
  champion: ["Religião", "fortitude will"],
  cleric: ["Religião", "will"],
  druid: ["Natureza", "fortitude will"],
  fighter: ["Atletismo", "perception fortitude reflex"],
  gunslinger: ["Acrobacia", "perception fortitude reflex"],
  inventor: ["Ofício", "fortitude will"],
  investigator: ["Sociedade", "perception reflex will"],
  kineticist: ["Natureza", "fortitude will"],
  magus: ["Arcanismo", "fortitude will"],
  monk: ["Atletismo", "fortitude reflex will"],
  oracle: ["Religião", "will"],
  psychic: ["Ocultismo", "will"],
  ranger: ["Natureza", "perception fortitude reflex"],
  rogue: ["Furtividade", "perception reflex will"],
  sorcerer: ["Arcanismo", "will"],
  summoner: ["Arcanismo", "fortitude will"],
  swashbuckler: ["Acrobacia", "reflex will"],
  thaumaturge: ["Ocultismo", "perception fortitude will"],
  witch: ["Ocultismo", "will"],
  wizard: ["Arcanismo", "will"],
};

export function classTraining(key?: string) {
  const [skill, experts] = training[key ?? ""] ?? ["", ""];
  const rank = (stat: string) =>
    experts.split(" ").includes(stat) ? ("expert" as const) : ("trained" as const);
  return {
    skill,
    weapon: key === "fighter" ? ("expert" as const) : ("trained" as const),
    armor: key === "monk" ? ("expert" as const) : ("trained" as const),
    saves: {
      fortitude: rank("fortitude"),
      reflex: rank("reflex"),
      will: rank("will"),
      perception: rank("perception"),
    },
  };
}

export function initialRanks(build: Pf2eBuild) {
  const bg = PF2E_BACKGROUNDS.find((b) => b.key === build.backgroundKey)!;
  const skills = [bg.trainedSkill, classTraining(build.classKey).skill, bg.lore].filter(Boolean);
  return Object.fromEntries(skills.map((name) => [name, "trained" as const]));
}

export function buildAttributes(
  build: Pick<Pf2eBuild, "ancestryBoosts" | "freeBoosts"> & {
    classKey: string | null;
    backgroundKey: string | null;
  },
) {
  const background = PF2E_BACKGROUNDS.find((b) => b.key === build.backgroundKey);
  const cls = PF2E_CLASSES.find((c) => c.key === build.classKey);
  const boosts = [...(background?.attributeBoosts ?? []), cls?.keyAttribute];
  const values = {} as Record<Pf2eAttribute, number>;
  for (const key of PF2E_ATTRIBUTES) {
    const localKey = PF2E_TO_LIBMORK_ATTRIBUTE[key];
    values[key] =
      10 +
      2 *
        (Number(build.ancestryBoosts.includes(key)) +
          boosts.filter((b) => b === localKey).length +
          Number(build.freeBoosts.includes(key)));
  }
  return values;
}

export function pf2eStats(attributes: AttributeMap, level: number, build: Partial<Pf2eBuild>) {
  const race = PF2E_RACES.find((r) => r.key === build.raceKey);
  const cls = PF2E_CLASSES.find((c) => c.key === build.classKey);
  return {
    ...pf2eSystem.getDerivedStats(attributes, level),
    hitPointsMax:
      (race?.hitPointsBonus ?? 8) +
      ((cls?.hpPerLevel ?? 8) + pf2eSystem.getModifier(attributes.vigor)) * Math.max(1, level),
  };
}
