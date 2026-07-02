import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it } from "bun:test"

import { buildRuntimeContext, isLoopbackHost } from "@/runtime-context"

const pathsToDelete = new Set<string>()

function createTempDirectory() {
  const directoryPath = mkdtempSync(path.join(tmpdir(), "burns-runtime-context-"))
  pathsToDelete.add(directoryPath)
  return directoryPath
}

afterEach(() => {
  for (const targetPath of pathsToDelete) {
    rmSync(targetPath, { recursive: true, force: true })
  }
  pathsToDelete.clear()
})

describe("runtime context", () => {
  it("detects loopback hosts", () => {
    expect(isLoopbackHost("localhost")).toBe(true)
    expect(isLoopbackHost("127.0.0.1")).toBe(true)
    expect(isLoopbackHost("::1")).toBe(true)
    expect(isLoopbackHost("example.com")).toBe(false)
    expect(isLoopbackHost(undefined)).toBe(false)
  })

  it("builds desktop-local context with local capabilities", () => {
    expect(
      buildRuntimeContext({
        runtimeMode: "desktop",
        requestHostname: "localhost",
        platform: "darwin",
        cwd: createTempDirectory(),
      })
    ).toMatchObject({
      runtimeMode: "desktop",
      environment: "desktop",
      source: "process-mode",
      os: "darwin",
      gitCommitShort: null,
      requestHostIsLoopback: true,
      capabilities: {
        openNativeFolderPicker: true,
        openTerminal: true,
        openVscode: true,
      },
    })
  })

  it("falls back invalid runtime modes to dev and disables local actions for remote hosts", () => {
    expect(
      buildRuntimeContext({
        runtimeMode: "invalid",
        requestHostname: "smithers.example.com",
        platform: "sunos",
        cwd: createTempDirectory(),
      })
    ).toMatchObject({
      runtimeMode: "dev",
      environment: "remote",
      source: "request-host",
      os: "unknown",
      requestHostIsLoopback: false,
      capabilities: {
        openNativeFolderPicker: false,
        openTerminal: false,
        openVscode: false,
      },
    })
  })

  it("maps Linux and Windows platforms for local development", () => {
    expect(
      buildRuntimeContext({
        requestHostname: "127.0.0.1",
        platform: "linux",
        cwd: createTempDirectory(),
      })
    ).toMatchObject({ environment: "local", os: "linux" })

    expect(
      buildRuntimeContext({
        requestHostname: "127.0.0.1",
        platform: "win32",
        cwd: createTempDirectory(),
      })
    ).toMatchObject({ environment: "local", os: "windows" })
  })
})
