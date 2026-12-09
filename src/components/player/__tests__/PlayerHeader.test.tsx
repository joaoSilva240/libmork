// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { PlayerHeader, PLAYER_HEADER_OFFSET_CLASS } from "../PlayerHeader";

vi.mock("@/components/auth/LogoutButton", () => ({
  LogoutButton: () => <button data-testid="logout-button">Sair</button>,
}));

describe("PlayerHeader — Cabeçalho Pai Único da Frente do Jogador", () => {
  it("renderiza título, subtítulo, classes fixas padronizadas, sininho e menu do jogador", () => {
    const { container } = render(
      <PlayerHeader
        testId="player-header"
        title="Artemis"
        titleTestId="header-title"
        subtitle="Gerencie seus heróis e campanhas"
      />,
    );

    const header = screen.getByTestId("player-header");
    expect(header.tagName).toBe("HEADER");
    expect(header.className).toContain("fixed");
    expect(header.className).toContain("inset-x-0");
    expect(header.className).toContain("top-0");
    expect(header.className).toContain("border-x-0");
    expect(header.className).toContain("border-t-0");
    expect(header.className).toContain("safe-area-inset-top");
    expect(header.className).toContain("overflow-visible");
    expect(PLAYER_HEADER_OFFSET_CLASS).toMatch(/pt-\[calc\([^\]]+safe-area-inset-top/);

    expect(screen.getByTestId("header-title")).toHaveTextContent("Artemis");
    expect(screen.getByText("Gerencie seus heróis e campanhas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notificações" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Menu do jogador" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(container.querySelector("#player-menu")).toBeNull();
  });

  it("renderiza imagem de capa reativa com overflow-hidden isolado sem cortar o dropdown", () => {
    render(
      <PlayerHeader
        testId="world-header"
        title="Valfenda Gélida"
        backgroundImageUrl="https://cdn.example.com/valfenda.jpg"
        backgroundImageTestId="world-cover-img"
      />,
    );

    const header = screen.getByTestId("world-header");
    expect(header.className).toContain("overflow-visible");

    const img = screen.getByTestId("world-cover-img");
    expect(img).toHaveAttribute("src", "https://cdn.example.com/valfenda.jpg");
    expect(img.parentElement?.className).toContain("overflow-hidden");
  });

  it("abre menu do jogador, chama onSelectPlayerTab e fecha ao selecionar, pressionar Escape ou clicar fora", () => {
    const onSelectPlayerTab = vi.fn();

    render(
      <div>
        <PlayerHeader title="Jogador" onSelectPlayerTab={onSelectPlayerTab} />
        <button type="button" data-testid="outside-btn">
          Fora
        </button>
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: "Menu do jogador" });
    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("navigation", { name: "Menu do jogador" })).toBeInTheDocument();

    // Selecionar aba dispara callback e fecha menu
    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    expect(onSelectPlayerTab).toHaveBeenCalledWith("community");
    expect(screen.queryByRole("navigation", { name: "Menu do jogador" })).not.toBeInTheDocument();

    // Reabre e fecha via Escape
    fireEvent.click(menuButton);
    expect(screen.getByRole("navigation", { name: "Menu do jogador" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Menu do jogador" })).not.toBeInTheDocument();

    // Reabre e fecha ao clicar fora
    fireEvent.click(menuButton);
    expect(screen.getByRole("navigation", { name: "Menu do jogador" })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByTestId("outside-btn"));
    expect(screen.queryByRole("navigation", { name: "Menu do jogador" })).not.toBeInTheDocument();
  });

  it("renderiza links de deep-link /player?tab=... no menu quando onSelectPlayerTab não é fornecido", () => {
    render(<PlayerHeader title="Ficha Offline" backHref="/player" backAriaLabel="Voltar" />);

    const backLink = screen.getByRole("link", { name: "Voltar" });
    expect(backLink).toHaveAttribute("href", "/player");

    fireEvent.click(screen.getByRole("button", { name: "Menu do jogador" }));

    expect(screen.getByRole("link", { name: "Chat" })).toHaveAttribute(
      "href",
      "/player?tab=community",
    );
    expect(screen.getByRole("link", { name: "Meus Personagens" })).toHaveAttribute(
      "href",
      "/player?tab=characters",
    );
    expect(screen.getByRole("link", { name: "Campanhas" })).toHaveAttribute(
      "href",
      "/player?tab=campaigns",
    );
    expect(screen.getByRole("link", { name: "Tesouraria" })).toHaveAttribute(
      "href",
      "/player?tab=wealth",
    );
    expect(screen.getByRole("link", { name: "Configurações" })).toHaveAttribute(
      "href",
      "/player?tab=settings",
    );
  });

  it("suporta botão onBack, actions, trailingActions e subBar", () => {
    const onBack = vi.fn();

    render(
      <PlayerHeader
        title="Novo Personagem"
        onBack={onBack}
        backAriaLabel="Voltar etapa"
        actions={<span data-testid="custom-action">Ação</span>}
        trailingActions={<span data-testid="custom-trailing">Config</span>}
        subBar={<div data-testid="custom-subbar">Sub-abas</div>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Voltar etapa" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("custom-action")).toBeInTheDocument();
    expect(screen.getByTestId("custom-trailing")).toBeInTheDocument();
    expect(screen.getByTestId("custom-subbar")).toBeInTheDocument();
  });

  it("consolida ações variáveis da página dentro do menu kebab mantendo apenas Sininho e Menu na direita", () => {
    const onHide = vi.fn();
    const onSettings = vi.fn();

    render(
      <PlayerHeader
        testId="clean-header"
        title="Valfenda Gélida"
        statusIndicator={<span data-testid="conn-dot" aria-label="Conectado" />}
        pageMenuLabel="Ações da Ficha"
        pageMenuItems={[
          {
            id: "hide",
            label: "Ocultar resumo",
            onClick: onHide,
            testId: "menu-hide-btn",
          },
          {
            id: "settings",
            label: "Configurações da Ficha",
            onClick: onSettings,
            testId: "menu-settings-btn",
          },
        ]}
      />,
    );

    const header = screen.getByTestId("clean-header");
    // Apenas 2 botões na barra: Notificações + Menu do jogador
    const headerButtons = header.querySelectorAll("button");
    expect(headerButtons).toHaveLength(2);
    expect(screen.getByTestId("conn-dot")).toBeInTheDocument();
    expect(screen.queryByTestId("menu-hide-btn")).not.toBeInTheDocument();

    // Abre menu kebab e aciona item contextual
    fireEvent.click(screen.getByRole("button", { name: "Menu do jogador" }));
    expect(screen.getByText("Ações da Ficha")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("menu-hide-btn"));
    expect(onHide).toHaveBeenCalledTimes(1);
    // Fecha automaticamente após clicar
    expect(screen.queryByRole("navigation", { name: "Menu do jogador" })).not.toBeInTheDocument();
  });
});
