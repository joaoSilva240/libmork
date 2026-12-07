"use client";

import { MoveDiagonal, MoveHorizontal, MoveVertical } from "lucide-react";
import { useRef, useState, type MouseEvent, type PointerEvent } from "react";

export type ResizeHandlePosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type ResizeHandleVariant = "corner" | "edge-vertical" | "edge-horizontal";

export interface ResizeHandleProps {
  onResize: (deltaX: number, deltaY: number) => void;
  onResizeEnd?: () => void;
  onReset?: () => void;
  direction?: "both" | "horizontal" | "vertical";
  position?: ResizeHandlePosition;
  variant?: ResizeHandleVariant;
  className?: string;
  title?: string;
  "data-testid"?: string;
}

export function ResizeHandle({
  onResize,
  onResizeEnd,
  onReset,
  direction = "both",
  position = "bottom-right",
  variant = "corner",
  className = "",
  title = "Redimensionar",
  "data-testid": testId,
}: ResizeHandleProps) {
  const [isResizing, setIsResizing] = useState(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const pointerId = useRef<number | null>(null);

  const effectiveDirection =
    variant === "edge-vertical"
      ? "horizontal"
      : variant === "edge-horizontal"
        ? "vertical"
        : direction;

  const cursor =
    effectiveDirection === "horizontal"
      ? "cursor-ew-resize"
      : effectiveDirection === "vertical"
        ? "cursor-ns-resize"
        : "cursor-se-resize";

  const Icon =
    effectiveDirection === "horizontal"
      ? MoveHorizontal
      : effectiveDirection === "vertical"
        ? MoveVertical
        : MoveDiagonal;

  const positionClass =
    position === "top-left"
      ? "top-1 left-1"
      : position === "top-right"
        ? "top-1 right-1"
        : position === "bottom-left"
          ? "bottom-1 left-1"
          : "bottom-1 right-1";

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    pointerId.current = event.pointerId;
    lastPoint.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsResizing(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointerId.current !== event.pointerId || !lastPoint.current) return;

    const deltaX = event.clientX - lastPoint.current.x;
    const deltaY = event.clientY - lastPoint.current.y;
    lastPoint.current = { x: event.clientX, y: event.clientY };
    onResize(
      effectiveDirection === "vertical" ? 0 : deltaX,
      effectiveDirection === "horizontal" ? 0 : deltaY,
    );
  };

  const finishResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointerId.current !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pointerId.current = null;
    lastPoint.current = null;
    setIsResizing(false);
    onResizeEnd?.();
  };

  const handleDoubleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!onReset) return;
    event.preventDefault();
    event.stopPropagation();
    onReset();
  };

  if (variant === "edge-vertical") {
    const sideClass =
      position === "top-left" || position === "bottom-left"
        ? "inset-y-2 left-0 w-2"
        : "inset-y-2 right-0 w-2";

    return (
      <button
        type="button"
        aria-label={title}
        title={title}
        data-testid={testId}
        className={`group absolute z-10 flex touch-none select-none items-center justify-center rounded-full transition-colors hover:bg-accent/35 active:bg-accent/60 ${cursor} ${
          isResizing ? "bg-accent/50" : "bg-transparent"
        } ${sideClass} ${className}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        onDoubleClick={handleDoubleClick}
      >
        <span
          aria-hidden="true"
          className={`h-8 w-0.5 rounded-full transition-colors ${
            isResizing ? "bg-accent" : "bg-dominant-border/80 group-hover:bg-accent"
          }`}
        />
      </button>
    );
  }

  if (variant === "edge-horizontal") {
    const edgeClass =
      position === "top-left" || position === "top-right"
        ? "inset-x-2 top-0 h-2"
        : "inset-x-2 bottom-0 h-2";

    return (
      <button
        type="button"
        aria-label={title}
        title={title}
        data-testid={testId}
        className={`group absolute z-10 flex touch-none select-none items-center justify-center rounded-full transition-colors hover:bg-accent/35 active:bg-accent/60 ${cursor} ${
          isResizing ? "bg-accent/50" : "bg-transparent"
        } ${edgeClass} ${className}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        onDoubleClick={handleDoubleClick}
      >
        <span
          aria-hidden="true"
          className={`h-0.5 w-10 rounded-full transition-colors ${
            isResizing ? "bg-accent" : "bg-dominant-border/80 group-hover:bg-accent"
          }`}
        />
      </button>
    );
  }

  const svgRotation =
    position === "top-left"
      ? "rotate-180"
      : position === "bottom-left"
        ? "rotate-90"
        : position === "top-right"
          ? "rotate-270"
          : "";

  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      data-testid={testId}
      className={`absolute z-10 touch-none select-none p-1 text-zinc-500 transition-colors hover:text-zinc-200 active:text-purple-400 ${cursor} ${isResizing ? "text-purple-400" : ""} ${positionClass} ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishResize}
      onPointerCancel={finishResize}
      onDoubleClick={handleDoubleClick}
    >
      <Icon aria-hidden="true" className={`h-3.5 w-3.5 ${svgRotation}`} strokeWidth={1.5} />
    </button>
  );
}
