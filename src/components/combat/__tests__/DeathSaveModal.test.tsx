import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { DeathSaveModal } from "../DeathSaveModal";

const baseProps = {
  characterName: "Guerreiro",
  level: 1,
  vigor: 14,
  inteligencia: 10,
  onRollDeathSave: vi.fn(),
  onPhoenixRebirth: vi.fn(),
  onPermanentDeath: vi.fn(),
};

describe("DeathSaveModal — sistema de regras da campanha", () => {
  it("usa a CD do Pathfinder 2e quando a campanha roda em pf2e", () => {
    render(<DeathSaveModal {...baseProps} rulesEngine="pf2e" />);

    // PF2e: Recovery Check tem CD fixa 10
    expect(screen.getByRole("button", { name: /CD 10/ })).toBeInTheDocument();
  });

  it("mantém a CD do Libmork quando a campanha não informa o motor", () => {
    render(<DeathSaveModal {...baseProps} />);

    // Libmork: 10 - mod Vigor (14 -> +2) = 8
    expect(screen.getByRole("button", { name: /CD 8/ })).toBeInTheDocument();
  });
});
