import fs from "node:fs/promises";
import { and, eq, isNull, or } from "drizzle-orm";
import type { PluginDocumentBookmark, PluginDocumentSource } from "@libmork/sdk";
import { db } from "@/lib/db";
import { isMongoConfigured } from "@/lib/db/mongo";
import { installedPlugins, libraryDocuments, pluginDocumentBindings } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import {
  PluginManifestRepo,
  type IPluginManifestRepo,
  type PluginDocumentSpec,
  type PluginManifestDocument,
} from "@/lib/persistence";
import {
  PLUGIN_ID_REGEX,
  PluginStorageError,
  resolveSafePluginAssetPath,
  resolveSafePluginPdfPath,
  verifyRealPluginAssetPath,
  type ResolvedPluginAssetPath,
} from "@/lib/plugins/storage";
import {
  LIBRARY_CATEGORIES,
  PLUGIN_DOC_KEY_REGEX,
  type LibraryCategory,
} from "@/lib/validators/library-document";
import type { LibraryDocument } from "@/types";
import {
  resolveBookmarkPage,
  type LinkedLibraryDocumentSummary,
  type PluginDocumentSlotMetadata,
  type ResolvedPluginDocument,
  type ResolvedPluginDocumentWithPage,
} from "./plugin-document-types";

export * from "./plugin-document-types";
export {
  PluginStorageError,
  resolveSafePluginPdfPath,
  verifyRealPluginAssetPath,
} from "@/lib/plugins/storage";

export type PluginDocumentErrorCode =
  | "INVALID_EXTERNAL_URL"
  | "INVALID_PLUGIN_ID"
  | "INVALID_DOC_KEY";

export class PluginDocumentError extends Error {
  constructor(
    public readonly code: PluginDocumentErrorCode,
    public readonly statusCode: 400 | 403 | 404,
    message: string,
  ) {
    super(message);
    this.name = "PluginDocumentError";
  }
}

export interface NormalizedPluginDocument {
  docKey: string;
  title: string;
  description: string | null;
  language: string | null;
  category: LibraryCategory;
  source: PluginDocumentSource;
  bookmarks: PluginDocumentBookmark[];
  suggestedTags: string[];
  slotMetadata: PluginDocumentSlotMetadata | null;
}

export interface LoadedPluginManifestDocuments {
  found: boolean;
  documents: NormalizedPluginDocument[];
  manifestTags: string[];
}

export interface ListPluginDocumentsResult {
  plugin: typeof installedPlugins.$inferSelect;
  manifestFound: boolean;
  documents: ResolvedPluginDocument[];
}

export interface ResolvedBundledPluginPdfFile {
  plugin: typeof installedPlugins.$inferSelect;
  document: NormalizedPluginDocument;
  resolvedPath: ResolvedPluginAssetPath;
  realFilePath: string;
  size: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deduplicateNonEmptyStrings(values: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const val of values) {
    if (typeof val !== "string") continue;
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function normalizeCategory(raw: unknown): LibraryCategory {
  if (typeof raw === "string") {
    const trimmed = raw.trim() as LibraryCategory;
    if ((LIBRARY_CATEGORIES as readonly string[]).includes(trimmed)) {
      return trimmed;
    }
  }
  return "livro-base";
}

function normalizeBookmarks(raw: unknown): PluginDocumentBookmark[] {
  if (!Array.isArray(raw)) return [];
  const list: PluginDocumentBookmark[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const key = typeof item.key === "string" ? item.key.trim() : "";
    const label = typeof item.label === "string" ? item.label.trim() : "";
    const page = typeof item.page === "number" ? Math.floor(item.page) : NaN;
    if (!key || !label || !Number.isFinite(page) || page < 1) continue;

    const bookmark: PluginDocumentBookmark = { key, label, page };
    if (typeof item.section === "string" && item.section.trim()) {
      bookmark.section = item.section.trim();
    }
    if (typeof item.description === "string" && item.description.trim()) {
      bookmark.description = item.description.trim();
    }
    list.push(bookmark);
  }
  return list;
}

function extractSlotMetadata(source: PluginDocumentSource): PluginDocumentSlotMetadata | null {
  if (source.type === "user-slot") {
    const meta: PluginDocumentSlotMetadata = {};
    if (source.expectedEdition) meta.expectedEdition = source.expectedEdition;
    if (source.isbn) meta.isbn = source.isbn;
    if (source.publisher) meta.publisher = source.publisher;
    if (source.purchaseUrl) meta.purchaseUrl = source.purchaseUrl;
    if (source.required !== undefined) meta.required = source.required;
    return Object.keys(meta).length > 0 ? meta : null;
  }

  if (source.license) {
    return { license: source.license };
  }

  return null;
}

function normalizeRawDocumentEntry(
  pluginId: string,
  rawDoc: unknown,
  manifestTags: readonly string[],
): NormalizedPluginDocument | null {
  if (!isRecord(rawDoc)) return null;

  const docKey = typeof rawDoc.docKey === "string" ? rawDoc.docKey.trim() : "";
  const title = typeof rawDoc.title === "string" ? rawDoc.title.trim() : "";
  if (!docKey || !title || !isRecord(rawDoc.source)) return null;

  const rawSource = rawDoc.source;
  const sourceType = rawSource.type;
  let source: PluginDocumentSource;

  if (sourceType === "bundled") {
    source = {
      type: "bundled",
      path: typeof rawSource.path === "string" ? rawSource.path : "",
      ...(typeof rawSource.license === "string" && rawSource.license.trim()
        ? { license: rawSource.license.trim() }
        : {}),
      ...(typeof rawSource.checksumSha256 === "string" && rawSource.checksumSha256.trim()
        ? { checksumSha256: rawSource.checksumSha256.trim() }
        : {}),
    };
  } else if (sourceType === "external") {
    source = {
      type: "external",
      url: typeof rawSource.url === "string" ? rawSource.url : "",
      ...(typeof rawSource.license === "string" && rawSource.license.trim()
        ? { license: rawSource.license.trim() }
        : {}),
    };
  } else if (sourceType === "user-slot") {
    source = {
      type: "user-slot",
      ...(typeof rawSource.expectedEdition === "string" && rawSource.expectedEdition.trim()
        ? { expectedEdition: rawSource.expectedEdition.trim() }
        : {}),
      ...(typeof rawSource.isbn === "string" && rawSource.isbn.trim()
        ? { isbn: rawSource.isbn.trim() }
        : {}),
      ...(typeof rawSource.publisher === "string" && rawSource.publisher.trim()
        ? { publisher: rawSource.publisher.trim() }
        : {}),
      ...(typeof rawSource.purchaseUrl === "string" && rawSource.purchaseUrl.trim()
        ? { purchaseUrl: rawSource.purchaseUrl.trim() }
        : {}),
      ...(typeof rawSource.required === "boolean" ? { required: rawSource.required } : {}),
    };
  } else {
    return null;
  }

  const explicitTags = deduplicateNonEmptyStrings(
    Array.isArray(rawDoc.suggestedTags)
      ? rawDoc.suggestedTags
      : Array.isArray(rawDoc.tags)
        ? rawDoc.tags
        : [],
  );

  const suggestedTags =
    explicitTags.length > 0
      ? explicitTags
      : deduplicateNonEmptyStrings([pluginId, docKey, ...manifestTags]);

  return {
    docKey,
    title,
    description:
      typeof rawDoc.description === "string" && rawDoc.description.trim()
        ? rawDoc.description.trim()
        : null,
    language:
      typeof rawDoc.language === "string" && rawDoc.language.trim()
        ? rawDoc.language.trim()
        : null,
    category: normalizeCategory(rawDoc.category),
    source,
    bookmarks: normalizeBookmarks(rawDoc.bookmarks),
    suggestedTags,
    slotMetadata: extractSlotMetadata(source),
  };
}

function normalizeSpecDocumentEntry(
  pluginId: string,
  spec: PluginDocumentSpec,
  manifestTags: readonly string[],
): NormalizedPluginDocument | null {
  const docKey = typeof spec.docKey === "string" ? spec.docKey.trim() : "";
  const title = typeof spec.title === "string" ? spec.title.trim() : "";
  if (!docKey || !title) return null;

  let source: PluginDocumentSource;
  if (spec.sourceType === "bundled") {
    source = { type: "bundled", path: spec.pathOrUrl ?? "" };
  } else if (spec.sourceType === "external") {
    source = { type: "external", url: spec.pathOrUrl ?? "" };
  } else if (spec.sourceType === "user-slot") {
    source = { type: "user-slot" };
  } else {
    return null;
  }

  return {
    docKey,
    title,
    description: null,
    language: null,
    category: "livro-base",
    source,
    bookmarks: normalizeBookmarks(spec.bookmarks),
    suggestedTags: deduplicateNonEmptyStrings([pluginId, docKey, ...manifestTags]),
    slotMetadata: extractSlotMetadata(source),
  };
}

function extractDocumentsFromRawManifest(
  pluginId: string,
  rawManifest: unknown,
): LoadedPluginManifestDocuments {
  if (!isRecord(rawManifest)) {
    return { found: false, documents: [], manifestTags: [] };
  }

  const manifestTags = deduplicateNonEmptyStrings([
    ...(Array.isArray(rawManifest.tags) ? rawManifest.tags : []),
    ...(Array.isArray(rawManifest.categories) ? rawManifest.categories : []),
  ]);

  const rawDocs = Array.isArray(rawManifest.documents) ? rawManifest.documents : [];
  const documents = rawDocs
    .map((entry) => normalizeRawDocumentEntry(pluginId, entry, manifestTags))
    .filter((doc): doc is NormalizedPluginDocument => doc !== null);

  return {
    found: true,
    documents,
    manifestTags,
  };
}

function extractDocumentsFromManifestRecord(
  pluginId: string,
  manifestDoc: PluginManifestDocument,
): LoadedPluginManifestDocuments {
  const rawManifest = isRecord(manifestDoc.rawManifest) ? manifestDoc.rawManifest : null;
  const manifestTags = deduplicateNonEmptyStrings([
    ...(Array.isArray(rawManifest?.tags) ? rawManifest.tags : []),
    ...(Array.isArray(manifestDoc.categories) ? manifestDoc.categories : []),
  ]);

  if (rawManifest && Array.isArray(rawManifest.documents)) {
    const documents = rawManifest.documents
      .map((entry) => normalizeRawDocumentEntry(pluginId, entry, manifestTags))
      .filter((doc): doc is NormalizedPluginDocument => doc !== null);
    return {
      found: true,
      documents,
      manifestTags,
    };
  }

  const specDocs = Array.isArray(manifestDoc.documents) ? manifestDoc.documents : [];
  const documents = specDocs
    .map((spec) => normalizeSpecDocumentEntry(pluginId, spec, manifestTags))
    .filter((doc): doc is NormalizedPluginDocument => doc !== null);

  return {
    found: true,
    documents,
    manifestTags,
  };
}

export function isValidExternalDocumentUrl(url: string): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function resolveLibraryDocumentViewUrl(
  doc: Pick<LinkedLibraryDocumentSummary, "id" | "provider" | "externalUrl">,
): string {
  const provider = (doc.provider || "").toLowerCase();
  if (provider === "s3") {
    return `/api/library/documents/${encodeURIComponent(doc.id)}/file`;
  }
  if (provider === "smb") {
    return `/api/library/documents/stream?file=${encodeURIComponent(doc.externalUrl)}`;
  }
  return doc.externalUrl;
}

export function buildPluginBundledDocumentUrl(systemId: string, docKey: string): string {
  return `/api/plugins/${encodeURIComponent(systemId)}/documents/${encodeURIComponent(docKey)}/file`;
}

/**
 * Carrega documentos declarados no manifesto do plugin a partir do MongoDB (`PluginManifestRepo`),
 * com fallback automático e seguro para `${PLUGINS_DIR}/${id}/${version}/manifest.json`
 * e degradação limpa quando o MongoDB não estiver configurado.
 */
export async function loadPluginManifestDocuments(
  plugin: { id: string; version: string },
  options?: {
    manifestRepo?: IPluginManifestRepo;
    pluginsRootDir?: string;
  },
): Promise<LoadedPluginManifestDocuments> {
  if (options?.manifestRepo || isMongoConfigured()) {
    try {
      const repo = options?.manifestRepo ?? new PluginManifestRepo();
      let manifestDoc = await repo.findByPluginAndVersion(plugin.id, plugin.version);
      if (!manifestDoc) {
        manifestDoc = await repo.findLatestByPluginId(plugin.id);
      }
      if (manifestDoc) {
        return extractDocumentsFromManifestRecord(plugin.id, manifestDoc);
      }
    } catch (error) {
      logger.warn(
        { err: error, pluginId: plugin.id, version: plugin.version },
        "Falha ao consultar PluginManifestRepo; tentando manifest.json local",
      );
    }
  }

  try {
    const resolvedManifest = resolveSafePluginAssetPath(
      plugin.id,
      plugin.version,
      ["manifest.json"],
      options?.pluginsRootDir,
    );
    const { realFilePath } = await verifyRealPluginAssetPath(resolvedManifest);
    const rawContent = await fs.readFile(realFilePath, "utf-8");
    const parsedJson = JSON.parse(rawContent) as unknown;
    return extractDocumentsFromRawManifest(plugin.id, parsedJson);
  } catch (error) {
    if (error instanceof PluginStorageError && error.code === "NOT_FOUND") {
      return { found: false, documents: [], manifestTags: [] };
    }
    logger.warn(
      { err: error, pluginId: plugin.id, version: plugin.version },
      "Falha ao ler manifest.json local para documentos do plugin",
    );
    return { found: false, documents: [], manifestTags: [] };
  }
}

interface BindingRow {
  binding: typeof pluginDocumentBindings.$inferSelect;
  libraryDocument: typeof libraryDocuments.$inferSelect | null;
}

function toLinkedSummary(
  doc: typeof libraryDocuments.$inferSelect,
): LinkedLibraryDocumentSummary {
  return {
    id: doc.id,
    title: doc.title,
    description: doc.description ?? null,
    coverUrl: doc.coverUrl ?? null,
    externalUrl: doc.externalUrl,
    provider: doc.provider,
    category: doc.category,
    tags: doc.tags ?? null,
    isOfficial: doc.isOfficial,
    isPublic: doc.isPublic,
    campaignId: doc.campaignId ?? null,
    systemId: doc.systemId ?? null,
    pluginDocKey: doc.pluginDocKey ?? null,
  };
}

function resolveUserSlotBinding(
  doc: NormalizedPluginDocument,
  systemId: string,
  pluginVersion: string,
  rows: readonly BindingRow[],
  campaignId: string | null,
): ResolvedPluginDocument {
  let matchedRow: BindingRow | undefined;
  let bindingScope: "campaign" | "global" | null = null;

  if (campaignId) {
    matchedRow = rows.find(
      (row) => row.binding.campaignId === campaignId && row.libraryDocument !== null,
    );
    if (matchedRow) {
      bindingScope = "campaign";
    }
  }

  if (!matchedRow) {
    matchedRow = rows.find(
      (row) => row.binding.campaignId === null && row.libraryDocument !== null,
    );
    if (matchedRow) {
      bindingScope = "global";
    }
  }

  if (matchedRow?.libraryDocument) {
    const linked = toLinkedSummary(matchedRow.libraryDocument);
    return {
      systemId,
      pluginVersion,
      docKey: doc.docKey,
      title: doc.title,
      description: doc.description,
      language: doc.language,
      sourceType: "user-slot",
      status: "linked",
      available: true,
      url: resolveLibraryDocumentViewUrl(linked),
      provider: linked.provider,
      slotMetadata: doc.slotMetadata,
      suggestedTags: doc.suggestedTags,
      bookmarks: doc.bookmarks,
      linkedDocument: linked,
      bindingScope,
      bindingId: matchedRow.binding.id,
      bundledPath: null,
    };
  }

  return {
    systemId,
    pluginVersion,
    docKey: doc.docKey,
    title: doc.title,
    description: doc.description,
    language: doc.language,
    sourceType: "user-slot",
    status: "unlinked",
    available: false,
    url: null,
    provider: null,
    slotMetadata: doc.slotMetadata,
    suggestedTags: doc.suggestedTags,
    bookmarks: doc.bookmarks,
    linkedDocument: null,
    bindingScope: null,
    bindingId: null,
    bundledPath: null,
  };
}

function resolveNonUserSlotDocument(
  doc: NormalizedPluginDocument,
  systemId: string,
  pluginVersion: string,
  options: { pluginsRootDir?: string; strictValidation: boolean },
): ResolvedPluginDocument {
  if (doc.source.type === "bundled") {
    try {
      const safePath = resolveSafePluginPdfPath(
        systemId,
        pluginVersion,
        doc.source.path,
        options.pluginsRootDir,
      );
      return {
        systemId,
        pluginVersion,
        docKey: doc.docKey,
        title: doc.title,
        description: doc.description,
        language: doc.language,
        sourceType: "bundled",
        status: "bundled",
        available: true,
        url: buildPluginBundledDocumentUrl(systemId, doc.docKey),
        provider: "plugin",
        slotMetadata: doc.slotMetadata,
        suggestedTags: doc.suggestedTags,
        bookmarks: doc.bookmarks,
        linkedDocument: null,
        bindingScope: null,
        bindingId: null,
        bundledPath: safePath.relativePath,
      };
    } catch (error) {
      if (options.strictValidation) {
        throw error;
      }
      logger.warn(
        { err: error, systemId, docKey: doc.docKey },
        "Caminho de PDF bundled inválido no manifesto do plugin",
      );
      return {
        systemId,
        pluginVersion,
        docKey: doc.docKey,
        title: doc.title,
        description: doc.description,
        language: doc.language,
        sourceType: "bundled",
        status: "bundled",
        available: false,
        url: null,
        provider: "plugin",
        slotMetadata: doc.slotMetadata,
        suggestedTags: doc.suggestedTags,
        bookmarks: doc.bookmarks,
        linkedDocument: null,
        bindingScope: null,
        bindingId: null,
        bundledPath: null,
      };
    }
  }

  // source.type === "external"
  const rawUrl = doc.source.type === "external" ? doc.source.url : "";
  const valid = isValidExternalDocumentUrl(rawUrl);
  if (!valid && options.strictValidation) {
    throw new PluginDocumentError(
      "INVALID_EXTERNAL_URL",
      400,
      `URL externa inválida para documento "${doc.docKey}": deve usar http:// ou https://.`,
    );
  }

  return {
    systemId,
    pluginVersion,
    docKey: doc.docKey,
    title: doc.title,
    description: doc.description,
    language: doc.language,
    sourceType: "external",
    status: "external",
    available: valid,
    url: valid ? rawUrl.trim() : null,
    provider: "external",
    slotMetadata: doc.slotMetadata,
    suggestedTags: doc.suggestedTags,
    bookmarks: doc.bookmarks,
    linkedDocument: null,
    bindingScope: null,
    bindingId: null,
    bundledPath: null,
  };
}

async function fetchBindingsForPlugin(
  pluginId: string,
  campaignId: string | null,
  docKey?: string,
): Promise<BindingRow[]> {
  const scopeCondition = campaignId
    ? or(
        eq(pluginDocumentBindings.campaignId, campaignId),
        isNull(pluginDocumentBindings.campaignId),
      )
    : isNull(pluginDocumentBindings.campaignId);

  const filters = [eq(pluginDocumentBindings.pluginId, pluginId), scopeCondition];
  if (docKey) {
    filters.push(eq(pluginDocumentBindings.docKey, docKey));
  }

  const rows = await db
    .select({
      binding: pluginDocumentBindings,
      libraryDocument: libraryDocuments,
    })
    .from(pluginDocumentBindings)
    .leftJoin(libraryDocuments, eq(pluginDocumentBindings.libraryDocumentId, libraryDocuments.id))
    .where(and(...filters));

  return Array.isArray(rows) ? rows : [];
}

/**
 * Lista todos os documentos/slots declarados no manifesto de um plugin instalado,
 * resolvendo URLs `bundled`/`external` e status `linked`/`unlinked` de `user-slot`.
 */
export async function listPluginDocuments(
  systemId: string,
  options?: {
    campaignId?: string | null;
    manifestRepo?: IPluginManifestRepo;
    pluginsRootDir?: string;
    includeDisabled?: boolean;
  },
): Promise<ListPluginDocumentsResult | null> {
  const [plugin] = await db
    .select()
    .from(installedPlugins)
    .where(eq(installedPlugins.id, systemId))
    .limit(1);

  if (!plugin || (!options?.includeDisabled && !plugin.enabled)) {
    return null;
  }

  const manifestResult = await loadPluginManifestDocuments(plugin, options);
  const normalizedCampaignId = options?.campaignId?.trim() || null;

  const hasUserSlots = manifestResult.documents.some((doc) => doc.source.type === "user-slot");
  const bindingRows = hasUserSlots
    ? await fetchBindingsForPlugin(plugin.id, normalizedCampaignId)
    : [];

  const rowsByDocKey = new Map<string, BindingRow[]>();
  for (const row of bindingRows) {
    const existing = rowsByDocKey.get(row.binding.docKey);
    if (existing) {
      existing.push(row);
    } else {
      rowsByDocKey.set(row.binding.docKey, [row]);
    }
  }

  const documents = manifestResult.documents.map((doc) => {
    if (doc.source.type === "user-slot") {
      return resolveUserSlotBinding(
        doc,
        plugin.id,
        plugin.version,
        rowsByDocKey.get(doc.docKey) ?? [],
        normalizedCampaignId,
      );
    }

    return resolveNonUserSlotDocument(doc, plugin.id, plugin.version, {
      pluginsRootDir: options?.pluginsRootDir,
      strictValidation: false,
    });
  });

  return {
    plugin,
    manifestFound: manifestResult.found,
    documents,
  };
}

/**
 * Resolve um documento específico `(systemId, docKey, campaignId?)` considerando os 3 tipos
 * de source (`bundled`, `external`, `user-slot`) e calcula a página alvo via `page` ou `bookmark`.
 */
export async function resolvePluginDocument(
  systemId: string,
  docKey: string,
  options?: {
    campaignId?: string | null;
    page?: number | null;
    bookmark?: string | null;
    manifestRepo?: IPluginManifestRepo;
    pluginsRootDir?: string;
    includeDisabled?: boolean;
  },
): Promise<ResolvedPluginDocumentWithPage | null> {
  const [plugin] = await db
    .select()
    .from(installedPlugins)
    .where(eq(installedPlugins.id, systemId))
    .limit(1);

  if (!plugin || (!options?.includeDisabled && !plugin.enabled)) {
    return null;
  }

  const manifestResult = await loadPluginManifestDocuments(plugin, options);
  const targetDoc = manifestResult.documents.find((d) => d.docKey === docKey);
  if (!targetDoc) {
    return null;
  }

  const normalizedCampaignId = options?.campaignId?.trim() || null;

  const resolvedDoc =
    targetDoc.source.type === "user-slot"
      ? resolveUserSlotBinding(
          targetDoc,
          plugin.id,
          plugin.version,
          await fetchBindingsForPlugin(plugin.id, normalizedCampaignId, docKey),
          normalizedCampaignId,
        )
      : resolveNonUserSlotDocument(targetDoc, plugin.id, plugin.version, {
          pluginsRootDir: options?.pluginsRootDir,
          strictValidation: true,
        });

  const pageInfo = resolveBookmarkPage(resolvedDoc, {
    page: options?.page,
    bookmark: options?.bookmark,
  });

  return {
    ...resolvedDoc,
    resolvedPage: pageInfo.page,
    matchedBookmark: pageInfo.matchedBookmark,
  };
}

/**
 * Resolve e verifica no sistema de arquivos o PDF `bundled` de um plugin ativo
 * para streaming autenticado, aplicando proteção estrita anti-path-traversal e symlinks.
 */
export async function resolvePluginBundledPdfFile(
  systemId: string,
  docKey: string,
  options?: {
    manifestRepo?: IPluginManifestRepo;
    pluginsRootDir?: string;
  },
): Promise<ResolvedBundledPluginPdfFile | null> {
  if (!PLUGIN_ID_REGEX.test(systemId)) {
    throw new PluginStorageError(
      "INVALID_PLUGIN_ID",
      400,
      `ID de plugin inválido: "${String(systemId)}".`,
    );
  }
  if (!PLUGIN_DOC_KEY_REGEX.test(docKey)) {
    throw new PluginStorageError(
      "INVALID_ASSET_PATH",
      400,
      `docKey inválido: "${String(docKey)}".`,
    );
  }

  const [plugin] = await db
    .select()
    .from(installedPlugins)
    .where(eq(installedPlugins.id, systemId))
    .limit(1);

  if (!plugin || !plugin.enabled) {
    return null;
  }

  const manifestResult = await loadPluginManifestDocuments(plugin, options);
  const targetDoc = manifestResult.documents.find((d) => d.docKey === docKey);
  if (!targetDoc || targetDoc.source.type !== "bundled") {
    return null;
  }

  const resolvedPath = resolveSafePluginPdfPath(
    plugin.id,
    plugin.version,
    targetDoc.source.path,
    options?.pluginsRootDir,
  );
  const verified = await verifyRealPluginAssetPath(resolvedPath);

  return {
    plugin,
    document: targetDoc,
    resolvedPath,
    realFilePath: verified.realFilePath,
    size: verified.size,
  };
}

/**
 * Cria ou atualiza vínculo em `plugin_document_bindings` para um slot `user-slot`,
 * lidando corretamente com `campaignId === null` sem depender de `ON CONFLICT` em NULLs no PG.
 */
export async function upsertPluginDocumentBinding(params: {
  pluginId: string;
  docKey: string;
  libraryDocumentId: string | null;
  campaignId?: string | null;
  boundById: string;
}): Promise<typeof pluginDocumentBindings.$inferSelect> {
  const normalizedCampaignId = params.campaignId?.trim() || null;
  const campaignCondition = normalizedCampaignId
    ? eq(pluginDocumentBindings.campaignId, normalizedCampaignId)
    : isNull(pluginDocumentBindings.campaignId);

  const [existing] = await db
    .select()
    .from(pluginDocumentBindings)
    .where(
      and(
        eq(pluginDocumentBindings.pluginId, params.pluginId),
        eq(pluginDocumentBindings.docKey, params.docKey),
        campaignCondition,
      ),
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(pluginDocumentBindings)
      .set({
        libraryDocumentId: params.libraryDocumentId,
        boundById: params.boundById,
        updatedAt: new Date(),
      })
      .where(eq(pluginDocumentBindings.id, existing.id))
      .returning();

    return updated;
  }

  const [inserted] = await db
    .insert(pluginDocumentBindings)
    .values({
      pluginId: params.pluginId,
      docKey: params.docKey,
      libraryDocumentId: params.libraryDocumentId,
      campaignId: normalizedCampaignId,
      boundById: params.boundById,
    })
    .returning();

  return inserted;
}

/**
 * Retorna os documentos `bundled` de plugins ativos formatados como `LibraryDocument`
 * para exibição integrada na Biblioteca (`GET /api/library/documents`).
 */
export async function listActiveBundledPluginLibraryDocuments(filters?: {
  systemId?: string;
  category?: string;
  provider?: string;
  q?: string;
  manifestRepo?: IPluginManifestRepo;
  pluginsRootDir?: string;
}): Promise<LibraryDocument[]> {
  if (!installedPlugins || typeof db?.select !== "function") {
    return [];
  }

  const providerFilter = filters?.provider?.trim();
  if (providerFilter && providerFilter !== "all" && providerFilter !== "plugin") {
    return [];
  }

  const systemFilter = filters?.systemId?.trim();
  const effectiveSystemId = systemFilter && systemFilter !== "all" ? systemFilter : undefined;

  const condition = effectiveSystemId
    ? and(eq(installedPlugins.enabled, true), eq(installedPlugins.id, effectiveSystemId))
    : eq(installedPlugins.enabled, true);

  let plugins: Array<typeof installedPlugins.$inferSelect>;
  try {
    const rawPlugins = await db.select().from(installedPlugins).where(condition);
    if (!Array.isArray(rawPlugins)) {
      return [];
    }
    plugins = rawPlugins;
  } catch (error) {
    logger.warn({ err: error }, "Falha ao consultar plugins ativos para biblioteca de documentos");
    return [];
  }

  const categoryFilter = filters?.category?.trim();
  const effectiveCategory = categoryFilter && categoryFilter !== "all" ? categoryFilter : undefined;
  const query = filters?.q?.trim().toLowerCase();

  const docs: LibraryDocument[] = [];

  for (const plugin of plugins) {
    if (!plugin?.enabled) continue;

    const manifest = await loadPluginManifestDocuments(plugin, {
      manifestRepo: filters?.manifestRepo,
      pluginsRootDir: filters?.pluginsRootDir,
    });

    for (const doc of manifest.documents) {
      if (doc.source.type !== "bundled") continue;

      try {
        resolveSafePluginPdfPath(
          plugin.id,
          plugin.version,
          doc.source.path,
          filters?.pluginsRootDir,
        );
      } catch (error) {
        logger.warn(
          { err: error, pluginId: plugin.id, docKey: doc.docKey },
          "Ignorando PDF bundled inválido na listagem da biblioteca",
        );
        continue;
      }

      if (effectiveCategory && doc.category !== effectiveCategory) {
        continue;
      }

      if (query) {
        const matchesTitle = doc.title.toLowerCase().includes(query);
        const matchesDesc = doc.description ? doc.description.toLowerCase().includes(query) : false;
        const matchesTags = doc.suggestedTags.some((tag) => tag.toLowerCase().includes(query));
        if (!matchesTitle && !matchesDesc && !matchesTags) {
          continue;
        }
      }

      docs.push({
        id: `plugin:${plugin.id}:${doc.docKey}`,
        title: doc.title,
        description: doc.description,
        coverUrl: null,
        externalUrl: buildPluginBundledDocumentUrl(plugin.id, doc.docKey),
        provider: "plugin",
        category: doc.category,
        tags: doc.suggestedTags,
        isOfficial: true,
        isPublic: true,
        campaignId: null,
        systemId: plugin.id,
        pluginDocKey: doc.docKey,
        createdAt: plugin.installedAt ?? new Date(),
        updatedAt: plugin.updatedAt ?? new Date(),
      });
    }
  }

  return docs;
}
