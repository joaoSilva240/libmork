"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { PushNotificationSettings } from "./PushNotificationSettings";

type Entry = { id: string; title: string; body: string; url: string; createdAt: string };

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState("");
  async function show() {
    setOpen(true);
    setStatus("Carregando notificações...");
    try {
      const response = await fetch("/api/notifications", {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setEntries(result.data);
      setStatus(result.data.length ? "" : "Nenhuma notificação por enquanto.");
    } catch {
      setStatus("Não foi possível carregar o histórico. Feche e tente novamente.");
    }
  }
  return (
    <>
      <button
        type="button"
        aria-label="Notificações"
        onClick={() => void show()}
        className="inline-flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-full p-2 sm:p-2.5 text-accent hover:bg-dominant-container transition-colors cursor-pointer touch-manipulation"
      >
        <Bell className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
      </button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        ariaLabel="Notificações"
        className="max-w-lg rounded-2xl border border-secondary-border bg-secondary-card shadow-2xl"
      >
        <Modal.Header className="flex items-center justify-between border-b border-secondary-border p-4">
          <h2 className="text-base font-bold text-secondary-pure">Notificações</h2>
          <Modal.CloseButton className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure" />
        </Modal.Header>
        <Modal.Body className="space-y-4 p-4">
          <PushNotificationSettings />
          <h3 className="font-semibold text-secondary-pure">Histórico</h3>
          {status && (
            <p role="status" className="text-sm text-secondary-muted">
              {status}
            </p>
          )}
          {entries.map((entry) => (
            <a
              key={entry.id}
              href={entry.url}
              className="block rounded-lg border border-secondary-border p-3 break-words hover:bg-dominant-container/60 transition-colors"
            >
              <strong className="text-secondary-pure">{entry.title}</strong>
              <p className="text-sm text-secondary-offwhite">{entry.body}</p>
              <time className="text-xs text-secondary-muted">
                {new Date(entry.createdAt).toLocaleString("pt-BR")}
              </time>
            </a>
          ))}
        </Modal.Body>
        <Modal.Footer className="border-t border-secondary-border p-4">
          <LogoutButton />
        </Modal.Footer>
      </Modal>
    </>
  );
}
