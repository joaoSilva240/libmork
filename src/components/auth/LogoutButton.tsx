"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { LmLogoutIcon } from "@/components/icons";

interface LogoutButtonProps {
  iconOnly?: boolean;
  collapsed?: boolean;
  className?: string;
}

export function LogoutButton({ iconOnly, collapsed, className = "" }: LogoutButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const isIconOnly = iconOnly ?? collapsed ?? false;

  const handleLogout = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      window.location.href = "/login";
    } catch {
      setIsLoading(false);
    }
  };

  const defaultClasses = isIconOnly
    ? "p-2 font-medium"
    : "px-4 py-2 font-medium flex items-center justify-center gap-2";

  return (
    <Button
      onClick={handleLogout}
      disabled={isLoading}
      isLoading={isLoading}
      variant="danger"
      className={`${defaultClasses} ${className}`.trim()}
      title="Sair"
      aria-label="Sair"
    >
      {isIconOnly ? (
        <LmLogoutIcon size={16} />
      ) : (
        <>
          <LmLogoutIcon size={16} />
          <span>Sair</span>
        </>
      )}
    </Button>
  );
}
