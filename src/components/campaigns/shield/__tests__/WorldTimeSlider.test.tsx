import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { WorldTimeSlider } from "../WorldTimeSlider";

describe("WorldTimeSlider (Remodelagem Mundos — Fase B + Polish)", () => {
  it("renderiza botões só-ícone para Manhã/Tarde/Noite e Avançar, além de Dia N e slider range", () => {
    render(<WorldTimeSlider timeOfDay="afternoon" dayNumber={4} onChange={vi.fn()} />);

    expect(screen.getByTestId("world-day-badge")).toHaveTextContent("Dia 4");
    expect(screen.getByTestId("world-time-slider")).toHaveValue("1");

    const morningBtn = screen.getByTestId("world-time-btn-morning");
    const afternoonBtn = screen.getByTestId("world-time-btn-afternoon");
    const nightBtn = screen.getByTestId("world-time-btn-night");
    const advanceBtn = screen.getByTestId("world-time-advance");

    expect(morningBtn).toHaveAttribute("aria-pressed", "false");
    expect(morningBtn).toHaveAttribute("aria-label", "Manhã");
    expect(morningBtn.textContent?.trim()).toBe("");
    expect(morningBtn.querySelector("svg")).toBeInTheDocument();

    expect(afternoonBtn).toHaveAttribute("aria-pressed", "true");
    expect(afternoonBtn).toHaveAttribute("aria-label", "Tarde");
    expect(afternoonBtn.textContent?.trim()).toBe("");
    expect(afternoonBtn.querySelector("svg")).toBeInTheDocument();

    expect(nightBtn).toHaveAttribute("aria-pressed", "false");
    expect(nightBtn).toHaveAttribute("aria-label", "Noite");
    expect(nightBtn.textContent?.trim()).toBe("");
    expect(nightBtn.querySelector("svg")).toBeInTheDocument();

    expect(advanceBtn).toHaveAttribute("aria-label", "Avançar período do dia");
    expect(advanceBtn.textContent?.trim()).toBe("");
    expect(advanceBtn.querySelector("svg")).toBeInTheDocument();
  });

  it("permite arrastar o slider e clicar direto em qualquer período preservando o dia", () => {
    const onChange = vi.fn();
    render(<WorldTimeSlider timeOfDay="morning" dayNumber={2} onChange={onChange} />);

    fireEvent.change(screen.getByTestId("world-time-slider"), { target: { value: "2" } });
    expect(onChange).toHaveBeenCalledWith("night", 2);

    fireEvent.click(screen.getByTestId("world-time-btn-afternoon"));
    expect(onChange).toHaveBeenCalledWith("afternoon", 2);
  });

  it("avança o período e incrementa o dia ao passar de Noite para Manhã", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <WorldTimeSlider timeOfDay="morning" dayNumber={1} onChange={onChange} />,
    );

    fireEvent.click(screen.getByTestId("world-time-advance"));
    expect(onChange).toHaveBeenCalledWith("afternoon", 1);

    rerender(<WorldTimeSlider timeOfDay="night" dayNumber={3} onChange={onChange} />);
    fireEvent.click(screen.getByTestId("world-time-advance"));
    expect(onChange).toHaveBeenCalledWith("morning", 4);
  });
});
