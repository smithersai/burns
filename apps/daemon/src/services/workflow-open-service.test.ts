import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it } from "bun:test"

import {
  openDirectoryFolder,
  openWorkflowFolder,
  openWorkflowTerminal,
} from "@/services/workflow-open-service"

const pathsToDelete = new Set<string>()

function createTempDirectory() {
  const directoryPath = mkdtempSync(path.join(tmpdir(), "burns-workflow-open-"))
  pathsToDelete.add(directoryPath)
  return directoryPath
}

afterEach(() => {
  for (const targetPath of pathsToDelete) {
    rmSync(targetPath, { recursive: true, force: true })
  }
  pathsToDelete.clear()
})

describe("workflow open service", () => {
  it("opens folders with the platform-native command", () => {
    const directoryPath = createTempDirectory()
    const calls: Array<{ command: string; args: string[] }> = []

    openDirectoryFolder(directoryPath, {
      platform: "darwin",
      runCommand(command, args) {
        calls.push({ command, args })
        return { exitCode: 0, stdout: "", stderr: "" }
      },
    })

    expect(calls).toEqual([{ command: "open", args: [directoryPath] }])
  })

  it("keeps openWorkflowFolder as an alias for folder opening", () => {
    const directoryPath = createTempDirectory()
    const calls: Array<{ command: string; args: string[] }> = []

    openWorkflowFolder(directoryPath, {
      platform: "win32",
      runCommand(command, args) {
        calls.push({ command, args })
        return { exitCode: 0, stdout: "", stderr: "" }
      },
    })

    expect(calls).toEqual([{ command: "explorer", args: [directoryPath] }])
  })

  it("fails with the launcher stderr when folder opening exits non-zero", () => {
    const directoryPath = createTempDirectory()

    expect(() =>
      openDirectoryFolder(directoryPath, {
        platform: "linux",
        runCommand() {
          return { exitCode: 1, stdout: "", stderr: "no opener" }
        },
      })
    ).toThrow("Failed to open folder using command xdg-open: no opener")
  })

  it("opens macOS Terminal with a safely escaped AppleScript directory", () => {
    const parentPath = createTempDirectory()
    const directoryPath = path.join(parentPath, 'quoted "folder"')
    pathsToDelete.add(directoryPath)
    mkdirSync(directoryPath, { recursive: true })
    const calls: Array<{ command: string; args: string[] }> = []

    openWorkflowTerminal(directoryPath, {
      platform: "darwin",
      runCommand(command, args) {
        calls.push({ command, args })
        return { exitCode: 0, stdout: "", stderr: "" }
      },
    })

    expect(calls[0]?.command).toBe("osascript")
    expect(calls[0]?.args[1]).toContain('cd \\"')
    expect(calls[0]?.args[1]).toContain('\\"folder\\"')
  })

  it("falls back across Linux terminal commands and reports the actual failed command", () => {
    const directoryPath = createTempDirectory()
    const calls: string[] = []

    expect(() =>
      openWorkflowTerminal(directoryPath, {
        platform: "linux",
        runCommand(command) {
          calls.push(command)
          return {
            exitCode: 1,
            stdout: "",
            stderr: `${command} unavailable`,
          }
        },
      })
    ).toThrow("Failed to open workflow terminal using command konsole: konsole unavailable")

    expect(calls).toEqual(["x-terminal-emulator", "gnome-terminal", "konsole"])
  })

  it("stops Linux terminal fallback after the first successful command", () => {
    const directoryPath = createTempDirectory()
    const calls: string[] = []

    openWorkflowTerminal(directoryPath, {
      platform: "linux",
      runCommand(command) {
        calls.push(command)
        return {
          exitCode: command === "gnome-terminal" ? 0 : 1,
          stdout: "",
          stderr: "missing",
        }
      },
    })

    expect(calls).toEqual(["x-terminal-emulator", "gnome-terminal"])
  })

  it("rejects missing paths and files before launching commands", () => {
    const directoryPath = createTempDirectory()
    const filePath = path.join(directoryPath, "workflow.tsx")
    writeFileSync(filePath, "export default {}")
    const missingPath = path.join(directoryPath, "missing")

    expect(() => openDirectoryFolder(filePath, { runCommand: () => {
      throw new Error("should not run")
    } })).toThrow(`Path is not a directory: ${filePath}`)

    expect(() => openWorkflowTerminal(missingPath, { runCommand: () => {
      throw new Error("should not run")
    } })).toThrow(`Directory does not exist: ${missingPath}`)
  })
})
