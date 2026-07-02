import { randomUUID } from "node:crypto"
import { mkdirSync, rmSync } from "node:fs"

import { afterEach, describe, expect, it } from "bun:test"

import {
  deleteWorkspaceRowById,
  insertWorkspaceRow,
} from "@/db/repositories/workspace-repository"
import { getWorkspaceHealth } from "@/services/supervisor-service"
import { resolveTestWorkspacePath } from "@/testing/test-workspace-path"

const workspacePathsToDelete = new Set<string>()
const workspaceIdsToDelete = new Set<string>()

function seedWorkspace(params: { createPath: boolean }) {
  const workspaceId = `supervisor-${randomUUID()}`
  const workspacePath = resolveTestWorkspacePath(workspaceId)
  const now = new Date().toISOString()

  if (params.createPath) {
    mkdirSync(workspacePath, { recursive: true })
  }

  insertWorkspaceRow({
    id: workspaceId,
    name: workspaceId,
    path: workspacePath,
    sourceType: "create",
    runtimeMode: "burns-managed",
    healthStatus: params.createPath ? "healthy" : "disconnected",
    createdAt: now,
    updatedAt: now,
  })

  workspacePathsToDelete.add(workspacePath)
  workspaceIdsToDelete.add(workspaceId)
  return workspaceId
}

afterEach(() => {
  for (const workspacePath of workspacePathsToDelete) {
    rmSync(workspacePath, { recursive: true, force: true })
  }
  workspacePathsToDelete.clear()
  for (const workspaceId of workspaceIdsToDelete) {
    deleteWorkspaceRowById(workspaceId)
  }
  workspaceIdsToDelete.clear()
})

describe("supervisor service", () => {
  it("reports healthy, disconnected, and unknown workspace health", () => {
    const healthyWorkspaceId = seedWorkspace({ createPath: true })
    const disconnectedWorkspaceId = seedWorkspace({ createPath: false })

    expect(getWorkspaceHealth(healthyWorkspaceId)).toMatchObject({
      workspaceId: healthyWorkspaceId,
      status: "healthy",
    })
    expect(getWorkspaceHealth(disconnectedWorkspaceId)).toMatchObject({
      workspaceId: disconnectedWorkspaceId,
      status: "disconnected",
    })
    expect(getWorkspaceHealth(`missing-${randomUUID()}`)).toMatchObject({
      status: "unknown",
    })
  })
})
