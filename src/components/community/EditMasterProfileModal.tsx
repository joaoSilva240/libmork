"use client";

import { useEffect, useState } from "react";
import {
  AlignLeft,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";

export type ProfileData = {
  id?: string;
  displayName?: string | null;
  masterName?: string | null;
  masterAvatar?: string | null;
  masterBio?: string | null;
  masterBannerUrl?: string | null;
};

type Props = {
  profile?: ProfileData | null;
  onClose: () => void;
  onSaved: (profile: ProfileData) => void;
};

export default function EditMasterProfileModal({ profile, onClose, onSaved }: Props) {
  const [form, setForm] = useState<ProfileData>({
    masterName: "",
    masterAvatar: "",
    masterBio: "",
    masterBannerUrl: "",
  });
  const [avatarMode, setAvatarMode] = useState<"url" | "upload">("url");
  const [bannerMode, setBannerMode] = useState<"url" | "upload">("url");
  const [uploadingTarget, setUploadingTarget] = useState<"avatar" | "banner" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setForm({
        masterName: profile.masterName ?? "",
        masterAvatar: profile.masterAvatar ?? "",
        masterBio: profile.masterBio ?? "",
        masterBannerUrl: profile.masterBannerUrl ?? "",
      });
    }
  }, [profile]);

  const update = (field: keyof ProfileData, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleImageUpload = async (target: "avatar" | "banner", file: File | null) => {
    if (!file) return;
    setError(null);
    setUploadingTarget(target);

    try {
      const formData = new FormData();
      formData.append("image", file);
      formData.append("target", target);

      const response = await fetch("/api/community/profile/image", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      const data = await response.json();
      if (!response.ok || !data.success || !data.url) {
        throw new Error(data.error ?? "Não foi possível enviar a imagem");
      }

      if (target === "avatar") {
        update("masterAvatar", data.url);
      } else {
        update("masterBannerUrl", data.url);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a imagem");
    } finally {
      setUploadingTarget(null);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (uploadingTarget) {
      setError("Aguarde o término do upload da imagem antes de salvar.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        masterName: form.masterName?.trim() || null,
        masterAvatar: form.masterAvatar?.trim() || null,
        masterBio: form.masterBio?.trim() || null,
        masterBannerUrl: form.masterBannerUrl?.trim() || null,
      };

      const response = await fetch("/api/community/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Não foi possível salvar o perfil");
      }

      onSaved(data.profile);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o perfil");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={save}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-secondary-border bg-secondary-card p-6 text-secondary-pure shadow-2xl space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-secondary-border pb-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-secondary-pure">
            <Pencil className="h-5 w-5 text-accent" aria-hidden="true" />
            Editar Perfil de Mestre
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-secondary-muted transition-colors hover:bg-dominant-container hover:text-secondary-pure"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Campos */}
        <div className="space-y-4 pt-1">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary-muted">
              <User className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Nome de Mestre / Handle
            </label>
            <input
              type="text"
              maxLength={100}
              placeholder="Ex: Gandalf, o Cinzento"
              value={form.masterName ?? ""}
              onChange={(e) => update("masterName", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-2 text-sm text-secondary-pure placeholder-secondary-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            />
          </div>

          {/* Avatar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary-muted">
                <ImageIcon className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                Avatar do Mestre
              </label>
              <div className="inline-flex rounded-lg border border-secondary-border bg-dominant-deep p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAvatarMode("url")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    avatarMode === "url"
                      ? "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                  <span>URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAvatarMode("upload")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    avatarMode === "upload"
                      ? "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Upload</span>
                </button>
              </div>
            </div>

            {avatarMode === "upload" ? (
              <div className="flex items-center gap-3 rounded-lg border border-secondary-border bg-dominant-deep p-3">
                {form.masterAvatar ? (
                  <img
                    src={form.masterAvatar}
                    alt="Prévia do avatar"
                    className="h-12 w-12 shrink-0 rounded-full border border-secondary-border object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-secondary-border bg-secondary-card text-secondary-muted">
                    <ImageIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-secondary-border bg-secondary-card px-3 py-1.5 text-xs font-semibold text-secondary-pure hover:bg-dominant-container transition-colors">
                    {uploadingTarget === "avatar" ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                        <span>Enviando avatar...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        <span>{form.masterAvatar ? "Trocar avatar" : "Enviar avatar"}</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingTarget !== null}
                      className="sr-only"
                      data-testid="master-avatar-upload-input"
                      onChange={(e) => handleImageUpload("avatar", e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <p className="text-[11px] text-secondary-muted">JPG, PNG ou WEBP</p>
                </div>
                {form.masterAvatar && (
                  <button
                    type="button"
                    onClick={() => update("masterAvatar", "")}
                    aria-label="Remover avatar"
                    className="rounded-lg p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <input
                type="text"
                maxLength={500}
                placeholder="https://exemplo.com/avatar.jpg ou /api/uploads/..."
                value={form.masterAvatar ?? ""}
                onChange={(e) => update("masterAvatar", e.target.value)}
                className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-2 text-sm text-secondary-pure placeholder-secondary-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            )}
          </div>

          {/* Banner */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary-muted">
                <ImageIcon className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                Banner de Capa
              </label>
              <div className="inline-flex rounded-lg border border-secondary-border bg-dominant-deep p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBannerMode("url")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    bannerMode === "url"
                      ? "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                  <span>URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBannerMode("upload")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                    bannerMode === "upload"
                      ? "bg-accent text-white"
                      : "text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Upload</span>
                </button>
              </div>
            </div>

            {bannerMode === "upload" ? (
              <div className="space-y-2 rounded-lg border border-secondary-border bg-dominant-deep p-3">
                {form.masterBannerUrl && (
                  <img
                    src={form.masterBannerUrl}
                    alt="Prévia do banner"
                    className="h-20 w-full rounded-md border border-secondary-border object-cover"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-secondary-border bg-secondary-card px-3 py-1.5 text-xs font-semibold text-secondary-pure hover:bg-dominant-container transition-colors">
                    {uploadingTarget === "banner" ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                        <span>Enviando banner...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        <span>{form.masterBannerUrl ? "Trocar banner" : "Enviar banner"}</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingTarget !== null}
                      className="sr-only"
                      data-testid="master-banner-upload-input"
                      onChange={(e) => handleImageUpload("banner", e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {form.masterBannerUrl && (
                    <button
                      type="button"
                      onClick={() => update("masterBannerUrl", "")}
                      aria-label="Remover banner"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-secondary-muted hover:bg-dominant-container hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <input
                type="text"
                maxLength={500}
                placeholder="https://exemplo.com/banner.jpg ou /api/uploads/..."
                value={form.masterBannerUrl ?? ""}
                onChange={(e) => update("masterBannerUrl", e.target.value)}
                className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-2 text-sm text-secondary-pure placeholder-secondary-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            )}
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-secondary-muted">
              <AlignLeft className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Biografia / Descrição (máx. 500 caracteres)
            </label>
            <textarea
              maxLength={500}
              rows={4}
              placeholder="Conte sobre suas campanhas, estilo de jogo e mundos..."
              value={form.masterBio ?? ""}
              onChange={(e) => update("masterBio", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-2 text-sm text-secondary-pure placeholder-secondary-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent resize-none"
            />
            <div className="mt-1 text-right text-[11px] text-secondary-muted">
              {(form.masterBio ?? "").length} / 500
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-800/50 bg-red-950/30 p-2.5 text-xs text-red-400">
            {error}
          </div>
        )}

        {/* Ações */}
        <div className="flex justify-end gap-3 pt-2 border-t border-secondary-border">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-secondary-border bg-dominant-deep px-4 py-2 text-xs font-medium text-secondary-muted transition-colors hover:bg-dominant-container hover:text-secondary-pure"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || uploadingTarget !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white shadow-md transition-colors hover:bg-accent-vibrant disabled:opacity-50"
          >
            {saving ? "Salvando..." : "Salvar Alterações"}
          </button>
        </div>
      </form>
    </div>
  );
}
