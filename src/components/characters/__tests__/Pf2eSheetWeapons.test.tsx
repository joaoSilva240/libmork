import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { Pf2eSheetWeapons } from "../Pf2eSheetWeapons";

const attributes = { strength: 16, dexterity: 14 };

describe("Pf2eSheetWeapons — armas com penalidade de ataque múltiplo (MAP)", () => {
  it("calcula os três ataques aplicando a MAP (0 / -5 / -10)", () => {
    render(
      <Pf2eSheetWeapons
        rows={[
          {
            junction: { id: "j1" },
            content: { id: "w1", name: "Espada Longa", attackBonus: 7, damageRoll: "1d8+4" },
          },
        ]}
        level={3}
        attributes={attributes}
      />,
    );

    expect(screen.getByTestId("pf2e-weapon-0-attack-0")).toHaveTextContent("+7");
    expect(screen.getByTestId("pf2e-weapon-0-attack-1")).toHaveTextContent("+2");
    expect(screen.getByTestId("pf2e-weapon-0-attack-2")).toHaveTextContent("-3");
    expect(screen.getByText("Espada Longa")).toBeInTheDocument();
  });

  it("aplica a MAP reduzida para armas com traço Ágil (-4 / -8)", () => {
    render(
      <Pf2eSheetWeapons
        rows={[
          {
            junction: { id: "j1" },
            content: {
              id: "w1",
              name: "Adaga",
              attackBonus: 7,
              damageRoll: "1d4+1",
              traits: ["Ágil"],
            },
          },
        ]}
        level={3}
        attributes={attributes}
      />,
    );

    expect(screen.getByTestId("pf2e-weapon-0-attack-0")).toHaveTextContent("+7");
    expect(screen.getByTestId("pf2e-weapon-0-attack-1")).toHaveTextContent("+3");
    expect(screen.getByTestId("pf2e-weapon-0-attack-2")).toHaveTextContent("-1");
  });

  it("deriva o bônus base de atributo + proficiência quando o item não informa bônus", () => {
    render(
      <Pf2eSheetWeapons
        rows={[
          {
            junction: { id: "j1" },
            content: { id: "w1", name: "Machado", damageRoll: "1d8+2" },
          },
        ]}
        level={3}
        attributes={attributes}
      />,
    );

    // Força 16 (+3) + Treinado nv 3 (+5) = +8
    expect(screen.getByTestId("pf2e-weapon-0-attack-0")).toHaveTextContent("+8");
    expect(screen.getByTestId("pf2e-weapon-0-attack-1")).toHaveTextContent("+3");
    expect(screen.getByTestId("pf2e-weapon-0-attack-2")).toHaveTextContent("-2");
  });

  it("rola o ataque selecionado e repassa o bônus com a MAP já aplicada", () => {
    const onRollAttack = vi.fn();
    render(
      <Pf2eSheetWeapons
        rows={[
          {
            junction: { id: "j1" },
            content: { id: "w1", name: "Espada Longa", attackBonus: 7 },
          },
        ]}
        level={3}
        attributes={attributes}
        onRollAttack={onRollAttack}
      />,
    );

    fireEvent.click(screen.getByTestId("pf2e-weapon-0-attack-1"));

    expect(onRollAttack).toHaveBeenCalledTimes(1);
    const payload = onRollAttack.mock.calls[0][0];
    expect(payload.weaponName).toBe("Espada Longa");
    expect(payload.attackIndex).toBe(1);
    expect(payload.bonus).toBe(2);
    expect(payload.die).toBeGreaterThanOrEqual(1);
    expect(payload.die).toBeLessThanOrEqual(20);
    expect(payload.total).toBe(payload.die + 2);
  });

  it("ignora itens que não são armas", () => {
    render(
      <Pf2eSheetWeapons
        rows={[
          {
            junction: { id: "j1", quantity: 2 },
            content: { id: "i1", name: "Poção de Cura" },
          },
        ]}
        level={3}
        attributes={attributes}
      />,
    );

    expect(screen.queryByText("Poção de Cura")).not.toBeInTheDocument();
    expect(screen.getByText(/Nenhuma arma/i)).toBeInTheDocument();
  });
});
