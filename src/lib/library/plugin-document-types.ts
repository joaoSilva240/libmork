import type { PluginDocumentBookmark } from "@libmork/sdk";

export type PluginDocumentSourceType = "bundled" | "external" | "user-slot";

export type PluginDocumentStatus = "bundled" | "external" | "linked" | "unlinked";

export interface PluginDocumentSlotMetadata {
  expectedEdition?: string;
  isbn?: string;
  publisher?: string;
  purchaseUrl?: string;
  required?: boolean;
  license?: string;
}

export interface LinkedLibraryDocumentSummary {
  id: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  externalUrl: string;
  provider: string;
  category: string;
  tags: string[] | null;
  isOfficial: boolean;
  isPublic: boolean;
  campaignId: string | null;
  systemId?: string | null;
  pluginDocKey?: string | null;
}

export interface ResolvedPluginDocument {
  systemId: string;
  pluginVersion: string;
  docKey: string;
  title: string;
  description: string | null;
  language: string | null;
  sourceType: PluginDocumentSourceType;
  status: PluginDocumentStatus;
  available: boolean;
  url: string | null;
  provider: string | null;
  slotMetadata: PluginDocumentSlotMetadata | null;
  suggestedTags: string[];
  bookmarks: PluginDocumentBookmark[];
  linkedDocument: LinkedLibraryDocumentSummary | null;
  bindingScope: "campaign" | "global" | null;
  bindingId: string | null;
  bundledPath?: string | null;
}

export interface ResolvedPluginDocumentWithPage extends ResolvedPluginDocument {
  resolvedPage: number | null;
  matchedBookmark: PluginDocumentBookmark | null;
}

export interface BookmarkLookupOptions {
  page?: number | null;
  bookmark?: string | null;
}

export interface ResolvedBookmarkPage {
  page: number | null;
  matchedBookmark: PluginDocumentBookmark | null;
}

/**
 * Resolve o número de página inicial a partir de uma página explícita (`page >= 1`)
 * ou de uma chave `bookmark` declarada no manifesto do documento do plugin.
 */
export function resolveBookmarkPage(
  doc: { bookmarks?: readonly PluginDocumentBookmark[] | null },
  options?: BookmarkLookupOptions,
): ResolvedBookmarkPage {
  const bookmarks = Array.isArray(doc.bookmarks) ? doc.bookmarks : [];
  const rawBookmark = typeof options?.bookmark === "string" ? options.bookmark.trim() : "";

  let matchedBookmark: PluginDocumentBookmark | null = null;
  if (rawBookmark.length > 0 && bookmarks.length > 0) {
    matchedBookmark = bookmarks.find((item) => item.key === rawBookmark) ?? null;
    if (!matchedBookmark) {
      const lowered = rawBookmark.toLowerCase();
      matchedBookmark =
        bookmarks.find((item) => item.key.trim().toLowerCase() === lowered) ?? null;
    }
  }

  const rawPage = options?.page;
  const explicitPage =
    typeof rawPage === "number" && Number.isFinite(rawPage) && Math.floor(rawPage) >= 1
      ? Math.floor(rawPage)
      : null;

  if (explicitPage !== null) {
    return {
      page: explicitPage,
      matchedBookmark,
    };
  }

  if (
    matchedBookmark &&
    typeof matchedBookmark.page === "number" &&
    Number.isFinite(matchedBookmark.page) &&
    Math.floor(matchedBookmark.page) >= 1
  ) {
    return {
      page: Math.floor(matchedBookmark.page),
      matchedBookmark,
    };
  }

  return {
    page: null,
    matchedBookmark: null,
  };
}
