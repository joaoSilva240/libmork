import { describe, expect, it, beforeEach } from "vitest";
import { themes, applyTheme, evaluateThemeContrast } from "../theme";

describe("tema grimdark", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-theme-mode");
    document.documentElement.style.cssText = "";
  });

  it("está registrado como tema dark", () => {
    const theme = themes["grimdark"];

    expect(theme).toBeDefined();
    expect(theme.name).toBe("grimdark");
    expect(theme.mode).toBe("dark");
    expect(theme.label).toBe("Monochrome Grimdark");
  });

  it("usa a paleta Monochrome Grimdark", () => {
    const { colors } = themes["grimdark"];

    expect(colors.dominant.pure).toBe("#0B0B0B");
    expect(colors.dominant.container).toBe("#1A1A1A");
    expect(colors.secondary.card).toBe("#1A1A1A");
    expect(colors.secondary.pure).toBe("#F5F0E6");
    expect(colors.secondary.muted).toBe("#A8A8A8");
    expect(colors.accent.primary).toBe("#D9C8A6");
  });

  it("passa no critério de contraste do projeto", () => {
    expect(evaluateThemeContrast(themes["grimdark"]).isAaaCompliant).toBe(true);
  });

  it("aplica as variáveis de tema no documento", () => {
    applyTheme(themes["grimdark"]);

    const root = document.documentElement;
    expect(root.getAttribute("data-theme")).toBe("grimdark");
    expect(root.getAttribute("data-theme-mode")).toBe("dark");
    expect(root.style.getPropertyValue("--dominant-pure")).toBe("#0B0B0B");
    expect(root.style.getPropertyValue("--secondary-pure")).toBe("#F5F0E6");
    expect(root.style.getPropertyValue("--accent-primary")).toBe("#D9C8A6");
  });
});
