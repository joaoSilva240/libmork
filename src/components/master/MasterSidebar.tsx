"use client";

import React, { useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { useDesktopClient } from "@/hooks/useDesktopClient";
import { LmDiceIcon, LmSettingsIcon } from "@/components/icons";
import { LmEmblem } from "@/components/brand/LmEmblem";
import { Library, Globe2, ChevronLeft, ChevronRight, Menu, Server, X, Blocks } from "lucide-react";

const STORAGE_KEY = "libmork-master-sidebar-collapsed";

type NavIcon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export function MasterSidebar() {
  const pathname = usePathname();
  const { isDesktop, disconnectServer } = useDesktopClient();
  const [savedCollapsed, setSavedCollapsed] = useState(false);
  const [shieldOverride, setShieldOverride] = useState<{
    path: string;
    collapsed: boolean;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isInsideShield =
    /^\/master\/campaigns\/[^/]+/.test(pathname ?? "") && pathname !== "/master/campaigns/new";

  // Restaurado pós-hidratação para não divergir do HTML renderizado no servidor
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSavedCollapsed(localStorage.getItem(STORAGE_KEY) === "true");
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  const isCollapsed = isInsideShield
    ? shieldOverride?.path === pathname
      ? shieldOverride.collapsed
      : true
    : savedCollapsed;

  const toggleCollapse = () => {
    if (isInsideShield) {
      setShieldOverride({ path: pathname ?? "", collapsed: !isCollapsed });
      return;
    }
    setSavedCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  };

  const navItems: { label: string; href: string; Icon: NavIcon }[] = [
    {
      label: "Campanhas",
      href: "/master",
      Icon: LmDiceIcon,
    },
    {
      label: "Biblioteca",
      href: "/master/library",
      Icon: Library,
    },
    {
      label: "Sistemas",
      href: "/master/systems",
      Icon: Blocks,
    },
    {
      label: "Comunidade",
      href: "/master/community",
      Icon: Globe2,
    },
    {
      label: "Configurações",
      href: "/master/settings",
      Icon: LmSettingsIcon,
    },
  ];

  const isItemActive = (href: string) =>
    href === "/master"
      ? pathname === "/master" || Boolean(pathname?.startsWith("/master/campaigns"))
      : pathname === href || Boolean(pathname?.startsWith(`${href}/`));

  return (
    <>
      {/* Barra superior responsiva para mobile */}
      <div className="flex md:hidden shrink-0 items-center justify-between border-b border-dominant-border bg-dominant-deep px-3 py-2 text-secondary-offwhite">
        <button
          type="button"
          data-testid="mobile-sidebar-trigger"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Abrir menu de navegação"
          aria-expanded={mobileMenuOpen}
          className="inline-flex items-center justify-center rounded-md p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors cursor-pointer"
        >
          <Menu className="h-5 w-5" aria-hidden={true} />
        </button>
        <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-secondary-pure">
          <LmEmblem size={22} className="shrink-0 text-accent-primary" />
          <span className="truncate">Área do Mestre</span>
        </span>
        <div className="w-8" aria-hidden="true" />
      </div>

      {/* Drawer mobile montado sob demanda */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden bg-black/70 backdrop-blur-[2px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            data-testid="mobile-sidebar-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu do Mestre"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-64 max-w-[80vw] flex-col justify-between border-r border-dominant-border bg-dominant-deep text-secondary-offwhite shadow-2xl"
          >
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-dominant-border p-4">
                <span className="flex min-w-0 items-center gap-2 font-bold text-secondary-pure">
                  <LmEmblem size={28} className="shrink-0 text-accent-primary" />
                  <span className="truncate">Área do Mestre</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu de navegação"
                  className="rounded p-1.5 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden={true} />
                </button>
              </div>
              <nav className="flex flex-col gap-1 p-2">
                {navItems.map((item) => {
                  const isActive = isItemActive(item.href);
                  const Icon = item.Icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${
                        isActive
                          ? "bg-accent/20 text-accent-hover border border-accent/40 font-medium"
                          : "hover:bg-dominant-container text-secondary-muted hover:text-secondary-pure"
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
            <div className="p-4 border-t border-dominant-border flex flex-col gap-2 items-center justify-center">
              {isDesktop && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    disconnectServer();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium hover:bg-dominant-container text-secondary-muted hover:text-secondary-pure transition-colors cursor-pointer"
                  title="Trocar Servidor (Gateway)"
                  aria-label="Trocar Servidor (Gateway)"
                >
                  <Server className="h-4 w-4 shrink-0" aria-hidden={true} />
                  <span className="truncate">Trocar Servidor</span>
                </button>
              )}
              <LogoutButton className="w-full flex items-center justify-center gap-2" />
            </div>
          </div>
        </div>
      )}

      {/* Sidebar Desktop */}
      <aside
        className={`hidden md:flex flex-col justify-between bg-dominant-deep border-r border-dominant-border text-secondary-offwhite transition-all duration-300 ${
          isCollapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="flex flex-col">
          {/* Top Header & Toggle Button */}
          <div className="flex items-center justify-between p-4 border-b border-dominant-border">
            {!isCollapsed && (
              <span className="flex min-w-0 items-center gap-2 font-bold text-secondary-pure">
                <LmEmblem size={28} className="shrink-0 text-accent-primary" />
                <span className="truncate">Área do Mestre</span>
              </span>
            )}
            <button
              onClick={toggleCollapse}
              className="p-1.5 rounded hover:bg-dominant-container text-secondary-muted hover:text-secondary-pure transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ml-auto cursor-pointer"
              title={isCollapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
              aria-label={isCollapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
              aria-expanded={!isCollapsed}
              aria-controls="master-sidebar-nav"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4" aria-hidden={true} />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden={true} />
              )}
            </button>
          </div>

          {/* Navigation Links */}
          <nav id="master-sidebar-nav" className="flex flex-col gap-1 p-2">
            {navItems.map((item) => {
              const isActive = isItemActive(item.href);
              const Icon = item.Icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${
                    isActive
                      ? "bg-accent/20 text-accent-hover border border-accent/40 font-medium"
                      : "hover:bg-dominant-container text-secondary-muted hover:text-secondary-pure"
                  } ${isCollapsed ? "justify-center px-0" : ""}`}
                  title={item.label}
                  aria-label={item.label}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${isActive ? "motion-pop" : ""}`}
                    aria-hidden={true}
                  />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer / Logout */}
        <div className="p-4 border-t border-dominant-border flex flex-col gap-2 items-center justify-center">
          {isDesktop && (
            <button
              type="button"
              onClick={disconnectServer}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium hover:bg-dominant-container text-secondary-muted hover:text-secondary-pure transition-colors cursor-pointer ${
                isCollapsed ? "justify-center px-0" : ""
              }`}
              title="Trocar Servidor (Gateway)"
              aria-label="Trocar Servidor (Gateway)"
            >
              <Server className="h-4 w-4 shrink-0" aria-hidden={true} />
              {!isCollapsed && <span className="truncate">Trocar Servidor</span>}
            </button>
          )}
          {isCollapsed ? (
            <LogoutButton iconOnly={true} />
          ) : (
            <LogoutButton className="w-full flex items-center justify-center gap-2" />
          )}
        </div>
      </aside>
    </>
  );
}
