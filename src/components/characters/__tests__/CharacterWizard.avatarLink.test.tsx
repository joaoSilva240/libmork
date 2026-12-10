// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CharacterWizard } from "../CharacterWizard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/hooks/queries/useMetadataQueries", () => ({
  useRacesQuery: () => ({ data: { data: [] }, isLoading: false }),
  useClassesQuery: () => ({ data: { data: [] }, isLoading: false }),
  useContentByTypeQuery: () => ({ data: { data: [] }, isLoading: false }),
}));

vi.mock("@/components/characters/CharacterAICreationOverlay", () => ({
  CharacterAICreationOverlay: () => null,
}));

function renderWizard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CharacterWizard />
    </QueryClientProvider>,
  );
}

function fillName() {
  fireEvent.change(screen.getByPlaceholderText(/Gandalf/i), { target: { value: "Aldric" } });
}

// O stepper valida cada etapa intermediaria, e a distribuicao padrao deixa os
// pontos livres sem uso; gastar todos libera o salto para Revisar.
function spendAllAttributePoints() {
  fireEvent.click(screen.getByRole("button", { name: "Atrib." }));
  for (let i = 0; i < 120 && !screen.queryByText(/^0 ponto\(s\) restante\(s\)$/); i++) {
    const buttons = screen.getAllByRole("button", { name: /^Aumentar / });
    const enabled = buttons[i % buttons.length];
    if (!enabled.hasAttribute("disabled")) fireEvent.click(enabled);
  }
  expect(screen.getByText(/^0 ponto\(s\) restante\(s\)$/)).toBeInTheDocument();
}

function switchToLinkAndPaste(url: string) {
  fireEvent.click(screen.getByRole("button", { name: "Link" }));
  const input = screen.getByLabelText("Link da imagem do avatar");
  fireEvent.change(input, { target: { value: url } });
  fireEvent.blur(input);
  return input;
}

describe("CharacterWizard — link de imagem do avatar", () => {
  beforeEach(() => {
    localStorage.clear();
    URL.createObjectURL = vi.fn(() => "blob:preview-pendente");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("revela o campo de link e reflete a URL no preview circular", () => {
    renderWizard();
    switchToLinkAndPaste("https://exemplo.com/retrato.jpg");

    expect(screen.getByRole("img", { name: "Preview" })).toHaveAttribute(
      "src",
      "https://exemplo.com/retrato.jpg",
    );
  });

  it("colar uma URL descarta o arquivo selecionado antes de enviar", () => {
    renderWizard();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([1])], "a.png", { type: "image/png" })] },
    });
    expect(screen.getByRole("img", { name: "Preview" })).toHaveAttribute(
      "src",
      "blob:preview-pendente",
    );

    switchToLinkAndPaste("https://exemplo.com/retrato.jpg");
    expect(screen.getByRole("img", { name: "Preview" })).toHaveAttribute(
      "src",
      "https://exemplo.com/retrato.jpg",
    );
  });

  it("envia imageUrl no POST e nao anexa arquivo em /image", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(url), body: init?.body });
        return { ok: true, json: async () => ({ data: { id: "c1" } }) } as Response;
      }),
    );

    renderWizard();
    fillName();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([1])], "a.png", { type: "image/png" })] },
    });
    switchToLinkAndPaste("https://exemplo.com/retrato.jpg");
    spendAllAttributePoints();

    fireEvent.click(screen.getByRole("button", { name: "Revisar" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar Personagem" }));

    await waitFor(() => expect(calls.some((c) => c.url === "/api/characters")).toBe(true));

    const post = calls.find((c) => c.url === "/api/characters")!;
    expect(JSON.parse(String(post.body))).toMatchObject({
      imageUrl: "https://exemplo.com/retrato.jpg",
    });
    expect(calls.some((c) => c.url.includes("/image"))).toBe(false);
  });

  it("aponta o link invalido no campo e impede avancar da etapa", () => {
    renderWizard();
    fillName();
    switchToLinkAndPaste("javascript:alert(1)");

    expect(screen.getByText("Use http(s):// ou um caminho /api/uploads/...")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(screen.getByRole("heading", { name: "Informações Básicas" })).toBeInTheDocument();
  });
});
