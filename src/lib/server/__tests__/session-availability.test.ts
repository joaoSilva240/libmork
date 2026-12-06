import { describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ transaction: vi.fn(), select: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: state }));
import { applyToSession } from "../session-service";

it("atualiza disponibilidade de jogador aceito mesmo sem vagas e preserva a aceitação", async () => {
  const candidate = {
    userId: "player",
    characterId: null,
    availableDays: [],
    preferredStart: null,
    preferredEnd: null,
    allDay: true,
    status: "accepted",
    appliedAt: new Date(),
  };
  const queue = [
    [
      {
        id: "session",
        masterId: "master",
        status: "proposed",
        maxSlots: 1,
        proposedStart: new Date("2026-12-10T12:00:00Z"),
        proposedEnd: new Date("2026-12-12T12:00:00Z"),
      },
    ],
    [{ id: "accepted" }],
    [candidate],
  ];
  const values = vi.fn();
  const conflict = vi.fn();
  const tx = {
    select: () => {
      const result = Promise.resolve(queue.shift());
      const query: any = {
        from: () => query,
        where: () => query,
        for: () => query,
        limit: () => result,
        then: result.then.bind(result),
      };
      return query;
    },
    insert: () => ({
      values: (value: any) => {
        values(value);
        return {
          onConflictDoUpdate: (options: any) => {
            conflict(options);
            return { returning: async () => [{ ...candidate, ...value }] };
          },
        };
      },
    }),
  };
  state.transaction.mockImplementation((fn) => fn(tx));
  state.select.mockReturnValue({
    from: () => ({ where: () => ({ limit: async () => [{ displayName: "Jogador" }] }) }),
  });
  const result = await applyToSession("session", "player", {
    availableDays: ["2026-12-11"],
    preferredStart: "18:00",
    preferredEnd: "22:00",
  });
  expect(result.status).toBe("accepted");
  expect(result.availableDays).toEqual(["2026-12-11"]);
  expect(conflict).toHaveBeenCalledWith(
    expect.objectContaining({
      set: expect.objectContaining({
        status: "accepted",
        preferredStart: "18:00",
        preferredEnd: "22:00",
        allDay: false,
      }),
    }),
  );
});
