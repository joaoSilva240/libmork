"use client";

import * as React from "react";
import { HostBridgeContext, type LibmorkHostBridge } from "@libmork/sdk";
import {
  defaultPluginRegistry,
  type PluginRegistry,
  type PluginSlotKey,
} from "@/lib/plugins/registry";
import { createScopedHostBridge } from "./HostBridgeProvider";
import { PluginErrorBoundary, type PluginErrorBoundaryProps } from "./PluginErrorBoundary";

export type ComponentPluginSlotKey = Exclude<PluginSlotKey, "shield.panels">;

export interface PluginSlotRendererProps<TProps extends object = Record<string, unknown>> {
  systemId: string;
  pluginName?: string;
  campaignId?: string;
  slot?: ComponentPluginSlotKey;
  slotName?: string;
  component?: React.ComponentType<TProps>;
  componentProps?: TProps;
  children?: React.ReactNode;
  registry?: PluginRegistry;
  className?: string;
  fallback?: React.ReactNode;
  errorFallback?: PluginErrorBoundaryProps["fallback"];
  onError?: PluginErrorBoundaryProps["onError"];
  onReset?: PluginErrorBoundaryProps["onReset"];
}

/**
 * Monta qualquer slot de plugin dentro de `<PluginErrorBoundary>` e `<div data-plugin-id={systemId}>`,
 * resolvendo automaticamente o componente no `PluginRegistry` quando informado via `slot`.
 */
export function PluginSlotRenderer<TProps extends object = Record<string, unknown>>({
  systemId,
  pluginName,
  campaignId,
  slot,
  slotName,
  component,
  componentProps,
  children,
  registry = defaultPluginRegistry,
  className,
  fallback = null,
  errorFallback,
  onError,
  onReset,
}: PluginSlotRendererProps<TProps>) {
  const contextHost = React.useContext(HostBridgeContext);

  const pluginEntry = React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange) =>
        registry.subscribeRegistry((event) => {
          if (event.pluginId === systemId) {
            onStoreChange();
          }
        }),
      [registry, systemId],
    ),
    () => registry.getPluginEntry(systemId),
    () => registry.getPluginEntry(systemId),
  );

  const resolvedPluginName = pluginName ?? pluginEntry?.definition.manifest.name;
  const resolvedSlotName = slotName ?? slot;

  const ResolvedComponent = React.useMemo(() => {
    if (component) return component;
    if (!slot || !pluginEntry) return undefined;
    return registry.getPluginSlot(pluginEntry.definition.manifest.id, slot) as unknown as
      | React.ComponentType<TProps>
      | undefined;
  }, [component, slot, registry, pluginEntry]);

  const baseHost: LibmorkHostBridge | null =
    contextHost ?? (typeof window !== "undefined" ? (window.__LIBMORK_HOST__ ?? null) : null);

  const scopedHost = React.useMemo(() => {
    if (!baseHost) return null;
    return createScopedHostBridge(baseHost, { systemId, campaignId });
  }, [baseHost, systemId, campaignId]);

  let slotContent: React.ReactNode = null;
  if (children !== undefined) {
    slotContent = children;
  } else if (ResolvedComponent) {
    const propsToPass = (componentProps ?? {}) as TProps;
    slotContent = <ResolvedComponent {...propsToPass} />;
  } else {
    return <>{fallback}</>;
  }

  const wrappedNode = (
    <div
      data-plugin-id={systemId}
      data-plugin-slot={resolvedSlotName}
      className={className}
    >
      {slotContent}
    </div>
  );

  return (
    <PluginErrorBoundary
      pluginId={systemId}
      pluginName={resolvedPluginName}
      slotName={resolvedSlotName}
      fallback={errorFallback}
      onError={onError}
      onReset={onReset}
    >
      {scopedHost ? (
        <HostBridgeContext.Provider value={scopedHost}>{wrappedNode}</HostBridgeContext.Provider>
      ) : (
        wrappedNode
      )}
    </PluginErrorBoundary>
  );
}
