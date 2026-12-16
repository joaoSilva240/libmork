import * as React from "react";
import type * as ReactDomNamespace from "react-dom";
import type { z } from "zod";
import type { PluginThemeDefinition, PluginThemeMode, PluginThemeTokens } from "./theme.js";

/** Opções de requisição aceitas pelo cliente HTTP autenticado do Host. */
export interface HostApiRequestOptions {
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
}

/** Cliente HTTP exposto pelo Core para chamadas às APIs de fichas, compêndios e estados. */
export interface HostApiClient {
  get<TResponse = unknown>(url: string, options?: HostApiRequestOptions): Promise<TResponse>;
  post<TResponse = unknown, TBody = unknown>(
    url: string,
    body?: TBody,
    options?: HostApiRequestOptions,
  ): Promise<TResponse>;
  patch<TResponse = unknown, TBody = unknown>(
    url: string,
    body?: TBody,
    options?: HostApiRequestOptions,
  ): Promise<TResponse>;
  put<TResponse = unknown, TBody = unknown>(
    url: string,
    body?: TBody,
    options?: HostApiRequestOptions,
  ): Promise<TResponse>;
  delete<TResponse = unknown>(url: string, options?: HostApiRequestOptions): Promise<TResponse>;
}

/** Callback para eventos recebidos no canal em tempo real namespaced do plugin. */
export type HostRealtimeHandler<TPayload = unknown> = (payload: TPayload) => void;

/** Canal Socket.IO isolado e autenticado fornecido pelo Host ao plugin. */
export interface HostRealtimeBridge {
  emit<TPayload = unknown>(event: string, payload: TPayload): void;
  subscribe<TPayload = unknown>(event: string, handler: HostRealtimeHandler<TPayload>): () => void;
  isConnected(): boolean;
}

/** Representação de um dado rolado na camada 3D global do Core. */
export interface HostDice3DDie {
  sides: number;
  value: number;
}

/** Controle do overlay global de dados 3D (`Dice3DLayer`). */
export interface HostDice3DBridge {
  roll(dice: readonly HostDice3DDie[]): void;
  isEnabled(): boolean;
}

/** Opções de abertura contextual de um PDF do sistema no `PdfViewerModal`. */
export interface HostPdfOpenOptions {
  page?: number;
  bookmark?: string;
  title?: string;
  systemId?: string;
}

/** Acesso contextual aos PDFs `bundled`, `external` ou `user-slot` vinculados ao plugin. */
export interface HostPdfBridge {
  openDocument(docKey: string, options?: HostPdfOpenOptions): Promise<void> | void;
  isDocumentAvailable?(docKey: string): Promise<boolean> | boolean;
}

/** Acesso ao estado do tema ativo e temas registrados pelo plugin. */
export interface HostThemeBridge {
  activeThemeId: string;
  mode: PluginThemeMode;
  tokens?: PluginThemeTokens;
  applyTheme?(themeId: string): void;
  getAvailableThemes?(): PluginThemeDefinition[];
}

/** Categorias visuais suportadas pelo sistema de notificações Toast do Core. */
export type HostToastType = "error" | "success" | "info" | "warning";

/** Opções para exibição de um toast. */
export interface HostToastOptions {
  type?: HostToastType;
  duration?: number;
}

/** API de notificações Toast fornecida pelo Host. */
export interface HostToastBridge {
  show(message: string, options?: HostToastOptions): void;
  success(message: string, duration?: number): void;
  error(message: string, duration?: number): void;
  info(message: string, duration?: number): void;
  warning(message: string, duration?: number): void;
}

/** Props básicas do botão reutilizável do Core UI. */
export interface HostUiButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

/** Props básicas do input reutilizável do Core UI. */
export interface HostUiInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

/** Props básicas do modal reutilizável do Core UI. */
export interface HostUiModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

/** Props básicas do indicador de carregamento do Core UI. */
export interface HostUiSpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

/** Primitivas visuais compartilhadas do Core para manter consistência com o tema ativo. */
export interface HostUiPrimitives {
  Button?: React.ComponentType<HostUiButtonProps>;
  Input?: React.ComponentType<HostUiInputProps>;
  Modal?: React.ComponentType<HostUiModalProps>;
  Spinner?: React.ComponentType<HostUiSpinnerProps>;
  extras?: Record<string, React.ComponentType<Record<string, unknown>>>;
}

/**
 * Dependências singletons expostas pelo Core via `window.__LIBMORK_HOST__.deps`
 * para evitar múltiplas instâncias de React em bundles ESM externos.
 */
export interface HostSharedDeps {
  react: typeof React;
  reactDom?: typeof ReactDomNamespace;
  jsxRuntime?: Record<string, unknown>;
  lucideReact?: Record<string, unknown>;
  zod?: typeof z;
}

/** Contrato completo da ponte de runtime entre o Core Host e os plugins carregados. */
export interface LibmorkHostBridge {
  sdkVersion: string;
  api: HostApiClient;
  realtime: HostRealtimeBridge;
  dice3d: HostDice3DBridge;
  pdf: HostPdfBridge;
  theme: HostThemeBridge;
  toast: HostToastBridge;
  ui: HostUiPrimitives;
  deps: HostSharedDeps;
}

declare global {
  interface Window {
    __LIBMORK_HOST__?: LibmorkHostBridge;
  }
}

/**
 * Contexto React opcional para injeção da ponte do Host em árvores montadas pelo Core
 * ou em testes unitários isolados.
 */
export const HostBridgeContext: React.Context<LibmorkHostBridge | null> =
  typeof React.createContext === "function"
    ? React.createContext<LibmorkHostBridge | null>(null)
    : ({
        Provider: (() => null) as unknown as React.Provider<LibmorkHostBridge | null>,
        Consumer: (() => null) as unknown as React.Consumer<LibmorkHostBridge | null>,
      } as React.Context<LibmorkHostBridge | null>);

HostBridgeContext.displayName = "LibmorkHostBridgeContext";

/**
 * Obtém a instância global `window.__LIBMORK_HOST__`.
 * Lança erro descritivo quando executado fora do runtime do Host sem inicialização.
 */
export function getLibmorkHost(): LibmorkHostBridge {
  if (typeof window !== "undefined" && window.__LIBMORK_HOST__) {
    return window.__LIBMORK_HOST__;
  }

  throw new Error(
    "Libmork Host Bridge não inicializado (window.__LIBMORK_HOST__ ausente). Certifique-se de rodar dentro do runtime do Libmork ou fornecer HostBridgeContext.Provider.",
  );
}

/**
 * Hook React para consumir o `LibmorkHostBridge` a partir do `HostBridgeContext`
 * com fallback automático para `window.__LIBMORK_HOST__`.
 */
export function useLibmorkHost(): LibmorkHostBridge {
  const ctxHost = React.useContext(HostBridgeContext);
  if (ctxHost) {
    return ctxHost;
  }
  return getLibmorkHost();
}
