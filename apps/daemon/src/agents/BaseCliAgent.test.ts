import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it } from "bun:test"

import {
  BaseCliAgent,
  pushFlag,
  pushList,
  type AgentCliEvent,
  type CliCommandSpec,
  type CliOutputInterpreter,
} from "@/agents/BaseCliAgent"

const pathsToDelete = new Set<string>()

class ScriptAgent extends BaseCliAgent {
  constructor(
    private readonly commandSpec: CliCommandSpec,
    private readonly interpreter: CliOutputInterpreter | null = null
  ) {
    super({ timeoutMs: 5_000, env: { SCRIPT_AGENT_ENV: "agent-env" } })
  }

  protected async buildCommand() {
    return this.commandSpec
  }

  protected createOutputInterpreter() {
    return this.interpreter
  }
}

function createTempDirectory() {
  const directoryPath = mkdtempSync(path.join(tmpdir(), "burns-agent-test-"))
  pathsToDelete.add(directoryPath)
  return directoryPath
}

afterEach(() => {
  for (const targetPath of pathsToDelete) {
    rmSync(targetPath, { recursive: true, force: true })
  }
  pathsToDelete.clear()
})

describe("BaseCliAgent helpers", () => {
  it("pushes flags and list values only when present", () => {
    const args: string[] = []

    pushFlag(args, "--enabled", true)
    pushFlag(args, "--disabled", false)
    pushFlag(args, "--missing")
    pushFlag(args, "--model", "gpt-5")
    pushFlag(args, "--count", 3)
    pushList(args, "--include", ["a", "b"])
    pushList(args, "--empty", [])

    expect(args).toEqual(["--enabled", "--model", "gpt-5", "--count", "3", "--include", "a", "b"])
  })

  it("runs command specs, emits interpreted line events, reads output files, and cleans up", async () => {
    const directoryPath = createTempDirectory()
    const outputFile = path.join(directoryPath, "answer.txt")
    let cleanedUp = false
    const events: AgentCliEvent[] = []
    const outputChunks: Array<{ stream: string; chunk: string }> = []

    const agent = new ScriptAgent(
      {
        command: process.execPath,
        args: [
          "-e",
          [
            `const fs = require("node:fs")`,
            `fs.writeFileSync(${JSON.stringify(outputFile)}, "BANNER\\nanswer\\n")`,
            `console.log("stdout-line")`,
            `process.stdout.write("partial-stdout")`,
            `console.error("stderr-line")`,
            `if (process.env.SCRIPT_AGENT_ENV !== "command-env") process.exit(4)`,
          ].join(";"),
        ],
        outputFile,
        stdoutBannerPatterns: [/^BANNER\n/],
        env: { SCRIPT_AGENT_ENV: "command-env" },
        cleanup: async () => {
          cleanedUp = true
        },
      },
      {
        onStdoutLine(line) {
          return {
            type: "action",
            engine: "script",
            phase: "updated",
            action: { id: `stdout:${line}`, kind: "note", title: line },
          }
        },
        onStderrLine(line) {
          return {
            type: "action",
            engine: "script",
            phase: "updated",
            action: { id: `stderr:${line}`, kind: "warning", title: line },
            level: "warning",
          }
        },
        onExit(result) {
          return {
            type: "completed",
            engine: "script",
            ok: result.exitCode === 0,
          }
        },
      }
    )

    const answer = await agent.generate({
      prompt: "ignored",
      cwd: directoryPath,
      onOutput: (output) => outputChunks.push(output),
      onEvent: (event) => events.push(event),
    })

    expect(answer).toBe("answer")
    expect(cleanedUp).toBe(true)
    expect(outputChunks.some((output) => output.chunk.includes("stdout-line"))).toBe(true)
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: expect.objectContaining({ id: "stdout:stdout-line" }) }),
        expect.objectContaining({ action: expect.objectContaining({ id: "stdout:partial-stdout" }) }),
        expect.objectContaining({ action: expect.objectContaining({ id: "stderr:stderr-line" }) }),
        expect.objectContaining({ type: "completed", ok: true }),
      ])
    )
  })

  it("surfaces non-zero command output and still runs cleanup", async () => {
    const directoryPath = createTempDirectory()
    let cleanedUp = false
    const agent = new ScriptAgent({
      command: process.execPath,
      args: ["-e", `console.error("command failed"); process.exit(7)`],
      cleanup: async () => {
        cleanedUp = true
      },
    })

    await expect(agent.generate({ prompt: "ignored", cwd: directoryPath })).rejects.toThrow("command failed")
    expect(cleanedUp).toBe(true)
  })
})
