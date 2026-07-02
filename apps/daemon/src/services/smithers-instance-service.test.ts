import { randomUUID } from "node:crypto"

import { afterEach, describe, expect, it } from "bun:test"
import type { Settings } from "@burns/shared"

import { insertWorkspaceRow } from "@/db/repositories/workspace-repository"
import { getSettingsDefaults } from "@/config/settings-defaults"
import {
  dropWorkspaceSmithersRecord,
  ensureWorkspaceSmithersBaseUrl,
  getSmithersBaseUrlSettingValue,
  getWorkspaceSmithersRuntimeConfig,
  getWorkspaceSmithersServerStatus,
  isWorkspaceSmithersManaged,
  reconcileManagedWorkspaceRuntimeAfterSettingsChange,
  restartWorkspaceSmithersServer,
  startWorkspaceSmithersServer,
  stopWorkspaceSmithersServer,
  warmWorkspaceSmithersInstances,
} from "@/services/smithers-instance-service"
import { resolveTestWorkspacePath } from "@/testing/test-workspace-path"

const originalFetch = globalThis.fetch

function seedWorkspace(params: { runtimeMode: "burns-managed" | "self-managed"; smithersBaseUrl?: string }) {
  const workspaceId = `test-workspace-${randomUUID()}`
  const now = new Date().toISOString()

  insertWorkspaceRow({
    id: workspaceId,
    name: workspaceId,
    path: resolveTestWorkspacePath(workspaceId),
    sourceType: "create",
    runtimeMode: params.runtimeMode,
    smithersBaseUrl: params.smithersBaseUrl,
    healthStatus: "healthy",
    createdAt: now,
    updatedAt: now,
  })

  return workspaceId
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe("smithers instance service workspace operations", () => {
  it("returns self-managed status payload details with heartbeat", async () => {
    const workspaceId = seedWorkspace({
      runtimeMode: "self-managed",
      smithersBaseUrl: "http://127.0.0.1:8123",
    })
    globalThis.fetch = (async () => Response.json({ runs: [] })) as unknown as typeof fetch

    const status = await getWorkspaceSmithersServerStatus(workspaceId)

    expect(status).toMatchObject({
      workspaceId,
      runtimeMode: "self-managed",
      processState: "self-managed",
      restartCount: 0,
      crashCount: 0,
      port: 8123,
      baseUrl: "http://127.0.0.1:8123",
    })
    expect(typeof status.lastHeartbeatAt).toBe("string")
  })

  it("treats self-managed control actions as non-destructive no-ops", async () => {
    const workspaceId = seedWorkspace({
      runtimeMode: "self-managed",
      smithersBaseUrl: "https://smithers.example.com",
    })
    globalThis.fetch = (async () => Response.json({ runs: [] })) as unknown as typeof fetch

    const started = await startWorkspaceSmithersServer(workspaceId)
    const restarted = await restartWorkspaceSmithersServer(workspaceId)
    const stopped = await stopWorkspaceSmithersServer(workspaceId)

    for (const status of [started, restarted, stopped]) {
      expect(status).toMatchObject({
        workspaceId,
        runtimeMode: "self-managed",
        processState: "self-managed",
        restartCount: 0,
        crashCount: 0,
        port: 443,
        baseUrl: "https://smithers.example.com",
      })
      expect(typeof status.lastHeartbeatAt).toBe("string")
    }
  })

  it("returns null self-managed heartbeat when endpoint is unreachable", async () => {
    const workspaceId = seedWorkspace({
      runtimeMode: "self-managed",
      smithersBaseUrl: "https://smithers.example.com",
    })
    globalThis.fetch = (async () => {
      throw new Error("connection refused")
    }) as unknown as typeof fetch

    const status = await getWorkspaceSmithersServerStatus(workspaceId)

    expect(status).toMatchObject({
      workspaceId,
      runtimeMode: "self-managed",
      processState: "self-managed",
      lastHeartbeatAt: null,
    })
  })

  it("returns disabled managed status in test runtime", async () => {
    const workspaceId = seedWorkspace({ runtimeMode: "burns-managed" })

    const status = await startWorkspaceSmithersServer(workspaceId)

    expect(status).toMatchObject({
      workspaceId,
      runtimeMode: "burns-managed",
      processState: "disabled",
      lastHeartbeatAt: null,
      restartCount: 0,
      crashCount: 0,
      port: 7331,
      baseUrl: "http://localhost:7331",
    })
  })

  it("exposes disabled managed runtime settings and runtime config", () => {
    const workspaceId = seedWorkspace({ runtimeMode: "burns-managed" })

    expect(isWorkspaceSmithersManaged()).toBe(false)
    expect(getSmithersBaseUrlSettingValue()).toBe("http://localhost:7331")
    expect(getWorkspaceSmithersRuntimeConfig(workspaceId)).toMatchObject({
      workspaceId,
      workspaceRuntimeMode: "burns-managed",
      managementMode: "disabled",
      baseUrl: "http://localhost:7331",
      baseUrlSource: "global-setting",
      canAutoRestart: false,
    })
  })

  it("returns or rejects self-managed base URLs without mutating process records", async () => {
    const workspaceId = seedWorkspace({
      runtimeMode: "self-managed",
      smithersBaseUrl: "http://127.0.0.1:9456",
    })

    await expect(
      ensureWorkspaceSmithersBaseUrl({
        id: workspaceId,
        name: workspaceId,
        path: resolveTestWorkspacePath(workspaceId),
        sourceType: "create",
        runtimeMode: "self-managed",
        smithersBaseUrl: "http://127.0.0.1:9456",
        healthStatus: "healthy",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    ).resolves.toBe("http://127.0.0.1:9456")

    await expect(
      ensureWorkspaceSmithersBaseUrl({
        id: "missing-url",
        name: "missing-url",
        path: resolveTestWorkspacePath("missing-url"),
        sourceType: "create",
        runtimeMode: "self-managed",
        healthStatus: "healthy",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    ).rejects.toThrow("Self-managed workspace missing-url is missing smithersBaseUrl")
  })

  it("returns 404 when workspace server status is requested for a missing workspace", async () => {
    await expect(getWorkspaceSmithersServerStatus(`missing-${randomUUID()}`)).rejects.toMatchObject({
      status: 404,
    })
  })

  it("drops missing process records and skips warmups when managed runtime is disabled", async () => {
    const workspaceId = seedWorkspace({ runtimeMode: "burns-managed" })

    dropWorkspaceSmithersRecord(workspaceId)
    dropWorkspaceSmithersRecord(`missing-${randomUUID()}`)

    await expect(warmWorkspaceSmithersInstances([])).resolves.toBeUndefined()
    await expect(
      warmWorkspaceSmithersInstances([
        {
          id: workspaceId,
          name: workspaceId,
          path: resolveTestWorkspacePath(workspaceId),
          sourceType: "create",
          runtimeMode: "burns-managed",
          healthStatus: "disconnected",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ])
    ).resolves.toBeUndefined()
  })

  it("summarizes managed runtime reconciliation when no managed records are active", async () => {
    const previousSettings = getSettingsDefaults()
    const unchangedSettings: Settings = {
      ...previousSettings,
      diagnosticsLogLevel: previousSettings.diagnosticsLogLevel === "info" ? "debug" : "info",
    }

    await expect(
      reconcileManagedWorkspaceRuntimeAfterSettingsChange(previousSettings, unchangedSettings)
    ).resolves.toEqual({
      managedRuntimeSettingsChanged: false,
      managedModeChanged: false,
      affectedManagedWorkspaces: 0,
      restartedManagedWorkspaces: 0,
      stoppedManagedWorkspaces: 0,
      daemonSettingsChanged: false,
      daemonRestartScheduled: false,
    })

    await expect(
      reconcileManagedWorkspaceRuntimeAfterSettingsChange(
        { ...previousSettings, smithersManagedPerWorkspace: false },
        { ...previousSettings, smithersManagedPerWorkspace: true }
      )
    ).resolves.toMatchObject({
      managedRuntimeSettingsChanged: true,
      managedModeChanged: true,
      affectedManagedWorkspaces: 0,
      restartedManagedWorkspaces: 0,
      stoppedManagedWorkspaces: 0,
    })
  })
})
