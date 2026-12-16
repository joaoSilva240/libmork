import fs from "node:fs/promises";
import path from "node:path";

export const PLUGIN_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;
export const PLUGIN_VERSION_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export const PLUGIN_ASSET_CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".mjs": "application/javascript; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
};

export const PLUGIN_PDF_CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf",
};

export type PluginStorageErrorCode =
  | "INVALID_PLUGIN_ID"
  | "INVALID_VERSION"
  | "INVALID_ASSET_PATH"
  | "PATH_TRAVERSAL"
  | "UNSUPPORTED_EXTENSION"
  | "NOT_FOUND";

export class PluginStorageError extends Error {
  constructor(
    public readonly code: PluginStorageErrorCode,
    public readonly statusCode: 400 | 403 | 404,
    message: string,
  ) {
    super(message);
    this.name = "PluginStorageError";
  }
}

export interface ResolvedPluginAssetPath {
  rootDir: string;
  pluginDir: string;
  filePath: string;
  relativePath: string;
  extension: string;
  contentType: string;
}

export interface VerifiedRealPluginAsset {
  realFilePath: string;
  size: number;
}

export function getPluginsRootDir(): string {
  const configured = process.env.PLUGINS_DIR?.trim() || "./plugins";
  return path.resolve(configured);
}

function getAllowedContentType(
  filePath: string,
  allowedMap: Readonly<Record<string, string>>,
): string | null {
  const ext = path.extname(filePath).toLowerCase();
  if (!ext || !Object.prototype.hasOwnProperty.call(allowedMap, ext)) {
    return null;
  }
  return allowedMap[ext];
}

export function getPluginAssetContentType(filePath: string): string | null {
  return getAllowedContentType(filePath, PLUGIN_ASSET_CONTENT_TYPES);
}

export function isAllowedPluginAssetExtension(filePath: string): boolean {
  return getPluginAssetContentType(filePath) !== null;
}

function assertCleanUriDecodedSegment(segment: string): void {
  let current = segment;
  for (let pass = 0; pass < 3; pass++) {
    if (
      current.includes("\0") ||
      current.includes("/") ||
      current.includes("\\") ||
      current.includes(":") ||
      current === "." ||
      current === ".." ||
      current.startsWith(".")
    ) {
      throw new PluginStorageError(
        "PATH_TRAVERSAL",
        403,
        `Segmento de caminho bloqueado por segurança: "${segment}".`,
      );
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      throw new PluginStorageError(
        "INVALID_ASSET_PATH",
        400,
        `Segmento de caminho com codificação URI inválida: "${segment}".`,
      );
    }

    if (decoded === current) {
      break;
    }
    current = decoded;
  }
}

function normalizeAssetSegments(assetSegments: string | readonly string[]): string[] {
  let rawList: string[];

  if (typeof assetSegments === "string") {
    if (
      !assetSegments ||
      assetSegments.includes("\0") ||
      assetSegments.includes("\\") ||
      assetSegments.startsWith("/") ||
      /^[a-zA-Z]:/.test(assetSegments)
    ) {
      if (
        assetSegments.includes("\0") ||
        assetSegments.includes("\\") ||
        assetSegments.startsWith("/") ||
        /^[a-zA-Z]:/.test(assetSegments)
      ) {
        throw new PluginStorageError(
          "PATH_TRAVERSAL",
          403,
          "Caminho de asset inválido ou fora do escopo do plugin.",
        );
      }
      throw new PluginStorageError("INVALID_ASSET_PATH", 400, "Caminho de asset vazio.");
    }
    rawList = assetSegments.split("/");
  } else if (Array.isArray(assetSegments)) {
    rawList = [...assetSegments];
  } else {
    throw new PluginStorageError("INVALID_ASSET_PATH", 400, "Caminho de asset inválido.");
  }

  if (rawList.length === 0) {
    throw new PluginStorageError("INVALID_ASSET_PATH", 400, "Caminho de asset vazio.");
  }

  const sanitized: string[] = [];
  for (const segment of rawList) {
    if (typeof segment !== "string" || segment.length === 0) {
      throw new PluginStorageError(
        "INVALID_ASSET_PATH",
        400,
        "Segmento vazio no caminho do asset.",
      );
    }

    assertCleanUriDecodedSegment(segment);
    sanitized.push(segment);
  }

  return sanitized;
}

function assertContainedWithin(baseDir: string, targetPath: string): string {
  const rel = path.relative(baseDir, targetPath);
  if (!rel || rel === "." || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new PluginStorageError(
      "PATH_TRAVERSAL",
      403,
      "Acesso bloqueado: caminho tenta escapar do diretório do plugin.",
    );
  }
  return rel;
}

function resolveSafePluginFilePath(
  pluginId: string,
  version: string,
  assetSegments: string | readonly string[],
  allowedContentTypes: Readonly<Record<string, string>>,
  rootDir?: string,
  localBuild = false,
): ResolvedPluginAssetPath {
  if (
    typeof pluginId !== "string" ||
    pluginId.includes("\0") ||
    !PLUGIN_ID_REGEX.test(pluginId)
  ) {
    throw new PluginStorageError(
      "INVALID_PLUGIN_ID",
      400,
      `ID de plugin inválido: "${String(pluginId)}".`,
    );
  }

  if (
    typeof version !== "string" ||
    version.includes("\0") ||
    version.length > 64 ||
    !PLUGIN_VERSION_REGEX.test(version)
  ) {
    throw new PluginStorageError(
      "INVALID_VERSION",
      400,
      `Versão SemVer de plugin inválida: "${String(version)}".`,
    );
  }

  const segments = normalizeAssetSegments(assetSegments);
  const resolvedRoot = path.resolve(rootDir ?? getPluginsRootDir());
  const pluginDir = path.resolve(resolvedRoot, pluginId, ...(localBuild ? [] : [version]));
  const filePath = path.resolve(pluginDir, ...segments);

  assertContainedWithin(resolvedRoot, pluginDir);
  const relToPlugin = assertContainedWithin(pluginDir, filePath);

  const ext = path.extname(filePath).toLowerCase();
  const contentType = getAllowedContentType(filePath, allowedContentTypes);
  if (!contentType) {
    throw new PluginStorageError(
      "UNSUPPORTED_EXTENSION",
      403,
      `Extensão de asset não permitida: "${ext || "<sem extensão>"}".`,
    );
  }

  return {
    rootDir: resolvedRoot,
    pluginDir,
    filePath,
    relativePath: relToPlugin.split(path.sep).join("/"),
    extension: ext,
    contentType,
  };
}

/** Resolve a safe asset in the development layout `${LIBMORK_LOCAL_PLUGINS_DIR}/${pluginId}/`. */
export function resolveSafeLocalPluginAssetPath(
  pluginId: string,
  assetVersion: string,
  assetSegments: string | readonly string[],
  rootDir: string,
): ResolvedPluginAssetPath {
  return resolveSafePluginFilePath(
    pluginId,
    assetVersion,
    assetSegments,
    PLUGIN_ASSET_CONTENT_TYPES,
    rootDir,
    true,
  );
}

/**
 * Resolve e valida o caminho seguro de um asset dentro de `${PLUGINS_DIR}/${pluginId}/${version}/`.
 * Bloqueia path traversal, null bytes, separadores inválidos e extensões não permitidas.
 */
export function resolveSafePluginAssetPath(
  pluginId: string,
  version: string,
  assetSegments: string | readonly string[],
  rootDir?: string,
): ResolvedPluginAssetPath {
  return resolveSafePluginFilePath(
    pluginId,
    version,
    assetSegments,
    PLUGIN_ASSET_CONTENT_TYPES,
    rootDir,
  );
}

/**
 * Resolve e valida o caminho seguro de um PDF empacotado dentro de `${PLUGINS_DIR}/${pluginId}/${version}/`.
 * Reutiliza a proteção estrita anti-path-traversal aceitando exclusivamente extensão `.pdf`.
 */
export function resolveSafePluginPdfPath(
  pluginId: string,
  version: string,
  relativePdfPath: string | readonly string[],
  rootDir?: string,
): ResolvedPluginAssetPath {
  return resolveSafePluginFilePath(
    pluginId,
    version,
    relativePdfPath,
    PLUGIN_PDF_CONTENT_TYPES,
    rootDir,
  );
}

/**
 * Verifica no sistema de arquivos que o caminho real do arquivo existe,
 * é um arquivo regular e não escapa de `pluginDir` através de symlinks.
 */
export async function verifyRealPluginAssetPath(
  resolved: ResolvedPluginAssetPath,
): Promise<VerifiedRealPluginAsset> {
  let realRootDir: string;
  let realPluginDir: string;
  let realFilePath: string;
  let stats: Awaited<ReturnType<typeof fs.stat>>;

  try {
    realRootDir = await fs.realpath(resolved.rootDir);
    realPluginDir = await fs.realpath(resolved.pluginDir);
    realFilePath = await fs.realpath(resolved.filePath);
    stats = await fs.stat(realFilePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      throw new PluginStorageError(
        "NOT_FOUND",
        404,
        `Asset "${resolved.relativePath}" não encontrado.`,
      );
    }
    throw error;
  }

  assertContainedWithin(realRootDir, realPluginDir);
  assertContainedWithin(realPluginDir, realFilePath);

  if (!stats.isFile()) {
    throw new PluginStorageError(
      "NOT_FOUND",
      404,
      `Asset "${resolved.relativePath}" não é um arquivo regular.`,
    );
  }

  return {
    realFilePath,
    size: stats.size,
  };
}
