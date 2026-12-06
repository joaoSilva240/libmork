import { render, screen, waitFor, act } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { SessionLog } from "../SessionLog";
import type { RollDataPayload } from "@/context/SocketContext";
import type { CampaignLog } from "@/types";

let rollHandler: ((roll: RollDataPayload) => void) | null = null;

vi.mock("@/context/SocketContext", () => ({
  useSocket: () => ({
    isConnected: true,
    subscribeCampaignLogCreated: () => () => {},
    subscribeCampaignLogUpdated: () => () => {},
    subscribeDiceRoll: (callback: (roll: RollDataPayload) => void) => {
      rollHandler = callback;
      return () => {
        rollHandler = null;
      };
    },
    broadcastCampaignLogUpdate: vi.fn(),
  }),
}));

const campaignId = "camp-123";

function makeLog(overrides: Partial<CampaignLog> & { id: string }): CampaignLog {
  return {
    campaignId,
    actorType: "character",
    actorId: "actor-1",
    actorName: "Hero",
    action: "roll_result",
    description: "Hero rolou 1d20+3",
    payload: {},
    createdById: "user-1",
    createdAt: new Date("2026-11-03T10:00:00Z"),
    ...overrides,
  };
}

async function renderWithLogs(logs: CampaignLog[]) {
  global.fetch = vi.fn().mockImplementation(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ data: logs }),
    } as Response),
  );

  render(<SessionLog campaignId={campaignId} />);

  await waitFor(() => {
    expect(screen.getByTestId("filter-all")).toBeInTheDocument();
  });
}

describe("SessionLog — badge de grau de sucesso (PF2e)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollHandler = null;
  });

  it.each([
    ["critical_success", "Sucesso Crítico"],
    ["success", "Sucesso"],
    ["failure", "Falha"],
    ["critical_failure", "Falha Crítica"],
  ])("exibe o rótulo %s como %s na entrada de rolagem", async (degree, label) => {
    await renderWithLogs([
      makeLog({
        id: "log-1",
        payload: { rollExpression: "1d20+3", result: 18, degree },
      }),
    ]);

    const badge = await screen.findByTestId("roll-degree");
    expect(badge).toHaveTextContent(label);
  });

  it("não exibe badge quando a entrada de rolagem não tem degree", async () => {
    await renderWithLogs([
      makeLog({
        id: "log-1",
        payload: { rollExpression: "1d20+3", result: 18 },
      }),
    ]);

    await waitFor(() => {
      expect(screen.getByTestId("die-value")).toHaveTextContent("18");
    });
    expect(screen.queryByTestId("roll-degree")).not.toBeInTheDocument();
  });

  it("não exibe badge para eventos que não são rolagem", async () => {
    await renderWithLogs([
      makeLog({
        id: "log-1",
        action: "system_note",
        description: "Nota do mestre",
        payload: { degree: "success" },
      }),
    ]);

    await waitFor(() => {
      expect(screen.getByText("Nota do mestre")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("roll-degree")).not.toBeInTheDocument();
  });

  it("exibe o badge na rolagem ao vivo recebida pelo socket", async () => {
    await renderWithLogs([]);

    await waitFor(() => {
      expect(rollHandler).toBeTypeOf("function");
    });

    act(() => {
      rollHandler?.({
        campaignId,
        actorName: "Thora",
        rollType: "pericia",
        formula: "1d20 + 3",
        result: 18,
        timestamp: new Date("2026-11-03T12:00:00Z").toISOString(),
        degree: "critical_success",
      } as RollDataPayload);
    });

    const badge = await screen.findByTestId("roll-degree");
    expect(badge).toHaveTextContent("Sucesso Crítico");
  });
});
