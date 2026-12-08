"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Menu, MessageSquare } from "lucide-react";
import { NotificationCenter } from "./NotificationCenter";

export type PlayerNavTab = "community" | "characters" | "campaigns" | "wealth" | "settings";

export const PLAYER_HEADER_OFFSET_CLASS = "pt-[calc(5.25rem+env(safe-area-inset-top,0px))]";

const PLAYER_NAV_ITEMS: ReadonlyArray<readonly [Exclude<PlayerNavTab, "community">, string]> = [
  ["characters", "Meus Personagens"],
  ["campaigns", "Campanhas"],
  ["wealth", "Tesouraria"],
  ["settings", "Configurações"],
];

export interface PlayerHeaderProps {
  title: string;
  titleTestId?: string;
  subtitle?: string;
  backHref?: string;
  backAriaLabel?: string;
  backTitle?: string;
  onBack?: () => void;
  backgroundImageUrl?: string | null;
  backgroundImageTestId?: string;
  actions?: ReactNode;
  trailingActions?: ReactNode;
  onSelectPlayerTab?: (tab: PlayerNavTab) => void;
  subBar?: ReactNode;
  testId?: string;
}

/**
 * Cabeçalho pai único da Frente do Jogador.
 * Padroniza altura, tipografia, padding, safe-area, sininho de notificações
 * e menu do jogador em todas as rotas `/player/*`.
 */
export function PlayerHeader({
  title,
  titleTestId,
  subtitle,
  backHref,
  backAriaLabel,
  backTitle,
  onBack,
  backgroundImageUrl,
  backgroundImageTestId,
  actions,
  trailingActions,
  onSelectPlayerTab,
  subBar,
  testId,
}: PlayerHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const hasBackgroundImage = Boolean(backgroundImageUrl);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleSelectTab = (tab: PlayerNavTab) => {
    onSelectPlayerTab?.(tab);
    setMenuOpen(false);
  };

  return (
    <header
      data-testid={testId}
      className="fixed inset-x-0 top-0 z-40 border-x-0 border-t-0 border-b border-secondary-border bg-secondary-card shadow-md pt-[calc(1rem+env(safe-area-inset-top,0px))] overflow-visible"
    >
      {hasBackgroundImage && backgroundImageUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={backgroundImageUrl}
            alt=""
            data-testid={backgroundImageTestId}
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-gray-950/90 via-gray-950/75 to-gray-950/90 backdrop-blur-[1px]" />
        </div>
      )}

      <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {backHref ? (
            <Link
              href={backHref}
              aria-label={backAriaLabel ?? "Voltar"}
              title={backTitle ?? backAriaLabel ?? "Voltar"}
              className={`shrink-0 rounded-lg p-2 transition-colors ${
                hasBackgroundImage
                  ? "text-white hover:bg-white/15"
                  : "text-secondary-pure hover:bg-dominant-container"
              }`}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label={backAriaLabel ?? "Voltar"}
              title={backTitle ?? backAriaLabel ?? "Voltar"}
              className={`shrink-0 rounded-lg p-2 transition-colors cursor-pointer ${
                hasBackgroundImage
                  ? "text-white hover:bg-white/15"
                  : "text-secondary-pure hover:bg-dominant-container"
              }`}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}

          <div className="min-w-0 flex-1">
            <h1
              data-testid={titleTestId}
              title={title}
              className={`truncate text-xl font-bold leading-tight ${
                hasBackgroundImage ? "text-white drop-shadow-sm" : "text-secondary-pure"
              }`}
            >
              {title}
            </h1>
            {subtitle && (
              <p
                className={`truncate text-xs ${
                  hasBackgroundImage ? "text-gray-200/90 drop-shadow-sm" : "text-secondary-muted"
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
          {actions}
          <NotificationCenter />
          <div ref={menuContainerRef} className="relative">
            <button
              type="button"
              aria-label="Menu do jogador"
              aria-expanded={menuOpen}
              aria-controls="player-menu"
              onClick={() => setMenuOpen((v) => !v)}
              className={`rounded-lg p-3 cursor-pointer ${
                hasBackgroundImage
                  ? "text-white hover:bg-white/15"
                  : "text-secondary-pure hover:bg-dominant-container"
              }`}
            >
              <Menu className="h-6 w-6" aria-hidden="true" />
            </button>
            {menuOpen && (
              <nav
                id="player-menu"
                aria-label="Menu do jogador"
                className="absolute right-0 top-full z-50 min-w-48 rounded-xl border border-secondary-border bg-secondary-card p-2 shadow-xl"
              >
                {onSelectPlayerTab ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSelectTab("community")}
                      className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-secondary-pure hover:bg-dominant-container cursor-pointer"
                    >
                      <MessageSquare className="h-6 w-6" aria-hidden="true" />
                      Chat
                    </button>
                    {PLAYER_NAV_ITEMS.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSelectTab(id)}
                        className="block w-full rounded-lg px-4 py-3 text-left text-secondary-pure hover:bg-dominant-container cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <Link
                      href="/player?tab=community"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-secondary-pure hover:bg-dominant-container"
                    >
                      <MessageSquare className="h-6 w-6" aria-hidden="true" />
                      Chat
                    </Link>
                    {PLAYER_NAV_ITEMS.map(([id, label]) => (
                      <Link
                        key={id}
                        href={`/player?tab=${id}`}
                        onClick={() => setMenuOpen(false)}
                        className="block w-full rounded-lg px-4 py-3 text-left text-secondary-pure hover:bg-dominant-container"
                      >
                        {label}
                      </Link>
                    ))}
                  </>
                )}
              </nav>
            )}
          </div>
          {trailingActions}
        </div>
      </div>

      {subBar && <div className="relative z-10">{subBar}</div>}
    </header>
  );
}
