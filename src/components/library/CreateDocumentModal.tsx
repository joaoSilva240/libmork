"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { Button, Form, Input } from "@/components/ui";
import {
  LIBRARY_PROVIDERS,
  LIBRARY_CATEGORIES,
  LibraryProvider,
  LibraryCategory,
  CreateLibraryDocumentInput,
} from "@/lib/validators/library-document";
import type { LibraryDocument } from "@/types";

interface CreateDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newDoc: LibraryDocument) => void;
  campaignId?: string | null;
  editingDocument?: LibraryDocument | null;
}

const SINGLE_SHOT_PDF_LIMIT_BYTES = 5 * 1024 * 1024; // 5 MB (mínimo oficial de parte no S3 Multipart)

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CreateDocumentModal({
  isOpen,
  onClose,
  onSuccess,
  campaignId = null,
  editingDocument = null,
}: CreateDocumentModalProps) {
  const isEditing = Boolean(editingDocument);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [coverMode, setCoverMode] = useState<"url" | "upload">("url");
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [externalUrl, setExternalUrl] = useState("");
  const [provider, setProvider] = useState<LibraryProvider>("external");
  const [category, setCategory] = useState<LibraryCategory>("livro-base");
  const [tagsStr, setTagsStr] = useState("");
  const [isPublic, setIsPublic] = useState(true);

  // Estado de upload de PDF (provider === "s3")
  const [selectedPdfName, setSelectedPdfName] = useState<string | null>(null);
  const [selectedPdfSize, setSelectedPdfSize] = useState<number | null>(null);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [pdfUploadProgress, setPdfUploadProgress] = useState(0);
  const activeMultipartRef = useRef<{ key: string; uploadId: string } | null>(null);
  const uploadCancelledRef = useRef(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (editingDocument) {
      setTitle(editingDocument.title || "");
      setDescription(editingDocument.description || "");
      setCoverUrl(editingDocument.coverUrl || "");
      setCoverMode("url");
      setExternalUrl(editingDocument.externalUrl || "");
      setProvider(
        LIBRARY_PROVIDERS.includes(editingDocument.provider as LibraryProvider)
          ? (editingDocument.provider as LibraryProvider)
          : "external",
      );
      setCategory(
        LIBRARY_CATEGORIES.includes(editingDocument.category as LibraryCategory)
          ? (editingDocument.category as LibraryCategory)
          : "livro-base",
      );
      setTagsStr((editingDocument.tags || []).join(", "));
      setIsPublic(editingDocument.isPublic ?? true);
    } else {
      setTitle("");
      setDescription("");
      setCoverUrl("");
      setCoverMode("url");
      setExternalUrl("");
      setProvider("external");
      setCategory("livro-base");
      setTagsStr("");
      setIsPublic(true);
    }
    setSelectedPdfName(null);
    setSelectedPdfSize(null);
    setIsUploadingPdf(false);
    setPdfUploadProgress(0);
    setIsUploadingCover(false);
    activeMultipartRef.current = null;
    uploadCancelledRef.current = false;
    setError(null);
  }, [editingDocument, isOpen]);

  if (!isOpen) return null;

  const abortActiveMultipart = async () => {
    const active = activeMultipartRef.current;
    if (!active) return;
    activeMultipartRef.current = null;
    try {
      await fetch("/api/library/documents/upload/abort", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(active),
      });
    } catch {
      // Melhor esforço no cancelamento
    }
  };

  const handleCancelPdfUpload = async () => {
    uploadCancelledRef.current = true;
    await abortActiveMultipart();
    setIsUploadingPdf(false);
    setPdfUploadProgress(0);
    setSelectedPdfName(null);
    setSelectedPdfSize(null);
  };

  const handlePdfFileSelected = async (file: File | null) => {
    if (!file) return;
    setError(null);

    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("Selecione um arquivo PDF válido (.pdf).");
      return;
    }

    if (file.size <= 0) {
      setError("O arquivo PDF selecionado está vazio.");
      return;
    }

    setSelectedPdfName(file.name);
    setSelectedPdfSize(file.size);
    setIsUploadingPdf(true);
    setPdfUploadProgress(5);
    uploadCancelledRef.current = false;

    // Preenche título automaticamente se ainda estiver vazio
    if (!title.trim()) {
      const cleanTitle = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
      if (cleanTitle) setTitle(cleanTitle);
    }

    try {
      if (file.size <= SINGLE_SHOT_PDF_LIMIT_BYTES) {
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch("/api/library/documents/upload", {
          method: "POST",
          body: formData,
          credentials: "include",
        });
        const data = await res.json();
        if (!res.ok || !data.success || !data.data?.key) {
          throw new Error(data.error || "Falha ao enviar arquivo PDF");
        }

        if (uploadCancelledRef.current) return;
        setExternalUrl(data.data.key);
        setPdfUploadProgress(100);
        return;
      }

      // Upload Multipart (arquivos > 5 MB)
      const initRes = await fetch("/api/library/documents/upload/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type || "application/pdf",
          size: file.size,
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok || !initData.success || !initData.data?.uploadId || !initData.data?.key) {
        throw new Error(initData.error || "Não foi possível iniciar o upload multipart do PDF");
      }

      const { uploadId, key, chunkSize } = initData.data as {
        uploadId: string;
        key: string;
        chunkSize: number;
      };
      activeMultipartRef.current = { key, uploadId };

      const effectiveChunkSize = chunkSize || SINGLE_SHOT_PDF_LIMIT_BYTES;
      const totalParts = Math.ceil(file.size / effectiveChunkSize);
      const uploadedParts: Array<{ partNumber: number; etag: string }> = [];

      for (let partIndex = 0; partIndex < totalParts; partIndex += 1) {
        if (uploadCancelledRef.current) {
          await abortActiveMultipart();
          return;
        }

        const start = partIndex * effectiveChunkSize;
        const end = Math.min(file.size, start + effectiveChunkSize);
        const chunk = file.slice(start, end);
        const partNumber = partIndex + 1;

        const partForm = new FormData();
        partForm.append("key", key);
        partForm.append("uploadId", uploadId);
        partForm.append("partNumber", String(partNumber));
        partForm.append("chunk", chunk, `part-${partNumber}.bin`);

        const partRes = await fetch("/api/library/documents/upload/part", {
          method: "POST",
          body: partForm,
          credentials: "include",
        });
        const partData = await partRes.json();
        if (!partRes.ok || !partData.success || !partData.data?.etag) {
          throw new Error(partData.error || `Falha ao enviar parte ${partNumber} de ${totalParts}`);
        }

        uploadedParts.push({
          partNumber,
          etag: partData.data.etag,
        });

        const pct = Math.min(95, Math.round(((partIndex + 1) / totalParts) * 90) + 5);
        setPdfUploadProgress(pct);
      }

      if (uploadCancelledRef.current) {
        await abortActiveMultipart();
        return;
      }

      const completeRes = await fetch("/api/library/documents/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ key, uploadId, parts: uploadedParts }),
      });
      const completeData = await completeRes.json();
      if (!completeRes.ok || !completeData.success) {
        throw new Error(completeData.error || "Falha ao finalizar upload do PDF");
      }

      activeMultipartRef.current = null;
      setExternalUrl(key);
      setPdfUploadProgress(100);
    } catch (err: unknown) {
      await abortActiveMultipart();
      setPdfUploadProgress(0);
      setError(err instanceof Error ? err.message : "Erro ao enviar arquivo PDF");
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleCoverUpload = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setIsUploadingCover(true);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch("/api/library/documents/cover", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.data?.url) {
        throw new Error(data.error || "Erro ao enviar imagem de capa");
      }

      setCoverUrl(data.data.url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao enviar imagem de capa");
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isUploadingPdf || isUploadingCover) {
      setError("Aguarde a conclusão do upload antes de salvar.");
      return;
    }

    if (provider === "s3" && !externalUrl.trim()) {
      setError("Envie um arquivo PDF antes de salvar o documento.");
      return;
    }

    setIsLoading(true);
    setError(null);

    const tags = tagsStr
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const payload: Partial<CreateLibraryDocumentInput> = {
      title: title.trim(),
      description: description.trim() ? description.trim() : null,
      coverUrl: coverUrl.trim() ? coverUrl.trim() : null,
      externalUrl: externalUrl.trim(),
      provider,
      category,
      tags: tags.length > 0 ? tags : null,
      isPublic,
      campaignId: campaignId ?? null,
    };

    try {
      const endpoint =
        isEditing && editingDocument
          ? `/api/library/documents/${editingDocument.id}`
          : "/api/library/documents";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erro ao salvar referência de documento");
      }

      onSuccess(data.data);
      onClose();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Erro desconhecido ao salvar documento");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const hasUploadedS3Pdf = provider === "s3" && externalUrl.startsWith("library/pdfs/");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-document-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={() => {
        if (!isUploadingPdf) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-secondary-border bg-secondary-card p-6 text-secondary-pure shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-secondary-border pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 id="create-document-title" className="text-lg font-bold text-secondary-pure">
              {isEditing ? "Editar Referência" : "Nova Referência de Livro / Regras"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploadingPdf}
            className="rounded-lg p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
            {error}
          </div>
        )}

        <Form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-secondary-muted">
              Título do Documento *
            </label>
            <Input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Tormenta20 - Livro Básico, D&D 5e - Manual do Jogador"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-secondary-muted">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LibraryCategory)}
                className="w-full rounded-xl border border-secondary-border bg-dominant-deep px-3 py-2 text-xs text-secondary-pure focus:border-accent focus:outline-none"
              >
                <option value="livro-base">Livro Base</option>
                <option value="suplemento">Suplemento</option>
                <option value="errata">Errata / FAQ</option>
                <option value="aventura">Aventura</option>
                <option value="outro">Outro</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-secondary-muted">
                Provedor / Hospedagem *
              </label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as LibraryProvider)}
                className="w-full rounded-xl border border-secondary-border bg-dominant-deep px-3 py-2 text-xs text-secondary-pure focus:border-accent focus:outline-none"
              >
                <option value="s3">Upload Direto (Bucket S3 / Storage)</option>
                <option value="external">Externo (Link direto)</option>
                <option value="gdrive">Google Drive</option>
                <option value="smb">Compartilhamento de Rede / SMB</option>
                <option value="kavita">Servidor Kavita (OPDS)</option>
                <option value="notion">Notion</option>
                <option value="gitbook">GitBook</option>
              </select>
            </div>
          </div>

          {provider === "s3" ? (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-secondary-muted">
                Arquivo PDF (Armazenamento S3 / Local) *
              </label>

              {hasUploadedS3Pdf && !isUploadingPdf && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-700/60 bg-emerald-950/30 px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-emerald-200">
                        {selectedPdfName || "PDF salvo no armazenamento"}
                      </p>
                      <p className="truncate text-[11px] text-emerald-300/80">
                        {selectedPdfSize ? formatBytes(selectedPdfSize) : externalUrl}
                      </p>
                    </div>
                  </div>
                  <label className="shrink-0 cursor-pointer rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1 text-[11px] font-semibold text-secondary-pure hover:bg-dominant-container transition-colors">
                    Substituir
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      className="sr-only"
                      onChange={(e) => handlePdfFileSelected(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              )}

              {isUploadingPdf ? (
                <div className="rounded-xl border border-accent/40 bg-dominant-deep p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-secondary-pure">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
                      <span className="truncate">
                        Enviando {selectedPdfName || "arquivo PDF"}...
                      </span>
                    </span>
                    <span className="shrink-0 font-bold text-accent">{pdfUploadProgress}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={pdfUploadProgress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full overflow-hidden rounded-full bg-secondary-card"
                  >
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-200"
                      style={{ width: `${pdfUploadProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-secondary-muted">
                    <span>{selectedPdfSize ? formatBytes(selectedPdfSize) : ""}</span>
                    <button
                      type="button"
                      onClick={handleCancelPdfUpload}
                      className="font-semibold text-red-400 hover:text-red-300"
                    >
                      Cancelar envio
                    </button>
                  </div>
                </div>
              ) : !hasUploadedS3Pdf ? (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-secondary-border bg-dominant-deep/70 p-5 text-center transition-colors hover:border-accent/70 hover:bg-dominant-container/40">
                  <Upload className="h-6 w-6 text-accent" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-secondary-pure">
                      Clique para selecionar um livro em PDF
                    </p>
                    <p className="text-[11px] text-secondary-muted">
                      Suporta arquivos grandes com envio automático em partes (multipart)
                    </p>
                  </div>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    data-testid="library-pdf-file-input"
                    onChange={(e) => handlePdfFileSelected(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : null}
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold text-secondary-muted">
                URL Externa ou Subcaminho SMB *
              </label>
              <Input
                type="text"
                required
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder={
                  provider === "smb"
                    ? "Ex: livros/core-rules.pdf ou smb://servidor/pasta/livro.pdf"
                    : provider === "gdrive"
                      ? "Ex: https://drive.google.com/file/d/.../view"
                      : "Ex: https://meusite.com/documento.pdf"
                }
              />
              <p className="mt-1 text-[11px] text-secondary-muted">
                {provider === "smb"
                  ? "Para SMB, informe o caminho relativo configurado em LIBRARY_SMB_PATH no servidor."
                  : "Insira a URL direta do arquivo ou pasta compartilhada."}
              </p>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-secondary-muted">
                Capa do Livro (Opcional)
              </label>
              <div className="inline-flex rounded-lg border border-secondary-border bg-dominant-deep p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCoverMode("url")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    coverMode === "url"
                      ? "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                  <span>URL Manual</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCoverMode("upload")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    coverMode === "upload"
                      ? "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Upload de Imagem</span>
                </button>
              </div>
            </div>

            {coverMode === "upload" ? (
              <div className="flex items-center gap-3 rounded-xl border border-secondary-border bg-dominant-deep p-3">
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt="Prévia da capa"
                    className="h-14 w-10 shrink-0 rounded-md border border-secondary-border object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md border border-secondary-border bg-secondary-card text-secondary-muted">
                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-secondary-border bg-secondary-card px-3 py-1.5 text-xs font-semibold text-secondary-pure hover:bg-dominant-container transition-colors">
                    {isUploadingCover ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                        <span>Enviando capa...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        <span>{coverUrl ? "Trocar imagem de capa" : "Enviar imagem de capa"}</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isUploadingCover}
                      className="sr-only"
                      data-testid="library-cover-file-input"
                      onChange={(e) => handleCoverUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <p className="text-[11px] text-secondary-muted">JPG, PNG ou WEBP</p>
                </div>
                {coverUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverUrl("")}
                    aria-label="Remover capa"
                    className="rounded-lg p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-red-400"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <Input
                type="text"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="Ex: https://meusite.com/capa.jpg"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-secondary-muted">
              Descrição (Opcional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-secondary-border bg-dominant-deep px-3 py-2 text-xs text-secondary-pure placeholder-secondary-muted focus:border-accent focus:outline-none"
              placeholder="Breve resumo sobre o conteúdo deste manual..."
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-secondary-muted">
              Tags (Separadas por vírgula)
            </label>
            <Input
              type="text"
              value={tagsStr}
              onChange={(e) => setTagsStr(e.target.value)}
              placeholder="Ex: d20, pf2e, magia, oficial"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="isPublicCheck"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="h-4 w-4 rounded border-secondary-border bg-dominant-deep text-accent focus:ring-accent"
            />
            <label htmlFor="isPublicCheck" className="text-xs text-secondary-muted">
              Documento visível publicamente
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-secondary-border">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isLoading || isUploadingPdf}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isLoading}
              disabled={isUploadingPdf || isUploadingCover}
            >
              {isEditing ? "Salvar Alterações" : "Adicionar Referência"}
            </Button>
          </div>
        </Form>
      </div>
    </div>
  );
}
