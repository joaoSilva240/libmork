"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  Eye,
  Loader2,
  MoreVertical,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { ToastContainer } from "@/components/ui/Toast";

type ShareKind = "view" | "acquire";
type ToastType = "error" | "success" | "info" | "warning";

type ShareLinkData = {
  id: string;
  characterId: string;
  token: string;
  kind: ShareKind;
  revoked: boolean;
  createdAt: string;
  url: string;
};

type ToastItem = {
  id: string;
  message: string;
  type: ToastType;
};

const SHARE_KIND_META: Record<
  ShareKind,
  {
    label: string;
    tooltip: string;
    copiedToast: string;
    generatedAndCopiedToast: string;
    Icon: LucideIcon;
  }
> = {
  view: {
    label: "Leitura pública",
    tooltip:
      "Link público (somente leitura) para qualquer pessoa visualizar a apresentação do personagem.",
    copiedToast: "Link de visualização copiado!",
    generatedAndCopiedToast: "Link de visualização gerado e copiado!",
    Icon: Eye,
  },
  acquire: {
    label: "Aquisição",
    tooltip:
      "Link de aquisição para outro jogador clonar uma cópia independente deste personagem.",
    copiedToast: "Link de aquisição copiado!",
    generatedAndCopiedToast: "Link de aquisição gerado e copiado!",
    Icon: CopyPlus,
  },
};

function useShareLinkState(
  characterId: string,
  kind: ShareKind,
  notify: (message: string, type?: ToastType) => void,
) {
  const [link, setLink] = useState<ShareLinkData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearCopyTimer();
    };
  }, [clearCopyTimer]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    (async () => {
      try {
        const response = await fetch(`/api/characters/${characterId}/share?kind=${kind}`, {
          credentials: "include",
        });
        const data = await response.json();

        if (cancelled) return;

        if (!response.ok) {
          notify(data.error || "Erro ao carregar link de compartilhamento.", "error");
          return;
        }

        setLink(data.data);
      } catch {
        if (!cancelled) {
          notify("Erro de conexão ao carregar link.", "error");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [characterId, kind, notify]);

  const markCopied = useCallback(() => {
    clearCopyTimer();
    setCopied(true);
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  }, [clearCopyTimer]);

  const copyToClipboard = useCallback(async (url: string): Promise<boolean> => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return false;
    }
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleCopyOrGenerate = useCallback(async () => {
    if (isLoading || isGenerating || isRevoking) return;

    const meta = SHARE_KIND_META[kind];

    if (link) {
      const ok = await copyToClipboard(link.url);
      if (ok) {
        markCopied();
        notify(meta.copiedToast, "success");
      } else {
        notify("Não foi possível copiar automaticamente. Tente novamente.", "error");
      }
      return;
    }

    setIsGenerating(true);
    try {
      const response = await fetch(`/api/characters/${characterId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ kind }),
      });
      const data = await response.json();

      if (!response.ok || !data.data) {
        notify(data.error || "Erro ao gerar link de compartilhamento.", "error");
        return;
      }

      const generated = data.data as ShareLinkData;
      setLink(generated);

      const ok = await copyToClipboard(generated.url);
      if (ok) {
        markCopied();
        notify(meta.generatedAndCopiedToast, "success");
      } else {
        notify("Link gerado! Clique novamente para copiar.", "info");
      }
    } catch {
      notify("Erro de conexão ao gerar link.", "error");
    } finally {
      setIsGenerating(false);
    }
  }, [
    characterId,
    copyToClipboard,
    isGenerating,
    isLoading,
    isRevoking,
    kind,
    link,
    markCopied,
    notify,
  ]);

  const handleRevoke = useCallback(async (): Promise<boolean> => {
    if (!link || isRevoking || isGenerating) return false;

    setIsRevoking(true);
    try {
      const response = await fetch(`/api/characters/${characterId}/share?kind=${kind}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok) {
        notify(data.error || "Erro ao revogar link.", "error");
        return false;
      }

      clearCopyTimer();
      setCopied(false);
      setLink(null);
      notify("Link revogado com sucesso.", "info");
      return true;
    } catch {
      notify("Erro de conexão ao revogar link.", "error");
      return false;
    } finally {
      setIsRevoking(false);
    }
  }, [characterId, clearCopyTimer, isGenerating, isRevoking, kind, link, notify]);

  return {
    link,
    isLoading,
    isBusy: isLoading || isGenerating || isRevoking,
    isGenerating,
    isRevoking,
    copied,
    handleCopyOrGenerate,
    handleRevoke,
  };
}

function ShareActionItem({
  characterId,
  kind,
  isMenuOpen,
  onOpenMenu,
  onCloseMenu,
  notify,
}: {
  characterId: string;
  kind: ShareKind;
  isMenuOpen: boolean;
  onOpenMenu: () => void;
  onCloseMenu: () => void;
  notify: (message: string, type?: ToastType) => void;
}) {
  const {
    link,
    isBusy,
    isGenerating,
    isRevoking,
    copied,
    handleCopyOrGenerate,
    handleRevoke,
  } = useShareLinkState(characterId, kind, notify);

  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMenuOpen) {
      setConfirmingRevoke(false);
      return;
    }

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onCloseMenu();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseMenu();
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen, onCloseMenu]);

  const meta = SHARE_KIND_META[kind];
  const Icon = meta.Icon;
  const tooltipId = `share-tooltip-${kind}`;

  const renderPrimaryIcon = () => {
    if (isBusy) {
      return <Loader2 size={16} className="animate-spin text-accent" aria-hidden="true" />;
    }
    if (copied) {
      return <Check size={16} className="text-emerald-400" aria-hidden="true" />;
    }
    return <Icon size={16} aria-hidden="true" />;
  };

  const handleOpenInNewTab = () => {
    if (!link) return;
    window.open(link.url, "_blank", "noopener,noreferrer");
    onCloseMenu();
  };

  const handleConfirmRevoke = async () => {
    const revoked = await handleRevoke();
    if (revoked) {
      onCloseMenu();
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-0.5">
      <div className="group relative flex items-center">
        <button
          type="button"
          data-testid={`share-${kind}-action`}
          data-copied={copied ? "true" : "false"}
          data-active={link ? "true" : "false"}
          disabled={isBusy}
          onClick={() => void handleCopyOrGenerate()}
          onContextMenu={(event) => {
            event.preventDefault();
            onOpenMenu();
          }}
          title={meta.tooltip}
          aria-label={
            link
              ? `Copiar link de ${meta.label.toLowerCase()}`
              : `Gerar e copiar link de ${meta.label.toLowerCase()}`
          }
          aria-describedby={tooltipId}
          className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-secondary-border bg-secondary-input/60 text-secondary-offwhite transition-colors hover:border-accent-vibrant hover:bg-dominant-container hover:text-secondary-pure focus:outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          {renderPrimaryIcon()}
          {link && !copied && !isBusy && (
            <span
              data-testid={`share-${kind}-active-dot`}
              aria-hidden="true"
              className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent"
            />
          )}
        </button>

        {!isMenuOpen && (
          <span
            id={tooltipId}
            role="tooltip"
            className="pointer-events-none absolute bottom-full right-0 z-20 mb-2 w-56 rounded-md border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-[11px] leading-snug text-secondary-pure opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
          >
            <span className="block font-semibold text-accent">{meta.label}</span>
            <span className="text-secondary-muted">{meta.tooltip}</span>
          </span>
        )}
      </div>

      <button
        type="button"
        data-testid={`share-${kind}-menu-trigger`}
        aria-label={`Opções do link de ${meta.label.toLowerCase()}`}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        onClick={() => (isMenuOpen ? onCloseMenu() : onOpenMenu())}
        className="flex h-8 w-6 items-center justify-center rounded-md text-secondary-muted transition-colors hover:bg-dominant-container hover:text-secondary-pure focus:outline-none focus:ring-2 focus:ring-accent"
      >
        <MoreVertical size={14} aria-hidden="true" />
      </button>

      {isMenuOpen && (
        <div
          role="menu"
          aria-label={`Ações de ${meta.label}`}
          data-testid={`share-${kind}-menu`}
          className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-lg border border-secondary-border bg-secondary-card p-1.5 shadow-xl"
        >
          <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
            {meta.label}
          </p>

          <button
            type="button"
            role="menuitem"
            data-testid={`share-${kind}-menu-copy`}
            disabled={isBusy}
            onClick={() => {
              void handleCopyOrGenerate();
              onCloseMenu();
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-secondary-pure transition-colors hover:bg-dominant-container disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Copy size={14} className="text-secondary-muted" aria-hidden="true" />
            <span>{link ? "Copiar link" : isGenerating ? "Gerando..." : "Gerar e copiar link"}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid={`share-${kind}-menu-open`}
            disabled={!link || isBusy}
            onClick={handleOpenInNewTab}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-secondary-pure transition-colors hover:bg-dominant-container disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ExternalLink size={14} className="text-secondary-muted" aria-hidden="true" />
            <span>Abrir em nova aba</span>
          </button>

          {!confirmingRevoke ? (
            <button
              type="button"
              role="menuitem"
              data-testid={`share-${kind}-menu-revoke`}
              disabled={!link || isBusy}
              onClick={() => setConfirmingRevoke(true)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-red-400 transition-colors hover:bg-red-950/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Revogar link</span>
            </button>
          ) : (
            <div
              data-testid={`share-${kind}-revoke-confirm-box`}
              className="mt-1 rounded-md border border-red-800/60 bg-red-950/30 p-2"
            >
              <p className="mb-1.5 text-[11px] font-medium text-red-300">
                Revogar link ativo?
              </p>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  data-testid={`share-${kind}-menu-revoke-cancel`}
                  disabled={isRevoking}
                  onClick={() => setConfirmingRevoke(false)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure"
                >
                  <X size={12} aria-hidden="true" />
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid={`share-${kind}-menu-revoke-confirm`}
                  disabled={isRevoking}
                  onClick={() => void handleConfirmRevoke()}
                  className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {isRevoking ? "Revogando..." : "Confirmar"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ShareLink({ characterId }: { characterId: string }) {
  const [openMenuKind, setOpenMenuKind] = useState<ShareKind | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, type: ToastType = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <>
      <div
        data-testid="share-actions-bar"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-secondary-border bg-secondary-card/80 px-3 py-2"
      >
        <span className="text-xs font-medium text-secondary-muted">Compartilhar</span>
        <div className="flex items-center gap-1.5">
          <ShareActionItem
            characterId={characterId}
            kind="view"
            isMenuOpen={openMenuKind === "view"}
            onOpenMenu={() => setOpenMenuKind("view")}
            onCloseMenu={() => setOpenMenuKind(null)}
            notify={notify}
          />
          <ShareActionItem
            characterId={characterId}
            kind="acquire"
            isMenuOpen={openMenuKind === "acquire"}
            onOpenMenu={() => setOpenMenuKind("acquire")}
            onCloseMenu={() => setOpenMenuKind(null)}
            notify={notify}
          />
        </div>
      </div>

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </>
  );
}
