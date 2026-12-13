import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { DefenseReactionModal } from "../DefenseReactionModal";
import { pf2eSystem } from "@/lib/engine";
import type { DefenseReactionRequestPayload } from "@/context/SocketContext";

const payload: DefenseReactionRequestPayload = {
  campaignId: "camp-1",
  id: "react_1",
  attackerId: "npc-1",
  attackerName: "Goblin Chefe",
  targetId: "char-1",
  targetName: "Guerreiro",
  rawDamage: 11,
  attackRoll: 18,
  isPhysical: true,
  actionName: "Mordissa",
};

const baseProps = {
  requestPayload: payload,
  targetVigor: 10,
  targetDestreza: 12,
  targetLevel: 1,
  onRespond: vi.fn(),
  onClose: vi.fn(),
};

describe("DefenseReactionModal — sigilo até a escolha (issue #90)", () => {
  it("não revela rolagem nem dano antes da escolha", () => {
    render(<DefenseReactionModal {...baseProps} />);

    expect(screen.getByTestId("defense-hidden-values")).toBeInTheDocument();
    // Valores ocultos: dois "???" e nenhum número de ataque/dano exposto.
    expect(screen.getAllByText("???").length).toBe(2);
    expect(screen.queryByText("18")).not.toBeInTheDocument();
    expect(screen.queryByText("11")).not.toBeInTheDocument();
  });

  it("após escolher Esquivar, revela rolagem, dano e resultado; onRespond só no Concluir", () => {
    render(<DefenseReactionModal {...baseProps} />);

    fireEvent.click(screen.getByTestId("defense-choose-dodge"));

    expect(screen.getByTestId("defense-revealed-values")).toBeInTheDocument();
    expect(screen.getByTestId("defense-revealed-values")).toHaveTextContent("18");
    const takenDodge = Number(screen.getByTestId("defense-damage-taken").textContent);
    expect(Number.isFinite(takenDodge)).toBe(true);
    expect(baseProps.onRespond).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("defense-confirm-result"));
    expect(baseProps.onRespond).toHaveBeenCalledWith("dodge", expect.any(String), takenDodge);
  });

  it("após escolher Bloquear, revela o dano reduzido", () => {
    render(<DefenseReactionModal {...baseProps} />);

    fireEvent.click(screen.getByTestId("defense-choose-block"));

    expect(screen.getByTestId("defense-revealed-values")).toBeInTheDocument();
    expect(screen.getByTestId("defense-revealed-values")).toHaveTextContent("11");
    const taken = Number(screen.getByTestId("defense-damage-taken").textContent);
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThan(11);

    fireEvent.click(screen.getByTestId("defense-confirm-result"));
    expect(baseProps.onRespond).toHaveBeenCalledWith("block", expect.any(String), taken);
  });
});

describe("DefenseReactionModal — sistema de regras da campanha", () => {
  it("usa a defesa do Pathfinder 2e quando a campanha roda em pf2e", () => {
    render(<DefenseReactionModal {...baseProps} rulesEngine="pf2e" />);

    // PF2e: 10 + mod Destreza (12 -> +1) + proficiência Treinado nível 1 (+3) = 14
    expect(screen.getByTestId("defense-choose-dodge")).toHaveTextContent("Defesa: 14");
  });

  it("mantém a defesa do Libmork quando a campanha não informa o motor", () => {
    render(<DefenseReactionModal {...baseProps} />);

    // Libmork: 10 + mod Destreza (12 -> +1) = 11
    expect(screen.getByTestId("defense-choose-dodge")).toHaveTextContent("Defesa: 11");
  });

  it("considera o nível do alvo na CA do Pathfinder 2e", () => {
    render(<DefenseReactionModal {...baseProps} rulesEngine="pf2e" targetLevel={5} />);

    // PF2e: 10 + mod Destreza (12 -> +1) + proficiência Treinado nível 5 (+7) = 18
    expect(screen.getByTestId("defense-choose-dodge")).toHaveTextContent("Defesa: 18");
  });

  it("envia a dureza do escudo (getBlockValue) na resolução do ataque", () => {
    const spy = vi.spyOn(pf2eSystem, "resolveAttack");
    render(<DefenseReactionModal {...baseProps} rulesEngine="pf2e" />);

    fireEvent.click(screen.getByTestId("defense-choose-block"));

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        shieldHardness: pf2eSystem.getBlockValue(baseProps.targetVigor, baseProps.targetLevel),
      }),
    );
    spy.mockRestore();
  });
});

describe("DefenseReactionModal — dado natural do ataque (PF2e)", () => {
  // Destreza 20 (mod +5) e nível 1: CA = 10 + 5 + 3 = 18
  const pf2eProps = {
    ...baseProps,
    rulesEngine: "pf2e",
    targetDestreza: 20,
    targetLevel: 1,
  };

  it("natural 20 eleva o acerto para sucesso crítico e dobra o dano", () => {
    render(
      <DefenseReactionModal
        {...pf2eProps}
        requestPayload={{ ...payload, attackRoll: 20, naturalRoll: 20 }}
      />,
    );

    fireEvent.click(screen.getByTestId("defense-choose-dodge"));

    expect(screen.getByTestId("defense-damage-taken")).toHaveTextContent("22");
    expect(screen.getByTestId("defense-result-details")).toHaveTextContent("CRÍTICO");
    fireEvent.click(screen.getByTestId("defense-confirm-result"));
    expect(pf2eProps.onRespond).toHaveBeenCalledWith(
      "dodge",
      expect.any(String),
      22,
      "critical_success",
    );
  });

  it("natural 1 rebaixa o acerto para falha e não causa dano", () => {
    render(
      <DefenseReactionModal
        {...pf2eProps}
        requestPayload={{ ...payload, attackRoll: 20, naturalRoll: 1 }}
      />,
    );

    fireEvent.click(screen.getByTestId("defense-choose-dodge"));

    expect(screen.getByTestId("defense-damage-taken")).toHaveTextContent("0");
  });

  it("sem dado natural informado mantém a resolução pelo total", () => {
    render(<DefenseReactionModal {...pf2eProps} requestPayload={{ ...payload, attackRoll: 20 }} />);

    fireEvent.click(screen.getByTestId("defense-choose-dodge"));

    expect(screen.getByTestId("defense-damage-taken")).toHaveTextContent("11");
  });
});
