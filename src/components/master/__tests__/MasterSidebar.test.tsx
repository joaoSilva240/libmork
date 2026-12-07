import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { MasterSidebar } from "../MasterSidebar";

const mockUsePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

describe("MasterSidebar Component", () => {
  it("renders navigation items including 'Configurações' with active state", () => {
    mockUsePathname.mockReturnValue("/master/settings");

    render(<MasterSidebar />);

    expect(screen.getByText("Campanhas")).toBeInTheDocument();
    expect(screen.getByText("Biblioteca")).toBeInTheDocument();
    expect(screen.getByText("Comunidade")).toBeInTheDocument();
    expect(screen.getByText("Configurações")).toBeInTheDocument();

    // Verifica que "Meu Perfil" não está mais presente
    expect(screen.queryByText("Meu Perfil")).not.toBeInTheDocument();

    const settingsLink = screen.getByRole("link", { name: /configurações/i });
    expect(settingsLink).toHaveAttribute("href", "/master/settings");
    expect(settingsLink).toHaveClass("bg-accent/20", "text-accent-hover");
  });

  it("renders 'Comunidade' link with correct href", () => {
    mockUsePathname.mockReturnValue("/master/community");

    render(<MasterSidebar />);

    const communityLink = screen.getByRole("link", { name: /comunidade/i });
    expect(communityLink).toHaveAttribute("href", "/master/community");
    expect(communityLink).toHaveClass("bg-accent/20", "text-accent-hover");
  });

  it("renders accessible collapse/expand button with aria-expanded, aria-controls and lucide icon", () => {
    mockUsePathname.mockReturnValue("/master");
    render(<MasterSidebar />);

    const toggleButton = screen.getByRole("button", { name: "Recolher menu lateral" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(toggleButton).toHaveAttribute("aria-controls", "master-sidebar-nav");
    expect(toggleButton).toHaveClass("focus-visible:ring-2", "focus-visible:ring-accent");
    expect(toggleButton.querySelector("svg")).toBeInTheDocument();
  });

  it("renders accessible navigation links and lucide-react icons in expanded and collapsed states", () => {
    mockUsePathname.mockReturnValue("/master");

    render(<MasterSidebar />);

    const campaignsLink = screen.getByRole("link", { name: "Campanhas" });
    const libraryLink = screen.getByRole("link", { name: "Biblioteca" });
    const communityLink = screen.getByRole("link", { name: "Comunidade" });
    const settingsLink = screen.getByRole("link", { name: "Configurações" });

    expect(campaignsLink).toHaveAttribute("title", "Campanhas");
    expect(campaignsLink).toHaveAttribute("aria-label", "Campanhas");
    expect(libraryLink).toHaveAttribute("title", "Biblioteca");
    expect(libraryLink).toHaveAttribute("aria-label", "Biblioteca");
    expect(communityLink).toHaveAttribute("title", "Comunidade");
    expect(communityLink).toHaveAttribute("aria-label", "Comunidade");
    expect(settingsLink).toHaveAttribute("title", "Configurações");
    expect(settingsLink).toHaveAttribute("aria-label", "Configurações");

    // SVG icons inside links
    expect(campaignsLink.querySelector("svg")).toBeInTheDocument();
    expect(libraryLink.querySelector("svg")).toBeInTheDocument();
    expect(communityLink.querySelector("svg")).toBeInTheDocument();
    expect(settingsLink.querySelector("svg")).toBeInTheDocument();
  });

  afterEach(() => {
    delete window.desktopClient;
    localStorage.clear();
  });

  it("marca 'Campanhas' como ativo com aria-current='page' em sub-rotas /master/campaigns/[id]", () => {
    mockUsePathname.mockReturnValue("/master/campaigns/camp-1");
    render(<MasterSidebar />);

    const campaignsLink = screen.getByRole("link", { name: "Campanhas" });
    expect(campaignsLink).toHaveClass("bg-accent/20", "text-accent-hover");
    expect(campaignsLink).toHaveAttribute("aria-current", "page");

    const settingsLink = screen.getByRole("link", { name: "Configurações" });
    expect(settingsLink).not.toHaveAttribute("aria-current");
  });

  it("marca sub-rotas dos demais itens como ativas com aria-current='page'", () => {
    mockUsePathname.mockReturnValue("/master/library/books");
    render(<MasterSidebar />);

    const libraryLink = screen.getByRole("link", { name: "Biblioteca" });
    expect(libraryLink).toHaveClass("bg-accent/20", "text-accent-hover");
    expect(libraryLink).toHaveAttribute("aria-current", "page");
  });

  it("auto-colapsa ao entrar no Escudo (/master/campaigns/camp-1) sem sobrescrever localStorage", () => {
    localStorage.setItem("libmork-master-sidebar-collapsed", "false");
    mockUsePathname.mockReturnValue("/master/campaigns/camp-1");

    render(<MasterSidebar />);

    const toggleButton = screen.getByRole("button", { name: "Expandir menu lateral" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("libmork-master-sidebar-collapsed")).toBe("false");
  });

  it("permite expandir manualmente dentro do Escudo e restaura a preferência do localStorage ao sair", () => {
    localStorage.setItem("libmork-master-sidebar-collapsed", "true");
    mockUsePathname.mockReturnValue("/master/campaigns/camp-1");

    const { rerender } = render(<MasterSidebar />);

    // Inicia auto-colapsada dentro do escudo
    const expandBtn = screen.getByRole("button", { name: "Expandir menu lateral" });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");

    // Expansão manual temporária no escudo
    fireEvent.click(expandBtn);
    const collapseBtn = screen.getByRole("button", { name: "Recolher menu lateral" });
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true");
    // Não altera o localStorage
    expect(localStorage.getItem("libmork-master-sidebar-collapsed")).toBe("true");

    // Ao sair do escudo para /master, restaura a preferência salva (collapsed = true)
    mockUsePathname.mockReturnValue("/master");
    rerender(<MasterSidebar />);

    expect(screen.getByRole("button", { name: "Expandir menu lateral" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("não auto-colapsa em /master/campaigns/new", () => {
    mockUsePathname.mockReturnValue("/master/campaigns/new");
    render(<MasterSidebar />);

    const toggleButton = screen.getByRole("button", { name: "Recolher menu lateral" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Campanhas" })).toHaveAttribute("aria-current", "page");
  });

  it("abre e fecha o drawer mobile sob demanda sem duplicar links quando fechado", () => {
    mockUsePathname.mockReturnValue("/master");
    render(<MasterSidebar />);

    // Fechado inicialmente: não há drawer no DOM
    expect(screen.queryByTestId("mobile-sidebar-drawer")).not.toBeInTheDocument();

    // Abre via trigger mobile
    fireEvent.click(screen.getByTestId("mobile-sidebar-trigger"));
    expect(screen.getByTestId("mobile-sidebar-drawer")).toBeInTheDocument();

    // Fecha com Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("mobile-sidebar-drawer")).not.toBeInTheDocument();

    // Reabre e fecha via botão X
    fireEvent.click(screen.getByTestId("mobile-sidebar-trigger"));
    fireEvent.click(screen.getByRole("button", { name: "Fechar menu de navegação" }));
    expect(screen.queryByTestId("mobile-sidebar-drawer")).not.toBeInTheDocument();
  });

  it("exibe o botão 'Trocar Servidor' no rodapé quando executado no Electron Desktop", () => {
    const disconnectSpy = vi.fn().mockResolvedValue(undefined);
    window.desktopClient = {
      isElectron: true,
      platform: "win32",
      version: "0.1.0",
      sendNotification: vi.fn(),
      getServerList: vi.fn().mockResolvedValue([]),
      saveServer: vi.fn(),
      removeServer: vi.fn(),
      getActiveServer: vi.fn().mockResolvedValue("http://localhost:3000"),
      setActiveServer: vi.fn(),
      disconnectServer: disconnectSpy,
      checkServerHealth: vi.fn(),
      openExternal: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
      isMaximized: vi.fn(),
      onJukeboxTogglePlay: vi.fn(() => () => {}),
      onJukeboxMute: vi.fn(() => () => {}),
      onUpdateAvailable: vi.fn(() => () => {}),
      onUpdateDownloaded: vi.fn(() => () => {}),
    };

    mockUsePathname.mockReturnValue("/master");
    render(<MasterSidebar />);

    const switchBtn = screen.getByRole("button", { name: "Trocar Servidor (Gateway)" });
    expect(switchBtn).toBeInTheDocument();
    fireEvent.click(switchBtn);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });
});
