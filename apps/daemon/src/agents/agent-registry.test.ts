import { describe, expect, it } from "bun:test"

import { ClaudeCodeAgent } from "@/agents/ClaudeCodeAgent"
import { CodexAgent } from "@/agents/CodexAgent"
import { GeminiAgent } from "@/agents/GeminiAgent"
import { PiAgent } from "@/agents/PiAgent"
import {
  createCliAgent,
  getSupportedAgentCliById,
  supportedAgentClis,
} from "@/agents/index"

class TestGeminiAgent extends GeminiAgent {
  commandFor(prompt: string) {
    return this.buildCommand({ prompt, cwd: "/tmp" })
  }
}

class TestPiAgent extends PiAgent {
  commandFor(prompt: string) {
    return this.buildCommand({ prompt, cwd: "/tmp" })
  }
}

describe("agent registry", () => {
  it("lists and resolves supported agent CLIs", () => {
    expect(supportedAgentClis.map((agent) => agent.id)).toEqual([
      "claude-code",
      "codex",
      "gemini",
      "pi",
    ])
    expect(getSupportedAgentCliById("codex")).toMatchObject({
      id: "codex",
      command: "codex",
      logoProvider: "openai",
    })
    expect(getSupportedAgentCliById("missing")).toBeNull()
  })

  it("creates concrete CLI agent instances by id", () => {
    expect(createCliAgent("claude-code")).toBeInstanceOf(ClaudeCodeAgent)
    expect(createCliAgent("codex")).toBeInstanceOf(CodexAgent)
    expect(createCliAgent("gemini")).toBeInstanceOf(GeminiAgent)
    expect(createCliAgent("pi")).toBeInstanceOf(PiAgent)
    expect(() => createCliAgent("unknown")).toThrow("Unsupported agent CLI: unknown")
  })

  it("builds Gemini commands with model, yolo, system prompt, and extra args", async () => {
    const agent = new TestGeminiAgent({
      model: "gemini-2.5-pro",
      systemPrompt: "System",
      extraArgs: ["--approval-mode", "auto"],
    })

    await expect(agent.commandFor("Prompt")).resolves.toEqual({
      command: "gemini",
      args: [
        "--model",
        "gemini-2.5-pro",
        "--yolo",
        "--approval-mode",
        "auto",
        "--prompt",
        "System\n\nPrompt",
      ],
    })
  })

  it("builds Pi commands with the expected non-interactive defaults", async () => {
    const agent = new TestPiAgent({
      model: "pi-model",
      systemPrompt: "System",
      extraArgs: ["--json"],
    })

    await expect(agent.commandFor("Prompt")).resolves.toEqual({
      command: "pi",
      args: [
        "--print",
        "--no-session",
        "--tools",
        "read,bash,edit,write",
        "--model",
        "pi-model",
        "--append-system-prompt",
        "System",
        "--json",
        "Prompt",
      ],
    })
  })
})
