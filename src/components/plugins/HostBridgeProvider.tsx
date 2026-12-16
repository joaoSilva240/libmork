"use client";

import React from "react";
import ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import * as lucideReact from "lucide-react";
import { z } from "zod";
import {
  HostBridgeContext,
  LIBMORK_SDK_VERSION,
  type HostApiClient,
  type HostApiRequestOptions,
  type HostDice3DBridge,
  type HostPdfBridge,
  type HostPdfOpenOptions,
  type HostRealtimeBridge,
  type HostRealtimeHandler,
  type HostThemeBridge,
  type HostToastBridge,
  type HostToastOptions,
  type HostToastType,
  type HostUiButtonProps,
  type HostUiModalProps,
  type HostUiPrimitives,
  type LibmorkHostBridge,
} from "@libmork/sdk";
import { useOptionalSocket, type PluginRealtimeEventPayload } from "@/context/SocketContext";
import { useTheme } from "@/context/ThemeContext";
import { isDice3DEnabled, showDice3D } from "@/lib/dice3d";
import { getCsrfToken } from "@/lib/client/csrf";
import { Button, Input, Modal, Spinner } from "@/components/ui";
import { Toast } from "@/components/ui/Toast";
import { defaultPluginRegistry, type PluginRegistry } from "@/lib/plugins/registry";
import {
  resolveBookmarkPage,
  type ResolvedPluginDocument,
} from "@/lib/library/plugin-document-types";
import { generateUUID } from "@/lib/utils/uuid";
import {
  PluginPdfModalHost,
  type PluginActivePdfState,
  type PluginUnlinkedSlotState,
} from "./PluginPdfModalHost";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

const DEFAULT_TOAST_DURATION_MS = 3000;
const MUTATION_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

interface InternalRealtimeCapability {
  emitPluginEvent: <TPayload = unknown>(
    campaignId: string,
    systemId: string,
    event: string,
    payload: TPayload,
  ) => void;
  subscribePluginEvent: <TPayload = unknown>(
    systemId: string,
    event: string,
    handler: (eventData: PluginRealtimeEventPayload<TPayload>) => void,
  ) => () => void;
  isConnected: () => boolean;
}

const realtimeCapabilities = new WeakMap<HostRealtimeBridge, InternalRealtimeCapability>();

interface InternalPdfCapability {
  openDocument: (
    docKey: string,
    options?: HostPdfOpenOptions,
    scopedSystemId?: string,
    scopedCampaignId?: string,
  ) => Promise<void>;
  isDocumentAvailable: (
    docKey: string,
    scopedSystemId?: string,
    scopedCampaignId?: string,
  ) => Promise<boolean>;
}

const INTERNAL_PDF_CAPABILITY = Symbol("libmork.internalPdfCapability");
type HostPdfBridgeWithCapability = HostPdfBridge & {
  [INTERNAL_PDF_CAPABILITY]?: InternalPdfCapability;
};

interface ToastItem {
  id: string;
  message: string;
  type: HostToastType;
  duration: number;
}

function HostUiButton({
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  children,
  ...rest
}: HostUiButtonProps) {
  const mappedVariant =
    variant === "primary" || variant === "danger" || variant === "secondary"
      ? variant
      : "secondary";

  const extraVariantClass =
    variant === "ghost"
      ? "bg-transparent border-transparent shadow-none hover:bg-dominant-container"
      : variant === "outline"
        ? "bg-transparent"
        : "";

  const sizeClass =
    size === "sm" ? "px-2.5 py-1 text-xs" : size === "lg" ? "px-6 py-3 text-base" : "";

  const combinedClassName = [extraVariantClass, sizeClass, className].filter(Boolean).join(" ");

  return (
    <Button
      variant={mappedVariant}
      isLoading={loading}
      className={combinedClassName}
      {...rest}
    >
      {children ?? null}
    </Button>
  );
}

function HostUiModal({ isOpen, onClose, title, children, className = "" }: HostUiModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} ariaLabel={title} className={className}>
      {title ? (
        <Modal.Header className="flex items-center justify-between gap-3 border-b border-secondary-border bg-dominant-dark px-4 py-3">
          <h2 className="text-base font-semibold text-secondary-pure">{title}</h2>
          <Modal.CloseButton className="rounded p-1 text-secondary-muted hover:text-secondary-pure" />
        </Modal.Header>
      ) : null}
      <Modal.Body className="bg-dominant-dark p-4">{children}</Modal.Body>
    </Modal>
  );
}

const hostUiPrimitives: HostUiPrimitives = {
  Button: HostUiButton,
  Input,
  Modal: HostUiModal,
  Spinner,
};

function buildRequestUrl(rawUrl: string, query?: HostApiRequestOptions["query"]): string {
  if (!query) return rawUrl;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, String(value));
    }
  }

  const serialized = params.toString();
  if (!serialized) return rawUrl;
  return rawUrl.includes("?") ? `${rawUrl}&${serialized}` : `${rawUrl}?${serialized}`;
}

function createHostApiClient(): HostApiClient {
  async function request<TResponse>(
    method: string,
    rawUrl: string,
    body?: unknown,
    options?: HostApiRequestOptions,
  ): Promise<TResponse> {
    const url = buildRequestUrl(rawUrl, options?.query);
    const headers = new Headers(options?.headers);

    let serializedBody: BodyInit | undefined;
    if (body !== undefined) {
      if (typeof body === "string" || body instanceof FormData || body instanceof Blob) {
        serializedBody = body;
      } else {
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        serializedBody = JSON.stringify(body);
      }
    }

    if (MUTATION_METHODS.has(method)) {
      const csrfToken = getCsrfToken();
      if (csrfToken && !headers.has("x-csrf-token")) {
        headers.set("x-csrf-token", csrfToken);
      }
    }

    const response = await fetch(url, {
      method,
      headers,
      body: serializedBody,
      credentials: "include",
      signal: options?.signal,
    });

    if (!response.ok) {
      let message = response.statusText || `HTTP ${response.status}`;
      try {
        const errorJson = (await response.json()) as { error?: string; message?: string };
        if (typeof errorJson.error === "string" && errorJson.error.trim()) {
          message = errorJson.error;
        } else if (typeof errorJson.message === "string" && errorJson.message.trim()) {
          message = errorJson.message;
        }
      } catch {
        // Mantém statusText quando resposta de erro não for JSON
      }
      throw new Error(message);
    }

    if (response.status === 204) {
      return undefined as TResponse;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType || contentType.includes("application/json")) {
      try {
        return (await response.json()) as TResponse;
      } catch {
        return undefined as TResponse;
      }
    }

    return (await response.text()) as unknown as TResponse;
  }

  return {
    get: <TResponse = unknown>(url: string, options?: HostApiRequestOptions) =>
      request<TResponse>("GET", url, undefined, options),
    post: <TResponse = unknown, TBody = unknown>(
      url: string,
      body?: TBody,
      options?: HostApiRequestOptions,
    ) => request<TResponse>("POST", url, body, options),
    patch: <TResponse = unknown, TBody = unknown>(
      url: string,
      body?: TBody,
      options?: HostApiRequestOptions,
    ) => request<TResponse>("PATCH", url, body, options),
    put: <TResponse = unknown, TBody = unknown>(
      url: string,
      body?: TBody,
      options?: HostApiRequestOptions,
    ) => request<TResponse>("PUT", url, body, options),
    delete: <TResponse = unknown>(url: string, options?: HostApiRequestOptions) =>
      request<TResponse>("DELETE", url, undefined, options),
  };
}

function parseNamespacedEvent(
  rawEvent: string,
  defaultSystemId?: string,
): { systemId: string; eventName: string } {
  const trimmed = rawEvent.trim();
  if (defaultSystemId) {
    const prefix = `${defaultSystemId}:`;
    if (trimmed.startsWith(prefix)) {
      return {
        systemId: defaultSystemId,
        eventName: trimmed.slice(prefix.length),
      };
    }
    return { systemId: defaultSystemId, eventName: trimmed };
  }

  const colonIdx = trimmed.indexOf(":");
  if (colonIdx > 0) {
    return {
      systemId: trimmed.slice(0, colonIdx),
      eventName: trimmed.slice(colonIdx + 1),
    };
  }

  return { systemId: "*", eventName: trimmed };
}

function extractPayloadField(payload: unknown, field: string): string | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const val = Object.getOwnPropertyDescriptor(payload, field)?.value;
  return typeof val === "string" && val.trim().length > 0 ? val : undefined;
}

function createRealtimeBridge(
  capability: InternalRealtimeCapability | null,
  scopedSystemId?: string,
  scopedCampaignId?: string,
): HostRealtimeBridge {
  const bridge: HostRealtimeBridge = {
    emit<TPayload = unknown>(event: string, payload: TPayload) {
      if (!capability) return;

      const { systemId, eventName } = parseNamespacedEvent(event, scopedSystemId);
      const resolvedSystemId =
        systemId === "*" ? extractPayloadField(payload, "systemId") : systemId;
      const resolvedCampaignId = scopedCampaignId ?? extractPayloadField(payload, "campaignId");

      if (!resolvedCampaignId || !resolvedSystemId || !eventName) {
        return;
      }

      capability.emitPluginEvent(resolvedCampaignId, resolvedSystemId, eventName, payload);
    },
    subscribe<TPayload = unknown>(event: string, handler: HostRealtimeHandler<TPayload>) {
      if (!capability) {
        return () => {};
      }

      const { systemId, eventName } = parseNamespacedEvent(event, scopedSystemId);
      if (!eventName) {
        return () => {};
      }

      return capability.subscribePluginEvent<TPayload>(systemId, eventName, (eventData) => {
        if (scopedCampaignId && eventData.campaignId !== scopedCampaignId) {
          return;
        }
        handler(eventData.payload);
      });
    },
    isConnected() {
      return capability ? capability.isConnected() : false;
    },
  };

  if (capability) {
    realtimeCapabilities.set(bridge, capability);
  }

  return bridge;
}

/**
 * Cria uma visualização escopada do `LibmorkHostBridge` vinculada a um plugin e/ou campanha,
 * permitindo que slots chamem `host.realtime.emit("evento", payload)` sem repetir `systemId` ou `campaignId`.
 */
export function createScopedHostBridge(
  baseHost: LibmorkHostBridge,
  scope: { systemId?: string; campaignId?: string },
): LibmorkHostBridge {
  if (!scope.systemId && !scope.campaignId) {
    return baseHost;
  }

  const realtimeCapability = realtimeCapabilities.get(baseHost.realtime);
  const pdfCapability = (baseHost.pdf as HostPdfBridgeWithCapability)[INTERNAL_PDF_CAPABILITY];
  const prefix = scope.systemId ? `${scope.systemId}:` : "";

  const scopedRealtime: HostRealtimeBridge = realtimeCapability
    ? createRealtimeBridge(realtimeCapability, scope.systemId, scope.campaignId)
    : {
        emit<TPayload = unknown>(event: string, payload: TPayload) {
          const namespaced =
            prefix && !event.startsWith(prefix) ? `${prefix}${event}` : event;
          baseHost.realtime.emit(namespaced, payload);
        },
        subscribe<TPayload = unknown>(event: string, handler: HostRealtimeHandler<TPayload>) {
          const namespaced =
            prefix && !event.startsWith(prefix) ? `${prefix}${event}` : event;
          return baseHost.realtime.subscribe(namespaced, handler);
        },
        isConnected: () => baseHost.realtime.isConnected(),
      };

  const scopedPdf: HostPdfBridge = pdfCapability
    ? {
        openDocument: (docKey, options) =>
          pdfCapability.openDocument(docKey, options, scope.systemId, scope.campaignId),
        isDocumentAvailable: (docKey) =>
          pdfCapability.isDocumentAvailable(docKey, scope.systemId, scope.campaignId),
      }
    : {
        openDocument: (docKey, options) =>
          baseHost.pdf.openDocument(docKey, {
            ...options,
            systemId: options?.systemId ?? scope.systemId,
          }),
        ...(baseHost.pdf.isDocumentAvailable
          ? { isDocumentAvailable: (docKey: string) => baseHost.pdf.isDocumentAvailable!(docKey) }
          : {}),
      };

  return {
    ...baseHost,
    realtime: scopedRealtime,
    pdf: scopedPdf,
  };
}

export interface HostBridgeProviderProps {
  children: React.ReactNode;
  activeSystemId?: string;
  activeCampaignId?: string;
  registry?: PluginRegistry;
  onOpenPdf?: (docKey: string, options?: HostPdfOpenOptions) => Promise<void> | void;
  isPdfAvailable?: (docKey: string) => Promise<boolean> | boolean;
  onToast?: (message: string, options?: HostToastOptions) => void;
}

/**
 * Provedor global que inicializa `window.__LIBMORK_HOST__` e `<HostBridgeContext.Provider>`,
 * expondo dependências compartilhadas e pontes para APIs, Socket.IO, Dados 3D, PDF, Tema, Toast e UI.
 */
export function HostBridgeProvider({
  children,
  activeSystemId,
  activeCampaignId,
  registry = defaultPluginRegistry,
  onOpenPdf,
  isPdfAvailable,
  onToast,
}: HostBridgeProviderProps) {
  const socketCtx = useOptionalSocket();
  const themeCtx = useTheme();
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const [activePdf, setActivePdf] = React.useState<PluginActivePdfState | null>(null);
  const [unlinkedSlot, setUnlinkedSlot] = React.useState<PluginUnlinkedSlotState | null>(null);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const onOpenPdfRef = React.useRef(onOpenPdf);
  const isPdfAvailableRef = React.useRef(isPdfAvailable);
  const onToastRef = React.useRef(onToast);
  const activeSystemIdRef = React.useRef(activeSystemId);
  const activeCampaignIdRef = React.useRef(activeCampaignId);

  useIsomorphicLayoutEffect(() => {
    onOpenPdfRef.current = onOpenPdf;
    isPdfAvailableRef.current = isPdfAvailable;
    onToastRef.current = onToast;
    activeSystemIdRef.current = activeSystemId;
    activeCampaignIdRef.current = activeCampaignId;
  }, [onOpenPdf, isPdfAvailable, onToast, activeSystemId, activeCampaignId]);

  const removeToast = React.useCallback((id: string) => {
    if (!mountedRef.current) return;
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const apiBridge = React.useMemo<HostApiClient>(() => createHostApiClient(), []);

  const realtimeCapability = React.useMemo<InternalRealtimeCapability | null>(() => {
    if (!socketCtx) return null;
    const { emitPluginEvent, subscribePluginEvent, isConnected } = socketCtx;
    return {
      emitPluginEvent,
      subscribePluginEvent,
      isConnected: () => Boolean(isConnected),
    };
  }, [socketCtx]);

  const realtimeBridge = React.useMemo<HostRealtimeBridge>(
    () => createRealtimeBridge(realtimeCapability, activeSystemId, activeCampaignId),
    [realtimeCapability, activeSystemId, activeCampaignId],
  );

  const dice3dBridge = React.useMemo<HostDice3DBridge>(
    () => ({
      roll(dice) {
        showDice3D(dice);
      },
      isEnabled() {
        return isDice3DEnabled();
      },
    }),
    [],
  );

  const toastBridge = React.useMemo<HostToastBridge>(() => {
    const show = (message: string, options?: HostToastOptions) => {
      const type: HostToastType = options?.type ?? "info";
      const duration = options?.duration ?? DEFAULT_TOAST_DURATION_MS;
      onToastRef.current?.(message, { type, duration });

      if (mountedRef.current) {
        const id = generateUUID();
        setToasts((prev) => [...prev.slice(-4), { id, message, type, duration }]);
      }
    };

    return {
      show,
      success: (message: string, duration?: number) => show(message, { type: "success", duration }),
      error: (message: string, duration?: number) => show(message, { type: "error", duration }),
      info: (message: string, duration?: number) => show(message, { type: "info", duration }),
      warning: (message: string, duration?: number) => show(message, { type: "warning", duration }),
    };
  }, []);

  const pdfCapability = React.useMemo<InternalPdfCapability>(() => {
    const fetchPluginDocs = async (
      targetSystemId: string,
      targetCampaignId?: string,
    ): Promise<ResolvedPluginDocument[]> => {
      const res = await apiBridge.get<
        ResolvedPluginDocument[] | { success?: boolean; data?: ResolvedPluginDocument[] }
      >(`/api/plugins/${encodeURIComponent(targetSystemId)}/documents`, {
        query: targetCampaignId ? { campaignId: targetCampaignId } : undefined,
      });

      if (Array.isArray(res)) return res;
      if (res && Array.isArray(res.data)) return res.data;
      return [];
    };

    return {
      async openDocument(docKey, options, scopedSystemId, scopedCampaignId) {
        if (onOpenPdfRef.current) {
          await onOpenPdfRef.current(docKey, options);
          return;
        }

        const targetSystemId =
          options?.systemId?.trim() || scopedSystemId || activeSystemIdRef.current?.trim();
        const targetCampaignId = scopedCampaignId || activeCampaignIdRef.current?.trim();

        if (!targetSystemId) {
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("libmork:plugin-open-pdf", {
                detail: { docKey, options },
              }),
            );
          }
          toastBridge.warning("Nenhum sistema ativo informado para abrir este documento PDF.");
          return;
        }

        let docs: ResolvedPluginDocument[];
        try {
          docs = await fetchPluginDocs(targetSystemId, targetCampaignId);
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Não foi possível consultar os documentos do plugin.";
          toastBridge.error(message);
          return;
        }

        const matchedDoc = docs.find((item) => item.docKey === docKey);
        if (!matchedDoc) {
          toastBridge.warning(
            `Documento "${docKey}" não encontrado no plugin "${targetSystemId}".`,
          );
          return;
        }

        const pageResolution = resolveBookmarkPage(matchedDoc, {
          page: options?.page,
          bookmark: options?.bookmark,
        });

        if (matchedDoc.status === "unlinked" || !matchedDoc.available || !matchedDoc.url) {
          toastBridge.warning(
            `O documento "${matchedDoc.title}" ainda não está vinculado. Vincule seu PDF na Biblioteca para abrir.`,
          );
          if (mountedRef.current) {
            setActivePdf(null);
            setUnlinkedSlot({
              systemId: matchedDoc.systemId || targetSystemId,
              docKey: matchedDoc.docKey,
              title: options?.title?.trim() || matchedDoc.title,
              description: matchedDoc.description,
              slotMetadata: matchedDoc.slotMetadata,
              suggestedTags: matchedDoc.suggestedTags,
              requestedPage: pageResolution.page ?? options?.page ?? null,
              requestedBookmark: options?.bookmark ?? null,
            });
          }
          return;
        }

        const resolvedProvider =
          matchedDoc.sourceType === "bundled"
            ? "plugin"
            : matchedDoc.linkedDocument?.provider || matchedDoc.provider || "external";
        const resolvedRawUrl = matchedDoc.linkedDocument?.externalUrl || matchedDoc.url;

        if (mountedRef.current) {
          setUnlinkedSlot(null);
          setActivePdf({
            title:
              options?.title?.trim() || matchedDoc.linkedDocument?.title || matchedDoc.title,
            documentId: matchedDoc.linkedDocument?.id ?? null,
            provider: resolvedProvider,
            url: resolvedRawUrl,
            externalUrl: resolvedRawUrl,
            systemId: matchedDoc.systemId || targetSystemId,
            pluginDocKey: matchedDoc.docKey,
            initialPage: pageResolution.page,
          });
        }
      },

      async isDocumentAvailable(docKey, scopedSystemId, scopedCampaignId) {
        if (isPdfAvailableRef.current) {
          return Boolean(await isPdfAvailableRef.current(docKey));
        }
        if (onOpenPdfRef.current) {
          return true;
        }

        const targetSystemId = scopedSystemId || activeSystemIdRef.current?.trim();
        const targetCampaignId = scopedCampaignId || activeCampaignIdRef.current?.trim();
        if (!targetSystemId) {
          return false;
        }

        try {
          const docs = await fetchPluginDocs(targetSystemId, targetCampaignId);
          const matchedDoc = docs.find((item) => item.docKey === docKey);
          return Boolean(matchedDoc && matchedDoc.available && matchedDoc.status !== "unlinked");
        } catch {
          return false;
        }
      },
    };
  }, [apiBridge, toastBridge]);

  const pdfBridge = React.useMemo<HostPdfBridge>(() => {
    const bridge: HostPdfBridgeWithCapability = {
      openDocument: (docKey, options) => pdfCapability.openDocument(docKey, options),
      isDocumentAvailable: (docKey) => pdfCapability.isDocumentAvailable(docKey),
      [INTERNAL_PDF_CAPABILITY]: pdfCapability,
    };
    return bridge;
  }, [pdfCapability]);

  const themeBridge = React.useMemo<HostThemeBridge>(
    () => ({
      activeThemeId: themeCtx.theme.name,
      mode: themeCtx.mode,
      tokens: {
        mode: themeCtx.theme.mode,
        colors: themeCtx.theme.colors,
        fonts: themeCtx.theme.fonts,
        ui: themeCtx.theme.ui,
      },
      applyTheme: (themeId: string) => {
        themeCtx.applyCampaignThemeOverride(themeId);
      },
      getAvailableThemes: () => registry.listPlugins().flatMap((plugin) => plugin.themes ?? []),
    }),
    [themeCtx, registry],
  );

  const sharedDeps = React.useMemo(
    () => ({
      react: React,
      reactDom: ReactDOM,
      jsxRuntime: jsxRuntime as unknown as Record<string, unknown>,
      lucideReact: lucideReact as unknown as Record<string, unknown>,
      zod: z,
    }),
    [],
  );

  const hostBridge = React.useMemo<LibmorkHostBridge>(
    () => ({
      sdkVersion: LIBMORK_SDK_VERSION,
      api: apiBridge,
      realtime: realtimeBridge,
      dice3d: dice3dBridge,
      pdf: pdfBridge,
      theme: themeBridge,
      toast: toastBridge,
      ui: hostUiPrimitives,
      deps: sharedDeps,
    }),
    [
      apiBridge,
      realtimeBridge,
      dice3dBridge,
      pdfBridge,
      themeBridge,
      toastBridge,
      sharedDeps,
    ],
  );

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;
    window.__LIBMORK_HOST__ = hostBridge;
    return () => {
      if (window.__LIBMORK_HOST__ === hostBridge) {
        delete window.__LIBMORK_HOST__;
      }
    };
  }, [hostBridge]);

  return (
    <HostBridgeContext.Provider value={hostBridge}>
      {children}
      <PluginPdfModalHost
        activePdf={activePdf}
        unlinkedSlot={unlinkedSlot}
        onClosePdf={() => setActivePdf(null)}
        onCloseUnlinkedSlot={() => setUnlinkedSlot(null)}
      />
      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed top-4 right-4 z-[9999] flex flex-col gap-2"
        >
          {toasts.map((item) => (
            <Toast
              key={item.id}
              message={item.message}
              type={item.type}
              duration={item.duration}
              onClose={() => removeToast(item.id)}
            />
          ))}
        </div>
      ) : null}
    </HostBridgeContext.Provider>
  );
}
