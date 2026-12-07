import type { ReactNode } from "react";

export type LmIconProps = {
  size?: number;
  className?: string;
  title?: string;
  viewBox?: string;
  "aria-hidden"?: boolean;
};

export function LmIconBase({
  size = 24,
  className,
  title,
  viewBox = "0 0 128 128",
  "aria-hidden": ariaHidden,
  children,
}: LmIconProps & { children: ReactNode }) {
  const decorative = ariaHidden ?? !title;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={size}
      height={size}
      fill="currentColor"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={decorative ? true : undefined}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}
