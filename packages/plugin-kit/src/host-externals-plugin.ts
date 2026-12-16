import type * as esbuild from "esbuild";

/**
 * Mapeamento de um especificador de módulo para as chaves possíveis dentro de
 * `window.__LIBMORK_HOST__.deps` (alinhado com `HostSharedDeps` em `@libmork/sdk`).
 */
export interface HostExternalMapping {
  specifier: string;
  depsKeys: readonly string[];
}

/**
 * Dependências externas compartilhadas pelo Core Host do Libmork para evitar
 * múltiplas instâncias de React 19, Zod e SDK nos bundles ESM dos plugins.
 */
export const HOST_SHARED_EXTERNALS: readonly HostExternalMapping[] = [
  { specifier: "react", depsKeys: ["react"] },
  { specifier: "react-dom", depsKeys: ["reactDom", "react-dom"] },
  {
    specifier: "react-dom/client",
    depsKeys: ["reactDomClient", "react-dom/client", "reactDom", "react-dom"],
  },
  {
    specifier: "react/jsx-runtime",
    depsKeys: ["jsxRuntime", "react/jsx-runtime"],
  },
  {
    specifier: "react/jsx-dev-runtime",
    depsKeys: ["jsxDevRuntime", "react/jsx-dev-runtime", "jsxRuntime", "react/jsx-runtime"],
  },
  { specifier: "lucide-react", depsKeys: ["lucideReact", "lucide-react"] },
  { specifier: "zod", depsKeys: ["zod"] },
  { specifier: "@libmork/sdk", depsKeys: ["sdk", "@libmork/sdk"] },
];

export interface HostExternalsPluginOptions {
  /** Nome da propriedade global onde o Host Bridge é exposto. Padrão: `"__LIBMORK_HOST__"`. */
  hostGlobalKey?: string;
  /** Mapeamentos extras (`specifier -> chave ou lista de chaves em deps`). */
  extraExternals?: Record<string, string | readonly string[]>;
}

const HOST_EXTERNAL_NAMESPACE = "libmork-host-external";
const SDK_SUBPATH_PREFIX = "@libmork/sdk/";

function buildLookupMap(
  extraExternals?: Record<string, string | readonly string[]>,
): Map<string, readonly string[]> {
  const map = new Map<string, readonly string[]>();
  for (const entry of HOST_SHARED_EXTERNALS) {
    map.set(entry.specifier, entry.depsKeys);
  }
  if (extraExternals) {
    for (const [specifier, keys] of Object.entries(extraExternals)) {
      map.set(specifier, typeof keys === "string" ? [keys] : keys);
    }
  }
  return map;
}

function generateHostExternalModuleSource(
  specifier: string,
  depsKeys: readonly string[],
  hostGlobalKey: string,
): string {
  const isJsxRuntime = specifier === "react/jsx-runtime" || specifier === "react/jsx-dev-runtime";
  const isZod = specifier === "zod";

  const serializedKey = JSON.stringify(hostGlobalKey);
  const serializedSpecifier = JSON.stringify(specifier);
  const serializedCandidateKeys = JSON.stringify(depsKeys);

  return `
function resolveHostGlobal() {
  if (typeof window !== "undefined" && window[${serializedKey}]) {
    return window[${serializedKey}];
  }
  if (typeof globalThis !== "undefined" && globalThis[${serializedKey}]) {
    return globalThis[${serializedKey}];
  }
  return undefined;
}

function normalizeExports(raw) {
  if (raw && (typeof raw === "object" || typeof raw === "function")) {
    ${
      isZod
        ? `if (!("z" in raw)) {
      return Object.assign({ __esModule: true, default: raw, z: raw }, raw);
    }`
        : ""
    }
    if ("default" in raw && !("__esModule" in raw)) {
      return Object.assign({ __esModule: true }, raw);
    }
  }
  return raw;
}

function createJsxFallbackFromReact(deps) {
  var reactRaw = deps && deps.react;
  if (!reactRaw || (typeof reactRaw !== "object" && typeof reactRaw !== "function")) {
    return undefined;
  }
  var reactObj =
    "default" in reactRaw && reactRaw.default && typeof reactRaw.default.createElement === "function"
      ? reactRaw.default
      : reactRaw;
  if (typeof reactObj.createElement !== "function") {
    return undefined;
  }
  var jsxFactory = function jsxFactory(type, props, key) {
    var nextProps = props;
    if (key !== undefined) {
      nextProps = Object.assign({}, props, { key: key });
    }
    return reactObj.createElement(type, nextProps);
  };
  return {
    __esModule: true,
    Fragment: reactObj.Fragment,
    jsx: jsxFactory,
    jsxs: jsxFactory,
    jsxDEV: jsxFactory
  };
}

function resolveDependency() {
  var host = resolveHostGlobal();
  if (!host || !host.deps) {
    throw new Error(
      "[libmork-plugin] Host Bridge " + ${serializedKey} + ".deps indisponível ao carregar " + ${serializedSpecifier} + "."
    );
  }
  var deps = host.deps;
  var candidateKeys = ${serializedCandidateKeys};
  for (var i = 0; i < candidateKeys.length; i++) {
    var value = deps[candidateKeys[i]];
    if (value !== undefined) {
      return normalizeExports(value);
    }
  }
  ${
    isJsxRuntime
      ? `var jsxFallback = createJsxFallbackFromReact(deps);
  if (jsxFallback !== undefined) {
    return jsxFallback;
  }`
      : ""
  }
  throw new Error(
    "[libmork-plugin] Dependência compartilhada " + ${serializedSpecifier} + " ausente em " + ${serializedKey} + ".deps."
  );
}

module.exports = resolveDependency();
`.trimStart();
}

/**
 * Plugin do `esbuild` que externaliza React, ReactDOM, JSX runtime, `lucide-react`,
 * `zod` e `@libmork/sdk` para consumir os singletons expostos em `window.__LIBMORK_HOST__.deps`.
 */
export function hostExternalsPlugin(options: HostExternalsPluginOptions = {}): esbuild.Plugin {
  const hostGlobalKey = options.hostGlobalKey ?? "__LIBMORK_HOST__";
  const lookupMap = buildLookupMap(options.extraExternals);

  return {
    name: "libmork-host-externals",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (lookupMap.has(args.path)) {
          return {
            path: args.path,
            namespace: HOST_EXTERNAL_NAMESPACE,
            pluginData: { depsKeys: lookupMap.get(args.path) },
          };
        }

        if (args.path.startsWith(SDK_SUBPATH_PREFIX)) {
          return {
            path: args.path,
            namespace: HOST_EXTERNAL_NAMESPACE,
            pluginData: { depsKeys: [args.path, "sdk", "@libmork/sdk"] },
          };
        }

        return null;
      });

      build.onLoad({ filter: /.*/, namespace: HOST_EXTERNAL_NAMESPACE }, (args) => {
        const pluginData = args.pluginData as { depsKeys?: readonly string[] } | undefined;
        const depsKeys = pluginData?.depsKeys ?? lookupMap.get(args.path) ?? [args.path];
        return {
          contents: generateHostExternalModuleSource(args.path, depsKeys, hostGlobalKey),
          loader: "js",
        };
      });
    },
  };
}
