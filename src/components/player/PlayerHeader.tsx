"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquare, MoreVertical } from "lucide-react";
import { NotificationCenter } from "./NotificationCenter";

export type PlayerNavTab = "community" | "characters" | "campaigns" | "wealth" | "settings";

export const PLAYER_HEADER_OFFSET_CLASS = "pt-[calc(5.25rem+env(safe-area-inset-top,0px))]";

const PLAYER_NAV_ITEMS: ReadonlyArray<readonly [Exclude<PlayerNavTab, "community">, string]> = [
  ["characters", "Meus Personagens"],
  ["campaigns", "Campanhas"],
  ["wealth", "Tesouraria"],
  ["settings", "Configurações"],
];

export interface PlayerHeaderMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  testId?: string;
  ariaLabel?: string;
  ariaExpanded?: boolean;
  tone?: "default" | "accent" | "danger";
  badge?: string;
}

export interface PlayerHeaderProps {
  title: string;
  titleTestId?: string;
  subtitle?: string;
  statusIndicator?: ReactNode;
  backHref?: string;
  backAriaLabel?: string;
  backTitle?: string;
  onBack?: () => void;
  backgroundImageUrl?: string | null;
  backgroundImageTestId?: string;
  pageMenuLabel?: string;
  pageMenuItems?: PlayerHeaderMenuItem[];
  actions?: ReactNode;
  trailingActions?: ReactNode;
  onSelectPlayerTab?: (tab: PlayerNavTab) => void;
  subBar?: ReactNode;
  testId?: string;
}

/**
 * Cabeçalho pai único da Frente do Jogador.
 * Padroniza altura, tipografia, padding, safe-area, sininho de notificações
 * e menu kebab contextual do jogador em todas as rotas `/player/*`.
 */
export function PlayerHeader({
  title,
  titleTestId,
  subtitle,
  statusIndicator,
  backHref,
  backAriaLabel,
  backTitle,
  onBack,
  backgroundImageUrl,
  backgroundImageTestId,
  pageMenuLabel,
  pageMenuItems,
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
              className={`inline-flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] shrink-0 items-center justify-center rounded-lg p-2 transition-colors touch-manipulation ${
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
              className={`inline-flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] shrink-0 items-center justify-center rounded-lg p-2 transition-colors cursor-pointer touch-manipulation ${
                hasBackgroundImage
                  ? "text-white hover:bg-white/15"
                  : "text-secondary-pure hover:bg-dominant-container"
              }`}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h1
                data-testid={titleTestId}
                title={title}
                className={`truncate font-bold leading-tight ${
                  actions || backHref || onBack ? "text-base sm:text-xl" : "text-lg sm:text-xl"
                } ${hasBackgroundImage ? "text-white drop-shadow-sm" : "text-secondary-pure"}`}
              >
                {title}
              </h1>
              {statusIndicator && <span className="shrink-0">{statusIndicator}</span>}
            </div>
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
              className={`inline-flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg p-2 sm:p-2.5 cursor-pointer touch-manipulation ${
                hasBackgroundImage
                  ? "text-white hover:bg-white/15"
                  : "text-secondary-pure hover:bg-dominant-container"
              }`}
            >
              <MoreVertical className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </button>
            {menuOpen && (
              <nav
                id="player-menu"
                aria-label="Menu do jogador"
                className="absolute right-0 top-full z-50 max-h-[calc(100dvh-5.5rem)] min-w-56 overflow-y-auto rounded-xl border border-secondary-border bg-secondary-card p-2 shadow-xl"
              >
                {pageMenuItems && pageMenuItems.length > 0 && (
                  <>
                    <div className="pb-1">
                      <p className="px-3 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
                        {pageMenuLabel ?? "Ações da página"}
                      </p>
                      {pageMenuItems.map((item) => {
                        const toneClass =
                          item.tone === "danger"
                            ? "text-rose-500 hover:bg-rose-500/10 [data-theme-mode=dark]:text-rose-400"
                            : item.tone === "accent"
                              ? "text-accent hover:bg-accent/10"
                              : "text-secondary-pure hover:bg-dominant-container";
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-testid={item.testId}
                            aria-label={item.ariaLabel}
                            aria-expanded={item.ariaExpanded}
                            onClick={() => {
                              setMenuOpen(false);
                              item.onClick();
                            }}
                            className={`flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors cursor-pointer touch-manipulation ${toneClass}`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              {item.icon && <span className="shrink-0">{item.icon}</span>}
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badge && (
                              <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="my-1.5 border-t border-secondary-border" />
                  </>
                )}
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
