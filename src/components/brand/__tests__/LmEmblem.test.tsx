import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LmEmblem } from "../LmEmblem";

describe("LmEmblem", () => {
  it("renderiza o emblema no viewBox da prancha", () => {
    const { container } = render(<LmEmblem />);
    const svg = container.querySelector("svg");

    expect(svg).toHaveAttribute("viewBox", "0 0 135 135");
    expect(svg).toHaveAttribute("fill", "currentColor");
    expect(svg).toHaveAttribute("width", "40");
    expect(svg).toHaveAttribute("height", "40");
    expect(svg?.querySelectorAll("path").length).toBeGreaterThan(0);
  });

  it("é decorativo por padrão e nomeado quando recebe title", () => {
    const { container, rerender } = render(<LmEmblem />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");

    rerender(<LmEmblem title="Libmork" />);
    expect(screen.getByRole("img", { name: "Libmork" })).toBeInTheDocument();
  });
});
