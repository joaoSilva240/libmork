"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export interface PluginErrorBoundaryFallbackProps {
  pluginId: string;
  pluginName?: string;
  slotName?: string;
  error: Error;
  reset: () => void;
}

export interface PluginErrorBoundaryProps {
  pluginId: string;
  pluginName?: string;
  slotName?: string;
  children: React.ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  onReset?: () => void;
  fallback?: React.ReactNode | ((props: PluginErrorBoundaryFallbackProps) => React.ReactNode);
}

interface PluginErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  resetCount: number;
}

function summarizeErrorMessage(error: Error | null): string {
  const raw = error?.message?.trim() || "Erro inesperado ao renderizar o plugin.";
  return raw.length > 240 ? `${raw.slice(0, 237)}...` : raw;
}

/**
 * ErrorBoundary dedicado ao isolamento de falhas de renderização em slots de plugins,
 * impedindo que erros de sistemas externos derrubem o aplicativo principal.
 */
export class PluginErrorBoundary extends React.Component<
  PluginErrorBoundaryProps,
  PluginErrorBoundaryState
> {
  constructor(props: PluginErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      resetCount: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<PluginErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
  }

  override componentDidUpdate(prevProps: PluginErrorBoundaryProps): void {
    if (prevProps.pluginId !== this.props.pluginId && this.state.hasError) {
      this.setState({
        hasError: false,
        error: null,
      });
    }
  }

  private handleReset = () => {
    this.props.onReset?.();
    this.setState((prev) => ({
      hasError: false,
      error: null,
      resetCount: prev.resetCount + 1,
    }));
  };

  override render(): React.ReactNode {
    const { hasError, error, resetCount } = this.state;
    const { pluginId, pluginName, slotName, children, fallback } = this.props;

    if (!hasError) {
      return <React.Fragment key={resetCount}>{children}</React.Fragment>;
    }

    const activeError = error ?? new Error("Erro desconhecido no plugin.");

    if (typeof fallback === "function") {
      return fallback({
        pluginId,
        pluginName,
        slotName,
        error: activeError,
        reset: this.handleReset,
      });
    }

    if (fallback !== undefined) {
      return fallback;
    }

    const displayLabel = pluginName ? `${pluginName} (${pluginId})` : pluginId;

    return (
      <div
        role="alert"
        data-plugin-error-boundary={pluginId}
        className="rounded-xl border border-red-800/60 bg-dominant-container p-4 text-secondary-pure shadow-sm"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 shrink-0 rounded-lg bg-red-900/40 p-2 text-red-300">
            <AlertTriangle size={18} aria-hidden />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-secondary-pure">
                Falha ao renderizar plugin: {displayLabel}
              </h3>
              {slotName ? (
                <span className="rounded bg-dominant-dark px-2 py-0.5 text-xs text-secondary-muted">
                  {slotName}
                </span>
              ) : null}
            </div>
            <p className="break-words text-xs text-secondary-muted">
              {summarizeErrorMessage(activeError)}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-secondary-border bg-secondary-card px-3 py-1.5 text-xs font-medium text-secondary-pure transition-colors hover:border-accent-vibrant hover:bg-dominant-dark"
            >
              <RefreshCw size={14} aria-hidden />
              Tentar novamente
            </button>
          </div>
        </div>
      </div>
    );
  }
}
