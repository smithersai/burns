import { expect, test, type Page } from "@playwright/test"

const workspace = {
  id: "demo-workspace",
  name: "Demo Workspace",
  path: "/tmp/demo-workspace",
  branch: "main",
  defaultAgent: "codex",
  healthStatus: "healthy",
  sourceType: "create",
  runtimeMode: "burns-managed",
  createdAt: "2026-07-02T12:00:00.000Z",
  updatedAt: "2026-07-02T12:00:00.000Z",
}

const workflows = [
  {
    id: "event-watcher",
    workspaceId: workspace.id,
    name: "Event watcher",
    relativePath: ".smithers/workflows/event-watcher/workflow.tsx",
    status: "active",
    updatedAt: "2026-07-02T12:05:00.000Z",
  },
]

const runs = [
  {
    id: "run-wait",
    workspaceId: workspace.id,
    workflowId: "event-watcher",
    workflowName: "event-watcher",
    status: "waiting-event",
    startedAt: "2026-07-02T12:10:00.000Z",
    finishedAt: null,
    summary: {
      finished: 1,
      inProgress: 0,
      pending: 1,
    },
  },
  {
    id: "run-running",
    workspaceId: workspace.id,
    workflowId: "event-watcher",
    workflowName: "event-watcher",
    status: "running",
    startedAt: "2026-07-02T12:15:00.000Z",
    finishedAt: null,
    summary: {
      finished: 0,
      inProgress: 1,
      pending: 0,
    },
  },
]

const detailRun = {
  id: "run-wait",
  workspaceId: workspace.id,
  workflowId: "event-watcher",
  workflowName: "event-watcher",
  status: "finished",
  startedAt: "2026-07-02T12:10:00.000Z",
  finishedAt: "2026-07-02T12:18:00.000Z",
  summary: {
    finished: 2,
    inProgress: 0,
    pending: 0,
  },
}

const approvals = [
  {
    id: "approval-run-wait-ship",
    workspaceId: workspace.id,
    runId: "run-wait",
    nodeId: "ship",
    label: "Ship gate",
    status: "pending",
    waitMinutes: 7,
    note: "Review release evidence before continuing.",
  },
]

const runEvents = [
  {
    seq: 1,
    runId: "run-wait",
    type: "NodeStarted",
    timestamp: "2026-07-02T12:10:00.000Z",
    nodeId: "collect",
    message: "Collecting context",
    rawPayload: {
      type: "NodeStarted",
      nodeId: "collect",
    },
  },
  {
    seq: 2,
    runId: "run-wait",
    type: "NodeOutput",
    timestamp: "2026-07-02T12:11:00.000Z",
    nodeId: "collect",
    message: "Context collected",
    rawPayload: {
      type: "NodeOutput",
      nodeId: "collect",
      text: `codex\n${JSON.stringify({
        summary: "Collected Smithers Gateway context",
        filesChanged: ["apps/web/src/features/gateway/lib/gateway-mappers.ts"],
      })}`,
    },
  },
  {
    seq: 3,
    runId: "run-wait",
    type: "NodeFinished",
    timestamp: "2026-07-02T12:12:00.000Z",
    nodeId: "collect",
    message: "Context finished",
    rawPayload: {
      type: "NodeFinished",
      nodeId: "collect",
    },
  },
  {
    seq: 4,
    runId: "run-wait",
    type: "NodeStarted",
    timestamp: "2026-07-02T12:13:00.000Z",
    nodeId: "ship",
    message: "Awaiting approval",
    rawPayload: {
      type: "NodeStarted",
      nodeId: "ship",
    },
  },
]

type InstallApiMockOptions = {
  hasSmithersAuthToken?: boolean
}

async function installApiMocks(page: Page, options: InstallApiMockOptions = {}) {
  const { hasSmithersAuthToken = true } = options
  const startRunBodies: unknown[] = []
  const daemonGatewayRpcCalls: string[] = []
  const daemonGatewayApiCalls: string[] = []
  const directGatewayApiCalls: string[] = []

  const directResponses = {
    tickets: [
      {
        path: "direct-gateway-ticket-1",
        kind: "ticket",
        status: "open",
        updatedAtMs: Date.parse("2026-07-02T12:16:00.000Z"),
      },
    ],
    docs: [
      {
        path: "direct-release-plan",
        kind: "plan",
        title: "Direct release plan",
        updatedAtMs: Date.parse("2026-07-02T12:18:00.000Z"),
      },
    ],
    prompts: [{ id: "direct-summary", entryFile: "prompts/direct-summary.mdx" }],
    memoryFacts: [{ namespace: "workspace", key: "direct-facts", valueJson: "\"enabled\"" }],
    crons: [{ cronId: "direct-nightly", workflow: "event-watcher", pattern: "0 7 * * *", enabled: true }],
    workflows: [{
      key: "event-watcher",
      readableName: "Event watcher",
      hasUi: false,
      has_api: false,
    }],
    accounts: [{ label: "codex", provider: "codex", hasConfigDir: true, hasApiKey: false }],
    schemaSignature: {
      schemaVersion: "v1",
      signature: "sig-direct",
      components: {
        tickets: "tickets-sig",
        workflows: "workflows-sig",
      },
    },
    run: {
      runId: "run-wait",
      workflowKey: "event-watcher",
      workflowName: "Event watcher",
      status: "waiting-approval",
      startedAtMs: Date.parse("2026-07-02T12:10:00.000Z"),
      summary: {
        finished: 1,
        running: 0,
        "waiting-approval": 1,
      },
    },
    approvals: [
      {
        runId: "run-wait",
        workflowKey: "event-watcher",
        nodeId: "ship",
        iteration: 0,
        requestTitle: "Ship gate",
        requestSummary: "Review release evidence before continuing.",
        requestedAtMs: Date.parse("2026-07-02T12:13:00.000Z"),
      },
    ],
    events: runEvents.map((event) => ({
      runId: event.runId,
      seq: event.seq,
      event: event.type,
      payload: event.rawPayload,
    })),
    scores: [
      {
        runId: "run-wait",
        nodeId: "collect",
        iteration: 0,
        attempt: 0,
        scorerId: "quality",
        scorerName: "Quality",
        source: "test",
        score: 0.91,
        reason: "Direct gateway score",
        scoredAtMs: Date.parse("2026-07-02T12:17:00.000Z"),
      },
    ],
    runTreeSnapshot: {
      root: {
        id: 0,
        name: "Event watcher",
        type: "workflow",
        children: [
          {
            id: 1,
            name: "Collect",
            type: "task",
            task: {
              nodeId: "collect",
              kind: "agent",
              label: "Collect context",
              iteration: 0,
            },
          },
          {
            id: 2,
            name: "Ship",
            type: "approval",
            task: {
              nodeId: "ship",
              kind: "approval",
              label: "Ship gate",
              iteration: 0,
            },
          },
        ],
      },
      runState: {
        state: "waiting-approval",
        blocked: {
          nodeId: "ship",
        },
      },
    },
  }

  await page.route("http://localhost:7332/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = url.pathname
    const method = request.method()

    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      })

    if (method === "GET" && pathname === "/api/health") {
      return json({
        ok: true,
        service: "burns-daemon",
        pid: 4242,
        uptimeMs: 90_000,
        rssBytes: 128 * 1024 * 1024,
        heapUsedBytes: 48 * 1024 * 1024,
      })
    }

    if (method === "GET" && pathname === "/api/system/runtime-context") {
      return json({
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
      })
    }

    if (method === "GET" && pathname === "/api/onboarding-status") {
      return json({ completed: true })
    }

    if (method === "GET" && pathname === "/api/workspaces") {
      return json([workspace])
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/runtime-config`) {
      return json({
        workspaceId: workspace.id,
        workspaceRuntimeMode: "burns-managed",
        managementMode: "burns-managed",
        baseUrl: "http://127.0.0.1:8787",
        baseUrlSource: "managed-instance",
        allowNetwork: false,
        rootDirPolicy: "workspace-root",
        smithersAuthMode: "bearer",
        hasSmithersAuthToken,
        canAutoRestart: true,
      })
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/workflows`) {
      return json(workflows)
    }

    const gatewayRpcPrefix = `/api/workspaces/${workspace.id}/gateway/rpc/`
    if (method === "POST" && pathname.startsWith(gatewayRpcPrefix)) {
      const rpcMethod = pathname.slice(gatewayRpcPrefix.length)
      daemonGatewayRpcCalls.push(rpcMethod)

      if (rpcMethod === "listTickets") {
        return json([
          {
            path: "gateway-ticket-1",
            kind: "ticket",
            status: "open",
            updatedAtMs: Date.parse("2026-07-02T12:16:00.000Z"),
          },
        ])
      }

      if (rpcMethod === "listDocs") {
        return json([
          {
            path: "gateway-ticket-1",
            kind: "ticket",
            title: "Gateway ticket",
            updatedAtMs: Date.parse("2026-07-02T12:16:00.000Z"),
          },
          {
            path: "release-plan",
            kind: "plan",
            title: "Release plan",
            updatedAtMs: Date.parse("2026-07-02T12:14:00.000Z"),
          },
        ])
      }

      if (rpcMethod === "listPrompts") {
        return json([{ id: "release-summary", entryFile: "prompts/release-summary.mdx" }])
      }

      if (rpcMethod === "listMemoryFacts") {
        return json([{ namespace: "workspace", key: "release-train", valueJson: "\"weekly\"" }])
      }

      if (rpcMethod === "cronList") {
        return json([{ cronId: "nightly-review", workflow: "event-watcher", pattern: "0 8 * * *" }])
      }

      if (rpcMethod === "cronRun") {
        return json({ runId: "run-cron", workflow: "event-watcher" })
      }

      if (rpcMethod === "listAccounts") {
        return json([
          { label: "codex", provider: "codex", hasConfigDir: true, hasApiKey: false },
          { label: "claude", provider: "claude-code", hasConfigDir: true, hasApiKey: false },
        ])
      }

      if (rpcMethod === "listWorkflows") {
        return json([{ key: "event-watcher", readableName: "Event watcher", hasUi: false, uiPath: null }])
      }

      if (rpcMethod === "getSchemaSignature") {
        return json({
          schemaVersion: "v1",
          signature: "sig-123",
          components: {
            runs: "runs-sig",
            tickets: "tickets-sig",
          },
        })
      }

      return json({ error: `Unhandled Gateway RPC ${rpcMethod}` }, 404)
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/workflows/${workflows[0]!.id}/launch-fields`) {
      return json({
        workflowId: workflows[0]!.id,
        mode: "fallback",
        entryTaskId: null,
        fields: [],
        message: "Unable to determine inputs automatically.",
      })
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/runs`) {
      return json(runs)
    }

    if (method === "POST" && pathname === `/api/workspaces/${workspace.id}/runs`) {
      startRunBodies.push(request.postDataJSON())
      return json(
        {
          id: "run-new",
          workspaceId: workspace.id,
          workflowId: workflows[0]!.id,
          workflowName: workflows[0]!.id,
          status: "running",
          startedAt: "2026-07-02T12:20:00.000Z",
          finishedAt: null,
          summary: {
            finished: 0,
            inProgress: 1,
            pending: 0,
          },
        },
        201
      )
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/runs/run-new`) {
      return json({
        id: "run-new",
        workspaceId: workspace.id,
        workflowId: workflows[0]!.id,
        workflowName: workflows[0]!.id,
        status: "running",
        startedAt: "2026-07-02T12:20:00.000Z",
        finishedAt: null,
        summary: {
          finished: 0,
          inProgress: 1,
          pending: 0,
        },
      })
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/runs/run-wait`) {
      return json(detailRun)
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/runs/run-wait/events`) {
      return json(runEvents)
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/runs/run-new/events`) {
      return json([])
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/approvals`) {
      return json(approvals)
    }

    if (method === "POST" && pathname === `/api/workspaces/${workspace.id}/path`) {
      return json({ path: workspace.path })
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/gateway/runs/run-wait/tree`) {
      daemonGatewayApiCalls.push(pathname)
      return json([
        {
          key: "0",
          id: "0",
          name: "Event watcher",
          kind: "workflow",
          status: "running",
          childIds: ["1", "2"],
        },
        {
          key: "1",
          id: "collect",
          name: "Collect context",
          kind: "agent",
          status: "ok",
          iteration: 0,
          parentId: "0",
        },
        {
          key: "2",
          id: "ship",
          name: "Ship gate",
          kind: "approval",
          status: "waiting",
          iteration: 0,
          parentId: "0",
        },
      ])
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/gateway/runs/run-wait/nodes/collect/output`) {
      daemonGatewayApiCalls.push(pathname)
      return json({ text: "Collected context artifact" })
    }

    if (method === "GET" && pathname === `/api/workspaces/${workspace.id}/gateway/runs/run-wait/nodes/collect/diff`) {
      daemonGatewayApiCalls.push(pathname)
      return json({ files: [{ path: "apps/web/src/features/gateway/run-tree.tsx" }] })
    }

    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: `Unhandled ${method} ${pathname}` }),
    })
  })

  await page.route("http://127.0.0.1:8787/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = url.pathname
    const method = request.method()

    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      })

    if (method === "GET" && pathname === "/v1/api/tickets") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.tickets })
    }

    if (method === "GET" && pathname === "/v1/api/docs") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.docs })
    }

    if (method === "GET" && pathname === "/v1/api/prompts") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.prompts })
    }

    if (method === "GET" && pathname === "/v1/api/memory-facts") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.memoryFacts })
    }

    if (method === "GET" && pathname === "/v1/api/crons") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.crons })
    }

    if (method === "POST" && pathname === "/v1/api/crons/run") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: { runId: "run-direct-cron", workflow: "event-watcher" } })
    }

    if (method === "GET" && pathname === "/v1/api/workflows") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.workflows })
    }

    if (method === "GET" && pathname === "/v1/api/accounts") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.accounts })
    }

    if (method === "GET" && pathname === "/v1/api/schema-signature") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.schemaSignature })
    }

    if (method === "GET" && pathname === "/v1/api/runs/run-wait") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.run })
    }

    if (method === "GET" && pathname === "/v1/api/approvals") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.approvals })
    }

    if (method === "GET" && pathname === "/v1/api/events") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.events })
    }

    if (method === "GET" && pathname === "/v1/api/scores") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.scores })
    }

    if (method === "GET" && pathname === "/v1/api/runs/run-wait/tree") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: directResponses.runTreeSnapshot })
    }

    if (method === "GET" && pathname === "/v1/api/nodes/run-wait/collect/output") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: { text: "Direct collected context artifact" } })
    }

    if (method === "GET" && pathname === "/v1/api/nodes/run-wait/collect/diff") {
      directGatewayApiCalls.push(pathname)
      return json({ ok: true, data: { files: [{ path: "direct-run-tree.tsx" }] } })
    }

    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: `Unhandled Smithers API ${method} ${pathname}` }),
    })
  })

  return {
    startRunBodies,
    daemonGatewayRpcCalls,
    daemonGatewayApiCalls,
    directGatewayApiCalls,
  }
}

test("workspace overview uses daemon fallback, filters latest statuses, and launches a run", async ({ page }) => {
  const api = await installApiMocks(page)

  await page.goto(`/w/${workspace.id}/overview`)

  await expect(page.getByText("Smithers Gateway")).toBeVisible()
  await expect(page.getByText("daemon proxy")).toBeVisible()
  await expect(page.getByText("gateway-ticket-1")).toBeVisible()
  await expect(page.getByText("v1")).toBeVisible()
  await expect(page.getByText("event-watcher - run-wait")).toBeVisible()
  await expect(page.getByText("event-watcher - run-running")).toBeVisible()
  await expect(page.getByText("waiting-event")).toBeVisible()

  await page.getByRole("button", { name: "Waiting event" }).click()
  await expect(page.getByText("event-watcher - run-wait")).toBeVisible()
  await expect(page.getByText("event-watcher - run-running")).toBeHidden()

  await page.getByLabel("Run input JSON object").fill('{"request":"ship gateway migration"}')
  await page.getByRole("button", { name: "Start run" }).click()

  await expect(page).toHaveURL(new RegExp(`/w/${workspace.id}/runs/run-new$`))
  expect(api.startRunBodies).toEqual([
    {
      workflowId: workflows[0]!.id,
      input: {
        request: "ship gateway migration",
      },
    },
  ])
})

test("run detail renders persisted events and approval state through daemon fallback", async ({ page }) => {
  await installApiMocks(page)

  await page.goto(`/w/${workspace.id}/runs/run-wait`)

  await expect(page.getByText("Event timeline")).toBeVisible()
  await expect(page.getByText("Finished", { exact: true }).first()).toBeVisible()
  await expect(page.getByText("Run is paused for approval.")).toBeVisible()
  await expect(page.getByText("Review release evidence before continuing.").first()).toBeVisible()
  await expect(page.getByText("Run tree", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: /Collect context collect/ })).toBeVisible()
  await expect(page.getByText("Collected context artifact")).toBeVisible()
  await page.getByRole("button", { name: "Diff" }).click()
  await expect(page.getByText("apps/web/src/features/gateway/run-tree.tsx")).toBeVisible()
  await expect(page.getByRole("button", { name: /collect Completed/ })).toBeVisible()
  await expect(page.getByRole("button", { name: /ship Awaiting approval/ })).toBeVisible()
  await page.getByRole("button", { name: "Structured data 1 message" }).click()
  await expect(page.getByText("Collected Smithers Gateway context")).toBeVisible()
})

test("run detail uses direct gateway collections for run tree and node artifacts", async ({ page }) => {
  const api = await installApiMocks(page, { hasSmithersAuthToken: false })

  await page.goto(`/w/${workspace.id}/runs/run-wait`)

  await expect(page.getByText("Event timeline")).toBeVisible()
  await expect(page.getByText("Run tree", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: /Collect context collect/ })).toBeVisible()
  await expect(page.getByText("Direct collected context artifact")).toBeVisible()
  await expect(page.getByText("Direct gateway score")).toBeVisible()
  await page.getByRole("button", { name: "Diff" }).click()
  await expect(page.getByText("direct-run-tree.tsx")).toBeVisible()

  expect(api.directGatewayApiCalls).toContain("/v1/api/runs/run-wait/tree")
  expect(api.directGatewayApiCalls).toContain("/v1/api/nodes/run-wait/collect/output")
  expect(api.directGatewayApiCalls).toContain("/v1/api/nodes/run-wait/collect/diff")
  expect(api.daemonGatewayApiCalls).not.toContain(`/api/workspaces/${workspace.id}/gateway/runs/run-wait/tree`)
})

test("workspace Smithers page exposes newer Gateway resources through daemon fallback", async ({ page }) => {
  const api = await installApiMocks(page)

  await page.goto(`/w/${workspace.id}/smithers`)

  await expect(page.getByRole("heading", { name: "Smithers resources" })).toBeVisible()
  await expect(page.getByText("daemon proxy")).toBeVisible()
  await expect(page.getByText("gateway-ticket-1").first()).toBeVisible()
  await expect(page.getByText("sig-123")).toBeVisible()

  await page.getByRole("tab", { name: "Docs" }).click()
  await expect(page.getByText("release-plan")).toBeVisible()
  await expect(page.getByText("Release plan")).toBeVisible()

  await page.getByRole("tab", { name: "Memory" }).click()
  await expect(page.getByText("release-train")).toBeVisible()
  await expect(page.getByText("\"weekly\"")).toBeVisible()

  await page.getByRole("tab", { name: "Cron" }).click()
  await expect(page.getByText("nightly-review")).toBeVisible()
  await expect(page.getByText("0 8 * * *")).toBeVisible()
  await page.getByRole("button", { name: "Run now nightly-review" }).click()
  await expect.poll(() => api.daemonGatewayRpcCalls.includes("cronRun")).toBe(true)

  await page.getByRole("tab", { name: "Accounts" }).click()
  await expect(page.getByText("claude-code")).toBeVisible()

  await page.getByRole("tab", { name: "Schema" }).click()
  await expect(page.getByText("tickets-sig")).toBeVisible()
})

test("workspace Smithers page uses direct gateway when runtime auth token is unavailable", async ({ page }) => {
  const api = await installApiMocks(page, { hasSmithersAuthToken: false })

  await page.goto(`/w/${workspace.id}/smithers`)

  await expect(page.getByRole("heading", { name: "Smithers resources" })).toBeVisible()
  await expect(page.getByText("direct gateway")).toBeVisible()
  await expect(page.getByText("direct-gateway-ticket-1")).toBeVisible()
  await expect(page.getByText("sig-direct")).toBeVisible()

  await page.getByRole("tab", { name: "Docs" }).click()
  await expect(page.getByText("direct-release-plan")).toBeVisible()
  await expect(page.getByText("Direct release plan")).toBeVisible()

  await page.getByRole("tab", { name: "Accounts" }).click()
  await expect(page.getByRole("cell", { name: "codex" }).first()).toBeVisible()

  await page.getByRole("tab", { name: "Cron" }).click()
  await page.getByRole("button", { name: "Run now direct-nightly" }).click()
  await expect.poll(() => api.directGatewayApiCalls.includes("/v1/api/crons/run")).toBe(true)

  await page.getByRole("tab", { name: "Schema" }).click()
  await expect(page.getByText("workflows-sig")).toBeVisible()

  expect([...new Set(api.directGatewayApiCalls)].sort()).toEqual([
    "/v1/api/accounts",
    "/v1/api/crons",
    "/v1/api/crons/run",
    "/v1/api/docs",
    "/v1/api/memory-facts",
    "/v1/api/prompts",
    "/v1/api/schema-signature",
    "/v1/api/tickets",
    "/v1/api/workflows",
  ])
  expect(api.daemonGatewayRpcCalls).not.toContain("listTickets")
  expect(api.daemonGatewayRpcCalls).not.toContain("listDocs")
  expect(api.daemonGatewayRpcCalls).not.toContain("listAccounts")
})
