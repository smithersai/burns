import { existsSync } from "node:fs"

import { getLogger } from "@/logging/logger"
import { deleteWorkspace, listWorkspaces } from "@/services/workspace-service"

const logger = getLogger().child({ component: "workspace.reconciliation.service" })

const DEFAULT_MISSING_WORKSPACE_MONITOR_INTERVAL_MS = 5_000

export type MissingWorkspacePruneSummary = {
  checkedWorkspaces: number
  removedWorkspaces: number
  failedWorkspaces: number
}

type WorkspaceReconciliationOptions = {
  listRegisteredWorkspaces?: typeof listWorkspaces
  pathExists?: typeof existsSync
  deleteRegisteredWorkspace?: typeof deleteWorkspace
}

export async function pruneMissingWorkspaces(
  options: WorkspaceReconciliationOptions = {}
): Promise<MissingWorkspacePruneSummary> {
  const listRegisteredWorkspaces = options.listRegisteredWorkspaces ?? listWorkspaces
  const pathExists = options.pathExists ?? existsSync
  const deleteRegisteredWorkspace = options.deleteRegisteredWorkspace ?? deleteWorkspace
  const workspaces = listRegisteredWorkspaces()
  const missingWorkspaces = workspaces.filter((workspace) => !pathExists(workspace.path))

  if (missingWorkspaces.length === 0) {
    return {
      checkedWorkspaces: workspaces.length,
      removedWorkspaces: 0,
      failedWorkspaces: 0,
    }
  }

  let removedWorkspaces = 0
  let failedWorkspaces = 0

  for (const workspace of missingWorkspaces) {
    try {
      logger.warn(
        {
          event: "workspace.reconciliation.missing_workspace_removed",
          workspaceId: workspace.id,
          workspacePath: workspace.path,
        },
        "Removing missing workspace from Burns registry"
      )

      await deleteRegisteredWorkspace(workspace.id, { mode: "unlink" })
      removedWorkspaces += 1
    } catch (error) {
      failedWorkspaces += 1
      logger.error(
        {
          event: "workspace.reconciliation.remove_missing_workspace_failed",
          workspaceId: workspace.id,
          workspacePath: workspace.path,
          err: error,
        },
        "Failed removing missing workspace from Burns registry"
      )
    }
  }

  return {
    checkedWorkspaces: workspaces.length,
    removedWorkspaces,
    failedWorkspaces,
  }
}

export function startMissingWorkspaceMonitor(
  intervalMs = DEFAULT_MISSING_WORKSPACE_MONITOR_INTERVAL_MS,
  options: { prune?: typeof pruneMissingWorkspaces } = {}
) {
  const prune = options.prune ?? pruneMissingWorkspaces
  const runPrune = () => {
    void prune().catch((error) => {
      logger.error(
        {
          event: "workspace.reconciliation.monitor_tick_failed",
          err: error,
        },
        "Missing workspace monitor tick failed"
      )
    })
  }

  runPrune()
  const timer = setInterval(runPrune, intervalMs)
  timer.unref()

  return () => {
    clearInterval(timer)
  }
}
