import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it } from "bun:test"

import {
  getDefaultSmithersAuthToken,
  getDefaultSmithersManagedPerWorkspace,
  getSettingsDefaults,
} from "@/config/settings-defaults"

const envKeys = [
  "BURNS_DEFAULT_AGENT",
  "BURNS_LOG_LEVEL",
  "BURNS_LOG_PRETTY",
  "BURNS_SMITHERS_ALLOW_NETWORK",
  "BURNS_SMITHERS_AUTH_MODE",
  "BURNS_SMITHERS_AUTH_TOKEN",
  "BURNS_SMITHERS_BASE_URL",
  "BURNS_SMITHERS_MANAGED_MODE",
  "BURNS_SMITHERS_MAX_BODY_BYTES",
  "BURNS_SMITHERS_MAX_CONCURRENCY",
  "BURNS_SMITHERS_ROOT_DIR_POLICY",
  "BURNS_WORKSPACES_ROOT",
  "NODE_ENV",
] as const

const originalEnv = new Map<string, string | undefined>()
const pathsToDelete = new Set<string>()

for (const key of envKeys) {
  originalEnv.set(key, process.env[key])
}

function createTempDirectory() {
  const directoryPath = mkdtempSync(path.join(tmpdir(), "burns-settings-defaults-"))
  pathsToDelete.add(directoryPath)
  return directoryPath
}

function resetEnv() {
  for (const key of envKeys) {
    const value = originalEnv.get(key)
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
}

afterEach(() => {
  resetEnv()
  for (const targetPath of pathsToDelete) {
    rmSync(targetPath, { recursive: true, force: true })
  }
  pathsToDelete.clear()
})

describe("settings defaults", () => {
  it("reads supported environment overrides", () => {
    const workspaceRoot = path.join(createTempDirectory(), "workspaces")
    process.env.BURNS_WORKSPACES_ROOT = workspaceRoot
    process.env.BURNS_DEFAULT_AGENT = "  Codex  "
    process.env.BURNS_SMITHERS_BASE_URL = "  https://smithers.example.com/base/  "
    process.env.BURNS_SMITHERS_ALLOW_NETWORK = "yes"
    process.env.BURNS_SMITHERS_MAX_CONCURRENCY = "9"
    process.env.BURNS_SMITHERS_MAX_BODY_BYTES = "2048"
    process.env.BURNS_SMITHERS_MANAGED_MODE = "0"
    process.env.BURNS_SMITHERS_AUTH_MODE = "x-smithers-key"
    process.env.BURNS_SMITHERS_AUTH_TOKEN = "  secret-token  "
    process.env.BURNS_SMITHERS_ROOT_DIR_POLICY = "process-default"
    process.env.BURNS_LOG_LEVEL = "trace"
    process.env.BURNS_LOG_PRETTY = "on"
    process.env.NODE_ENV = "production"

    expect(getDefaultSmithersAuthToken()).toBe("secret-token")
    expect(getDefaultSmithersManagedPerWorkspace()).toBe(false)
    expect(getSettingsDefaults()).toMatchObject({
      workspaceRoot,
      defaultAgent: "Codex",
      smithersBaseUrl: "https://smithers.example.com/base/",
      allowNetwork: true,
      maxConcurrency: 9,
      maxBodyBytes: 2048,
      smithersManagedPerWorkspace: false,
      smithersAuthMode: "x-smithers-key",
      hasSmithersAuthToken: true,
      rootDirPolicy: "process-default",
      diagnosticsLogLevel: "trace",
      diagnosticsPrettyLogs: true,
    })
  })

  it("falls back for invalid optional environment values", () => {
    process.env.BURNS_WORKSPACES_ROOT = path.join(createTempDirectory(), "workspaces")
    process.env.BURNS_SMITHERS_ALLOW_NETWORK = "maybe"
    process.env.BURNS_SMITHERS_MAX_CONCURRENCY = "0"
    process.env.BURNS_SMITHERS_MAX_BODY_BYTES = "nan"
    process.env.BURNS_SMITHERS_AUTH_TOKEN = "   "
    process.env.BURNS_LOG_LEVEL = "verbose"
    process.env.BURNS_LOG_PRETTY = "maybe"
    process.env.NODE_ENV = "test"

    expect(getDefaultSmithersAuthToken()).toBeNull()
    expect(getDefaultSmithersManagedPerWorkspace()).toBe(false)
    expect(getSettingsDefaults()).toMatchObject({
      allowNetwork: false,
      maxConcurrency: 4,
      maxBodyBytes: 1_048_576,
      smithersManagedPerWorkspace: false,
      hasSmithersAuthToken: false,
      diagnosticsLogLevel: "info",
      diagnosticsPrettyLogs: false,
    })
  })
})
