import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { Pf2eSheetDefense } from "../Pf2eSheetDefense";
import { getGameSystemForRulesEngine } from "@/lib/engine/registry";

const attributes = { dexterity: 16, constitution: 14, wisdom: 12 };
const level = 3;

describe("Pf2eSheetDefense — topo da ficha PF2e", () => {
  it("exibe Classe de Armadura, Percepção e as três salvaguardas", () => {
    render(<Pf2eSheetDefense rulesEngine="pf2e" attributes={attributes} level={level} />);

    // CA vem do sistema da campanha (getDefenseValue com nível)
    const expectedAc = getGameSystemForRulesEngine("pf2e").getDefenseValue(16, level);
    expect(screen.getByTestId("pf2e-ac")).toHaveTextContent(String(expectedAc));

    // Percepção: Sabedoria 12 (+1) + Treinado nv 3 (+5) = +6
    expect(screen.getByTestId("pf2e-perception")).toHaveTextContent("+6");
    // Fortitude: Constituição 14 (+2) + Treinado nv 3 (+5) = +7
    expect(screen.getByTestId("pf2e-save-fortitude")).toHaveTextContent("+7");
    // Reflexos: Destreza 16 (+3) + Treinado nv 3 (+5) = +8
    expect(screen.getByTestId("pf2e-save-reflex")).toHaveTextContent("+8");
    // Vontade: Sabedoria 12 (+1) + Treinado nv 3 (+5) = +6
    expect(screen.getByTestId("pf2e-save-will")).toHaveTextContent("+6");
  });

  it("usa os rótulos em português do Brasil", () => {
    render(<Pf2eSheetDefense rulesEngine="pf2e" attributes={attributes} level={level} />);

    expect(screen.getByText("Classe de Armadura")).toBeInTheDocument();
    expect(screen.getByText("Percepção")).toBeInTheDocument();
    expect(screen.getByText("Fortitude")).toBeInTheDocument();
    expect(screen.getByText("Reflexos")).toBeInTheDocument();
    expect(screen.getByText("Vontade")).toBeInTheDocument();
  });

  it("considera o nível do personagem na proficiência das salvaguardas", () => {
    render(
      <Pf2eSheetDefense
        rulesEngine="pf2e"
        attributes={{ dexterity: 10, constitution: 10, wisdom: 10 }}
        level={10}
      />,
    );

    // Treinado nv 10 = +12; atributos 10 = +0
    expect(screen.getByTestId("pf2e-save-fortitude")).toHaveTextContent("+12");
    expect(screen.getByTestId("pf2e-save-reflex")).toHaveTextContent("+12");
    expect(screen.getByTestId("pf2e-save-will")).toHaveTextContent("+12");
    expect(screen.getByTestId("pf2e-ac")).toHaveTextContent(
      String(getGameSystemForRulesEngine("pf2e").getDefenseValue(10, 10)),
    );
  });

  it("aceita as chaves de atributo do Libmork além das canônicas do PF2e", () => {
    render(
      <Pf2eSheetDefense
        rulesEngine="pf2e"
        attributes={{ destreza: 16, vigor: 14, empatia: 12 }}
        level={level}
      />,
    );

    expect(screen.getByTestId("pf2e-save-fortitude")).toHaveTextContent("+7");
    expect(screen.getByTestId("pf2e-save-reflex")).toHaveTextContent("+8");
    expect(screen.getByTestId("pf2e-save-will")).toHaveTextContent("+6");
  });
});
