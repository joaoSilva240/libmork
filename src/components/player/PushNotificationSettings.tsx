"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";

type PushSettings = { publicKey: string | null; enabled: boolean };

function decodeVapidKey(value: string) {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  const decoded = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (char) => char.charCodeAt(0));
}

export function PushNotificationSettings() {
  const [settings, setSettings] = useState<PushSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/push/subscriptions", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (result?.data) setSettings(result.data as PushSettings);
      })
      .catch(() => setMessage("Não foi possível carregar as configurações de notificações."));
  }, []);

  const toggle = async () => {
    setBusy(true);
    setMessage("");
    try {
      if (!settings?.publicKey) {
        setMessage("Notificações push ainda não estão configuradas no servidor.");
        return;
      }
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        setMessage("Este navegador não oferece suporte a notificações push.");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (settings.enabled && existing) {
        await fetch("/api/push/subscriptions", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: existing.endpoint }),
          credentials: "include",
        });
        await existing.unsubscribe();
        setSettings({ ...settings, enabled: false });
        setMessage("Notificações desativadas neste dispositivo.");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Permissão para notificações não concedida.");
        return;
      }
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(settings.publicKey),
        }));
      const response = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
        credentials: "include",
      });
      if (!response.ok) throw new Error("Não foi possível salvar a inscrição.");
      setSettings({ ...settings, enabled: true });
      setMessage("Notificações ativadas neste dispositivo.");
    } catch {
      setMessage("Não foi possível atualizar as notificações. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-secondary-border bg-dominant-deep/60 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <span className="shrink-0 self-start rounded-lg bg-accent/15 p-2 text-accent sm:self-center">
            {settings?.enabled ? (
              <Bell className="h-5 w-5" aria-hidden="true" />
            ) : (
              <BellOff className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-secondary-pure">Notificações</h2>
            <p className="mt-1 text-sm text-secondary-muted">
              Receba avisos quando uma sessão da sua campanha for lançada e quando uma sessão
              confirmada começar e quando seu personagem receber XP.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={busy || !settings}
          className="flex min-h-[40px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent-hover transition-colors disabled:opacity-50 cursor-pointer touch-manipulation sm:w-auto"
        >
          {busy || !settings ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {settings?.enabled ? "Desativar" : "Ativar"}
        </button>
      </div>
      {message && (
        <p role="status" className="mt-3 text-sm text-secondary-muted">
          {message}
        </p>
      )}
      <p className="mt-3 text-xs text-secondary-muted">
        No iPhone, adicione o Libmork à tela de início antes de ativar as notificações.
      </p>
    </section>
  );
}
