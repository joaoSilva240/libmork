import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Pf2eCharacterWizard } from "../Pf2eCharacterWizard";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams(),
}));

const CAMPAIGN_ID = "550e8400-e29b-41d4-a716-446655440000";

function mockFetchOk() {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data: { id: "pf2e-char-1", name: "Valeros" } }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function getPostedBody(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init, body: JSON.parse(String(init.body)) };
}

function clickNext() {
  fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
}

/** Preenche os 3 primeiros passos: Humano + Humano Versátil, Erudito, Fighter. */
function fillFirstSteps() {
  fireEvent.change(screen.getByLabelText(/Nome do Personagem/i), {
    target: { value: "Valeros" },
  });
  fireEvent.click(screen.getByRole("radio", { name: "Humano" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
  fireEvent.click(screen.getByRole("radio", { name: "Humano Versátil" }));
  clickNext();

  fireEvent.click(screen.getByRole("radio", { name: "Erudito" }));
  clickNext();

  fireEvent.click(screen.getByRole("radio", { name: "Fighter" }));
  clickNext();
}

describe("Pf2eCharacterWizard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renderiza o fluxo de 4 passos começando em Ancestralidade & Herança", () => {
    render(<Pf2eCharacterWizard />);

    expect(
      screen.getByRole("heading", { name: /Ancestralidade & Herança/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome do Personagem/i)).toBeInTheDocument();
    // Heranças só aparecem depois de escolher a ancestralidade
    expect(screen.queryByRole("radio", { name: "Humano Versátil" })).not.toBeInTheDocument();
  });

  it("pré-visualiza a ancestralidade sem substituir uma herança confirmada", () => {
    render(<Pf2eCharacterWizard />);
    const human = screen.getByRole("radio", { name: "Humano" });
    fireEvent.click(human);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    const heritage = screen.getByRole("radio", { name: "Humano Versátil" });
    fireEvent.click(heritage);

    const goblin = screen.getByRole("radio", { name: "Goblin" });
    fireEvent.click(goblin);
    const dialog = screen.getByRole("dialog", { name: "Goblin" });
    expect(within(dialog).getByRole("img")).toHaveAttribute(
      "src",
      "/assets/ancestry-banners/goblin.webp",
    );
    expect(within(dialog).getByText("Heranças disponíveis")).toBeInTheDocument();
    expect(goblin).toHaveAttribute("aria-checked", "false");
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(human).toHaveAttribute("aria-checked", "true");
    expect(heritage).toHaveAttribute("aria-checked", "true");

    fireEvent.click(human);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    expect(heritage).toHaveAttribute("aria-checked", "true");

    fireEvent.click(goblin);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    expect(goblin).toHaveAttribute("aria-checked", "true");
    expect(heritage).not.toBeInTheDocument();
  });

  it("avança pelos 4 passos na ordem correta", () => {
    render(<Pf2eCharacterWizard />);
    fillFirstSteps();

    expect(screen.getByRole("heading", { name: /Aumentos Livres/i })).toBeInTheDocument();
    expect(screen.getByText("0 / 4 aumentos aplicados")).toBeInTheDocument();
  });

  it("bloqueia o avanço sem nome válido", () => {
    render(<Pf2eCharacterWizard />);

    fireEvent.click(screen.getByRole("radio", { name: "Humano" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar escolha" }));
    fireEvent.click(screen.getByRole("radio", { name: "Humano Versátil" }));
    clickNext();

    expect(screen.getByText(/Nome deve ter no mínimo 2 caracteres/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Ancestralidade & Herança/i }),
    ).toBeInTheDocument();
  });

  it("exige os 4 aumentos livres antes de enviar", async () => {
    const fetchMock = mockFetchOk();
    render(<Pf2eCharacterWizard />);
    fillFirstSteps();

    fireEvent.click(screen.getByRole("button", { name: /Criar Personagem/ }));

    expect(await screen.findByText(/4 aumentos livres/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envia as chaves canônicas do PF2e e o campaignId no POST", async () => {
    const fetchMock = mockFetchOk();
    render(<Pf2eCharacterWizard campaignId={CAMPAIGN_ID} />);
    fillFirstSteps();

    fireEvent.click(screen.getByRole("button", { name: "Aumentar Força" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Destreza" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Constituição" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Inteligência" }));

    fireEvent.click(screen.getByRole("button", { name: /Criar Personagem/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const { url, init, body } = getPostedBody(fetchMock);
    expect(url).toBe("/api/characters");
    expect(init.method).toBe("POST");
    expect(body.name).toBe("Valeros");
    expect(body.campaignId).toBe(CAMPAIGN_ID);
    expect(Object.keys(body.attributes).sort()).toEqual([
      "charisma",
      "constitution",
      "dexterity",
      "intelligence",
      "strength",
      "wisdom",
    ]);
    // Base 10 + Humano (+1 FOR/DES/CON) + Erudito (+2 INT/SAB) + Fighter (+2 FOR) + 4 livres
    expect(body.attributes).toEqual({
      strength: 15,
      dexterity: 13,
      constitution: 13,
      intelligence: 14,
      wisdom: 12,
      charisma: 10,
    });
    expect(pushMock).toHaveBeenCalledWith("/player");
  });

  it("omite campaignId quando não há campanha", async () => {
    const fetchMock = mockFetchOk();
    render(<Pf2eCharacterWizard />);
    fillFirstSteps();

    fireEvent.click(screen.getByRole("button", { name: "Aumentar Força" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Destreza" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Constituição" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Sabedoria" }));

    fireEvent.click(screen.getByRole("button", { name: /Criar Personagem/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(getPostedBody(fetchMock).body.campaignId).toBeUndefined();
  });

  it("limita os aumentos livres a 4 atributos distintos", () => {
    render(<Pf2eCharacterWizard />);
    fillFirstSteps();

    const strengthBoost = screen.getByRole("button", { name: "Aumentar Força" });
    fireEvent.click(strengthBoost);
    expect(strengthBoost).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Aumentar Destreza" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Constituição" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Sabedoria" }));

    // O 5º aumento é ignorado: o limite é de 4
    fireEvent.click(screen.getByRole("button", { name: "Aumentar Carisma" }));
    expect(screen.getByText("4 / 4 aumentos aplicados")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aumentar Carisma" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("exibe o botão Cancelar apenas quando onCancel é informado", () => {
    const onCancel = vi.fn();
    render(<Pf2eCharacterWizard onCancel={onCancel} />);

    fireEvent.click(screen.getByRole("button", { name: /Cancelar/ }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
