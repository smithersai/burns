import { afterEach, describe, expect, it } from "bun:test"

import { createApp } from "./app"
import { clearSettingsForTests } from "@/services/settings-service"
import {
  DAEMON_HEALTH_PATH,
  DAEMON_METRICS_PATH,
  normalizeHttpMetricPath,
  resetDaemonHttpMetricsForTests,
} from "@/server/routes/health-routes"

afterEach(() => {
  clearSettingsForTests()
  resetDaemonHttpMetricsForTests()
})

describe("daemon route method guards", () => {
  it("returns 404 for non-GET requests on read-only routes", async () => {
    const app = createApp()
    const postOnlyPaths = [
      "/api/health",
      "/api/metrics",
      "/api/workspaces/workspace-1/approvals",
      "/api/settings",
      "/api/doctor",
      "/api/agents/clis",
    ]

    for (const path of postOnlyPaths) {
      const response = await app.fetch(new Request(`http://localhost:7332${path}`, { method: "POST" }))
      expect(response.status).toBe(404)
    }
  })

  it("still serves GET requests on read-only routes", async () => {
    const app = createApp()

    const response = await app.fetch(new Request("http://localhost:7332/api/settings", { method: "GET" }))

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      allowNetwork: false,
      maxConcurrency: 4,
      maxBodyBytes: 1048576,
      smithersAuthMode: "bearer",
      rootDirPolicy: "workspace-root",
    })
  })

  it("serves daemon Prometheus metrics with normalized route labels", async () => {
    resetDaemonHttpMetricsForTests()
    const app = createApp()

    const healthResponse = await app.fetch(
      new Request(`http://localhost:7332${DAEMON_HEALTH_PATH}`, { method: "GET" })
    )
    const missingWorkspaceResponse = await app.fetch(
      new Request("http://localhost:7332/api/workspaces/workspace-123/gateway/rpc/listTickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ params: {} }),
      })
    )
    const metricsResponse = await app.fetch(
      new Request(`http://localhost:7332${DAEMON_METRICS_PATH}`, { method: "GET" })
    )

    expect(healthResponse.status).toBe(200)
    expect(missingWorkspaceResponse.status).toBe(404)
    expect(metricsResponse.status).toBe(200)
    expect(metricsResponse.headers.get("content-type")).toContain("text/plain")

    const metrics = await metricsResponse.text()
    expect(metrics).toContain("burns_daemon_uptime_seconds")
    expect(metrics).toContain(
      'burns_daemon_http_requests_total{method="GET",path="/api/health",status_class="2xx"} 1'
    )
    expect(metrics).toContain(
      'burns_daemon_http_requests_total{method="POST",path="/api/workspaces/:workspaceId/gateway/rpc/:method",status_class="4xx"} 1'
    )
  })

  it("normalizes dynamic HTTP metric paths without changing collection routes", () => {
    expect(normalizeHttpMetricPath("/api/workspaces/discover-local-workflows")).toBe(
      "/api/workspaces/discover-local-workflows"
    )
    expect(
      normalizeHttpMetricPath(
        "/api/workspaces/workspace-1/runs/run-1/nodes/node-1/approve"
      )
    ).toBe("/api/workspaces/:workspaceId/runs/:runId/nodes/:nodeId/approve")
    expect(
      normalizeHttpMetricPath(
        "/api/workspaces/workspace-1/workflows/workflow-1/files/content"
      )
    ).toBe("/api/workspaces/:workspaceId/workflows/:workflowId/files/content")
  })
})
