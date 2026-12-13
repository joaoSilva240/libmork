import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { Pf2eSheetSkills } from "../Pf2eSheetSkills";

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const skillsResponse = {
  linked: [
    { junction: { id: "sk-j1", trained: true }, content: { id: "sk-1", name: "Acrobacia" } },
    {
      junction: { id: "sk-j2", trained: false, proficiencyRank: "expert" },
      content: { id: "sk-2", name: "Arcanismo" },
    },
  ],
  available: [{ id: "sk-3", name: "Atletismo" }],
};

function mockSkillsFetch() {
  globalThis.fetch = vi.fn().mockImplementation(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ data: skillsResponse }),
    }),
  );
}

describe("Pf2eSheetSkills — perícias com proficiência TEML", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockSkillsFetch();
  });

  it("aplica o rank salvo e o atributo no teste contra CD", async () => {
    const onCheck = vi.fn();
    const onRank = vi.fn();
    renderWithQuery(
      <Pf2eSheetSkills
        characterId="char-pf2e"
        level={3}
        attributes={{
          forca: 16,
          destreza: 10,
          vigor: 10,
          inteligencia: 10,
          empatia: 10,
          sorte: 10,
        }}
        ranks={{ Atletismo: "expert" }}
        onCheck={onCheck}
        onRank={onRank}
      />,
    );
    fireEvent.change(screen.getByLabelText("Classe de dificuldade"), { target: { value: "23" } });
    fireEvent.click(await screen.findByLabelText("Rolar Atletismo"));
    expect(onCheck).toHaveBeenCalledWith("Atletismo", 10, 23, "expert");
    fireEvent.change(screen.getByLabelText("Proficiência de Atletismo"), {
      target: { value: "master" },
    });
    await waitFor(() => expect(onRank).toHaveBeenCalledWith("Atletismo", "master"));
  });

  it("exibe um badge TEML por perícia", async () => {
    renderWithQuery(<Pf2eSheetSkills characterId="char-pf2e" level={3} />);

    await waitFor(() => {
      expect(screen.getByText("Acrobacia")).toBeInTheDocument();
    });

    const badges = screen.getAllByTestId("pf2e-proficiency-badge");
    expect(badges.map((badge) => badge.getAttribute("data-rank"))).toEqual([
      "trained",
      "expert",
      "untrained",
    ]);
    expect(badges[0].textContent).toContain("[T]");
    expect(badges[1].textContent).toContain("[E]");
    expect(badges[2].textContent).toContain("[D]");
  });

  it("agrupa as perícias por grau de proficiência quando o seletor muda", async () => {
    renderWithQuery(<Pf2eSheetSkills characterId="char-pf2e" level={3} />);

    await waitFor(() => {
      expect(screen.getByText("Acrobacia")).toBeInTheDocument();
    });

    expect(screen.queryAllByTestId("pf2e-skill-group")).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Agrupar perícias"), { target: { value: "rank" } });

    const groups = screen.getAllByTestId("pf2e-skill-group");
    // Ordem do maior para o menor grau: especialista, treinado, destreinado
    expect(groups.map((group) => group.getAttribute("data-rank"))).toEqual([
      "expert",
      "trained",
      "untrained",
    ]);
  });
});
