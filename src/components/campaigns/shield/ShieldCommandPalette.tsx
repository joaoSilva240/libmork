"use client";

import { useEffect, useMemo, useState, type ComponentType } from "react";
import {
  Boxes,
  Compass,
  ExternalLink,
  Keyboard,
  LayoutGrid,
  MapPin,
  Maximize2,
  Minimize2,
  Music,
  Search,
  Settings,
  SkipForward,
  X,
} from "lucide-react";
import { SCENES, SCENE_ORDER, type ActiveScene } from "@/lib/scenes/sceneConfig";
import type { World } from "@/types";

export type ShieldCommandPaletteProps = {
  isOpen: boolean;
  onClose: () => void;
  isMissing: boolean;
  activeScene: ActiveScene;
  onSelectScene: (next: ActiveScene) => void;
  worlds: World[];
  selectedWorldId: string;
  onSelectWorld: (worldId: string) => void;
  onOpenWorld: (world: { id: string; name: string }) => void;
  isFocusMode: boolean;
  onToggleFocus: () => void;
  isMesaPopped: boolean;
  onTogglePopOut: () => void;
  onToggleJukebox: () => void;
  onOpenLayoutDrawer: () => void;
  onOpenContentOverlay: () => void;
  onOpenSettingsModal: () => void;
  onOpenShortcutsModal: () => void;
  combatActive: boolean;
  onNextTurn: () => void;
};

type CommandCategory = "Cenas" | "Mundos / Locais" | "Ações do Escudo";

type CommandItem = {
  id: string;
  category: CommandCategory;
  label: string;
  keywords: string;
  shortcut?: string;
  badge?: string;
  icon: ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>;
  onRun: () => void;
};

const CATEGORY_ORDER: CommandCategory[] = ["Cenas", "Mundos / Locais", "Ações do Escudo"];

export function ShieldCommandPalette({
  isOpen,
  onClose,
  isMissing,
  activeScene,
  onSelectScene,
  worlds,
  selectedWorldId,
  onSelectWorld,
  onOpenWorld,
  isFocusMode,
  onToggleFocus,
  isMesaPopped,
  onTogglePopOut,
  onToggleJukebox,
  onOpenLayoutDrawer,
  onOpenContentOverlay,
  onOpenSettingsModal,
  onOpenShortcutsModal,
  combatActive,
  onNextTurn,
}: ShieldCommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQuery("");
      setActiveIndex(0);
    }
  }, [isOpen]);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];

    if (!isMissing) {
      SCENE_ORDER.forEach((scene, idx) => {
        const meta = SCENES[scene];
        items.push({
          id: `scene-${scene}`,
          category: "Cenas",
          label: `Cena: ${meta.label}`,
          keywords: `cena ${meta.label} ${scene}`,
          shortcut: `Alt+${idx + 1}`,
          badge: activeScene === scene ? "Ativa" : undefined,
          icon: meta.icon,
          onRun: () => onSelectScene(scene),
        });
      });

      items.push({
        id: "scene-free",
        category: "Cenas",
        label: "Cena: Modo Livre",
        keywords: "cena livre neutro padrao",
        shortcut: "Alt+0",
        badge: activeScene === null ? "Ativa" : undefined,
        icon: Compass,
        onRun: () => onSelectScene(null),
      });
    }

    worlds.forEach((world) => {
      items.push({
        id: `world-select-${world.id}`,
        category: "Mundos / Locais",
        label: `Selecionar: ${world.name}`,
        keywords: `mundo local selecionar ${world.name}`,
        badge: selectedWorldId === world.id ? "Ativo" : undefined,
        icon: MapPin,
        onRun: () => onSelectWorld(world.id),
      });
      items.push({
        id: `world-open-${world.id}`,
        category: "Mundos / Locais",
        label: `Abrir detalhes: ${world.name}`,
        keywords: `mundo local detalhes npcs encontros ${world.name}`,
        icon: ExternalLink,
        onRun: () => onOpenWorld({ id: world.id, name: world.name }),
      });
    });

    if (combatActive) {
      items.push({
        id: "action-next-turn",
        category: "Ações do Escudo",
        label: "Próximo turno do combate",
        keywords: "combate proximo turno avancar",
        shortcut: "Alt+N",
        icon: SkipForward,
        onRun: onNextTurn,
      });
    }

    if (!isMesaPopped) {
      items.push({
        id: "action-focus-mode",
        category: "Ações do Escudo",
        label: isFocusMode ? "Sair do Modo Foco" : "Ativar Modo Foco",
        keywords: "foco tela cheia ocultar laterais mesa",
        shortcut: "Alt+F",
        icon: isFocusMode ? Minimize2 : Maximize2,
        onRun: onToggleFocus,
      });
    }

    items.push({
      id: "action-popout",
      category: "Ações do Escudo",
      label: isMesaPopped ? "Reencaixar Mesa" : "Destacar Mesa em nova janela",
      keywords: "mesa popout janela externa destacar reencaixar",
      icon: isMesaPopped ? Minimize2 : ExternalLink,
      onRun: onTogglePopOut,
    });

    items.push({
      id: "action-jukebox",
      category: "Ações do Escudo",
      label: "Tocar / Pausar Jukebox",
      keywords: "audio musica som jukebox play pause",
      shortcut: "Alt+M",
      icon: Music,
      onRun: onToggleJukebox,
    });

    items.push({
      id: "action-layout",
      category: "Ações do Escudo",
      label: "Layout do Escudo",
      keywords: "layout modulos colunas visibilidade escudo",
      icon: LayoutGrid,
      onRun: onOpenLayoutDrawer,
    });

    if (!isMissing) {
      items.push({
        id: "action-content",
        category: "Ações do Escudo",
        label: "Gerenciar Conteúdo",
        keywords: "conteudo itens magias habilidades npcs mundos",
        icon: Boxes,
        onRun: onOpenContentOverlay,
      });
    }

    items.push({
      id: "action-settings",
      category: "Ações do Escudo",
      label: "Configurações da Campanha",
      keywords: "configuracoes editar campanha tema capa pvp",
      icon: Settings,
      onRun: onOpenSettingsModal,
    });

    items.push({
      id: "action-shortcuts",
      category: "Ações do Escudo",
      label: "Ver atalhos de teclado",
      keywords: "atalhos teclado hotkeys ajuda",
      shortcut: "?",
      icon: Keyboard,
      onRun: onOpenShortcutsModal,
    });

    return items;
  }, [
    activeScene,
    combatActive,
    isFocusMode,
    isMesaPopped,
    isMissing,
    onNextTurn,
    onOpenContentOverlay,
    onOpenLayoutDrawer,
    onOpenSettingsModal,
    onOpenShortcutsModal,
    onOpenWorld,
    onSelectScene,
    onSelectWorld,
    onToggleFocus,
    onToggleJukebox,
    onTogglePopOut,
    selectedWorldId,
    worlds,
  ]);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return commands;
    return commands.filter(
      (item) =>
        item.label.toLowerCase().includes(trimmed) ||
        item.keywords.toLowerCase().includes(trimmed) ||
        item.category.toLowerCase().includes(trimmed),
    );
  }, [commands, query]);

  if (!isOpen) return null;

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  const runItem = (item: CommandItem) => {
    item.onRun();
    onClose();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (filtered.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[safeIndex];
      if (target) runItem(target);
    }
  };

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-16 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        data-testid="shield-command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos do Escudo"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-secondary-border bg-secondary-card text-secondary-pure shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-dominant-border bg-dominant-deep px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-secondary-muted" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Buscar cena, mundo ou ação..."
            aria-label="Buscar comando"
            className="flex-1 bg-transparent text-sm text-secondary-pure placeholder:text-secondary-muted outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar paleta de comandos"
            className="rounded p-1 text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-2">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-secondary-muted">
              Nenhum comando encontrado para &ldquo;{query}&rdquo;.
            </p>
          ) : (
            CATEGORY_ORDER.map((category) => {
              const groupItems = filtered.filter((item) => item.category === category);
              if (groupItems.length === 0) return null;

              return (
                <div key={category} className="space-y-0.5">
                  <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
                    {category}
                  </p>
                  {groupItems.map((item) => {
                    runningIndex += 1;
                    const itemIdx = runningIndex;
                    const isHighlighted = itemIdx === safeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`command-item-${item.id}`}
                        onMouseEnter={() => setActiveIndex(itemIdx)}
                        onClick={() => runItem(item)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isHighlighted
                            ? "bg-accent/20 text-secondary-pure"
                            : "text-secondary-offwhite hover:bg-dominant-container"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon
                            size={14}
                            className={`shrink-0 ${
                              isHighlighted ? "text-accent-hover" : "text-secondary-muted"
                            }`}
                            aria-hidden={true}
                          />
                          <span className="truncate font-medium">{item.label}</span>
                          {item.badge && (
                            <span className="shrink-0 rounded-full bg-accent/20 border border-accent/40 px-1.5 py-0.2 text-[9px] font-bold text-accent-hover">
                              {item.badge}
                            </span>
                          )}
                        </span>
                        {item.shortcut && (
                          <kbd className="shrink-0 rounded border border-secondary-border bg-dominant-deep px-1.5 py-0.5 text-[10px] font-mono text-secondary-muted">
                            {item.shortcut}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
