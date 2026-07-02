import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, rmSync } from "node:fs"

import { afterEach, describe, expect, it } from "bun:test"

import {
  deleteWorkspaceRowById,
  findWorkspaceRowById,
  insertWorkspaceRow,
} from "@/db/repositories/workspace-repository"
import {
  pruneMissingWorkspaces,
  startMissingWorkspaceMonitor,
} from "@/services/workspace-reconciliation-service"
import { resolveTestWorkspacePath } from "@/testing/test-workspace-path"

const workspacePathsToDelete = new Set<string>()
const workspaceIdsToDelete = new Set<string>()

function seedWorkspace(params: { createPath: boolean }) {
  const workspaceId = `test-workspace-${randomUUID()}`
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
    healthStatus: existsSync(workspacePath) ? "healthy" : "disconnected",
    createdAt: now,
    updatedAt: now,
  })

  workspacePathsToDelete.add(workspacePath)
  workspaceIdsToDelete.add(workspaceId)

  return { workspaceId, workspacePath }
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

describe("workspace reconciliation service", () => {
  it("reports a no-op summary when every workspace path exists", async () => {
    const existingWorkspace = seedWorkspace({ createPath: true })

    const summary = await pruneMissingWorkspaces({
      listRegisteredWorkspaces: () => [
        {
          id: existingWorkspace.workspaceId,
          name: existingWorkspace.workspaceId,
          path: existingWorkspace.workspacePath,
          sourceType: "create",
          runtimeMode: "burns-managed",
          healthStatus: "healthy",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      pathExists: () => true,
    })

    expect(summary.checkedWorkspaces).toEqual(expect.any(Number))
    expect(summary.removedWorkspaces).toBe(0)
    expect(summary.failedWorkspaces).toBe(0)
    expect(findWorkspaceRowById(existingWorkspace.workspaceId)).toMatchObject({
      id: existingWorkspace.workspaceId,
    })
  })

  it("reports delete failures without stopping the whole prune", async () => {
    const missingWorkspace = seedWorkspace({ createPath: false })
    const existingWorkspace = seedWorkspace({ createPath: false })

    const summary = await pruneMissingWorkspaces({
      listRegisteredWorkspaces: () => [
        {
          id: missingWorkspace.workspaceId,
          name: missingWorkspace.workspaceId,
          path: missingWorkspace.workspacePath,
          sourceType: "create",
          runtimeMode: "burns-managed",
          healthStatus: "disconnected",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: existingWorkspace.workspaceId,
          name: existingWorkspace.workspaceId,
          path: existingWorkspace.workspacePath,
          sourceType: "create",
          runtimeMode: "burns-managed",
          healthStatus: "disconnected",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      pathExists: () => false,
      async deleteRegisteredWorkspace(workspaceId) {
        if (workspaceId === missingWorkspace.workspaceId) {
          throw new Error("delete failed")
        }
        await deleteWorkspaceRowById(workspaceId)
        return {
          workspaceId,
          mode: "unlink",
          path: existingWorkspace.workspacePath,
          filesDeleted: false,
        }
      },
    })

    expect(summary).toEqual({
      checkedWorkspaces: 2,
      removedWorkspaces: 1,
      failedWorkspaces: 1,
    })
    expect(findWorkspaceRowById(missingWorkspace.workspaceId)).toMatchObject({
      id: missingWorkspace.workspaceId,
    })
    expect(findWorkspaceRowById(existingWorkspace.workspaceId)).toBeNull()
  })

  it("removes missing workspaces from the Burns registry", async () => {
    const missingWorkspace = seedWorkspace({ createPath: false })
    const existingWorkspace = seedWorkspace({ createPath: true })

    const summary = await pruneMissingWorkspaces()

    expect(summary.checkedWorkspaces).toEqual(expect.any(Number))
    expect(summary.removedWorkspaces).toBeGreaterThanOrEqual(1)
    expect(summary.failedWorkspaces).toBe(0)
    expect(findWorkspaceRowById(missingWorkspace.workspaceId)).toBeNull()
    expect(findWorkspaceRowById(existingWorkspace.workspaceId)).toMatchObject({
      id: existingWorkspace.workspaceId,
    })
  })

  it("starts and stops the missing workspace monitor", async () => {
    const missingWorkspace = seedWorkspace({ createPath: false })

    const stopMonitor = startMissingWorkspaceMonitor(20)
    await new Promise((resolve) => setTimeout(resolve, 50))
    stopMonitor()

    expect(findWorkspaceRowById(missingWorkspace.workspaceId)).toBeNull()
  })

  it("keeps the monitor alive when a prune tick rejects", async () => {
    let calls = 0
    const stopMonitor = startMissingWorkspaceMonitor(20, {
      async prune() {
        calls += 1
        throw new Error("prune failed")
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 50))
    stopMonitor()

    expect(calls).toBeGreaterThanOrEqual(1)
  })
})
