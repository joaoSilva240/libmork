import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLibmorkHost } from "@libmork/sdk";
import { io } from "socket.io-client";
import { SocketProvider } from "@/context/SocketContext";
import { ThemeProvider } from "@/context/ThemeContext";
import * as dice3dModule from "@/lib/dice3d";
import { PluginRegistry } from "@/lib/plugins/registry";
import { HostBridgeProvider, createScopedHostBridge } from "../HostBridgeProvider";

vi.mock("socket.io-client", () => ({
  io: vi.fn(),
}));

vi.mock("@/lib/dice3d", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dice3d")>();
  return {
    ...actual,
    showDice3D: vi.fn(),
    isDice3DEnabled: vi.fn(() => true),
  };
});

describe("HostBridgeProvider", () => {
  const handlers: Record<string, Array<(payload: unknown) => void>> = {};
  let mockSocket: {
    id: string;
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    emit: ReturnType<typeof vi.fn>;
    connected: boolean;
    disconnect: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(handlers).forEach((k) => delete handlers[k]);

    mockSocket = {
      id: "socket-host-1",
      on: vi.fn((event: string, cb: (payload: unknown) => void) => {
        handlers[event] = handlers[event] ?? [];
        handlers[event].push(cb);
        if (event === "connect") {
          cb(undefined);
        }
      }),
      off: vi.fn(),
      emit: vi.fn(),
      connected: true,
      disconnect: vi.fn(),
    };

    vi.mocked(io).mockReturnValue(mockSocket as unknown as ReturnType<typeof io>);
    document.cookie = "libmork_csrf=csrf-token-test";
  });

  afterEach(() => {
    delete window.__LIBMORK_HOST__;
    vi.unstubAllGlobals();
  });

  it("inicializa window.__LIBMORK_HOST__, expõe deps/UI/theme/dice3d/pdf/toast e limpa no unmount", async () => {
    const onOpenPdf = vi.fn();
    const onToast = vi.fn();
    const registry = new PluginRegistry();
    let capturedHost: ReturnType<typeof useLibmorkHost> | null = null;

    function HostConsumer() {
      const host = useLibmorkHost();
      capturedHost = host;
      const UiButton = host.ui.Button!;
      const UiInput = host.ui.Input!;
      const UiModal = host.ui.Modal!;
      const UiSpinner = host.ui.Spinner!;

      return (
        <div>
          <span data-testid="sdk-ver">{host.sdkVersion}</span>
          <span data-testid="theme-id">{host.theme.activeThemeId}</span>
          <UiButton
            onClick={() => {
              host.toast.success("Salvo com sucesso");
              host.dice3d.roll([{ sides: 20, value: 18 }]);
              void host.pdf.openDocument("core-rulebook", { page: 42 });
            }}
          >
            Executar ação
          </UiButton>
          <UiInput label="Personagem" defaultValue="Vault Dweller" />
          <UiSpinner size="sm" />
          <UiModal isOpen onClose={() => undefined} title="Modal do Plugin">
            <span>Conteúdo Modal</span>
          </UiModal>
        </div>
      );
    }

    const { unmount } = render(
      <ThemeProvider>
        <SocketProvider>
          <HostBridgeProvider
            activeSystemId="fallout_2d20"
            activeCampaignId="camp-123"
            registry={registry}
            onOpenPdf={onOpenPdf}
            isPdfAvailable={(docKey) => docKey === "core-rulebook"}
            onToast={onToast}
          >
            <HostConsumer />
          </HostBridgeProvider>
        </SocketProvider>
      </ThemeProvider>,
    );

    expect(window.__LIBMORK_HOST__).toBeDefined();
    expect(capturedHost).toBe(window.__LIBMORK_HOST__);
    expect(capturedHost!.deps.react).toBe(React);
    expect(capturedHost!.deps.reactDom).toBeDefined();
    expect(capturedHost!.deps.jsxRuntime).toBeDefined();
    expect(capturedHost!.deps.lucideReact).toBeDefined();
    expect(capturedHost!.deps.zod).toBeDefined();

    expect(screen.getByTestId("sdk-ver")).toHaveTextContent("1.0.0");
    expect(screen.getByTestId("theme-id")).toHaveTextContent("default-dark");
    expect(screen.getByRole("dialog")).toHaveTextContent("Modal do Plugin");
    expect(screen.getByDisplayValue("Vault Dweller")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Executar ação" }));

    expect(onToast).toHaveBeenCalledWith("Salvo com sucesso", { type: "success", duration: 3000 });
    expect(screen.getByRole("status")).toHaveTextContent("Salvo com sucesso");
    expect(dice3dModule.showDice3D).toHaveBeenCalledWith([{ sides: 20, value: 18 }]);
    expect(capturedHost!.dice3d.isEnabled()).toBe(true);
    expect(onOpenPdf).toHaveBeenCalledWith("core-rulebook", { page: 42 });
    await expect(capturedHost!.pdf.isDocumentAvailable?.("core-rulebook")).resolves.toBe(true);
    await expect(capturedHost!.pdf.isDocumentAvailable?.("unknown")).resolves.toBe(false);

    unmount();
    expect(window.__LIBMORK_HOST__).toBeUndefined();
  });

  it("conecta host.api ao fetch com query string, header CSRF e tratamento de erros", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    let hostRef: ReturnType<typeof useLibmorkHost> | null = null;
    function CaptureHost() {
      hostRef = useLibmorkHost();
      return null;
    }

    render(
      <ThemeProvider>
        <HostBridgeProvider>
          <CaptureHost />
        </HostBridgeProvider>
      </ThemeProvider>,
    );

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: [{ id: "c1" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const getRes = await hostRef!.api.get<{ success: boolean; data: Array<{ id: string }> }>(
      "/api/plugins/fallout_2d20/characters",
      { query: { campaignId: "camp-1", unused: undefined } },
    );
    expect(getRes.data[0]?.id).toBe("c1");
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/plugins/fallout_2d20/characters?campaignId=camp-1",
      expect.objectContaining({
        method: "GET",
        credentials: "include",
      }),
    );

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await hostRef!.api.post("/api/plugins/fallout_2d20/characters", { name: "Dogmeat" });
    const postInit = mockFetch.mock.calls[1]?.[1] as RequestInit;
    const postHeaders = new Headers(postInit.headers);
    expect(postInit.method).toBe("POST");
    expect(postHeaders.get("Content-Type")).toBe("application/json");
    expect(postHeaders.get("x-csrf-token")).toBe("csrf-token-test");

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Não autorizado" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(hostRef!.api.delete("/api/plugins/fallout_2d20/characters/c1")).rejects.toThrow(
      "Não autorizado",
    );
  });

  it("conecta host.realtime ao canal Socket.IO namespaced plugin:emit e plugin:event", () => {
    let hostRef: ReturnType<typeof useLibmorkHost> | null = null;
    function CaptureHost() {
      hostRef = useLibmorkHost();
      return null;
    }

    render(
      <ThemeProvider>
        <SocketProvider>
          <HostBridgeProvider>
            <CaptureHost />
          </HostBridgeProvider>
        </SocketProvider>
      </ThemeProvider>,
    );

    const scopedFallout = createScopedHostBridge(hostRef!, {
      systemId: "fallout_2d20",
      campaignId: "camp-1",
    });

    const received: unknown[] = [];
    const unsubscribe = scopedFallout.realtime.subscribe("ap-updated", (payload) => {
      received.push(payload);
    });

    expect(scopedFallout.realtime.isConnected()).toBe(true);

    act(() => {
      scopedFallout.realtime.emit("ap-updated", { partyAP: 4, overseerAP: 2 });
    });

    expect(mockSocket.emit).toHaveBeenCalledWith("plugin:emit", {
      campaignId: "camp-1",
      systemId: "fallout_2d20",
      event: "ap-updated",
      payload: { partyAP: 4, overseerAP: 2 },
    });

    // Evento correspondente deve ser entregue ao assinante
    act(() => {
      handlers["plugin:event"]?.forEach((cb) =>
        cb({
          campaignId: "camp-1",
          systemId: "fallout_2d20",
          event: "ap-updated",
          payload: { partyAP: 5, overseerAP: 1 },
          senderSocketId: "other-socket",
        }),
      );
      // Outro sistema ou outra campanha deve ser ignorado
      handlers["plugin:event"]?.forEach((cb) =>
        cb({
          campaignId: "camp-1",
          systemId: "missing_zero",
          event: "ap-updated",
          payload: { ignored: true },
        }),
      );
      handlers["plugin:event"]?.forEach((cb) =>
        cb({
          campaignId: "camp-999",
          systemId: "fallout_2d20",
          event: "ap-updated",
          payload: { ignored: true },
        }),
      );
    });

    expect(received).toEqual([{ partyAP: 5, overseerAP: 1 }]);

    unsubscribe();
    act(() => {
      handlers["plugin:event"]?.forEach((cb) =>
        cb({
          campaignId: "camp-1",
          systemId: "fallout_2d20",
          event: "ap-updated",
          payload: { partyAP: 6 },
        }),
      );
    });
    expect(received).toHaveLength(1);
  });
});
