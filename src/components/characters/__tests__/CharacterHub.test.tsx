import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { CharacterHub } from "../CharacterHub";

const { patchSpy } = vi.hoisted(() => ({ patchSpy: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "char-1" }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/characters/ShareLink", () => ({
  ShareLink: () => <div data-testid="mock-share-link" />,
}));

const ownerHub = {
  success: true,
  data: {
    id: "char-1",
    ownerId: "user-1",
    isOwner: true,
    name: "Artemis",
    imageUrl: "https://cdn.libmork.dev/artemis.png",
    description: "Caçadora das sombras de Barovia.",
    level: 5,
    xp: 42,
    xpToNextLevel: 100,
    raceName: "Elfa",
    className: "Ladina",
    activeSession: {
      sessionId: "s-1",
      campaignId: "c-1",
      campaignName: "Strahd",
      scheduledAt: new Date().toISOString(),
    },
  },
};

let hubResponse: unknown = ownerHub;

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/hub")) {
        return Promise.resolve({ ok: true, json: async () => hubResponse });
      }
      if (url.endsWith("/image") && init?.method === "POST") {
        patchSpy(url, init);
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { bannerUrl: "/api/uploads/characters/banner.webp" },
          }),
        });
      }
      if (init?.method === "PATCH") {
        patchSpy(url, init);
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: JSON.parse(init.body as string) }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }),
  );
}

describe("CharacterHub (Issue #79)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hubResponse = ownerHub;
    document.cookie = "libmork_csrf=test-token; path=/";
    stubFetch();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("renderiza hero com identidade, XP, biografia, cabeçalho limpo com menu kebab e link da ficha", async () => {
    const { container } = render(<CharacterHub />);
    const heroCard = await screen.findByTestId("character-hero-card");
    expect(within(heroCard).getByText("Artemis")).toBeInTheDocument();

    // Cabeçalho limpo: apenas Notificações + Menu Kebab
    const header = container.querySelector("header")!;
    expect(within(header).getAllByRole("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Notificações" })).toBeInTheDocument();

    // Ações do Personagem consolidadas no menu kebab
    fireEvent.click(screen.getByRole("button", { name: "Menu do jogador" }));
    expect(screen.getByText("Ações do Personagem")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar perfil" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compartilhar ficha" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.getByText("Elfa")).toBeInTheDocument();
    expect(screen.getByText("Ladina")).toBeInTheDocument();
    expect(screen.getByText(/Nível 5/)).toBeInTheDocument();
    expect(screen.getByText("42 / 100 XP")).toBeInTheDocument();
    expect(screen.getByText("Caçadora das sombras de Barovia.")).toBeInTheDocument();

    const sheetLink = screen.getByTestId("ver-ficha-link");
    expect(sheetLink).toHaveAttribute("href", "/player/characters/char-1/sheet");
  });

  it("mostra badge de sessão ativa com deep-link para a campanha", async () => {
    render(<CharacterHub />);
    const badge = await screen.findByTestId("session-active-link");
    expect(badge).toHaveTextContent(/Sessão Ativa/);
    expect(badge).toHaveAttribute("href", "/player?tab=campaigns&campaign=c-1");
  });

  it("dono vê compartilhar e edita a biografia via PATCH", async () => {
    render(<CharacterHub />);
    await screen.findByTestId("character-hero-card");
    expect(screen.queryByTestId("mock-share-link")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar personagem" }));
    expect(await screen.findByTestId("mock-share-link")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /fechar/i }));

    fireEvent.click(screen.getByTestId("edit-bio-button"));
    const textarea = screen.getByTestId("bio-textarea");
    fireEvent.change(textarea, { target: { value: "Nova biografia da Artemis." } });
    fireEvent.click(screen.getByTestId("save-bio-button"));

    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const [url, init] = patchSpy.mock.calls[0];
    expect(url).toBe("/api/characters/char-1");
    expect(JSON.parse(init.body as string)).toEqual({ description: "Nova biografia da Artemis." });
  });

  it("edita nome e banner pelo menu do cabeçalho", async () => {
    render(<CharacterHub />);
    const heroCard = await screen.findByTestId("character-hero-card");
    fireEvent.click(screen.getByRole("button", { name: "Editar personagem" }));
    fireEvent.click(screen.getByRole("tab", { name: "Nome" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nome" }), {
      target: { value: "Artemis Nova" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await within(heroCard).findByText("Artemis Nova");
    fireEvent.click(screen.getByRole("button", { name: "Editar personagem" }));
    fireEvent.click(screen.getByRole("tab", { name: "Banner" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Banner" }), {
      target: { value: "https://example.com/banner.webp" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(screen.getByAltText("Banner do personagem")).toHaveAttribute(
        "src",
        "https://example.com/banner.webp",
      ),
    );
    expect(JSON.parse(patchSpy.mock.calls[1][1].body)).toEqual({
      bannerUrl: "https://example.com/banner.webp",
    });
  });

  it("envia upload do banner com o destino correto", async () => {
    render(<CharacterHub />);
    await screen.findByTestId("character-hero-card");
    fireEvent.click(screen.getByRole("button", { name: "Editar personagem" }));
    fireEvent.click(screen.getByRole("tab", { name: "Banner" }));
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    const file = new File(["image"], "banner.webp", { type: "image/webp" });
    fireEvent.change(screen.getByLabelText("Banner", { selector: "input" }), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const [url, init] = patchSpy.mock.calls[0];
    expect(url).toBe("/api/characters/char-1/image");
    expect(init.body.get("target")).toBe("banner");
    expect(init.body.get("image").name).toBe("banner.webp");
    await waitFor(() =>
      expect(screen.getByAltText("Banner do personagem")).toHaveAttribute(
        "src",
        "/api/uploads/characters/banner.webp",
      ),
    );
  });

  it("visitante não vê compartilhar nem edição de biografia", async () => {
    hubResponse = {
      ...ownerHub,
      data: { ...ownerHub.data, isOwner: false, activeSession: null },
    };
    render(<CharacterHub />);
    await screen.findByTestId("character-hero-card");
    expect(screen.queryByTestId("mock-share-link")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-bio-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("session-active-link")).not.toBeInTheDocument();
  });
});
