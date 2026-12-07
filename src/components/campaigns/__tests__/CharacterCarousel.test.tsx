import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CharacterCarousel } from "../CharacterCarousel";
import type { RosterActor } from "../ActorOverlay";

describe("CharacterCarousel Component", () => {
  const mockHabitantActive: RosterActor = {
    kind: "character",
    id: "habitant-1",
    name: "Agente Marcos",
    imageUrl: null,
    level: 1,
    xp: 0,
    hitPoints: 1,
    hitPointsMax: 1,
    manaPoints: 0,
    manaPointsMax: 0,
    status: "active",
  };

  const mockHabitantMissing: RosterActor = {
    kind: "character",
    id: "habitant-2",
    name: "Clara Desaparecida",
    imageUrl: null,
    level: 1,
    xp: 0,
    hitPoints: 0,
    hitPointsMax: 1,
    manaPoints: 0,
    manaPointsMax: 0,
    status: "missing",
  };

  it("renderiza empty state específico de MISSING quando mesa vazia e isMissing=true", () => {
    const { container } = render(
      <CharacterCarousel actors={[]} onSelect={vi.fn()} isMissing={true} />,
    );
    expect(screen.getByText("Nenhum Habitante Registrado")).toBeInTheDocument();
    expect(screen.queryByText("Mesa Vazia")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("renderiza empty state tradicional d20 quando isMissing=false", () => {
    const { container } = render(
      <CharacterCarousel actors={[]} onSelect={vi.fn()} isMissing={false} />,
    );
    expect(screen.getByText("Mesa Vazia")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("renderiza botões de scroll acessíveis com ícones Lucide quando há mais de 3 atores", () => {
    const manyActors: RosterActor[] = [1, 2, 3, 4].map((n) => ({
      ...mockHabitantActive,
      id: `actor-${n}`,
      name: `Personagem ${n}`,
    }));

    render(<CharacterCarousel actors={manyActors} onSelect={vi.fn()} />);

    const leftBtn = screen.getByRole("button", { name: "Rolar carrossel para esquerda" });
    const rightBtn = screen.getByRole("button", { name: "Rolar carrossel para direita" });
    expect(leftBtn.querySelector("svg")).toBeInTheDocument();
    expect(rightBtn.querySelector("svg")).toBeInTheDocument();
  });

  it("oculta widgets d20 (nível, HP/MP) e exibe badges analógicos (ATIVO / DESAPARECIDO) quando isMissing=true", () => {
    render(
      <CharacterCarousel
        actors={[mockHabitantActive, mockHabitantMissing]}
        onSelect={vi.fn()}
        isMissing={true}
      />,
    );

    // Nomes
    expect(screen.getByText("Agente Marcos")).toBeInTheDocument();
    expect(screen.getByText("Clara Desaparecida")).toBeInTheDocument();

    // Badges analógicos
    expect(screen.getByText("ATIVO")).toBeInTheDocument();
    expect(screen.getByText("DESAPARECIDO")).toBeInTheDocument();

    // Registro civil label
    expect(screen.getAllByText("REGISTRO CIVIL")).toHaveLength(2);

    // Não deve exibir nível nem barra de HP/MP d20
    expect(screen.queryByText("Nv 1")).not.toBeInTheDocument();
    expect(screen.queryByText(/HP 1\/1/)).not.toBeInTheDocument();
  });

  it("aciona onSelect ao clicar no card de um habitante", () => {
    const handleSelect = vi.fn();
    render(
      <CharacterCarousel actors={[mockHabitantActive]} onSelect={handleSelect} isMissing={true} />,
    );

    fireEvent.click(screen.getByText("Agente Marcos"));
    expect(handleSelect).toHaveBeenCalledWith(mockHabitantActive);
  });

  it("oculta barra e texto de MP quando manaPointsMax === 0 e exibe quando manaPointsMax > 0", () => {
    const falloutSurvivor: RosterActor = {
      kind: "character",
      id: "fallout-1",
      name: "Lucy MacLean",
      imageUrl: null,
      level: 2,
      xp: 100,
      hitPoints: 12,
      hitPointsMax: 15,
      manaPoints: 0,
      manaPointsMax: 0,
    };

    const mageActor: RosterActor = {
      kind: "character",
      id: "mage-1",
      name: "Merlin",
      imageUrl: null,
      level: 4,
      xp: 400,
      hitPoints: 18,
      hitPointsMax: 20,
      manaPoints: 8,
      manaPointsMax: 12,
    };

    render(<CharacterCarousel actors={[falloutSurvivor, mageActor]} onSelect={vi.fn()} />);

    expect(screen.getByText("HP 12/15")).toBeInTheDocument();
    expect(screen.queryByText("MP 0/0")).not.toBeInTheDocument();

    expect(screen.getByText("HP 18/20")).toBeInTheDocument();
    expect(screen.getByText("MP 8/12")).toBeInTheDocument();
  });

  it("exibe até 2 chips de condições ativas com contador +N e badge Caído quando HP <= 0", () => {
    const downedHero: RosterActor = {
      kind: "character",
      id: "hero-down",
      name: "Kael",
      imageUrl: null,
      level: 3,
      xp: 250,
      hitPoints: 0,
      hitPointsMax: 20,
      manaPoints: 4,
      manaPointsMax: 10,
      conditions: [
        { junctionId: "j1", conditionId: "c1", conditionName: "Envenenado", permanent: false },
        { junctionId: "j2", conditionId: "c2", conditionName: "Sangrando", permanent: false },
        { junctionId: "j3", conditionId: "c3", conditionName: "Atordoado", permanent: false },
      ],
    };

    render(<CharacterCarousel actors={[downedHero]} onSelect={vi.fn()} />);

    expect(screen.getByTestId("actor-down-badge-hero-down")).toHaveTextContent("Caído");
    const conds = screen.getByTestId("carousel-actor-conditions");
    expect(conds).toHaveTextContent("Envenenado");
    expect(conds).toHaveTextContent("Sangrando");
    expect(conds).toHaveTextContent("+1");
    expect(conds).not.toHaveTextContent("Atordoado");
  });

  it("dispara onQuickHpDelta nos micro-botões inline sem acionar onSelect e respeita busyActorId", () => {
    const onSelect = vi.fn();
    const onQuickHpDelta = vi.fn();
    const hero: RosterActor = {
      kind: "character",
      id: "hero-1",
      name: "Arthas",
      imageUrl: null,
      level: 5,
      xp: 900,
      hitPoints: 18,
      hitPointsMax: 25,
      manaPoints: 10,
      manaPointsMax: 10,
    };

    const { rerender } = render(
      <CharacterCarousel
        actors={[hero]}
        onSelect={onSelect}
        onQuickHpDelta={onQuickHpDelta}
        busyActorId={null}
      />,
    );

    const dmg5 = screen.getByTestId("quick-hp-hero-1--5");
    const heal1 = screen.getByTestId("quick-hp-hero-1-1");
    expect(dmg5).toHaveAttribute("aria-label", "Remover 5 HP de Arthas");
    expect(heal1).toHaveAttribute("aria-label", "Adicionar 1 HP em Arthas");

    fireEvent.click(dmg5);
    expect(onQuickHpDelta).toHaveBeenCalledWith(hero, -5);
    expect(onSelect).not.toHaveBeenCalled();

    rerender(
      <CharacterCarousel
        actors={[hero]}
        onSelect={onSelect}
        onQuickHpDelta={onQuickHpDelta}
        busyActorId="hero-1"
      />,
    );
    expect(screen.getByTestId("quick-hp-hero-1--5")).toBeDisabled();
  });
});
