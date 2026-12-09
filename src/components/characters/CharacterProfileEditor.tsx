"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/client/csrf";
import type { CharacterHub } from "@/lib/server/character-share-service";

type Field = "description" | "name" | "imageUrl" | "bannerUrl";
const fields: { id: Field; label: string }[] = [
  { id: "description", label: "Biografia" },
  { id: "name", label: "Nome" },
  { id: "imageUrl", label: "Avatar" },
  { id: "bannerUrl", label: "Banner" },
];

export function CharacterProfileEditor({
  character,
  onClose,
  onSaved,
}: {
  character: CharacterHub;
  onClose: () => void;
  onSaved: (patch: Partial<CharacterHub>) => void;
}) {
  const [field, setField] = useState<Field>("description");
  const [draft, setDraft] = useState(character.description ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"link" | "upload">("link");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const image = field === "imageUrl" || field === "bannerUrl";
  function select(next: Field) {
    setField(next);
    setDraft(character[next] ?? "");
    setFile(null);
    setError("");
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      let response: Response;
      if (image && mode === "upload") {
        if (!file) throw new Error("Selecione uma imagem.");
        const body = new FormData();
        body.append("image", file);
        body.append("target", field === "bannerUrl" ? "banner" : "avatar");
        response = await apiFetch(`/api/characters/${character.id}/image`, {
          method: "POST",
          body,
        });
      } else {
        response = await apiFetch(`/api/characters/${character.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [field]: image ? draft.trim() || null : draft.trim() }),
        });
      }
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.error ?? "Não foi possível salvar.");
      onSaved({ [field]: result.data[field] });
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      isOpen
      onClose={() => {
        if (!busy) onClose();
      }}
      ariaLabel="Editar personagem"
      className="max-w-md rounded-xl border border-secondary-border bg-secondary-card"
    >
      <Modal.Header className="flex items-center justify-between border-b border-secondary-border p-4">
        <h2 className="font-bold text-secondary-pure">Editar personagem</h2>
        <Modal.CloseButton
          disabled={busy}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure"
        />
      </Modal.Header>
      <form onSubmit={save} className="flex min-h-0 flex-col">
        <Modal.Body className="space-y-4 p-4">
          <div role="tablist" aria-label="Campo do personagem" className="grid grid-cols-4 gap-1">
            {fields.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={field === item.id}
                disabled={busy}
                onClick={() => select(item.id)}
                className={`min-h-[40px] truncate rounded-lg px-1.5 py-2 text-xs font-semibold sm:px-2 touch-manipulation cursor-pointer ${
                  field === item.id
                    ? "bg-accent text-white"
                    : "bg-secondary-input text-secondary-muted hover:text-secondary-pure"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {image && (
            <div className="flex gap-2">
              {(
                [
                  ["link", "Link"],
                  ["upload", "Upload"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  disabled={busy}
                  onClick={() => setMode(id)}
                  className={`rounded-lg border px-4 py-2 text-sm ${mode === id ? "border-accent text-accent" : "border-secondary-border"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <label className="block space-y-2 text-sm">
            <span>{fields.find((item) => item.id === field)?.label}</span>
            {image && mode === "upload" ? (
              <input
                key={field}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full text-base"
              />
            ) : field === "description" ? (
              <textarea
                data-testid="bio-textarea"
                value={draft}
                maxLength={2000}
                rows={6}
                onChange={(e) => setDraft(e.target.value)}
                disabled={busy}
                className="w-full rounded-lg border border-secondary-border bg-secondary-input p-3 text-base"
              />
            ) : (
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                type={image ? "url" : "text"}
                required={!image}
                minLength={image ? undefined : 2}
                maxLength={image ? 500 : 100}
                disabled={busy}
                placeholder={image ? "https://…" : "Nome do personagem"}
                className="w-full rounded-lg border border-secondary-border bg-secondary-input p-3 text-base"
              />
            )}
          </label>
          {image && mode === "link" && /^https?:\/\//.test(draft) && (
            <img
              src={draft}
              alt="Prévia"
              className={`mx-auto object-cover ${field === "bannerUrl" ? "h-24 w-full rounded-lg" : "h-24 w-24 rounded-full"}`}
            />
          )}
          {image && mode === "upload" && (
            <p className="text-xs text-secondary-muted">JPG, PNG ou WEBP · até 5 MB</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </Modal.Body>
        <Modal.Footer className="flex justify-end gap-2 border-t border-secondary-border p-4">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy} data-testid="save-bio-button">
            {busy ? "Salvando…" : "Salvar"}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}
