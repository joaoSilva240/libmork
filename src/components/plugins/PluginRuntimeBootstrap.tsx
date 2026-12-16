"use client";

import { useEffect } from "react";
import { defaultPluginLoader } from "@/lib/plugins/runtime-loader";
import { defaultPluginRegistry } from "@/lib/plugins/registry";

interface ActivePlugin {
  id: string;
  version: string;
  manifest: { entries?: { client?: string; styles?: string } };
}

/** Loads enabled installed plugins for the normal client session. */
export default function PluginRuntimeBootstrap() {
  useEffect(() => {
    let disposed = false;
    let syncing = false;
    const sync = async () => {
      if (syncing || disposed) return;
      syncing = true;
      try {
        const response = await fetch("/api/plugins/active", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { data?: ActivePlugin[] };
        if (disposed) return;
        const active = Array.isArray(body.data) ? body.data : [];
        const activeIds = new Set(active.map(({ id }) => id));

        for (const loaded of defaultPluginLoader.listLoaded()) {
          if (!activeIds.has(loaded.id)) await defaultPluginLoader.unloadPlugin(loaded.id);
        }
        for (const plugin of active) {
          // Protect built-ins and avoid replacing any host-owned registration.
          const entry = defaultPluginRegistry.getPluginEntry(plugin.id);
          if (entry?.source === "builtin") continue;
          if (!defaultPluginLoader.isLoaded(plugin.id, plugin.version)) {
            await defaultPluginLoader.loadPlugin({
              id: plugin.id,
              version: plugin.version,
              clientEntry: plugin.manifest.entries?.client,
              stylesEntry: plugin.manifest.entries?.styles ?? null,
            });
          }
        }
      } catch {
        // Keep the client usable when the plugin service is unavailable.
      } finally {
        syncing = false;
      }
    };

    void sync();
    const timer = window.setInterval(() => void sync(), 5000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
