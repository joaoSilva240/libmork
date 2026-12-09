"use client";

import React, { useState, useRef, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BedIcon } from "@/components/ui/Icons";
import { RestType, REST_OPTIONS, calculateRest } from "@/lib/engine/rest";

const emptySubscribe = () => () => {};

export interface RestPopoverProps {
  currentHp: number;
  maxHp: number;
  currentMana: number;
  maxMana: number;
  vigor: number;
  onSelectRest: (restType: RestType) => Promise<void> | void;
  disabled?: boolean;
}

const REST_TYPE_LIST: RestType[] = ["precarious", "mediocre", "comfortable", "luxurious"];

export function RestPopover({
  currentHp,
  maxHp,
  currentMana,
  maxMana,
  vigor,
  onSelectRest,
  disabled = false,
}: RestPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 0, right: 0 });
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);

  const updatePosition = () => {
    if (triggerButtonRef.current) {
      const rect = triggerButtonRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 8,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }
  };

  // Close on outside click, window resize/scroll, and Escape key
  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

    function handleClickOutside(event: MouseEvent) {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node) &&
        triggerButtonRef.current &&
        !triggerButtonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerButtonRef.current?.focus();
      }
    }

    function handleScrollOrResize() {
      updatePosition();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) {
      updatePosition();
    }
    setIsOpen((prev) => !prev);
  };

  const handleRestSelect = async (restType: RestType) => {
    if (disabled) return;
    setIsOpen(false);
    await onSelectRest(restType);
  };

  return (
    <div className="relative inline-block text-left">
      <button
        ref={triggerButtonRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-label="Descansar personagem"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-secondary-border bg-secondary-card p-2 text-secondary-pure transition-colors hover:bg-dominant-container focus:outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer touch-manipulation"
      >
        <BedIcon className="w-5 h-5" />
      </button>

      {isOpen &&
        mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            {/* Backdrop para capturar cliques fora e evitar cortes em qualquer layout pai */}
            <div
              className="fixed inset-0 z-40 bg-black/40 md:bg-transparent"
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />

            <div
              ref={popoverRef}
              role="menu"
              aria-orientation="vertical"
              style={{
                top: `${coords.top}px`,
                right: `${coords.right}px`,
              }}
              className="fixed z-50 w-72 max-w-[calc(100vw-1rem)] origin-top-right space-y-1 rounded-xl border border-secondary-border bg-secondary-card/95 p-2 shadow-xl backdrop-blur-sm focus:outline-none"
            >
              <div className="border-b border-secondary-border px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-secondary-muted">
                Escolha o tipo de descanso
              </div>

              {REST_TYPE_LIST.map((restType) => {
                const config = REST_OPTIONS[restType];
                const result = calculateRest({
                  currentHp,
                  maxHp,
                  currentMana,
                  maxMana,
                  vigor,
                  restType,
                });

                const isFullyRestored =
                  result.hpRecovered === 0 &&
                  result.manaRecovered === 0 &&
                  currentHp === maxHp &&
                  currentMana === maxMana;

                const recoveryPreview = isFullyRestored
                  ? "HP e MP cheios"
                  : `+${result.hpRecovered} HP, +${result.manaRecovered} MP`;

                return (
                  <button
                    key={restType}
                    role="menuitem"
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRestSelect(restType)}
                    className="group w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-dominant-container focus:bg-dominant-container focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50 cursor-pointer touch-manipulation"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-secondary-pure group-hover:text-accent">
                        {config.label}
                      </span>
                      <span className="rounded border border-secondary-border bg-dominant-deep px-1.5 py-0.5 text-xs text-secondary-muted">
                        {config.fractionLabel}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-emerald-600 [data-theme-mode=dark]:text-emerald-400">
                        {recoveryPreview}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
