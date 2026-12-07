import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { ShareLink } from "../ShareLink";

let postSpy = vi.fn();
let deleteSpy = vi.fn();
let writeTextSpy = vi.fn();

type StubOptions = {
  initialView?: { id: string; token: string; url: string } | null;
  initialAcquire?: { id: string; token: string; url: string } | null;
  postDelayMs?: number;
  postFails?: boolean;
  deleteFails?: boolean;
};

function stubFetch(options: StubOptions = {}) {
  postSpy = vi.fn();
  deleteSpy = vi.fn();

  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        postSpy(url, init);
        const kind = JSON.parse(init.body as string).kind as "view" | "acquire";

        const respond = () => {
          if (options.postFails) {
            return {
              ok: false,
              json: async () => ({ success: false, error: "Falha ao gerar link" }),
            };
          }
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                id: `link-${kind}`,
                characterId: "char-1",
                token: `tok-${kind}`,
                kind,
                revoked: false,
                createdAt: new Date().toISOString(),
                url:
                  kind === "acquire"
                    ? "http://localhost/characters/import/tok-acquire"
                    : "http://localhost/public-sheet/tok-view",
              },
            }),
          };
        };

        if (options.postDelayMs) {
          return new Promise((resolve) => {
            setTimeout(() => resolve(respond()), options.postDelayMs);
          });
        }
        return Promise.resolve(respond());
      }

      if (init?.method === "DELETE") {
        deleteSpy(url, init);
        if (options.deleteFails) {
          return Promise.resolve({
            ok: false,
            json: async () => ({ success: false, error: "Erro ao revogar link" }),
          });
        }
        return Promise.resolve({ ok: true, json: async () => ({ success: true }) });
      }

      if (url.includes("kind=view") && options.initialView) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              ...options.initialView,
              characterId: "char-1",
              kind: "view",
              revoked: false,
              createdAt: new Date().toISOString(),
            },
          }),
        });
      }

      if (url.includes("kind=acquire") && options.initialAcquire) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              ...options.initialAcquire,
              characterId: "char-1",
              kind: "acquire",
              revoked: false,
              createdAt: new Date().toISOString(),
            },
          }),
        });
      }

      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: null }) });
    }),
  );
}

function stubClipboard(shouldReject = false) {
  writeTextSpy = shouldReject
    ? vi.fn().mockRejectedValue(new Error("Clipboard blocked"))
    : vi.fn().mockResolvedValue(undefined);

  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: writeTextSpy },
    configurable: true,
  });
}

describe("ShareLink — ações minimalistas (Issue #96)", () => {
  beforeEach(() => {
    stubFetch();
    stubClipboard();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renderiza barra compacta com ações de leitura pública e aquisição e tooltips acessíveis", async () => {
    render(<ShareLink characterId="char-1" />);

    const viewBtn = await screen.findByTestId("share-view-action");
    const acquireBtn = screen.getByTestId("share-acquire-action");

    await waitFor(() => expect(viewBtn).not.toBeDisabled());
    expect(acquireBtn).not.toBeDisabled();

    expect(viewBtn).toHaveAttribute("aria-label", "Gerar e copiar link de leitura pública");
    expect(acquireBtn).toHaveAttribute("aria-label", "Gerar e copiar link de aquisição");

    const tooltips = screen.getAllByRole("tooltip");
    expect(tooltips).toHaveLength(2);
    expect(tooltips[0]).toHaveTextContent(/somente leitura/i);
    expect(tooltips[1]).toHaveTextContent(/clonar/i);
  });

  it("copia link existente ao clicar, exibe ícone Check por 2s e mostra toast", async () => {
    stubFetch({
      initialView: {
        id: "l-view",
        token: "tok-existente",
        url: "http://localhost/public-sheet/tok-existente",
      },
    });

    render(<ShareLink characterId="char-1" />);

    const viewBtn = await screen.findByTestId("share-view-action");
    await waitFor(() => expect(viewBtn).toHaveAttribute("data-active", "true"));

    vi.useFakeTimers();

    await act(async () => {
      fireEvent.click(viewBtn);
    });

    expect(writeTextSpy).toHaveBeenCalledWith("http://localhost/public-sheet/tok-existente");
    expect(viewBtn).toHaveAttribute("data-copied", "true");
    expect(screen.getByText("Link de visualização copiado!")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(viewBtn).toHaveAttribute("data-copied", "false");
  });

  it("gera automaticamente na primeira interação com loading sutil e copia a URL", async () => {
    stubFetch({ postDelayMs: 50 });

    render(<ShareLink characterId="char-1" />);

    const acquireBtn = await screen.findByTestId("share-acquire-action");
    await waitFor(() => expect(acquireBtn).not.toBeDisabled());

    fireEvent.click(acquireBtn);
    expect(acquireBtn).toBeDisabled();

    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
    const [url, init] = postSpy.mock.calls[0];
    expect(url).toBe("/api/characters/char-1/share");
    expect(JSON.parse(init.body as string)).toEqual({ kind: "acquire" });

    await waitFor(() =>
      expect(writeTextSpy).toHaveBeenCalledWith("http://localhost/characters/import/tok-acquire"),
    );
    expect(acquireBtn).toHaveAttribute("data-active", "true");
    expect(acquireBtn).toHaveAttribute("data-copied", "true");
    expect(screen.getByText("Link de aquisição gerado e copiado!")).toBeInTheDocument();
  });

  it("mantém link ativo e exibe toast informativo quando clipboard falha após geração", async () => {
    stubClipboard(true);

    render(<ShareLink characterId="char-1" />);
    const viewBtn = await screen.findByTestId("share-view-action");
    await waitFor(() => expect(viewBtn).not.toBeDisabled());

    fireEvent.click(viewBtn);

    await waitFor(() => expect(viewBtn).toHaveAttribute("data-active", "true"));
    expect(viewBtn).toHaveAttribute("data-copied", "false");
    expect(await screen.findByText("Link gerado! Clique novamente para copiar.")).toBeInTheDocument();
  });

  it("abre menu contextual via botão MoreVertical e via botão direito, fechando com Escape e clique fora", async () => {
    stubFetch({
      initialView: {
        id: "l-view",
        token: "tok-v",
        url: "http://localhost/public-sheet/tok-v",
      },
    });

    render(<ShareLink characterId="char-1" />);

    const viewBtn = await screen.findByTestId("share-view-action");
    await waitFor(() => expect(viewBtn).not.toBeDisabled());

    // Abre via MoreVertical
    fireEvent.click(screen.getByTestId("share-view-menu-trigger"));
    expect(screen.getByTestId("share-view-menu")).toBeInTheDocument();

    // Fecha com Escape
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("share-view-menu")).not.toBeInTheDocument();

    // Abre via clique com botão direito (contextmenu) na ação de aquisição
    const acquireBtn = screen.getByTestId("share-acquire-action");
    fireEvent.contextMenu(acquireBtn);
    expect(screen.getByTestId("share-acquire-menu")).toBeInTheDocument();

    // Desabilita abrir/revogar quando ainda não há link ativo
    expect(screen.getByTestId("share-acquire-menu-open")).toBeDisabled();
    expect(screen.getByTestId("share-acquire-menu-revoke")).toBeDisabled();

    // Fecha com clique fora
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId("share-acquire-menu")).not.toBeInTheDocument();
  });

  it("permite copiar, abrir em nova aba e revogar com confirmação rápida no menu contextual", async () => {
    const openSpy = vi.fn();
    vi.stubGlobal("open", openSpy);

    stubFetch({
      initialView: {
        id: "l-view",
        token: "tok-v",
        url: "http://localhost/public-sheet/tok-v",
      },
    });

    render(<ShareLink characterId="char-1" />);

    const viewBtn = await screen.findByTestId("share-view-action");
    await waitFor(() => expect(viewBtn).toHaveAttribute("data-active", "true"));

    // Copiar pelo menu
    fireEvent.click(screen.getByTestId("share-view-menu-trigger"));
    fireEvent.click(screen.getByTestId("share-view-menu-copy"));
    await waitFor(() =>
      expect(writeTextSpy).toHaveBeenCalledWith("http://localhost/public-sheet/tok-v"),
    );
    expect(screen.queryByTestId("share-view-menu")).not.toBeInTheDocument();

    // Abrir em nova aba
    fireEvent.click(screen.getByTestId("share-view-menu-trigger"));
    fireEvent.click(screen.getByTestId("share-view-menu-open"));
    expect(openSpy).toHaveBeenCalledWith(
      "http://localhost/public-sheet/tok-v",
      "_blank",
      "noopener,noreferrer",
    );
    expect(screen.queryByTestId("share-view-menu")).not.toBeInTheDocument();

    // Revogar: exige confirmação rápida antes do DELETE
    fireEvent.click(screen.getByTestId("share-view-menu-trigger"));
    fireEvent.click(screen.getByTestId("share-view-menu-revoke"));
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("share-view-revoke-confirm-box")).toBeInTheDocument();

    // Cancelar não dispara DELETE
    fireEvent.click(screen.getByTestId("share-view-menu-revoke-cancel"));
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("share-view-revoke-confirm-box")).not.toBeInTheDocument();

    // Confirmar dispara DELETE e limpa link ativo
    fireEvent.click(screen.getByTestId("share-view-menu-revoke"));
    fireEvent.click(screen.getByTestId("share-view-menu-revoke-confirm"));

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledTimes(1));
    expect(deleteSpy.mock.calls[0][0]).toBe("/api/characters/char-1/share?kind=view");
    await waitFor(() => expect(viewBtn).toHaveAttribute("data-active", "false"));
    expect(screen.queryByTestId("share-view-menu")).not.toBeInTheDocument();
    expect(screen.getByText("Link revogado com sucesso.")).toBeInTheDocument();
  });

  it("exibe toast de erro quando falha ao gerar ou revogar link", async () => {
    stubFetch({ postFails: true });

    render(<ShareLink characterId="char-1" />);
    const viewBtn = await screen.findByTestId("share-view-action");
    await waitFor(() => expect(viewBtn).not.toBeDisabled());

    fireEvent.click(viewBtn);
    expect(await screen.findByText("Falha ao gerar link")).toBeInTheDocument();
    expect(viewBtn).toHaveAttribute("data-active", "false");
  });
});
