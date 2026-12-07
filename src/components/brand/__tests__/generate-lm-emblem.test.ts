import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateLmEmblemFile } from "../../../../scripts/generate-lm-icons.mjs";

const BRAND_DIR = path.resolve(process.cwd(), "public/assets/libmork/brand");
const OUT_FILE = path.resolve(process.cwd(), "src/components/brand/LmEmblem.tsx");

describe("generate-lm-emblem", () => {
  it("mantém o componente sincronizado com brand/emblem.svg", () => {
    // core.autocrlf=true reescreve os arquivos como CRLF no checkout do Windows.
    const committed = readFileSync(OUT_FILE, "utf8").replace(/\r\n/g, "\n");
    expect(committed, "desatualizado: LmEmblem.tsx — rode npm run icons:generate").toBe(
      generateLmEmblemFile(BRAND_DIR),
    );
  });
});
