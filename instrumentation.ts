export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;

  const { dispatchDueSessionReminders } = await import("@/lib/server/push-notifications");
  const run = () =>
    dispatchDueSessionReminders().catch((error) => {
      console.error("Falha ao verificar lembretes de sessão", error);
    });

  // The database claim is atomic, so multiple Next.js workers cannot send the same reminder.
  const timer = setInterval(run, 30_000);
  timer.unref?.();
  void run();
}
