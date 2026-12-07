import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CampaignDetail } from "../CampaignDetail";
import {
  SHIELD_CENTER_MIN,
  SHIELD_GRID_GAP,
  SHIELD_LEFT_MIN,
  getShieldGridTemplate,
} from "@/lib/layout/shieldColumns";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "camp-1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/campaigns/MasterRoster", () => ({
  MasterRoster: ({ onTogglePopOut }: { onTogglePopOut?: () => void }) => (
    <div data-testid="master-roster-mock">
      {onTogglePopOut && (
        <button type="button" data-testid="trigger-popout" onClick={onTogglePopOut}>
          Destacar mock
        </button>
      )}
    </div>
  ),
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
vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return {
    ...actual,
    WindowPortal: ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) =>
      isOpen ? <div data-testid="window-portal-mock">{children}</div> : null,
  };
});
vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    socket: null,
    isConnected: true,
    // CampaignDetail assina combat-state para a confirmação de troca (Fase 2).
    subscribeCombatState: vi.fn(() => vi.fn()),
    updateCombatState: vi.fn(),
  }),
}));

const GRID_WIDTH = 1100;

function px(value: string): number {
  return parseFloat(value.replace("px", ""));
}

function drag(handle: HTMLElement, dx: number) {
  Object.assign(handle, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    hasPointerCapture: vi.fn().mockReturnValue(true),
  });
  fireEvent.pointerDown(handle, { pointerId: 1, clientX: 500, clientY: 0 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 500 + dx, clientY: 0 });
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 500 + dx, clientY: 0 });
}

describe("CampaignDetail — contenção do grid do escudo", () => {
  let clientWidthSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    if (!globalThis.PointerEvent) {
      class TestPointerEvent extends MouseEvent {
        pointerId: number;
        constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
          super(type, init);
          this.pointerId = init.pointerId ?? 0;
        }
      }
      Object.defineProperty(globalThis, "PointerEvent", {
        value: TestPointerEvent,
        configurable: true,
      });
    }
    clientWidthSpy = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.dataset?.testid === "shield-grid" ? GRID_WIDTH : 0;
      });
    global.fetch = vi.fn((url: string) => {
      if (url.includes("/worlds") || url.includes("/logs")) {
        return Promise.resolve({ ok: true, json: async () => ({ data: [] }) });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: { id: "camp-1", name: "Test Campaign", rulesEngine: "d20_mod" },
        }),
      });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    clientWidthSpy.mockRestore();
  });

  async function renderGrid() {
    render(<CampaignDetail />);
    return waitFor(() => screen.getByTestId("shield-grid"));
  }

  function centerWidth(grid: HTMLElement) {
    const left = px(grid.style.getPropertyValue("--w-l"));
    const right = px(grid.style.getPropertyValue("--w-r"));
    return GRID_WIDTH - 2 * SHIELD_GRID_GAP - left - right;
  }

  it("usa coluna central elástica e laterais contidas no template do grid", async () => {
    const grid = await renderGrid();
    expect(grid.style.getPropertyValue("--libmork-columns")).toBe(getShieldGridTemplate(true));
    expect(grid.style.getPropertyValue("--w-l")).toBe("240px");
    expect(grid.style.getPropertyValue("--w-r")).toBe("260px");
    expect(grid.className).toContain("min-w-0");
  });

  it("trava o crescimento da coluna de gestão para preservar o mínimo da mesa", async () => {
    const grid = await renderGrid();
    drag(screen.getByTestId("resize-right-column"), -160);
    expect(grid.style.getPropertyValue("--w-r")).toBe("420px");

    drag(screen.getByTestId("resize-left-column"), 500);
    expect(centerWidth(grid)).toBeGreaterThanOrEqual(SHIELD_CENTER_MIN);
    expect(centerWidth(grid)).toBe(SHIELD_CENTER_MIN);
  });

  it("trava o crescimento da coluna de logs (via handle da mesa) para preservar o mínimo da mesa", async () => {
    const grid = await renderGrid();
    drag(screen.getByTestId("resize-left-column"), 140);
    expect(grid.style.getPropertyValue("--w-l")).toBe("380px");

    drag(screen.getByTestId("resize-center-column"), -500);
    expect(centerWidth(grid)).toBe(SHIELD_CENTER_MIN);
  });

  it("permite encolher as laterais apenas até o mínimo legível", async () => {
    const grid = await renderGrid();
    drag(screen.getByTestId("resize-left-column"), -500);
    expect(grid.style.getPropertyValue("--w-l")).toBe(`${SHIELD_LEFT_MIN}px`);
  });

  it("ajusta larguras persistidas grandes demais ao espaço disponível", async () => {
    localStorage.setItem("libmork:campaign-left-panel:camp-1-width", "380");
    localStorage.setItem("libmork:campaign-right-panel:camp-1-width", "420");
    const grid = await renderGrid();
    await waitFor(() => expect(centerWidth(grid)).toBeGreaterThanOrEqual(SHIELD_CENTER_MIN));
  });

  it("distribui a altura da coluna de gestão em flex, via contêiner de abas (issue #89)", async () => {
    const grid = await renderGrid();
    const leftColumn = grid.firstElementChild as HTMLElement;

    expect(leftColumn.className).toContain("flex-col");
    expect(leftColumn.className).toContain("gap-3");
    expect(leftColumn.className).toContain("min-h-0");

    // O painel de mundos agora vive dentro do mediaPanel com abas; sem flexBasis fixo.
    const worldsHeading = await screen.findByRole("heading", { name: "Mundos" });
    const worldsPanel = worldsHeading.parentElement as HTMLElement;
    expect(worldsPanel.style.height).toBe("");
    expect(worldsPanel.style.flexBasis).toBe("");
  });

  it("exibe status de conexão consolidado e link Voltar com ícone Lucide no shield-header", async () => {
    await renderGrid();

    const status = screen.getByTestId("shield-connection-status");
    expect(status).toHaveTextContent("Ao Vivo");

    const backLink = screen.getByRole("link", { name: "Voltar" });
    expect(backLink).toHaveAttribute("href", "/master");
    expect(backLink.querySelector("svg")).toBeInTheDocument();
  });

  it("ativa e desativa o Modo Foco ocultando colunas laterais sem desmontar painéis", async () => {
    const grid = await renderGrid();

    const focusBtn = screen.getByTestId("shield-focus-toggle");
    expect(focusBtn).toHaveAttribute("aria-pressed", "false");

    const leftCol = screen.getByTestId("shield-left-column");
    const rightCol = screen.getByTestId("shield-right-column");
    expect(leftCol.className).toContain("flex");
    expect(rightCol.className).toContain("flex");

    fireEvent.click(focusBtn);
    expect(focusBtn).toHaveAttribute("aria-pressed", "true");
    expect(grid.className).toContain("lg:grid-cols-[minmax(0,1fr)]");
    // Colunas permanecem montadas no DOM (áudio da Jukebox não para) com classe hidden
    expect(leftCol).toBeInTheDocument();
    expect(rightCol).toBeInTheDocument();
    expect(leftCol.className).toContain("hidden");
    expect(rightCol.className).toContain("hidden");
    expect(screen.getByTestId("mock-master-jukebox")).toBeInTheDocument();

    // Sai do Modo Foco
    fireEvent.click(focusBtn);
    expect(focusBtn).toHaveAttribute("aria-pressed", "false");
    expect(leftCol.className).not.toContain("hidden");
    expect(rightCol.className).not.toContain("hidden");
  });

  it("abre o Drawer Layout do Escudo ao vivo, aplica visibilidade e fecha por Escape e botão X", async () => {
    await renderGrid();

    expect(screen.queryByTestId("shield-layout-drawer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("shield-layout-btn"));
    const drawer = screen.getByTestId("shield-layout-drawer");
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveAttribute("role", "dialog");

    // Desliga Log da Sessão ao vivo pelo Drawer
    const logToggle = screen.getByLabelText("Log da Sessão") as HTMLInputElement;
    expect(logToggle.checked).toBe(true);
    fireEvent.click(logToggle);
    expect(screen.queryByTestId("session-log-mock")).not.toBeInTheDocument();

    // Fecha via Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("shield-layout-drawer")).not.toBeInTheDocument();

    // Reabre e fecha pelo botão X
    fireEvent.click(screen.getByTestId("shield-layout-btn"));
    expect(screen.getByTestId("shield-layout-drawer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fechar Layout do Escudo" }));
    expect(screen.queryByTestId("shield-layout-drawer")).not.toBeInTheDocument();
  });

  it("exibe banner de Pop-out ao destacar a Mesa e permite reencaixar pelo banner", async () => {
    await renderGrid();

    expect(screen.queryByTestId("mesa-popped-banner")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("trigger-popout"));
    const banner = screen.getByTestId("mesa-popped-banner");
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent("Mesa destacada em janela externa");

    // Botão de Modo Foco fica oculto enquanto a Mesa está destacada
    expect(screen.queryByTestId("shield-focus-toggle")).not.toBeInTheDocument();

    // Reencaixar pelo banner
    fireEvent.click(screen.getByRole("button", { name: "Reencaixar Mesa" }));
    expect(screen.queryByTestId("mesa-popped-banner")).not.toBeInTheDocument();
    expect(screen.getByTestId("shield-focus-toggle")).toBeInTheDocument();
  });

  it("reseta a largura da coluna esquerda ao dar duplo clique no splitter", async () => {
    const grid = await renderGrid();

    drag(screen.getByTestId("resize-left-column"), 100);
    expect(grid.style.getPropertyValue("--w-l")).toBe("340px");

    fireEvent.doubleClick(screen.getByTestId("resize-left-column"));
    expect(grid.style.getPropertyValue("--w-l")).toBe("240px");
  });
});
