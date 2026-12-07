import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MasterWorldsPanel } from "../MasterWorldsPanel";
import type { Establishment, World } from "@/types";

const mockWorlds: World[] = [
  {
    id: "w1",
    campaignId: "c1",
    name: "Porto de Cinzas",
    description: "Cidade portuária enevoada.",
    coverUrl: null,
    mapUrl: "https://example.com/map.png",
    timeOfDay: "morning",
    dayNumber: 2,
    createdAt: new Date(),
  },
  {
    id: "w2",
    campaignId: "c1",
    name: "Montanhas de Ferro",
    description: "Fortaleza anã.",
    coverUrl: null,
    mapUrl: null,
    timeOfDay: "night",
    dayNumber: 5,
    createdAt: new Date(),
  },
];

const mockEstablishments: Establishment[] = [
  {
    id: "est-1",
    worldId: "w1",
    name: "Forja Rubra",
    type: "Ferreiro",
    description: null,
    isOpen: true,
    trustLevel: 1,
    openPeriods: ["morning", "afternoon"],
    manualOverride: "auto",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: "est-2",
    worldId: "w1",
    name: "Taverna do Cais",
    type: "Taverna",
    description: null,
    isOpen: false,
    trustLevel: 0,
    openPeriods: ["afternoon", "night"],
    manualOverride: "auto",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

describe("MasterWorldsPanel — Cartão Vivo, Slider de Tempo e Ações em Lote (Fase B)", () => {
  it("renderiza heading Mundos como filho direto, seletor em pílulas, Cartão Vivo e slider de tempo", () => {
    const onSelectWorld = vi.fn();
    const onChangeWorldTime = vi.fn();
    const onOpenWorld = vi.fn();

    render(
      <MasterWorldsPanel
        isMissing={false}
        worlds={mockWorlds}
        worldError={null}
        selectedWorldId="w1"
        onSelectWorld={onSelectWorld}
        onOpenWorld={onOpenWorld}
        establishments={mockEstablishments}
        isEstablishmentsExpanded={false}
        onToggleEstablishmentsExpanded={vi.fn()}
        onToggleEstablishment={vi.fn()}
        onChangeWorldTime={onChangeWorldTime}
      />,
    );

    // Contrato preservado para CampaignDetail.shieldGrid.test.tsx
    const heading = screen.getByRole("heading", { name: "Mundos" });
    expect(heading).toBeInTheDocument();

    // Seletor compacto em pílulas
    expect(screen.getByTestId("world-selector-pill-w1")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("world-selector-pill-w2"));
    expect(onSelectWorld).toHaveBeenCalledWith("w2");

    // Cartão Herói compacto + contador vivo
    const activeCard = screen.getByTestId("active-world-card");
    expect(activeCard).toHaveTextContent("Porto de Cinzas");
    expect(screen.getByText("Selecionado")).toBeInTheDocument();
    const openCountBadge = screen.getByTestId("world-establishments-open-count");
    expect(openCountBadge).toHaveTextContent("1/2");
    expect(openCountBadge).toHaveAttribute("title", "1 de 2 abertos");

    // Slider de tempo dispara onChangeWorldTime com worldId
    fireEvent.click(screen.getByTestId("world-time-btn-night"));
    expect(onChangeWorldTime).toHaveBeenCalledWith("w1", "night", 2);
  });

  it("aciona ações em lote (Auto, Abrir, Fechar) na seção de estabelecimentos expandida", () => {
    const onSync = vi.fn();
    const onBulk = vi.fn();

    render(
      <MasterWorldsPanel
        isMissing={false}
        worlds={mockWorlds}
        worldError={null}
        selectedWorldId="w1"
        onSelectWorld={vi.fn()}
        onOpenWorld={vi.fn()}
        establishments={mockEstablishments}
        isEstablishmentsExpanded={true}
        onToggleEstablishmentsExpanded={vi.fn()}
        onToggleEstablishment={vi.fn()}
        onSyncEstablishmentsSchedule={onSync}
        onBulkToggleEstablishments={onBulk}
      />,
    );

    fireEvent.click(screen.getByTestId("establishments-sync-schedule"));
    expect(onSync).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("establishments-open-all"));
    expect(onBulk).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByTestId("establishments-close-all"));
    expect(onBulk).toHaveBeenCalledWith(false);
  });

  it("oculta slider de tempo e estabelecimentos no modo MISSING", () => {
    render(
      <MasterWorldsPanel
        isMissing={true}
        worlds={mockWorlds}
        worldError={null}
        selectedWorldId="w1"
        onSelectWorld={vi.fn()}
        onOpenWorld={vi.fn()}
        establishments={mockEstablishments}
        isEstablishmentsExpanded={true}
        onToggleEstablishmentsExpanded={vi.fn()}
        onToggleEstablishment={vi.fn()}
        onChangeWorldTime={vi.fn()}
        onSyncEstablishmentsSchedule={vi.fn()}
        onBulkToggleEstablishments={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Cenas / Locais de Investigação" })).toBeInTheDocument();
    expect(screen.queryByTestId("world-time-control")).not.toBeInTheDocument();
    expect(screen.queryByText("Estabelecimentos")).not.toBeInTheDocument();
  });
});
