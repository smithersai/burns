import { existsSync, lstatSync, mkdirSync, renameSync, symlinkSync } from "node:fs"
import path from "node:path"

import { REPOSITORY_ROOT } from "@/config/paths"

const WORKSPACE_SMITHERS_DIRECTORY = ".smithers"
const WORKSPACE_WORKFLOWS_DIRECTORY = "workflows"
const MANAGED_SMITHERS_DB_BASENAME = "smithers.db"

function hasFilesystemEntry(targetPath: string) {
  try {
    lstatSync(targetPath)
    return true
  } catch {
    return false
  }
}

function ensureWorkspaceNodeModulesLink(workspacePath: string) {
  const workspaceNodeModulesPath = path.join(workspacePath, "node_modules")
  if (hasFilesystemEntry(workspaceNodeModulesPath)) {
    return
  }

  const daemonNodeModulesPath = path.join(REPOSITORY_ROOT, "node_modules")
  if (!existsSync(daemonNodeModulesPath)) {
    return
  }

  symlinkSync(daemonNodeModulesPath, workspaceNodeModulesPath, "dir")
}

function moveIfPresent(sourcePath: string, destinationPath: string) {
  if (!existsSync(sourcePath) || existsSync(destinationPath)) {
    return
  }

  mkdirSync(path.dirname(destinationPath), { recursive: true })
  renameSync(sourcePath, destinationPath)
}

function migrateLegacyDirectory(workspacePath: string, relativeSourcePath: string, relativeDestinationPath: string) {
  moveIfPresent(
    path.join(workspacePath, relativeSourcePath),
    path.join(workspacePath, relativeDestinationPath)
  )
}

function migrateManagedSmithersDatabaseFiles(workspacePath: string) {
  for (const suffix of ["", "-shm", "-wal"]) {
    const destinationPath = path.join(workspacePath, `${MANAGED_SMITHERS_DB_BASENAME}${suffix}`)

    moveIfPresent(
      path.join(workspacePath, ".mr-burns", "state", `${MANAGED_SMITHERS_DB_BASENAME}${suffix}`),
      destinationPath
    )
    moveIfPresent(
      path.join(workspacePath, ".burns", "state", `${MANAGED_SMITHERS_DB_BASENAME}${suffix}`),
      destinationPath
    )
    moveIfPresent(
      path.join(getWorkspaceSmithersRoot(workspacePath), "state", `${MANAGED_SMITHERS_DB_BASENAME}${suffix}`),
      destinationPath
    )
  }
}

export function getWorkspaceSmithersRoot(workspacePath: string) {
  return path.join(workspacePath, WORKSPACE_SMITHERS_DIRECTORY)
}

export function getWorkspaceWorkflowRootPath(workspacePath: string) {
  return path.join(getWorkspaceSmithersRoot(workspacePath), WORKSPACE_WORKFLOWS_DIRECTORY)
}

export function getWorkspaceSmithersStateDirectory(workspacePath: string) {
  return path.join(getWorkspaceSmithersRoot(workspacePath), "state")
}

export function getManagedSmithersDbPath(workspacePath: string) {
  return path.join(workspacePath, MANAGED_SMITHERS_DB_BASENAME)
}

export function ensureWorkspaceSmithersLayout(workspacePath: string) {
  migrateLegacyDirectory(workspacePath, ".mr-burns/workflows", ".smithers/workflows")
  migrateLegacyDirectory(workspacePath, ".burns/workflows", ".smithers/workflows")
  migrateLegacyDirectory(workspacePath, ".mr-burns/state", ".smithers/state")
  migrateLegacyDirectory(workspacePath, ".burns/state", ".smithers/state")
  migrateManagedSmithersDatabaseFiles(workspacePath)

  const workflowRoot = getWorkspaceWorkflowRootPath(workspacePath)
  mkdirSync(workflowRoot, { recursive: true })
  mkdirSync(getWorkspaceSmithersStateDirectory(workspacePath), { recursive: true })
  ensureWorkspaceNodeModulesLink(workspacePath)

  return {
    smithersRoot: getWorkspaceSmithersRoot(workspacePath),
    workflowRoot,
    stateRoot: getWorkspaceSmithersStateDirectory(workspacePath),
    dbPath: getManagedSmithersDbPath(workspacePath),
  }
}
