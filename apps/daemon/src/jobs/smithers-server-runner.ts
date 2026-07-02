import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

import React from "react"
import { createSmithers, mdxPlugin } from "smithers-orchestrator"
import { Gateway } from "smithers-orchestrator/server"

type GatewayConstructorOptions = ConstructorParameters<typeof Gateway>[0] & {
  identity?: {
    backend?: string
    version?: string
  }
}

type GatewayRegisterOptions = Parameters<Gateway["register"]>[2] & {
  entryFile?: string
  system?: boolean
}

function requireEnv(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }

  return value
}

function parsePort(rawValue: string) {
  const value = Number(rawValue)
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error(`Invalid Smithers port: ${rawValue}`)
  }

  return value
}

function parseOptionalPid(rawValue: string | undefined) {
  if (!rawValue) {
    return null
  }

  const parsed = Number(rawValue)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null
  }

  return parsed
}

function parseBoolean(rawValue: string | undefined) {
  if (!rawValue) {
    return false
  }

  const normalized = rawValue.trim().toLowerCase()
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on"
}

function parsePositiveInt(rawValue: string | undefined, fallback: number) {
  if (!rawValue) {
    return fallback
  }

  const parsed = Number(rawValue)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback
  }

  return parsed
}

const workspaceId = requireEnv("BURNS_SMITHERS_WORKSPACE_ID")
const workspacePath = requireEnv("BURNS_SMITHERS_WORKSPACE_PATH")
const dbPath = requireEnv("BURNS_SMITHERS_DB_PATH")
const port = parsePort(requireEnv("BURNS_SMITHERS_PORT"))
const allowNetwork = parseBoolean(process.env.BURNS_SMITHERS_ALLOW_NETWORK)
const maxBodyBytes = parsePositiveInt(process.env.BURNS_SMITHERS_MAX_BODY_BYTES, 1_048_576)
const rootDirPolicy = process.env.BURNS_SMITHERS_ROOT_DIR_POLICY?.trim() || "workspace-root"
const daemonPid = parseOptionalPid(process.env.BURNS_DAEMON_PID)
const workflowRoot = path.join(workspacePath, ".smithers", "workflows")
const uiRoot = path.join(workspacePath, ".smithers", "ui")

mkdirSync(path.dirname(dbPath), { recursive: true })

type WorkflowEntry = {
  id: string
  entryFile: string
  system?: boolean
}

function isWorkflowSourceFile(fileName: string) {
  return fileName.endsWith(".tsx") || fileName.endsWith(".ts")
}

function stripWorkflowExtension(fileName: string) {
  return fileName.replace(/\.(tsx|ts)$/i, "")
}

function discoverManagedWorkflows() {
  if (!existsSync(workflowRoot)) {
    return []
  }

  const entries: WorkflowEntry[] = []
  const directoryEntries = readdirSync(workflowRoot, { withFileTypes: true }).sort((left, right) =>
    left.name.localeCompare(right.name)
  )

  for (const directoryEntry of directoryEntries) {
    const entryPath = path.join(workflowRoot, directoryEntry.name)

    if (directoryEntry.isDirectory()) {
      for (const fileName of ["workflow.tsx", "workflow.ts"] as const) {
        const entryFile = path.join(entryPath, fileName)
        if (!existsSync(entryFile)) {
          continue
        }

        entries.push({
          id: directoryEntry.name,
          entryFile,
        })
        break
      }
      continue
    }

    if (!directoryEntry.isFile() || !isWorkflowSourceFile(directoryEntry.name)) {
      continue
    }

    entries.push({
      id: stripWorkflowExtension(directoryEntry.name),
      entryFile: entryPath,
    })
  }

  return entries
}

async function loadWorkflow(entryFile: string) {
  mdxPlugin()
  const stats = statSync(entryFile)
  const moduleUrl = `${pathToFileURL(entryFile).href}?mtime=${Math.floor(stats.mtimeMs)}`
  const mod = await import(moduleUrl)
  if (!mod.default) {
    throw new Error(`Workflow must export default: ${entryFile}`)
  }
  return mod.default
}

process.chdir(workspacePath)
process.env.SMITHERS_BACKEND = "sqlite"

const gateway = new Gateway({
  heartbeatMs: 15_000,
  maxBodyBytes,
  workspaceRoot: workspacePath,
  identity: {
    backend: "sqlite",
    version: "local-linked",
  },
  ui: true,
  operatorUi: { path: "/console" },
} as GatewayConstructorOptions)

const discoveredWorkflows = discoverManagedWorkflows()
const registeredWorkflowIds: string[] = []

for (const workflowEntry of discoveredWorkflows) {
  try {
    const workflow = await loadWorkflow(workflowEntry.entryFile)
    const uiEntry = path.join(uiRoot, `${workflowEntry.id}.tsx`)
    const registerOptions = {
      entryFile: workflowEntry.entryFile,
      system: workflowEntry.system,
      ...(existsSync(uiEntry)
        ? {
            ui: {
              entry: uiEntry,
              title: workflow.readableName ?? workflowEntry.id,
            },
          }
        : {}),
    } as GatewayRegisterOptions

    gateway.register(workflowEntry.id, workflow, registerOptions)
    registeredWorkflowIds.push(workflowEntry.id)
  } catch (error) {
    console.warn(
      `[smithers-runner:${workspaceId}] skipping workflow ${workflowEntry.id}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

if (registeredWorkflowIds.length === 0) {
  const fallbackApi = createSmithers({}, { dbPath })
  gateway.register(
    "workspace",
    fallbackApi.smithers(() => React.createElement(fallbackApi.Workflow, { name: "workspace" }))
  )
  registeredWorkflowIds.push("workspace")
}

const server = await gateway.listen({ port, host: "127.0.0.1" })

let shuttingDown = false
let daemonMonitorInterval: ReturnType<typeof setInterval> | null = null

function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    const errorCode = (error as { code?: string }).code
    return errorCode === "EPERM"
  }
}

function closeAndExit(exitCode: number) {
  if (daemonMonitorInterval) {
    clearInterval(daemonMonitorInterval)
    daemonMonitorInterval = null
  }

  process.exit(exitCode)
}

function shutdown(reason: string) {
  if (shuttingDown) {
    return
  }

  shuttingDown = true
  console.info(`[smithers-runner:${workspaceId}] shutting down (${reason})`)

  const forceExitTimer = setTimeout(() => {
    closeAndExit(1)
  }, 8_000)

  forceExitTimer.unref()

  if (!server.listening) {
    clearTimeout(forceExitTimer)
    closeAndExit(1)
    return
  }

  server.close((error?: Error) => {
    clearTimeout(forceExitTimer)
    if (error) {
      console.error(`[smithers-runner:${workspaceId}] close failed`, error)
      closeAndExit(1)
      return
    }

    closeAndExit(0)
  })
}

process.on("SIGTERM", () => shutdown("SIGTERM"))
process.on("SIGINT", () => shutdown("SIGINT"))
process.on("uncaughtException", (error) => {
  console.error(`[smithers-runner:${workspaceId}] uncaught exception`, error)
  shutdown("uncaughtException")
})
process.on("unhandledRejection", (error) => {
  console.error(`[smithers-runner:${workspaceId}] unhandled rejection`, error)
  shutdown("unhandledRejection")
})

server.once("listening", () => {
  console.info(
    `[smithers-runner:${workspaceId}] gateway listening on http://127.0.0.1:${port} (rootDir=${workspacePath}; db=${dbPath}; workflows=${registeredWorkflowIds.join(",")}; rootDirPolicy=${rootDirPolicy})`
  )
})

server.on("error", (error) => {
  console.error(`[smithers-runner:${workspaceId}] server error`, error)
  shutdown("serverError")
})

if (daemonPid !== null) {
  daemonMonitorInterval = setInterval(() => {
    if (!isProcessAlive(daemonPid)) {
      shutdown("daemonExited")
    }
  }, 1_000)

  daemonMonitorInterval.unref()
}
