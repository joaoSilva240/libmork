import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LM_ICONS, LmDiceIcon, type LmIconName } from "../index";

const EXPECTED_NAMES: LmIconName[] = [
  "about",
  "actions",
  "characters",
  "conditions",
  "dice",
  "effects",
  "export",
  "extensions",
  "help",
  "home",
  "import",
  "initiative",
  "inventory",
  "logout",
  "maps",
  "notes",
  "players",
  "rules",
  "scenes",
  "settings",
  "table",
];

describe("LM_ICONS", () => {
  it("exporta exatamente os 21 símbolos da prancha", () => {
    expect(Object.keys(LM_ICONS).sort()).toEqual([...EXPECTED_NAMES].sort());
  });

  it("cada símbolo renderiza um svg no viewBox da prancha", () => {
    for (const name of EXPECTED_NAMES) {
      const Icon = LM_ICONS[name];
      const { container, unmount } = render(<Icon />);
      const svg = container.querySelector("svg");
      expect(svg, name).not.toBeNull();
      expect(svg).toHaveAttribute("viewBox", "0 0 128 128");
      expect(svg).toHaveAttribute("fill", "currentColor");
      expect(svg?.querySelectorAll("path").length).toBeGreaterThan(0);
      unmount();
    }
  });
});

describe("contrato do ícone Lm", () => {
  it("usa 24px por padrão e respeita size", () => {
    const { container, rerender } = render(<LmDiceIcon />);
    expect(container.querySelector("svg")).toHaveAttribute("width", "24");
    expect(container.querySelector("svg")).toHaveAttribute("height", "24");

    rerender(<LmDiceIcon size={16} />);
    expect(container.querySelector("svg")).toHaveAttribute("width", "16");
    expect(container.querySelector("svg")).toHaveAttribute("height", "16");
  });

  it("aplica className", () => {
    const { container } = render(<LmDiceIcon className="text-accent-primary" />);
    expect(container.querySelector("svg")).toHaveAttribute("class", "text-accent-primary");
  });

  it("é decorativo por padrão", () => {
    const { container } = render(<LmDiceIcon />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("svg")).not.toHaveAttribute("role");
  });

  it("com title vira imagem nomeada", () => {
    render(<LmDiceIcon title="Dados" />);
    const svg = screen.getByRole("img", { name: "Dados" });
    expect(svg).not.toHaveAttribute("aria-hidden");
  });

  it("aceita aria-hidden explícito", () => {
    const { container } = render(<LmDiceIcon aria-hidden={false} />);
    expect(container.querySelector("svg")).not.toHaveAttribute("aria-hidden");
  });
});
