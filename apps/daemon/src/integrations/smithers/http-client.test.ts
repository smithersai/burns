import { afterEach, beforeEach, describe, expect, it } from "bun:test"

import { HttpError } from "@/utils/http-error"
import {
  approveSmithersNode,
  callSmithersGatewayRpc,
  listSmithersRuns,
  resumeSmithersRun,
} from "./http-client"

const originalFetch = globalThis.fetch

function jsonResponse(payload: unknown, init?: ResponseInit) {
  return Response.json(payload, init)
}

describe("Smithers Gateway HTTP client", () => {
  const calls: Array<{ input: unknown; init?: RequestInit }> = []

  beforeEach(() => {
    calls.length = 0
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it("posts Gateway RPC requests and unwraps successful frames", async () => {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init })
      return jsonResponse({ ok: true, payload: { runs: [{ id: "run-1" }] } })
    }) as unknown as typeof fetch

    await expect(listSmithersRuns("http://smithers.local")).resolves.toEqual({
      runs: [{ id: "run-1" }],
    })

    expect(String(calls[0]?.input)).toBe("http://smithers.local/v1/rpc/listRuns")
    expect(calls[0]?.init?.method).toBe("POST")
    expect(calls[0]?.init?.body).toBe("{}")
    expect(new Headers(calls[0]?.init?.headers).get("content-type")).toBe("application/json")
  })

  it("passes through raw payloads from legacy-compatible RPC mocks", async () => {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init })
      return jsonResponse({ id: "run-1", status: "completed" })
    }) as unknown as typeof fetch

    await expect(callSmithersGatewayRpc("http://smithers.local", "getRun", { runId: "run-1" }))
      .resolves.toEqual({ id: "run-1", status: "completed" })

    expect(String(calls[0]?.input)).toBe("http://smithers.local/v1/rpc/getRun")
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ runId: "run-1" }))
  })

  it("maps Gateway error frames to daemon HTTP errors", async () => {
    globalThis.fetch = (async () =>
      jsonResponse({
        ok: false,
        error: { code: "RunNotFound", message: "run was not found" },
      })) as unknown as typeof fetch

    await expect(
      callSmithersGatewayRpc("http://smithers.local", "getRun", { runId: "missing-run" })
    ).rejects.toMatchObject({ status: 404, message: "run was not found" })
  })

  it("uses nested non-2xx response messages from Smithers", async () => {
    globalThis.fetch = (async () =>
      jsonResponse({ error: { message: "schema mismatch" } }, { status: 502 })) as unknown as typeof fetch

    await expect(callSmithersGatewayRpc("http://smithers.local", "listRuns")).rejects.toMatchObject({
      status: 502,
      message: "schema mismatch",
    })
  })

  it("sends latest resume and approval payload shapes", async () => {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init })
      return jsonResponse({ ok: true, payload: { accepted: true } })
    }) as unknown as typeof fetch

    await resumeSmithersRun("http://smithers.local", "run-1", {
      options: { force: true },
      ignored: true,
    })
    await approveSmithersNode("http://smithers.local", "run-1", "approval-1", {
      note: "approved",
      value: 42,
    })

    expect(String(calls[0]?.input)).toBe("http://smithers.local/v1/rpc/resumeRun")
    expect(calls[0]?.init?.body).toBe(
      JSON.stringify({ runId: "run-1", options: { force: true } })
    )

    expect(String(calls[1]?.input)).toBe("http://smithers.local/v1/rpc/submitApproval")
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
      runId: "run-1",
      nodeId: "approval-1",
      decision: {
        approved: true,
        note: "approved",
        value: { note: "approved", value: 42 },
      },
    })
  })

  it("keeps the thrown type as HttpError for callers that inspect status", async () => {
    globalThis.fetch = (async () =>
      jsonResponse({ error: "upstream unavailable" }, { status: 503 })) as unknown as typeof fetch

    try {
      await callSmithersGatewayRpc("http://smithers.local", "listRuns")
      throw new Error("Expected callSmithersGatewayRpc to throw")
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError)
      expect((error as HttpError).status).toBe(503)
      expect((error as HttpError).message).toBe("upstream unavailable")
    }
  })
})
