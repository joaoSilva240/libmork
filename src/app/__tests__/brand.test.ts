import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const APP_DIR = path.resolve(process.cwd(), "src/app");

const manifest = JSON.parse(readFileSync(path.join(PUBLIC_DIR, "manifest.json"), "utf8"));

describe("manifest", () => {
  it("declara nome, start_url, display e cores da prancha", () => {
    expect(manifest.name).toBe("Libmork");
    expect(manifest.short_name).toBe("Libmork");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#0B0B0B");
    expect(manifest.background_color).toBe("#0B0B0B");
  });

  it("aponta para ícones existentes em public/", () => {
    expect(manifest.icons.length).toBeGreaterThan(0);

    for (const icon of manifest.icons) {
      expect(existsSync(path.join(PUBLIC_DIR, icon.src)), icon.src).toBe(true);
    }
  });
});

describe("favicon da prancha", () => {
  it("está disponível em public/ e é referenciado na metadata", () => {
    const brandFavicon = "/assets/libmork/brand/favicon.ico";

    expect(existsSync(path.join(PUBLIC_DIR, brandFavicon))).toBe(true);
    expect(readFileSync(path.join(APP_DIR, "layout.tsx"), "utf8")).toContain(brandFavicon);
  });
});

describe("metadata do layout", () => {
  const source = readFileSync(path.join(APP_DIR, "layout.tsx"), "utf8");

  it("declara icons, apple-touch-icon e manifest", () => {
    expect(source).toMatch(/icons:\s*{/);
    expect(source).toMatch(/apple:/);
    expect(source).toMatch(/manifest:/);
  });
});
