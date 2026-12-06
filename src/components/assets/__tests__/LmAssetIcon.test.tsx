import { existsSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LmAssetIcon } from "../LmAssetIcon";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");

describe("LmAssetIcon", () => {
  it("renderiza as variantes branca e preta do mesmo símbolo", () => {
    const { container } = render(<LmAssetIcon name="moedas/ouro" />);
    const images = container.querySelectorAll("img");

    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute("src", "/assets/libmork/moedas/ouro/branco.png");
    expect(images[0]).toHaveClass("lm-asset-icon", "lm-asset-icon--dark");
    expect(images[1]).toHaveAttribute("src", "/assets/libmork/moedas/ouro/preto.png");
    expect(images[1]).toHaveClass("lm-asset-icon", "lm-asset-icon--light");
  });

  it("é decorativo por padrão", () => {
    const { container } = render(<LmAssetIcon name="moedas/ouro" />);

    expect(container.querySelector("[role='img']")).toBeNull();
    for (const image of container.querySelectorAll("img")) {
      expect(image).toHaveAttribute("alt", "");
      expect(image).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("usa title como nome acessível único, com as duas variantes escondidas", () => {
    const { container } = render(<LmAssetIcon name="moedas/ouro" title="Moeda de ouro" />);

    const labelled = screen.getByRole("img", { name: "Moeda de ouro" });
    expect(labelled).toContainElement(container.querySelector("img")!);
    for (const image of container.querySelectorAll("img")) {
      expect(image).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("aplica size e className nas duas variantes", () => {
    const { container } = render(<LmAssetIcon name="moedas/ouro" size={32} className="h-6 w-6" />);

    for (const image of container.querySelectorAll("img")) {
      expect(image).toHaveAttribute("width", "32");
      expect(image).toHaveAttribute("height", "32");
      expect(image).toHaveClass("h-6", "w-6");
    }
  });

  it("os dois arquivos existem em public/", () => {
    for (const variant of ["branco", "preto"]) {
      expect(
        existsSync(path.join(PUBLIC_DIR, "assets/libmork/moedas/ouro", `${variant}.png`)),
        `faltando: moedas/ouro/${variant}.png`,
      ).toBe(true);
    }
  });
});
