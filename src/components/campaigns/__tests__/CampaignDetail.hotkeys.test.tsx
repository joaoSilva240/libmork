import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CampaignDetail } from "../CampaignDetail";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "camp-hotkeys" }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/campaigns/MasterRoster", () => ({
  MasterRoster: () => <div data-testid="master-roster-mock" />,
}));
vi.mock("@/components/campaigns/CampaignInvites", () => ({
  CampaignInvites: () => <div data-testid="campaign-invites" />,
}));
vi.mock("@/components/campaigns/ContentOverlay", () => ({ ContentOverlay: () => null }));
vi.mock("@/components/campaigns/WorldOverlay", () => ({ WorldOverlay: () => null }));
vi.mock("@/components/campaigns/MasterJukebox", () => ({
  MasterJukebox: () => <div data-testid="mock-master-jukebox" />,
}));
vi.mock("@/components/campaigns/SessionLog", () => ({
  SessionLog: () => <div data-testid="session-log-mock" />,
}));
vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: null,
    isConnected: true,
    presenceList: [],
    subscribeCombatState: vi.fn(() => vi.fn()),
    updateCombatState: vi.fn(),
    subscribeCampaignAssetActivated: vi.fn(() => vi.fn()),
    subscribeCampaignAssetDeactivated: vi.fn(() => vi.fn()),
  }),
}));

describe("CampaignDetail — Command Palette, Hotkeys e Modal de Atalhos (Fase 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    global.fetch = vi.fn((url: string) => {
      if (url.includes("/worlds") || url.includes("/logs")) {
        return Promise.resolve({ ok: true, json: async () => ({ data: [] }) });
      }
      if (url.endsWith("/scene")) {
        return Promise.resolve({ ok: true, json: async () => ({ success: true }) });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: { id: "camp-hotkeys", name: "Campanha Veloz", rulesEngine: "d20_mod" },
        }),
      });
    }) as unknown as typeof fetch;
  });

  it("salva última campanha no localStorage e alterna Command Palette com Ctrl+K e Escape", async () => {
    render(<CampaignDetail />);

    await waitFor(() => {
      expect(screen.getByTestId("shield-header")).toBeInTheDocument();
    });

    expect(localStorage.getItem("libmork:last-campaign-id")).toBe("camp-hotkeys");
    expect(screen.queryByTestId("shield-command-palette")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByTestId("shield-command-palette")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("shield-command-palette")).not.toBeInTheDocument();

    // Também abre via botão no header
    fireEvent.click(screen.getByTestId("shield-command-btn"));
    expect(screen.getByTestId("shield-command-palette")).toBeInTheDocument();
  });

  it("aciona Alt+F, Alt+M, Alt+N, Alt+1 e modal '?' fora de inputs, ignorando dentro de inputs", async () => {
    const jukeboxSpy = vi.fn();
    const nextTurnSpy = vi.fn();
    window.addEventListener("libmork:jukebox-toggle-play", jukeboxSpy);
    window.addEventListener("libmork:combat-next-turn", nextTurnSpy);

    render(<CampaignDetail />);

    await waitFor(() => {
      expect(screen.getByTestId("shield-focus-toggle")).toBeInTheDocument();
    });

    // Alt+F alterna Modo Foco
    fireEvent.keyDown(window, { key: "f", altKey: true });
    expect(screen.getByTestId("shield-focus-toggle")).toHaveAttribute("aria-pressed", "true");

    // Alt+M dispara evento da Jukebox
    fireEvent.keyDown(window, { key: "m", altKey: true });
    expect(jukeboxSpy).toHaveBeenCalledTimes(1);

    // Alt+N dispara evento de próximo turno
    fireEvent.keyDown(window, { key: "n", altKey: true });
    expect(nextTurnSpy).toHaveBeenCalledTimes(1);

    // Alt+1 alterna cena para Combate (PATCH /scene)
    fireEvent.keyDown(window, { key: "1", altKey: true });
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/campaigns/camp-hotkeys/scene",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ scene: "combat" }),
        }),
      );
    });

    // Tecla '?' dentro de um <input> NÃO abre o modal
    const tempInput = document.createElement("input");
    document.body.appendChild(tempInput);
    fireEvent.keyDown(tempInput, { key: "?" });
    expect(screen.queryByTestId("shield-shortcuts-modal")).not.toBeInTheDocument();
    document.body.removeChild(tempInput);

    // Tecla '?' fora de input abre o modal de atalhos e Escape fecha
    fireEvent.keyDown(window, { key: "?" });
    expect(screen.getByTestId("shield-shortcuts-modal")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("shield-shortcuts-modal")).not.toBeInTheDocument();

    window.removeEventListener("libmork:jukebox-toggle-play", jukeboxSpy);
    window.removeEventListener("libmork:combat-next-turn", nextTurnSpy);
  });
});
