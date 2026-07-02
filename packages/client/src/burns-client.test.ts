import { afterEach, describe, expect, test } from "bun:test"

import { BurnsClient } from "./burns-client"

const originalFetch = globalThis.fetch
const timestamp = "2026-07-02T12:00:00.000Z"
const client = () => new BurnsClient("http://localhost:7332")

const workspace = {
  id: "workspace-1",
  name: "Workspace 1",
  path: "/tmp/workspace-1",
  branch: "main",
  defaultAgent: "Codex",
  healthStatus: "healthy",
  sourceType: "create",
  runtimeMode: "burns-managed",
  createdAt: timestamp,
  updatedAt: timestamp,
} as const

const workspaceServerStatus = {
  workspaceId: workspace.id,
  runtimeMode: "burns-managed",
  processState: "healthy",
  lastHeartbeatAt: timestamp,
  restartCount: 1,
  crashCount: 0,
  port: 7331,
  baseUrl: "http://127.0.0.1:7331",
} as const

const workspaceRuntimeConfig = {
  workspaceId: workspace.id,
  workspaceRuntimeMode: "burns-managed",
  managementMode: "burns-managed",
  baseUrl: "http://127.0.0.1:7331",
  baseUrlSource: "managed-instance",
  allowNetwork: false,
  rootDirPolicy: "workspace-root",
  smithersAuthMode: "bearer",
  hasSmithersAuthToken: false,
  canAutoRestart: true,
} as const

const settings = {
  workspaceRoot: "/tmp/workspaces",
  defaultAgent: "Codex",
  smithersBaseUrl: "http://localhost:7331",
  allowNetwork: false,
  maxConcurrency: 4,
  maxBodyBytes: 1_048_576,
  smithersManagedPerWorkspace: true,
  smithersAuthMode: "bearer",
  hasSmithersAuthToken: false,
  rootDirPolicy: "workspace-root",
  diagnosticsLogLevel: "info",
  diagnosticsPrettyLogs: false,
} as const

const reconcileSummary = {
  managedRuntimeSettingsChanged: false,
  managedModeChanged: false,
  affectedManagedWorkspaces: 0,
  restartedManagedWorkspaces: 0,
  stoppedManagedWorkspaces: 0,
  daemonSettingsChanged: false,
  daemonRestartScheduled: false,
} as const

const workflow = {
  id: "workflow-1",
  workspaceId: workspace.id,
  name: "Workflow 1",
  relativePath: ".smithers/workflows/workflow-1/workflow.tsx",
  status: "active",
  updatedAt: timestamp,
} as const

const workflowDocument = {
  ...workflow,
  source: "export default function Workflow() {}",
}

const run = {
  id: "run-1",
  workspaceId: workspace.id,
  workflowId: workflow.id,
  workflowName: workflow.name,
  status: "running",
  startedAt: timestamp,
  finishedAt: null,
  summary: {
    finished: 0,
    inProgress: 1,
    pending: 0,
  },
} as const

const approval = {
  id: "approval-1",
  workspaceId: workspace.id,
  runId: run.id,
  nodeId: "approve",
  label: "Approve",
  status: "pending",
  waitMinutes: 3,
  note: "Review first.",
} as const

type CapturedRequest = {
  method: string
  url: string
  body?: string
  headers: Headers
}

type RouteValue =
  | unknown
  | Response
  | ((request: CapturedRequest) => unknown | Response | Promise<unknown | Response>)

function installRouteMock(routes: Record<string, RouteValue>) {
  const requests: CapturedRequest[] = []

  globalThis.fetch = (async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const captured = {
      method: request.method,
      url: request.url,
      body: typeof init?.body === "string" ? init.body : undefined,
      headers: request.headers,
    }
    requests.push(captured)

    const key = `${request.method} ${url.pathname}${url.search}`
    const route = routes[key]
    if (route === undefined) {
      return Response.json({ error: `Unhandled request: ${key}` }, { status: 500 })
    }

    const response = typeof route === "function" ? await route(captured) : route
    if (response instanceof Response) {
      return response
    }

    return Response.json(response)
  }) as typeof fetch

  return requests
}

function ndjson(events: unknown[]) {
  return `${events.map((event) => JSON.stringify(event)).join("\n")}\n`
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe("BurnsClient", () => {
  test("builds run event stream URLs with resume sequence", () => {
    expect(client().getBaseUrl()).toBe("http://localhost:7332")
    expect(client().getRunEventStreamUrl("workspace-1", "run-1", 42).toString()).toBe(
      "http://localhost:7332/api/workspaces/workspace-1/runs/run-1/events/stream?afterSeq=42"
    )
  })

  test("covers workspace, runtime, settings, workflow, run, approval, and system endpoints", async () => {
    const routes: Record<string, RouteValue> = {
      "GET /api/health": {
        ok: true,
        service: "burns-daemon",
        pid: 123,
        uptimeMs: 456,
        rssBytes: 1024,
        heapUsedBytes: 512,
      },
      "GET /api/metrics": new Response("burns_daemon_uptime_seconds 1\n", {
        headers: { "content-type": "text/plain" },
      }),
      "GET /api/workspaces": [workspace],
      "GET /api/workspaces/workspace-1": workspace,
      "POST /api/workspaces": workspace,
      "DELETE /api/workspaces/workspace-1": {
        workspaceId: workspace.id,
        mode: "unlink",
        path: workspace.path,
        filesDeleted: false,
      },
      "GET /api/workspaces/workspace-1/server/status": workspaceServerStatus,
      "GET /api/workspaces/workspace-1/runtime-config": workspaceRuntimeConfig,
      "GET /api/workspaces/workspace-1/server/metrics": new Response("smithers_runs_total 1\n", {
        headers: { "content-type": "text/plain" },
      }),
      "POST /api/workspaces/workspace-1/gateway/rpc/listTickets": [{ path: "ticket-1" }],
      "GET /api/workspaces/workspace-1/gateway/runs/run-1/tree?frameNo=3": [
        {
          key: "0",
          id: "root",
          name: "Workflow",
          kind: "workflow",
          status: "running",
          childIds: ["1"],
        },
      ],
      "GET /api/workspaces/workspace-1/gateway/runs/run-1/nodes/plan/output?iteration=2": {
        text: "node output",
      },
      "GET /api/workspaces/workspace-1/gateway/runs/run-1/nodes/plan/diff?iteration=2": {
        files: [{ path: "README.md" }],
      },
      "POST /api/workspaces/workspace-1/server/start": workspaceServerStatus,
      "POST /api/workspaces/workspace-1/server/restart": workspaceServerStatus,
      "POST /api/workspaces/workspace-1/server/stop": workspaceServerStatus,
      "GET /api/settings": settings,
      "PUT /api/settings": { settings, reconcileSummary },
      "POST /api/settings/reset": { settings, reconcileSummary },
      "GET /api/onboarding-status": { completed: false },
      "POST /api/onboarding-status/complete": { completed: true },
      "POST /api/settings/factory-reset": { ok: true, deletedWorkspaceCount: 2 },
      "POST /api/system/folder-picker": { path: "/tmp/selected" },
      "POST /api/workspaces/workspace-1/workflows/workflow-1/open-folder": new Response(null, {
        status: 204,
      }),
      "POST /api/workspaces/workspace-1/open-folder": new Response(null, { status: 204 }),
      "POST /api/workspaces/workspace-1/workflows/workflow-1/path": {
        path: "/tmp/workspace-1/.smithers/workflows/workflow-1",
      },
      "POST /api/workspaces/workspace-1/path": { path: workspace.path },
      "GET /api/system/runtime-context": {
        runtimeMode: "dev",
        environment: "local",
        source: "request-host",
        os: "darwin",
        gitCommitShort: "abc1234",
        requestHostIsLoopback: true,
        capabilities: {
          openNativeFolderPicker: true,
          openTerminal: false,
          openVscode: false,
        },
      },
      "GET /api/system/tray-status": {
        pendingCount: 1,
        runningCount: 2,
        pendingTarget: { kind: "run", workspaceId: workspace.id, runId: run.id },
      },
      "POST /api/system/validate-smithers-url": {
        ok: true,
        status: 200,
        message: "Reachable",
      },
      "POST /api/workspaces/discover-local-workflows": {
        localPath: workspace.path,
        workflows: [{ id: workflow.id, name: workflow.name, relativePath: workflow.relativePath }],
      },
      "GET /api/agents/clis": [
        {
          id: "codex",
          name: "Codex",
          command: "codex",
          binaryPath: "/usr/local/bin/codex",
          logoProvider: "codex",
        },
      ],
      "GET /api/workspaces/workspace-1/workflows": [workflow],
      "GET /api/workspaces/workspace-1/workflows/workflow-1": workflowDocument,
      "GET /api/workspaces/workspace-1/workflows/workflow-1/files": {
        workflowId: workflow.id,
        files: [{ path: "workflow.tsx" }],
      },
      "GET /api/workspaces/workspace-1/workflows/workflow-1/files/content?path=workflow.tsx": {
        workflowId: workflow.id,
        path: "workflow.tsx",
        source: workflowDocument.source,
      },
      "GET /api/workspaces/workspace-1/workflows/workflow-1/launch-fields": {
        workflowId: workflow.id,
        mode: "inferred",
        entryTaskId: "plan",
        fields: [{ key: "request", label: "Request", type: "string" }],
      },
      "PUT /api/workspaces/workspace-1/workflows/workflow-1": workflowDocument,
      "PUT /api/workspaces/workspace-1/workflows/workflow-1/files/content?path=workflow.tsx": {
        workflowId: workflow.id,
        path: "workflow.tsx",
        source: "updated",
      },
      "POST /api/workspaces/workspace-1/workflows/generate": workflowDocument,
      "POST /api/workspaces/workspace-1/workflows/workflow-1/edit": workflowDocument,
      "DELETE /api/workspaces/workspace-1/workflows/workflow-1": new Response(null, { status: 204 }),
      "GET /api/workspaces/workspace-1/runs": [run],
      "GET /api/workspaces/workspace-1/runs/run-1": run,
      "POST /api/workspaces/workspace-1/runs": run,
      "POST /api/workspaces/workspace-1/runs/run-1/resume": { ...run, status: "continued" },
      "POST /api/workspaces/workspace-1/runs/run-1/cancel": { ...run, status: "cancelled" },
      "GET /api/workspaces/workspace-1/runs/run-1/events?afterSeq=7": [
        {
          seq: 8,
          runId: run.id,
          type: "NodeOutput",
          timestamp,
          nodeId: "plan",
          message: "ready",
        },
      ],
      "GET /api/workspaces/workspace-1/approvals": [approval],
      "POST /api/workspaces/workspace-1/runs/run-1/nodes/approve/approve": {
        ...approval,
        status: "approved",
        decidedBy: "Burns UI",
        decidedAt: timestamp,
      },
      "POST /api/workspaces/workspace-1/runs/run-1/nodes/approve/deny": {
        ...approval,
        status: "denied",
        decidedBy: "Burns UI",
        decidedAt: timestamp,
      },
    }
    const requests = installRouteMock(routes)
    const api = client()

    await expect(api.getHealth()).resolves.toMatchObject({ ok: true, service: "burns-daemon" })
    await expect(api.getDaemonMetrics()).resolves.toBe("burns_daemon_uptime_seconds 1\n")
    await expect(api.listWorkspaces()).resolves.toEqual([workspace])
    await expect(api.getWorkspace(workspace.id)).resolves.toEqual(workspace)
    await expect(
      api.createWorkspace({
        name: workspace.name,
        sourceType: "create",
        targetFolder: "workspace-1",
        runtimeMode: "burns-managed",
      })
    ).resolves.toEqual(workspace)
    await expect(api.deleteWorkspace(workspace.id, { mode: "unlink" })).resolves.toMatchObject({
      workspaceId: workspace.id,
      filesDeleted: false,
    })
    await expect(api.getWorkspaceServerStatus(workspace.id)).resolves.toEqual(workspaceServerStatus)
    await expect(api.getWorkspaceSmithersRuntimeConfig(workspace.id)).resolves.toEqual(
      workspaceRuntimeConfig
    )
    await expect(api.getWorkspaceServerMetrics(workspace.id)).resolves.toBe("smithers_runs_total 1\n")
    await expect(api.callWorkspaceGatewayRpc(workspace.id, "listTickets", { status: "open" }))
      .resolves.toEqual([{ path: "ticket-1" }])
    await expect(api.getWorkspaceGatewayRunTree(workspace.id, run.id, 3)).resolves.toMatchObject([
      { id: "root", name: "Workflow" },
    ])
    await expect(api.getWorkspaceGatewayNodeOutput(workspace.id, run.id, "plan", 2))
      .resolves.toMatchObject({ text: "node output" })
    await expect(api.getWorkspaceGatewayNodeDiff(workspace.id, run.id, "plan", 2))
      .resolves.toMatchObject({ files: [{ path: "README.md" }] })
    await expect(api.startWorkspaceServer(workspace.id)).resolves.toEqual(workspaceServerStatus)
    await expect(api.restartWorkspaceServer(workspace.id)).resolves.toEqual(workspaceServerStatus)
    await expect(api.stopWorkspaceServer(workspace.id)).resolves.toEqual(workspaceServerStatus)
    await expect(api.getSettings()).resolves.toEqual(settings)
    await expect(
      api.updateSettings({
        workspaceRoot: settings.workspaceRoot,
        defaultAgent: settings.defaultAgent,
        smithersBaseUrl: settings.smithersBaseUrl,
        allowNetwork: settings.allowNetwork,
        maxConcurrency: settings.maxConcurrency,
        maxBodyBytes: settings.maxBodyBytes,
        smithersManagedPerWorkspace: settings.smithersManagedPerWorkspace,
        smithersAuthMode: settings.smithersAuthMode,
        rootDirPolicy: settings.rootDirPolicy,
        diagnosticsLogLevel: settings.diagnosticsLogLevel,
        diagnosticsPrettyLogs: settings.diagnosticsPrettyLogs,
        smithersAuthToken: " token ",
        clearSmithersAuthToken: false,
      })
    ).resolves.toEqual({ settings, reconcileSummary })
    await expect(api.resetSettings()).resolves.toEqual({ settings, reconcileSummary })
    await expect(api.getOnboardingStatus()).resolves.toEqual({ completed: false })
    await expect(api.completeOnboarding()).resolves.toEqual({ completed: true })
    await expect(api.factoryReset()).resolves.toEqual({ ok: true, deletedWorkspaceCount: 2 })
    await expect(api.openNativeFolderPicker()).resolves.toBe("/tmp/selected")
    await expect(api.openWorkflowFolder(workspace.id, workflow.id)).resolves.toBeUndefined()
    await expect(api.openWorkspaceFolder(workspace.id)).resolves.toBeUndefined()
    await expect(api.getWorkflowPath(workspace.id, workflow.id)).resolves.toContain("workflow-1")
    await expect(api.getWorkspacePath(workspace.id)).resolves.toBe(workspace.path)
    await expect(api.getRuntimeContext()).resolves.toMatchObject({
      runtimeMode: "dev",
      os: "darwin",
    })
    await expect(api.getTrayStatus()).resolves.toMatchObject({ pendingCount: 1, runningCount: 2 })
    await expect(api.validateSmithersUrl("http://localhost:7331")).resolves.toMatchObject({
      ok: true,
      status: 200,
    })
    await expect(api.discoverLocalWorkflows(workspace.path)).resolves.toMatchObject({
      localPath: workspace.path,
      workflows: [{ id: workflow.id }],
    })
    await expect(api.listAgentClis()).resolves.toEqual([
      {
        id: "codex",
        name: "Codex",
        command: "codex",
        binaryPath: "/usr/local/bin/codex",
        logoProvider: "codex",
      },
    ])
    await expect(api.listWorkflows(workspace.id)).resolves.toEqual([workflow])
    await expect(api.getWorkflow(workspace.id, workflow.id)).resolves.toEqual(workflowDocument)
    await expect(api.listWorkflowFiles(workspace.id, workflow.id)).resolves.toEqual({
      workflowId: workflow.id,
      files: [{ path: "workflow.tsx" }],
    })
    await expect(api.getWorkflowFile(workspace.id, workflow.id, "workflow.tsx")).resolves.toEqual({
      workflowId: workflow.id,
      path: "workflow.tsx",
      source: workflowDocument.source,
    })
    await expect(api.getWorkflowLaunchFields(workspace.id, workflow.id)).resolves.toMatchObject({
      mode: "inferred",
      fields: [{ key: "request" }],
    })
    await expect(api.saveWorkflow(workspace.id, workflow.id, "updated")).resolves.toEqual(
      workflowDocument
    )
    await expect(api.saveWorkflowFile(workspace.id, workflow.id, "workflow.tsx", "updated"))
      .resolves.toMatchObject({ source: "updated" })
    await expect(
      api.generateWorkflow(workspace.id, {
        name: "Generated",
        agentId: "codex",
        prompt: "Build it",
      })
    ).resolves.toEqual(workflowDocument)
    await expect(
      api.editWorkflow(workspace.id, workflow.id, {
        agentId: "codex",
        prompt: "Edit it",
      })
    ).resolves.toEqual(workflowDocument)
    await expect(api.deleteWorkflow(workspace.id, workflow.id)).resolves.toBeUndefined()
    await expect(api.listRuns(workspace.id)).resolves.toEqual([run])
    await expect(api.getRun(workspace.id, run.id)).resolves.toEqual(run)
    await expect(api.startRun(workspace.id, { workflowId: workflow.id, input: { request: "go" } }))
      .resolves.toEqual(run)
    await expect(api.resumeRun(workspace.id, run.id, { input: { reason: "continue" } }))
      .resolves.toMatchObject({ status: "continued" })
    await expect(api.cancelRun(workspace.id, run.id, { reason: "stop" }))
      .resolves.toMatchObject({ status: "cancelled" })
    await expect(api.listRunEvents(workspace.id, run.id, 7)).resolves.toMatchObject([
      { seq: 8, nodeId: "plan" },
    ])
    await expect(api.listApprovals(workspace.id)).resolves.toEqual([approval])
    await expect(
      api.approveNode(workspace.id, run.id, approval.nodeId, {
        decidedBy: "Burns UI",
        note: "ok",
      })
    ).resolves.toMatchObject({ status: "approved" })
    await expect(
      api.denyNode(workspace.id, run.id, approval.nodeId, {
        decidedBy: "Burns UI",
        note: "no",
      })
    ).resolves.toMatchObject({ status: "denied" })

    const requestBody = (method: string, key: string) =>
      requests.find((request) => request.method === method && request.url.endsWith(key))?.body
    expect(requestBody("POST", "/api/workspaces")).toBe(
      JSON.stringify({
        name: workspace.name,
        sourceType: "create",
        targetFolder: "workspace-1",
        runtimeMode: "burns-managed",
      })
    )
    expect(requestBody("POST", "/api/workspaces/workspace-1/gateway/rpc/listTickets")).toBe(
      JSON.stringify({ params: { status: "open" } })
    )
    expect(requestBody("POST", "/api/system/validate-smithers-url")).toBe(
      JSON.stringify({ baseUrl: "http://localhost:7331" })
    )
    expect(requestBody("POST", "/api/workspaces/workspace-1/runs")).toBe(
      JSON.stringify({ workflowId: workflow.id, input: { request: "go" } })
    )
    expect(
      requests.find((request) => request.url.endsWith("/api/metrics"))?.headers.get("accept")
    ).toBe("text/plain")
    expect(
      requests
        .find((request) => request.url.endsWith("/api/workspaces/workspace-1/server/metrics"))
        ?.headers.get("accept")
    ).toBe("text/plain")
  })

  test("parses workflow authoring streams and emits intermediate events", async () => {
    const events: unknown[] = []
    const requests = installRouteMock({
      "POST /api/workspaces/workspace-1/workflows/generate/stream": new Response(
        ndjson([
          {
            type: "status",
            stage: "preparing",
            message: "Preparing",
            timestamp,
          },
          {
            type: "agent-output",
            stream: "stdout",
            chunk: "hello",
            timestamp,
          },
          {
            type: "result",
            workflow: workflowDocument,
            timestamp,
          },
        ]),
        { headers: { "content-type": "application/x-ndjson" } }
      ),
    })

    await expect(
      client().generateWorkflowStream(
        workspace.id,
        {
          name: "Generated",
          agentId: "codex",
          prompt: "Build it",
        },
        {
          onEvent: (event) => events.push(event),
        }
      )
    ).resolves.toEqual(workflowDocument)

    expect(events).toHaveLength(3)
    expect(events[0]).toMatchObject({ type: "status", stage: "preparing" })
    expect(requests[0]?.headers.get("accept")).toBe("application/x-ndjson")
    expect(requests[0]?.body).toBe(
      JSON.stringify({ name: "Generated", agentId: "codex", prompt: "Build it" })
    )
  })

  test("surfaces stream errors and missing stream results", async () => {
    installRouteMock({
      "POST /api/workspaces/workspace-1/workflows/workflow-1/edit/stream": new Response(
        ndjson([{ type: "error", message: "Agent failed", timestamp }]),
        { headers: { "content-type": "application/x-ndjson" } }
      ),
    })

    await expect(
      client().editWorkflowStream(workspace.id, workflow.id, {
        agentId: "codex",
        prompt: "Edit",
      })
    ).rejects.toThrow("Agent failed")

    installRouteMock({
      "POST /api/workspaces/workspace-1/workflows/generate/stream": new Response(
        ndjson([{ type: "status", stage: "running-agent", message: "Running", timestamp }]),
        { headers: { "content-type": "application/x-ndjson" } }
      ),
    })

    await expect(
      client().generateWorkflowStream(workspace.id, {
        name: "Generated",
        agentId: "codex",
        prompt: "Build",
      })
    ).rejects.toThrow("Workflow authoring stream finished without a generated workflow")
  })

  test("uses nested, direct, and fallback error messages for failed requests", async () => {
    installRouteMock({
      "GET /api/workspaces": Response.json(
        { error: { message: "Nested workspace failure" } },
        { status: 502 }
      ),
    })
    await expect(client().listWorkspaces()).rejects.toThrow("Nested workspace failure")

    installRouteMock({
      "GET /api/metrics": Response.json({ error: "Metrics unavailable" }, { status: 503 }),
    })
    await expect(client().getDaemonMetrics()).rejects.toThrow("Metrics unavailable")

    installRouteMock({
      "POST /api/workspaces/workspace-1/workflows/generate/stream": Response.json(
        { message: "Stream rejected" },
        { status: 400 }
      ),
    })
    await expect(
      client().generateWorkflowStream(workspace.id, {
        name: "Generated",
        agentId: "codex",
        prompt: "Build",
      })
    ).rejects.toThrow("Stream rejected")

    globalThis.fetch = (async () =>
      new Response("not json", { status: 418 })) as unknown as typeof fetch
    await expect(client().getSettings()).rejects.toThrow("Burns API request failed: 418")
  })
})
