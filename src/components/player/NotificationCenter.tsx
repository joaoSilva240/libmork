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
        className="rounded-full p-3 text-accent"
      >
        <Bell className="h-7 w-7" />
      </button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        ariaLabel="Notificações"
        className="max-w-lg bg-secondary-card"
      >
        <Modal.Header className="flex justify-between p-4">
          <h2>Notificações</h2>
          <Modal.CloseButton />
        </Modal.Header>
        <Modal.Body className="space-y-4 p-4">
          <PushNotificationSettings />
          <h3 className="font-semibold">Histórico</h3>
          {status && <p role="status">{status}</p>}
          {entries.map((entry) => (
            <a
              key={entry.id}
              href={entry.url}
              className="block rounded-lg border border-secondary-border p-3"
            >
              <strong>{entry.title}</strong>
              <p>{entry.body}</p>
              <time className="text-xs text-secondary-muted">
                {new Date(entry.createdAt).toLocaleString("pt-BR")}
              </time>
            </a>
          ))}
        </Modal.Body>
        <Modal.Footer className="p-4">
          <LogoutButton />
        </Modal.Footer>
      </Modal>
    </>
  );
}
