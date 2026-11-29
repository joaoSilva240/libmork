/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MasterJukebox } from "../MasterJukebox";
import { useJukebox } from "@/hooks/useJukebox";
import { FALLOUT_RADIO_STATIONS } from "@/lib/audio/fallout-radio";

const mockTogglePlay = vi.fn();
const mockStopAll = vi.fn();

vi.mock("@/hooks/useJukebox", () => ({
  useJukebox: vi.fn(),
}));

vi.mock("@/components/audio/YouTubeAudioPlayer", () => ({
  YouTubeAudioPlayer: () => null,
}));

vi.mock("@/components/audio/RadioStreamAudioPlayer", () => ({
  RadioStreamAudioPlayer: vi.fn(({ streamUrl, playing, volume }: any) => (
    <div
      data-testid="radio-stream-player-mock"
      data-stream-url={streamUrl}
      data-playing={String(playing)}
      data-volume={String(volume)}
    />
  )),
}));

function createMockJukebox(overrides: Partial<ReturnType<typeof useJukebox>> = {}) {
  return {
    tracks: [],
    playingTrackIds: new Set<string>(),
    playingTrackId: null,
    loopTrackIds: new Set<string>(),
    playingAt: null,
    trackPlayingAts: {},
    isLoading: false,
    addTrack: vi.fn().mockReturnValue({ ok: true }),
    removeTrack: vi.fn(),
    togglePlay: mockTogglePlay,
    seekTrack: vi.fn(),
    stopAll: mockStopAll,
    toggleLoop: vi.fn(),
    createPlaylist: vi.fn(),
    ungroupPlaylist: vi.fn(),
    setTrackScene: vi.fn(),
    ...overrides,
  };
}

describe("MasterJukebox — Rádio Fallout.FM", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useJukebox).mockReturnValue(createMockJukebox() as any);
  });

  it("1. fica oculta quando isFallout é false ou omitido", () => {
    const { rerender } = render(
      <MasterJukebox campaignId="c1" userId="u1" userName="Mestre" />,
    );
    expect(screen.queryByTestId("fallout-radio-section")).not.toBeInTheDocument();

    rerender(
      <MasterJukebox campaignId="c1" userId="u1" userName="Mestre" isFallout={false} />,
    );
    expect(screen.queryByTestId("fallout-radio-section")).not.toBeInTheDocument();
  });

  it("2. fica visível quando isFallout=true com todas as 10 estações da Fallout.FM", () => {
    render(<MasterJukebox campaignId="c1" userId="u1" userName="Mestre" isFallout={true} />);

    expect(screen.getByTestId("fallout-radio-section")).toBeInTheDocument();
    const select = screen.getByLabelText("Estação Fallout.FM") as HTMLSelectElement;
    expect(select.options).toHaveLength(10);
    FALLOUT_RADIO_STATIONS.forEach((station) => {
      expect(screen.getByRole("option", { name: station.name })).toHaveValue(station.id);
    });
  });

  it("3. clicar Tocar dispara togglePlay('falloutfm:1'); trocar estação tocando pausa a anterior e toca a nova; Pausar pausa", () => {
    const { rerender } = render(
      <MasterJukebox campaignId="c1" userId="u1" userName="Mestre" isFallout={true} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Tocar rádio Fallout.FM" }));
    expect(mockTogglePlay).toHaveBeenCalledWith("falloutfm:1");

    // Simula estação falloutfm:1 ativa em playingTrackIds
    vi.mocked(useJukebox).mockReturnValue(
      createMockJukebox({ playingTrackIds: new Set(["falloutfm:1"]) }) as any,
    );
    rerender(<MasterJukebox campaignId="c1" userId="u1" userName="Mestre" isFallout={true} />);

    expect(screen.getByText("AO VIVO")).toBeInTheDocument();
    expect(screen.getByTestId("radio-stream-player-mock")).toHaveAttribute(
      "data-stream-url",
      "https://fallout.fm:8444/falloutfm1.ogg",
    );

    // Trocar de estação enquanto toca pausa falloutfm:1 e inicia falloutfm:6
    mockTogglePlay.mockClear();
    fireEvent.change(screen.getByLabelText("Estação Fallout.FM"), {
      target: { value: "falloutfm:6" },
    });
    expect(mockTogglePlay).toHaveBeenNthCalledWith(1, "falloutfm:1");
    expect(mockTogglePlay).toHaveBeenNthCalledWith(2, "falloutfm:6");

    // Simula falloutfm:6 ativa e clica Pausar
    vi.mocked(useJukebox).mockReturnValue(
      createMockJukebox({ playingTrackIds: new Set(["falloutfm:6"]) }) as any,
    );
    rerender(<MasterJukebox campaignId="c1" userId="u1" userName="Mestre" isFallout={true} />);

    mockTogglePlay.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Pausar rádio Fallout.FM" }));
    expect(mockTogglePlay).toHaveBeenCalledWith("falloutfm:6");
  });

  it("4. slider de volume e botão de mute atualizam o controle de áudio local", () => {
    vi.mocked(useJukebox).mockReturnValue(
      createMockJukebox({ playingTrackIds: new Set(["falloutfm:1"]) }) as any,
    );
    render(<MasterJukebox campaignId="c1" userId="u1" userName="Mestre" isFallout={true} />);

    const slider = screen.getByLabelText("Volume da rádio Fallout.FM");
    expect(slider).toHaveValue("60");
    expect(screen.getByTestId("radio-stream-player-mock")).toHaveAttribute("data-volume", "60");

    fireEvent.change(slider, { target: { value: "85" } });
    expect(slider).toHaveValue("85");
    expect(screen.getByText("85%")).toBeInTheDocument();
    expect(screen.getByTestId("radio-stream-player-mock")).toHaveAttribute("data-volume", "85");

    // Mutar
    fireEvent.click(screen.getByRole("button", { name: "Silenciar rádio" }));
    expect(slider).toHaveValue("0");
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByTestId("radio-stream-player-mock")).toHaveAttribute("data-volume", "0");

    // Desmutar restaura volume anterior
    fireEvent.click(screen.getByRole("button", { name: "Ativar som da rádio" }));
    expect(slider).toHaveValue("85");
    expect(screen.getByTestId("radio-stream-player-mock")).toHaveAttribute("data-volume", "85");
  });
});
