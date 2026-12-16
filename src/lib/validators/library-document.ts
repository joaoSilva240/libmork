import { z } from "zod";

export const LIBRARY_PROVIDERS = [
  "s3",
  "external",
  "gdrive",
  "smb",
  "kavita",
  "notion",
  "gitbook",
  "plugin",
] as const;
export type LibraryProvider = (typeof LIBRARY_PROVIDERS)[number];

export const PLUGIN_DOC_KEY_REGEX = /^[a-z0-9][a-z0-9_-]{0,99}$/;

export const LIBRARY_CATEGORIES = [
  "livro-base",
  "suplemento",
  "errata",
  "aventura",
  "outro",
] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

/**
 * Validação de externalUrl:
 * Deve ser ou uma URL válida (http:// ou https://) ou um subcaminho relativo/SMB (ex: smb://... ou subpasta/livro.pdf).
 */
export const externalUrlSchema = z
  .string()
  .min(1, "URL ou caminho externo é obrigatório")
  .max(1000, "URL ou caminho externo excede o tamanho máximo")
  .refine(
    (val) => {
      const trimmed = val.trim();
      if (
        trimmed.startsWith("http://") ||
        trimmed.startsWith("https://") ||
        trimmed.startsWith("smb://")
      ) {
        return true;
      }
      // Caminho relativo ou arquivo (ex: 'subpasta/livro.pdf', 'regras.pdf')
      // Rejeita caminhos maliciosos contendo traversal explícito
      if (trimmed.includes("..")) {
        return false;
      }
      return true;
    },
    {
      message:
        "externalUrl deve ser uma URL válida (http/https), smb:// ou caminho relativo válido",
    },
  );

/**
 * Schema de criação de LibraryDocument
 */
export const createLibraryDocumentSchema = z.object({
  title: z
    .string()
    .min(1, "Título é obrigatório")
    .max(255, "Título deve ter no máximo 255 caracteres"),
  description: z.string().optional().nullable(),
  coverUrl: z
    .string()
    .url("coverUrl deve ser uma URL válida")
    .or(z.string().startsWith("/"))
    .optional()
    .nullable(),
  externalUrl: externalUrlSchema,
  provider: z.enum(LIBRARY_PROVIDERS, {
    message: "Provedor inválido",
  }),
  category: z.enum(LIBRARY_CATEGORIES, {
    message: "Categoria inválida",
  }),
  tags: z.array(z.string()).optional().nullable(),
  isPublic: z.boolean().optional().default(true),
  campaignId: z.string().uuid("campaignId deve ser um UUID válido").optional().nullable(),
  systemId: z.string().max(64).optional().nullable(),
  pluginDocKey: z.string().max(100).optional().nullable(),
});

export type CreateLibraryDocumentInput = z.infer<typeof createLibraryDocumentSchema>;

/**
 * Schema de atualização de LibraryDocument
 */
export const updateLibraryDocumentSchema = createLibraryDocumentSchema.partial();

export type UpdateLibraryDocumentInput = z.infer<typeof updateLibraryDocumentSchema>;

/**
 * Schema de vinculação de um slot de PDF de plugin (`user-slot`) a um LibraryDocument.
 * `libraryDocumentId: null` desvincula o slot.
 */
export const bindPluginDocumentSlotSchema = z.object({
  docKey: z
    .string()
    .trim()
    .min(1, "docKey é obrigatório")
    .max(100, "docKey deve ter no máximo 100 caracteres")
    .regex(
      PLUGIN_DOC_KEY_REGEX,
      "docKey deve iniciar com [a-z0-9] e conter apenas [a-z0-9_-]",
    ),
  libraryDocumentId: z
    .string()
    .uuid("libraryDocumentId deve ser um UUID válido")
    .nullable(),
  campaignId: z.string().uuid("campaignId deve ser um UUID válido").optional().nullable(),
});

export type BindPluginDocumentSlotInput = z.infer<typeof bindPluginDocumentSlotSchema>;
