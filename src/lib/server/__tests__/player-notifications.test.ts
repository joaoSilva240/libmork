import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ values: vi.fn(), insert: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { insert: mocks.insert } }));
vi.mock("web-push", () => ({ sendNotification: mocks.send, setVapidDetails: vi.fn() }));
import { sendToUsers, notifyCharacterXp } from "../push-notifications";

describe("histórico de notificações", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    mocks.insert.mockReturnValue({ values: mocks.values });
    mocks.values.mockResolvedValue(undefined);
  });
  it("salva uma entrada por destinatário mesmo sem push configurado", async () => {
    await sendToUsers(["u1", "u1", "u2"], {
      title: "Sessão",
      body: "Nova sessão",
      url: "/player",
      tag: "session-1",
    });
    expect(mocks.values).toHaveBeenCalledWith([
      { userId: "u1", title: "Sessão", body: "Nova sessão", url: "/player" },
      { userId: "u2", title: "Sessão", body: "Nova sessão", url: "/player" },
    ]);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("endereça o XP ao dono com nome e quantidade recebida", async () => {
    await notifyCharacterXp("owner", "character", "Artemis", 50);
    expect(mocks.values).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: "owner",
        title: "XP recebido",
        body: "Artemis recebeu 50 XP.",
      }),
    ]);
  });
});
