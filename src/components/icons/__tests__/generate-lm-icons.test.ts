import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateLmIconFiles } from "../../../../scripts/generate-lm-icons.mjs";

const ICONS_DIR = path.resolve(process.cwd(), "public/assets/libmork/icons");
const OUT_DIR = path.resolve(process.cwd(), "src/components/icons");

function svgNames(): string[] {
  return readdirSync(ICONS_DIR)
    .filter((file) => file.endsWith(".svg"))
    .map((file) => file.replace(/\.svg$/, ""))
    .sort();
}

describe("generate-lm-icons", () => {
  it("encontra os 21 símbolos da prancha", () => {
    expect(svgNames()).toHaveLength(21);
  });

  it("gera um componente por símbolo", () => {
    const files = generateLmIconFiles(ICONS_DIR);

    for (const name of svgNames()) {
      expect(files.has(`Lm${name[0].toUpperCase()}${name.slice(1)}Icon.tsx`)).toBe(true);
    }
    expect(files.size).toBe(svgNames().length + 1);
  });

  it("os arquivos commitados estão sincronizados com os SVGs de origem", () => {
    const files = generateLmIconFiles(ICONS_DIR);

    for (const [fileName, content] of files) {
      // core.autocrlf=true reescreve os arquivos como CRLF no checkout do Windows.
      const committed = readFileSync(path.join(OUT_DIR, fileName), "utf8").replace(/\r\n/g, "\n");
      expect(committed, `desatualizado: ${fileName} — rode npm run icons:generate`).toBe(content);
    }
  });
});
