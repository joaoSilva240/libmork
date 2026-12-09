import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getAncestryBannerArt, getAncestryBannerStyle } from "../ancestry-banner-art";
import { PF2E_RACES } from "../pf2e-races";

describe("ancestry selection banners", () => {
  it.each([
    ["libmork", "  Anão ", "anao"],
    ["libmork", "Dracônico", "draconato"],
    ["fallout", "ghoul", "ghoul"],
    ["fallout", "super_mutant", "super-mutante"],
    ["pf2e", "elf", "elfo"],
    ["pf2e", "automaton", "construto"],
    ["pf2e", "goblin", "goblin"],
    ["pf2e", "leshy", "leshy"],
    ["pf2e", "kobold", "kobold"],
    ["pf2e", "ratfolk", "povo-rato"],
    ["pf2e", "fetchling", "fetchling"],
  ] as const)("resolves %s / %s to a shipped asset", (system, ancestry, filename) => {
    const url = getAncestryBannerArt(system, ancestry);
    expect(url).toBe(`/assets/ancestry-banners/${filename}.webp`);
    expect(existsSync(join(process.cwd(), "public", url!))).toBe(true);
  });

  it("ships a banner for every ancestry in the Pathfinder 2e selector", () => {
    for (const { key } of PF2E_RACES) {
      const url = getAncestryBannerArt("pf2e", key);
      expect(url, key).toBeDefined();
      expect(existsSync(join(process.cwd(), "public", url!)), key).toBe(true);
    }
  });

  it("keeps the existing style for options without matching art", () => {
    expect(getAncestryBannerStyle("fallout", "mister_handy")).toBeUndefined();
    expect(getAncestryBannerStyle("pf2e", "unknown-ancestry")).toBeUndefined();
    expect(getAncestryBannerArt("libmork", "constructor")).toBeUndefined();
  });

  it("keeps banner art and contrast in the same background layer", () => {
    const style = getAncestryBannerStyle("fallout", "super_mutant");
    expect(style?.backgroundImage).toContain("linear-gradient");
    expect(style?.backgroundImage).toContain("super-mutante.webp");
    expect(style?.backgroundPosition).toBe("right center");
  });
});
