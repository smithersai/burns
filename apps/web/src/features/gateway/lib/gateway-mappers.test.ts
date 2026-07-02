import { afterEach, describe, expect, it } from "bun:test"

import {
  mapGatewayApprovalToApproval,
  mapGatewayRunEventToRunEvent,
  mapGatewayRunToRun,
  normalizeGatewayRunStatus,
} from "./gateway-mappers"

const originalDateNow = Date.now

afterEach(() => {
  Date.now = originalDateNow
})

describe("gateway mappers", () => {
  it("normalizes latest Smithers run states into Burns statuses", () => {
    expect(normalizeGatewayRunStatus("awaiting_approval")).toBe("waiting-approval")
    expect(normalizeGatewayRunStatus("waiting for event")).toBe("waiting-event")
    expect(normalizeGatewayRunStatus("sleeping")).toBe("waiting-timer")
    expect(normalizeGatewayRunStatus("retrying")).toBe("recovering")
    expect(normalizeGatewayRunStatus("resumed")).toBe("continued")
    expect(normalizeGatewayRunStatus("done")).toBe("finished")
    expect(normalizeGatewayRunStatus("errored")).toBe("failed")
    expect(normalizeGatewayRunStatus("canceled")).toBe("cancelled")
  })

  it("maps Gateway run rows with workflow keys, timestamp milliseconds, and summary aliases", () => {
    const run = mapGatewayRunToRun("workspace-1", {
      runId: "run-1",
      workflowKey: "ticket-triage",
      workflowName: "Ticket triage",
      runState: {
        key: "waiting-event",
      },
      startedAtMs: Date.parse("2026-07-02T12:00:00.000Z"),
      finishedAtMs: Date.parse("2026-07-02T12:03:00.000Z"),
      summary: {
        done: "3",
        active: 2,
        "waiting-event": "1",
      },
    })

    expect(run).toEqual({
      id: "run-1",
      workspaceId: "workspace-1",
      workflowId: "ticket-triage",
      workflowName: "Ticket triage",
      status: "waiting-event",
      startedAt: "2026-07-02T12:00:00.000Z",
      finishedAt: "2026-07-02T12:03:00.000Z",
      summary: {
        finished: 3,
        inProgress: 2,
        pending: 1,
      },
    })
  })

  it("maps Gateway approval rows into pending Burns approvals with wait age", () => {
    Date.now = () => Date.parse("2026-07-02T12:10:00.000Z")

    const approval = mapGatewayApprovalToApproval("workspace-1", {
      runId: "run-2",
      nodeId: "deploy",
      iteration: 4,
      requestTitle: "Deploy gate",
      requestSummary: "Review release evidence",
      requestedAtMs: Date.parse("2026-07-02T12:00:00.000Z"),
    } as never)

    expect(approval).toMatchObject({
      id: "workspace-1:run-2:deploy:4",
      workspaceId: "workspace-1",
      runId: "run-2",
      nodeId: "deploy",
      label: "Deploy gate",
      status: "pending",
      waitMinutes: 10,
      note: "Review release evidence",
    })
  })

  it("unwraps nested Gateway event payloads into Burns run events", () => {
    const event = mapGatewayRunEventToRunEvent(
      {
        runId: "outer-run",
        seq: 99,
        event: "node.output",
        payload: {
          seq: 12,
          runId: "outer-run",
          payload: {
            runId: "inner-run",
            seq: 7,
            type: "task.output",
            timestampMs: Date.parse("2026-07-02T12:11:00.000Z"),
            nodeId: "collect",
            message: "collected context",
          },
        },
      } as never,
      "fallback-run"
    )

    expect(event).toEqual({
      seq: 7,
      runId: "inner-run",
      type: "task.output",
      timestamp: "2026-07-02T12:11:00.000Z",
      nodeId: "collect",
      message: "collected context",
      rawPayload: {
        runId: "inner-run",
        seq: 7,
        type: "task.output",
        timestampMs: Date.parse("2026-07-02T12:11:00.000Z"),
        nodeId: "collect",
        message: "collected context",
      },
    })
  })
})
