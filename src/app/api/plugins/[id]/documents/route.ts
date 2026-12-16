import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { installedPlugins, libraryDocuments } from "@/lib/db/schema";
import {
  listPluginDocuments,
  loadPluginManifestDocuments,
  resolvePluginDocument,
  upsertPluginDocumentBinding,
} from "@/lib/library/plugin-documents";
import { logger } from "@/lib/logger";
import { isValidPluginId, isValidUuid, resolveCampaignAccess } from "@/lib/plugins/api-helpers";
import {
  bindPluginDocumentSlotSchema,
  PLUGIN_DOC_KEY_REGEX,
} from "@/lib/validators/library-document";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/plugins/[id]/documents
 * Lista todos os documentos/slots declarados pelo plugin com status (`bundled` | `external` | `linked` | `unlinked`),
 * documento vinculado (quando houver) e bookmarks. Aceita `?campaignId=...` e `?docKey=...`.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;
    if (!isValidPluginId(id)) {
      return NextResponse.json({ success: false, error: "ID de plugin inválido" }, { status: 400 });
    }

    const campaignIdParam = request.nextUrl.searchParams.get("campaignId")?.trim() || null;
    const docKeyParam = request.nextUrl.searchParams.get("docKey")?.trim() || null;

    if (campaignIdParam) {
      if (!isValidUuid(campaignIdParam)) {
        return NextResponse.json(
          { success: false, error: "campaignId inválido" },
          { status: 400 },
        );
      }

      const access = await resolveCampaignAccess(campaignIdParam, session.user.id);
      if (!access.exists) {
        return NextResponse.json(
          { success: false, error: "Campanha não encontrada" },
          { status: 404 },
        );
      }
      if (!access.hasAccess) {
        return NextResponse.json(
          { success: false, error: "Sem permissão para acessar documentos desta campanha" },
          { status: 403 },
        );
      }
    }

    if (docKeyParam && !PLUGIN_DOC_KEY_REGEX.test(docKeyParam)) {
      return NextResponse.json({ success: false, error: "docKey inválido" }, { status: 400 });
    }

    const result = await listPluginDocuments(id, { campaignId: campaignIdParam });
    if (!result) {
      return NextResponse.json(
        { success: false, error: "Plugin não encontrado ou desativado" },
        { status: 404 },
      );
    }

    const documents = docKeyParam
      ? result.documents.filter((doc) => doc.docKey === docKeyParam)
      : result.documents;

    return NextResponse.json({
      success: true,
      data: documents,
      meta: {
        systemId: id,
        pluginVersion: result.plugin.version,
        campaignId: campaignIdParam,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao listar documentos de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao listar documentos do plugin" },
      { status: 500 },
    );
  }
}

/**
 * PUT /api/plugins/[id]/documents
 * Faz upsert em `plugin_document_bindings` vinculando (ou desvinculando se `libraryDocumentId: null`)
 * um documento da biblioteca ao slot `docKey` do plugin.
 */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const { id } = await params;
    if (!isValidPluginId(id)) {
      return NextResponse.json({ success: false, error: "ID de plugin inválido" }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Corpo JSON inválido" },
        { status: 400 },
      );
    }

    const parsedBody = bindPluginDocumentSlotSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Dados de vinculação inválidos",
          errors: parsedBody.error.issues,
        },
        { status: 400 },
      );
    }

    const { docKey, libraryDocumentId, campaignId } = parsedBody.data;
    const normalizedCampaignId = campaignId ?? null;

    const [plugin] = await db
      .select()
      .from(installedPlugins)
      .where(eq(installedPlugins.id, id))
      .limit(1);

    if (!plugin) {
      return NextResponse.json(
        { success: false, error: "Plugin não encontrado" },
        { status: 404 },
      );
    }

    if (normalizedCampaignId) {
      const access = await resolveCampaignAccess(normalizedCampaignId, session.user.id);
      if (!access.exists) {
        return NextResponse.json(
          { success: false, error: "Campanha não encontrada" },
          { status: 404 },
        );
      }
      if (!access.isMaster) {
        return NextResponse.json(
          {
            success: false,
            error: "Apenas o mestre da campanha pode vincular PDFs a este slot",
          },
          { status: 403 },
        );
      }
    }

    const manifest = await loadPluginManifestDocuments(plugin);
    if (manifest.found) {
      const slotDoc = manifest.documents.find((doc) => doc.docKey === docKey);
      if (!slotDoc) {
        return NextResponse.json(
          {
            success: false,
            error: `Slot de documento "${docKey}" não encontrado no manifesto do plugin`,
          },
          { status: 404 },
        );
      }

      if (slotDoc.source.type !== "user-slot") {
        return NextResponse.json(
          {
            success: false,
            error: `Documento "${docKey}" é do tipo "${slotDoc.source.type}" e não aceita vinculação manual`,
          },
          { status: 400 },
        );
      }
    }

    if (libraryDocumentId !== null) {
      const [libDoc] = await db
        .select({ id: libraryDocuments.id })
        .from(libraryDocuments)
        .where(eq(libraryDocuments.id, libraryDocumentId))
        .limit(1);

      if (!libDoc) {
        return NextResponse.json(
          { success: false, error: "Documento da biblioteca não encontrado" },
          { status: 404 },
        );
      }
    }

    const binding = await upsertPluginDocumentBinding({
      pluginId: id,
      docKey,
      libraryDocumentId,
      campaignId: normalizedCampaignId,
      boundById: session.user.id,
    });

    let resolvedDoc = null;
    try {
      resolvedDoc = await resolvePluginDocument(id, docKey, {
        campaignId: normalizedCampaignId,
        includeDisabled: true,
      });
    } catch (resolveErr) {
      logger.warn(
        { err: resolveErr, pluginId: id, docKey },
        "Falha ao resolver documento após atualização de vínculo",
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        binding,
        document: resolvedDoc,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao vincular slot de documento de plugin");
    return NextResponse.json(
      { success: false, error: "Erro ao vincular documento ao slot do plugin" },
      { status: 500 },
    );
  }
}
