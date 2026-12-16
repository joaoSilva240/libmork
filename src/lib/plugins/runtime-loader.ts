import {
  defineLibmorkPlugin,
  isSdkVersionCompatible,
  type LibmorkHostBridge,
  type LibmorkPluginDefinition,
} from "@libmork/sdk";
import { defaultPluginRegistry, type PluginRegistry } from "./registry";

const PLUGIN_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export type PluginModuleImporter = (assetUrl: string) => Promise<unknown>;

export interface LoadPluginRequest {
  id: string;
  version: string;
  clientEntry?: string;
  stylesEntry?: string | null;
  /** Asset URL version, separate from manifest.version to support local build revisions. */
  assetVersion?: string;
  forceReload?: boolean;
  skipSdkVersionCheck?: boolean;
  host?: LibmorkHostBridge;
}

export interface LoadedPluginInfo {
  id: string;
  version: string;
  clientUrl: string;
  stylesUrl?: string;
}

export interface PluginLoaderOptions {
  registry?: PluginRegistry;
  importer?: PluginModuleImporter;
  baseUrl?: string;
  document?: Document;
  getHost?: () => LibmorkHostBridge | undefined;
}

interface InternalLoadedRecord {
  id: string;
  version: string;
  clientUrl: string;
  stylesUrl?: string;
  definition: LibmorkPluginDefinition;
  styleElement: HTMLLinkElement | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidComponentType(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (typeof value === "object" && value !== null) {
    return "$$typeof" in value;
  }
  return false;
}

function normalizeRelativeAssetSegments(relativeAssetPath: string): string[] {
  if (typeof relativeAssetPath !== "string") {
    throw new Error("Caminho de asset do plugin inválido.");
  }

  let normalized = relativeAssetPath.trim();
  while (normalized.startsWith("./")) {
    normalized = normalized.slice(2);
  }

  if (
    !normalized ||
    normalized.includes("\0") ||
    normalized.includes("\\") ||
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.includes("://")
  ) {
    throw new Error(`Caminho de asset do plugin inválido: "${relativeAssetPath}".`);
  }

  const rawSegments = normalized.split("/");
  if (rawSegments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`Caminho de asset do plugin contém segmento inválido: "${relativeAssetPath}".`);
  }

  return rawSegments;
}

/**
 * Constrói a URL versionada segura para carregar um asset ESM/CSS do plugin.
 */
export function buildPluginAssetUrl(
  pluginId: string,
  version: string,
  relativeAssetPath: string,
  baseUrl = "/api/plugins",
): string {
  if (!PLUGIN_ID_REGEX.test(pluginId)) {
    throw new Error(`ID de plugin inválido: "${pluginId}".`);
  }
  if (!SEMVER_REGEX.test(version) || version.includes("/") || version.includes("\\")) {
    throw new Error(`Versão SemVer de plugin inválida: "${version}".`);
  }

  const segments = normalizeRelativeAssetSegments(relativeAssetPath);
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const encodedPath = segments.map((segment) => encodeURIComponent(segment)).join("/");

  return `${cleanBase}/${encodeURIComponent(pluginId)}/v/${encodeURIComponent(version)}/assets/${encodedPath}`;
}

export const defaultImporter: PluginModuleImporter = (assetUrl: string) =>
  import(/* webpackIgnore: true */ assetUrl);

function extractPluginCandidate(rawModule: unknown): unknown {
  if (!isRecord(rawModule)) {
    throw new Error("Módulo ESM do plugin não exportou um objeto válido.");
  }

  if ("manifest" in rawModule) {
    return rawModule;
  }

  if (isRecord(rawModule.default)) {
    return rawModule.default;
  }

  if (isRecord(rawModule.plugin)) {
    return rawModule.plugin;
  }

  throw new Error(
    "Módulo ESM do plugin deve exportar `default` (ou `plugin`) contendo `manifest` e slots.",
  );
}

function validateOptionalSlots(definition: LibmorkPluginDefinition): void {
  const pluginId = definition.manifest.id;
  const optionalComponents: Array<[string, unknown]> = [
    ["character.creator", definition.character.creator],
    ["character.card", definition.character.card],
    ["character.publicSheet", definition.character.publicSheet],
    ["character.actorOverlay", definition.character.actorOverlay],
    ["shield.mainView", definition.shield?.mainView],
    ["shield.sessionLogItem", definition.shield?.sessionLogItem],
    ["components.diceRoller", definition.components?.diceRoller],
    ["components.compendiumEditor", definition.components?.compendiumEditor],
    ["components.skillTree", definition.components?.skillTree],
    ["components.catalogPicker", definition.components?.catalogPicker],
  ];

  for (const [slotName, value] of optionalComponents) {
    if (value !== undefined && !isValidComponentType(value)) {
      throw new Error(
        `Slot "${slotName}" do plugin "${pluginId}" deve ser um componente React válido.`,
      );
    }
  }

  if (definition.shield?.panels !== undefined) {
    if (!Array.isArray(definition.shield.panels)) {
      throw new Error(`Slot "shield.panels" do plugin "${pluginId}" deve ser um array.`);
    }
    for (const panel of definition.shield.panels) {
      if (!panel || typeof panel.id !== "string" || !panel.id.trim()) {
        throw new Error(`Painel em "shield.panels" do plugin "${pluginId}" possui id inválido.`);
      }
      if (typeof panel.label !== "string" || !panel.label.trim()) {
        throw new Error(
          `Painel "${panel.id}" do plugin "${pluginId}" possui label inválido.`,
        );
      }
      if (!isValidComponentType(panel.icon)) {
        throw new Error(
          `Painel "${panel.id}" do plugin "${pluginId}" deve fornecer um ícone React válido.`,
        );
      }
      if (!isValidComponentType(panel.component)) {
        throw new Error(
          `Painel "${panel.id}" do plugin "${pluginId}" deve fornecer um componente React válido.`,
        );
      }
    }
  }
}

function validateLoadedModule(
  rawModule: unknown,
  request: LoadPluginRequest,
): LibmorkPluginDefinition {
  const candidate = extractPluginCandidate(rawModule);
  const validated = defineLibmorkPlugin(candidate as LibmorkPluginDefinition);

  validateOptionalSlots(validated);

  if (validated.manifest.id !== request.id) {
    throw new Error(
      `Plugin carregado possui manifest.id ("${validated.manifest.id}") diferente do solicitado ("${request.id}").`,
    );
  }

  if (validated.manifest.version !== request.version) {
    throw new Error(
      `Plugin "${request.id}" possui manifest.version ("${validated.manifest.version}") diferente da versão solicitada ("${request.version}").`,
    );
  }

  if (!request.skipSdkVersionCheck && !isSdkVersionCompatible(validated.manifest.sdkVersion)) {
    throw new Error(
      `Plugin "${request.id}@${request.version}" exige sdkVersion "${validated.manifest.sdkVersion}", incompatível com o SDK atual do Core.`,
    );
  }

  return validated;
}

/**
 * Carregador dinâmico ESM de plugins no navegador.
 * Deduplica carregamentos concorrentes por `id@version`, injeta/remove `<link>` CSS
 * e registra os slots validados no `PluginRegistry`.
 */
export class PluginLoader {
  private readonly registry: PluginRegistry;
  private readonly importer: PluginModuleImporter;
  private readonly baseUrl: string;
  private readonly customDocument?: Document;
  private readonly getHost?: () => LibmorkHostBridge | undefined;

  private readonly inFlight = new Map<string, Promise<LibmorkPluginDefinition>>();
  private readonly loaded = new Map<string, InternalLoadedRecord>();

  constructor(options?: PluginLoaderOptions) {
    this.registry = options?.registry ?? defaultPluginRegistry;
    this.importer = options?.importer ?? defaultImporter;
    this.baseUrl = options?.baseUrl ?? "/api/plugins";
    this.customDocument = options?.document;
    this.getHost = options?.getHost;
  }

  private resolveDocument(): Document | undefined {
    if (this.customDocument) return this.customDocument;
    if (typeof document !== "undefined") return document;
    return undefined;
  }

  private resolveHost(explicitHost?: LibmorkHostBridge): LibmorkHostBridge | undefined {
    if (explicitHost) return explicitHost;
    const fromGetter = this.getHost?.();
    if (fromGetter) return fromGetter;
    if (typeof window !== "undefined") return window.__LIBMORK_HOST__;
    return undefined;
  }

  private removePluginStyleLinks(pluginId: string, styleElement?: HTMLLinkElement | null): void {
    if (styleElement && styleElement.parentNode) {
      styleElement.parentNode.removeChild(styleElement);
    }

    const doc = this.resolveDocument();
    if (!doc?.head) return;

    const links = Array.from(doc.head.querySelectorAll("link[data-plugin-style]"));
    for (const link of links) {
      if (link.getAttribute("data-plugin-style") === pluginId) {
        link.parentNode?.removeChild(link);
      }
    }
  }

  private injectPluginStyleLink(
    pluginId: string,
    version: string,
    stylesUrl: string,
  ): HTMLLinkElement | null {
    const doc = this.resolveDocument();
    if (!doc?.head) return null;

    this.removePluginStyleLinks(pluginId);

    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = stylesUrl;
    link.setAttribute("data-plugin-style", pluginId);
    link.setAttribute("data-plugin-version", version);
    doc.head.appendChild(link);
    return link;
  }

  async loadPlugin(request: LoadPluginRequest): Promise<LibmorkPluginDefinition> {
    const clientEntry = request.clientEntry ?? "client.mjs";
    const assetVersion = request.assetVersion ?? request.version;
    const clientUrl = buildPluginAssetUrl(request.id, assetVersion, clientEntry, this.baseUrl);
    const cacheKey = `${request.id}@${request.version}`;

    if (!request.forceReload) {
      const existing = this.loaded.get(request.id);
      if (existing && existing.version === request.version) {
        return existing.definition;
      }

      const pending = this.inFlight.get(cacheKey);
      if (pending) {
        return pending;
      }
    }

    const loadPromise = (async (): Promise<LibmorkPluginDefinition> => {
      const rawModule = await this.importer(clientUrl);
      const validated = validateLoadedModule(rawModule, request);

      const effectiveStylesEntry =
        request.stylesEntry === null
        ? undefined
          : (request.stylesEntry ?? validated.manifest.entries.styles);

      const stylesUrl = effectiveStylesEntry
        ? buildPluginAssetUrl(request.id, assetVersion, effectiveStylesEntry, this.baseUrl)
        : undefined;

      if (this.loaded.has(request.id)) {
        await this.unloadPlugin(request.id);
      }

      let styleElement: HTMLLinkElement | null = null;
      if (stylesUrl) {
        styleElement = this.injectPluginStyleLink(request.id, request.version, stylesUrl);
      }

      if (validated.onMount) {
        const host = this.resolveHost(request.host);
        if (host) {
          try {
            await validated.onMount(host);
          } catch (error) {
            this.removePluginStyleLinks(request.id, styleElement);
            throw error;
          }
        }
      }

      this.registry.registerPlugin(validated, { source: "runtime", overwrite: true });
      this.loaded.set(request.id, {
        id: request.id,
        version: request.version,
        clientUrl,
        stylesUrl,
        definition: validated,
        styleElement,
      });

      return validated;
    })();

    this.inFlight.set(cacheKey, loadPromise);

    try {
      return await loadPromise;
    } finally {
      if (this.inFlight.get(cacheKey) === loadPromise) {
        this.inFlight.delete(cacheKey);
      }
    }
  }

  async unloadPlugin(pluginId: string): Promise<boolean> {
    const record = this.loaded.get(pluginId);

    this.removePluginStyleLinks(pluginId, record?.styleElement);

    if (record?.definition.onUnmount) {
      try {
        await record.definition.onUnmount();
      } catch {
        // Garante limpeza de estilo e registro mesmo se onUnmount falhar
      }
    }

    this.loaded.delete(pluginId);
    // A loader owns only registrations it created. In particular, unloading a
    // local or installed plugin must never remove a built-in with the same ID.
    const removedFromRegistry = record
      ? this.registry.unregisterPlugin(pluginId)
      : false;

    return Boolean(record) || removedFromRegistry;
  }

  isLoaded(pluginId: string, version?: string): boolean {
    const record = this.loaded.get(pluginId);
    if (!record) return false;
    return version === undefined ? true : record.version === version;
  }

  getLoadedVersion(pluginId: string): string | undefined {
    return this.loaded.get(pluginId)?.version;
  }

  listLoaded(): LoadedPluginInfo[] {
    return Array.from(this.loaded.values()).map(({ id, version, clientUrl, stylesUrl }) => ({
      id,
      version,
      clientUrl,
      ...(stylesUrl ? { stylesUrl } : {}),
    }));
  }

  async unloadAll(): Promise<void> {
    const ids = Array.from(this.loaded.keys());
    for (const id of ids) {
      await this.unloadPlugin(id);
    }
  }
}

export const defaultPluginLoader = new PluginLoader();
