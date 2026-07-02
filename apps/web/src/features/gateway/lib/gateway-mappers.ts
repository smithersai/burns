import type { Approval, Run, RunEvent, RunStatus } from "@burns/shared"
import type {
  GatewayApprovalRow,
  GatewayRunEventRow,
  GatewayRunRow,
  GatewayRunSummaryRow,
} from "@smithers-orchestrator/gateway-client"

const EPOCH_ISO_TIMESTAMP = "1970-01-01T00:00:00.000Z"

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function asString(value: unknown) {
  return typeof value === "string" ? value : undefined
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return undefined
}

function asIsoTimestamp(value: unknown) {
  const numericValue = asNumber(value)
  if (numericValue === undefined) {
    return undefined
  }

  const timestamp = new Date(numericValue).toISOString()
  return Number.isNaN(Date.parse(timestamp)) ? undefined : timestamp
}

export function normalizeGatewayRunStatus(value: unknown): RunStatus {
  const status = asString(value)
    ?.toLowerCase()
    .trim()
    .replaceAll("_", "-")
    .replaceAll(" ", "-")

  if (!status) {
    return "running"
  }

  if (
    status === "waiting-approval" ||
    status === "needs-approval" ||
    status === "pending-approval" ||
    status === "awaiting-approval" ||
    status === "approval-required"
  ) {
    return "waiting-approval"
  }

  if (
    status === "waiting-event" ||
    status === "awaiting-event" ||
    status === "waiting-for-event"
  ) {
    return "waiting-event"
  }

  if (
    status === "waiting-timer" ||
    status === "awaiting-timer" ||
    status === "sleeping"
  ) {
    return "waiting-timer"
  }

  if (status === "recovering" || status === "recovery" || status === "retrying") {
    return "recovering"
  }

  if (status === "continued" || status === "continuing" || status === "resumed") {
    return "continued"
  }

  if (status === "finished" || status === "completed" || status === "success" || status === "done") {
    return "finished"
  }

  if (status === "failed" || status === "error" || status === "errored") {
    return "failed"
  }

  if (status === "cancelled" || status === "canceled") {
    return "cancelled"
  }

  return "running"
}

function mapSummary(value: unknown): Run["summary"] {
  const source = asObject(value)
  return {
    finished:
      asNumber(source?.finished) ??
      asNumber(source?.done) ??
      asNumber(source?.completed) ??
      0,
    inProgress:
      asNumber(source?.inProgress) ??
      asNumber(source?.running) ??
      asNumber(source?.active) ??
      asNumber(source?.recovering) ??
      0,
    pending:
      asNumber(source?.pending) ??
      asNumber(source?.queued) ??
      asNumber(source?.waiting) ??
      asNumber(source?.["waiting-approval"]) ??
      asNumber(source?.["waiting-event"]) ??
      asNumber(source?.["waiting-timer"]) ??
      0,
  }
}

export function mapGatewayRunToRun(
  workspaceId: string,
  row: GatewayRunSummaryRow | GatewayRunRow | Record<string, unknown>
): Run {
  const run = asObject(row) ?? {}
  const state = asObject(run.state)
  const runState = asObject(run.runState)
  const workflowKey =
    asString(run.workflowKey) ??
    asString(run.workflow_key) ??
    asString(run.workflow) ??
    asString(run.workflowId) ??
    asString(run.workflow_id) ??
    "unknown-workflow"
  const statusValue =
    asString(run.status) ??
    asString(run.stateKey) ??
    asString(runState?.status) ??
    asString(runState?.key) ??
    asString(state?.status) ??
    asString(state?.key)

  return {
    id: asString(run.runId) ?? asString(run.id) ?? "unknown-run",
    workspaceId,
    workflowId: workflowKey,
    workflowName: asString(run.workflowName) ?? workflowKey,
    status: normalizeGatewayRunStatus(statusValue),
    startedAt:
      asString(run.startedAt) ??
      asIsoTimestamp(run.startedAtMs) ??
      asIsoTimestamp(run.createdAtMs) ??
      asString(run.createdAt) ??
      asString(run.updatedAt) ??
      EPOCH_ISO_TIMESTAMP,
    finishedAt:
      asString(run.finishedAt) ??
      asIsoTimestamp(run.finishedAtMs) ??
      asString(run.completedAt) ??
      asString(run.endedAt) ??
      null,
    summary: mapSummary(run.summary),
  }
}

export function mapGatewayApprovalToApproval(workspaceId: string, row: GatewayApprovalRow): Approval {
  const approval = asObject(row) ?? {}
  const runId = asString(approval.runId) ?? "unknown-run"
  const nodeId = asString(approval.nodeId) ?? "unknown-node"
  const iteration = asNumber(approval.iteration) ?? 0
  const requestedAtMs = asNumber(approval.requestedAtMs)
  const waitedMs = requestedAtMs ? Math.max(0, Date.now() - requestedAtMs) : 0

  return {
    id: `${workspaceId}:${runId}:${nodeId}:${iteration}`,
    workspaceId,
    runId,
    nodeId,
    label: asString(approval.requestTitle) ?? `Approval for ${nodeId}`,
    status: "pending",
    waitMinutes: Math.floor(waitedMs / 60_000),
    note: asString(approval.requestSummary),
  }
}

export function mapGatewayRunEventToRunEvent(row: GatewayRunEventRow, fallbackRunId: string): RunEvent {
  const gatewayPayload = asObject(row.payload)
  const innerPayload = gatewayPayload?.payload ?? row.payload
  const inner = asObject(innerPayload) ?? {}
  const seq =
    asNumber(inner.seq) ??
    asNumber(gatewayPayload?.seq) ??
    row.seq

  return {
    seq: Math.max(0, Math.floor(seq)),
    runId:
      asString(inner.runId) ??
      asString(gatewayPayload?.runId) ??
      fallbackRunId,
    type:
      asString(inner.type) ??
      asString(inner.event) ??
      asString(gatewayPayload?.event) ??
      row.event,
    timestamp:
      asString(inner.timestamp) ??
      asIsoTimestamp(inner.timestampMs) ??
      asIsoTimestamp(gatewayPayload?.timestampMs) ??
      new Date().toISOString(),
    nodeId: asString(inner.nodeId),
    message: asString(inner.message),
    rawPayload: innerPayload,
  }
}
