import { randomUUID } from "node:crypto"
import { rmSync } from "node:fs"

import { afterEach, describe, expect, it } from "bun:test"

import type { Settings, Workspace } from "@burns/shared"

import { getSettingsDefaults } from "@/config/settings-defaults"
import {
  buildSmithersAuthHeaders,
  getBurnsSmithersRuntimeDefaults,
  haveManagedRuntimeSettingsChanged,
  resolveWorkspaceSmithersRuntimeConfig,
} from "@/services/smithers-runtime-config-service"
import { clearSettingsForTests, updateSettings } from "@/services/settings-service"
import { resolveTestWorkspacePath } from "@/testing/test-workspace-path"

const workspacePathsToDelete = new Set<string>()

function testWorkspacePath(label: string) {
  const workspacePath = resolveTestWorkspacePath(`runtime-config-${label}-${randomUUID()}`)
  workspacePathsToDelete.add(workspacePath)
  return workspacePath
}

function updateSmithersSettings(overrides: Partial<Parameters<typeof updateSettings>[0]> = {}) {
  return updateSettings({
    workspaceRoot: testWorkspacePath("root"),
    defaultAgent: "Codex",
    smithersBaseUrl: "https://smithers.example.com/",
    allowNetwork: true,
    maxConcurrency: 7,
    maxBodyBytes: 2_097_152,
    smithersManagedPerWorkspace: true,
    smithersAuthMode: "bearer",
    smithersAuthToken: "secret-token",
    clearSmithersAuthToken: false,
    rootDirPolicy: "process-default",
    diagnosticsLogLevel: "debug",
    diagnosticsPrettyLogs: true,
    ...overrides,
  })
}

function workspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: `workspace-${randomUUID()}`,
    name: "Runtime Config Workspace",
    path: testWorkspacePath("workspace"),
    sourceType: "create",
    runtimeMode: "burns-managed",
    healthStatus: "healthy",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

afterEach(() => {
  clearSettingsForTests()
  for (const workspacePath of workspacePathsToDelete) {
    rmSync(workspacePath, { recursive: true, force: true })
  }
  workspacePathsToDelete.clear()
})

describe("smithers runtime config service", () => {
  it("returns Burns-managed runtime defaults from persisted settings", () => {
    updateSmithersSettings()

    expect(getBurnsSmithersRuntimeDefaults()).toEqual({
      smithersManagedPerWorkspace: true,
      smithersBaseUrl: "https://smithers.example.com",
      allowNetwork: true,
      maxConcurrency: 7,
      maxBodyBytes: 2_097_152,
      rootDirPolicy: "process-default",
    })
  })

  it("detects settings that require managed Smithers restarts", () => {
    const previous = getSettingsDefaults()
    const unchanged: Settings = {
      ...previous,
      defaultAgent: "Different Agent",
      diagnosticsLogLevel: "debug",
      diagnosticsPrettyLogs: !previous.diagnosticsPrettyLogs,
      smithersBaseUrl: "https://different.example.com",
      smithersAuthMode: "x-smithers-key",
      hasSmithersAuthToken: !previous.hasSmithersAuthToken,
    }

    expect(haveManagedRuntimeSettingsChanged(previous, unchanged)).toBe(false)
    expect(
      haveManagedRuntimeSettingsChanged(previous, {
        ...previous,
        allowNetwork: !previous.allowNetwork,
      })
    ).toBe(true)
    expect(
      haveManagedRuntimeSettingsChanged(previous, {
        ...previous,
        smithersManagedPerWorkspace: !previous.smithersManagedPerWorkspace,
      })
    ).toBe(true)
    expect(
      haveManagedRuntimeSettingsChanged(previous, {
        ...previous,
        maxBodyBytes: previous.maxBodyBytes + 1,
      })
    ).toBe(true)
    expect(
      haveManagedRuntimeSettingsChanged(previous, {
        ...previous,
        rootDirPolicy: previous.rootDirPolicy === "workspace-root" ? "process-default" : "workspace-root",
      })
    ).toBe(true)
  })

  it("builds configured Smithers auth headers without leaking missing tokens", () => {
    expect(buildSmithersAuthHeaders()).toEqual({})

    updateSmithersSettings({ smithersAuthMode: "bearer", smithersAuthToken: "bearer-token" })
    expect(buildSmithersAuthHeaders()).toEqual({ authorization: "Bearer bearer-token" })

    updateSmithersSettings({ smithersAuthMode: "x-smithers-key", smithersAuthToken: "key-token" })
    expect(buildSmithersAuthHeaders()).toEqual({ "x-smithers-key": "key-token" })

    updateSmithersSettings({ clearSmithersAuthToken: true, smithersAuthToken: undefined })
    expect(buildSmithersAuthHeaders()).toEqual({})
  })

  it("resolves self-managed workspace runtime config from the workspace URL", () => {
    updateSmithersSettings({
      allowNetwork: false,
      smithersAuthMode: "x-smithers-key",
      rootDirPolicy: "workspace-root",
    })

    const targetWorkspace = workspace({
      runtimeMode: "self-managed",
      smithersBaseUrl: "http://127.0.0.1:9123",
    })

    expect(resolveWorkspaceSmithersRuntimeConfig(targetWorkspace)).toMatchObject({
      workspaceId: targetWorkspace.id,
      workspaceRuntimeMode: "self-managed",
      managementMode: "self-managed",
      baseUrl: "http://127.0.0.1:9123",
      baseUrlSource: "workspace",
      allowNetwork: false,
      rootDirPolicy: "workspace-root",
      smithersAuthMode: "x-smithers-key",
      hasSmithersAuthToken: true,
      canAutoRestart: false,
    })
  })

  it("resolves disabled and pending Burns-managed workspace runtime config", () => {
    updateSmithersSettings({
      smithersManagedPerWorkspace: false,
      smithersBaseUrl: "https://global-smithers.example.com",
    })

    expect(resolveWorkspaceSmithersRuntimeConfig(workspace())).toMatchObject({
      managementMode: "disabled",
      baseUrl: "https://global-smithers.example.com",
      baseUrlSource: "global-setting",
      canAutoRestart: false,
    })

    updateSmithersSettings({ smithersManagedPerWorkspace: true })

    expect(resolveWorkspaceSmithersRuntimeConfig(workspace())).toMatchObject({
      managementMode: "burns-managed",
      baseUrl: null,
      baseUrlSource: "pending-managed-instance",
      canAutoRestart: true,
    })
  })

  it("uses managed instance URLs when Burns has started a workspace runtime", () => {
    updateSmithersSettings({ smithersManagedPerWorkspace: true })
    const targetWorkspace = workspace()

    expect(
      resolveWorkspaceSmithersRuntimeConfig(targetWorkspace, {
        managedBaseUrl: "http://127.0.0.1:7444",
      })
    ).toMatchObject({
      workspaceId: targetWorkspace.id,
      managementMode: "burns-managed",
      baseUrl: "http://127.0.0.1:7444",
      baseUrlSource: "managed-instance",
      canAutoRestart: true,
    })
  })
})
