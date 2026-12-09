import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getAncestryBannerArt, getAncestryBannerStyle } from "../ancestry-banner-art";

describe("ancestry selection banners", () => {
  it.each([
    ["libmork", "  Anão ", "anao"],
    ["libmork", "Dracônico", "draconato"],
    ["fallout", "ghoul", "ghoul"],
    ["fallout", "super_mutant", "super-mutante"],
    ["pf2e", "elf", "elfo"],
    ["pf2e", "automaton", "construto"],
  ] as const)("resolves %s / %s to a shipped asset", (system, ancestry, filename) => {
    const url = getAncestryBannerArt(system, ancestry);
    expect(url).toBe(`/assets/ancestry-banners/${filename}.webp`);
    expect(existsSync(join(process.cwd(), "public", url!))).toBe(true);
  });

  it("keeps the existing style for options without matching art", () => {
    expect(getAncestryBannerStyle("fallout", "mister_handy")).toBeUndefined();
    expect(getAncestryBannerStyle("pf2e", "leshy")).toBeUndefined();
    expect(getAncestryBannerArt("libmork", "constructor")).toBeUndefined();
  });

  it("keeps banner art and contrast in the same background layer", () => {
    const style = getAncestryBannerStyle("fallout", "super_mutant");
    expect(style?.backgroundImage).toContain("linear-gradient");
    expect(style?.backgroundImage).toContain("super-mutante.webp");
    expect(style?.backgroundPosition).toBe("right center");
  });
});
