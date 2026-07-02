import { buildSmithersAuthHeaders } from "@/services/smithers-runtime-config-service"
import { HttpError } from "@/utils/http-error"

function buildSmithersUrl(baseUrl: string, pathname: string, searchParams?: URLSearchParams) {
  const url = new URL(pathname, baseUrl)

  if (searchParams) {
    url.search = searchParams.toString()
  }

  return url
}

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

async function parseErrorMessage(response: Response) {
  try {
    const data = (await response.json()) as unknown
    const message = extractErrorMessage(data)
    return message ?? `Smithers request failed: ${response.status}`
  } catch {
    return `Smithers request failed: ${response.status}`
  }
}

function extractErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null
  }

  const objectPayload = payload as Record<string, unknown>
  const directError = objectPayload.error
  if (typeof directError === "string" && directError.trim()) {
    return directError
  }

  if (directError && typeof directError === "object") {
    const nestedMessage = (directError as Record<string, unknown>).message
    if (typeof nestedMessage === "string" && nestedMessage.trim()) {
      return nestedMessage
    }
  }

  const directMessage = objectPayload.message
  if (typeof directMessage === "string" && directMessage.trim()) {
    return directMessage
  }

  return null
}

async function requestJson<T>(baseUrl: string, pathname: string, init?: RequestInit): Promise<T> {
  const authHeaders = buildSmithersAuthHeaders()
  const headers = new Headers(init?.headers)
  headers.set("content-type", "application/json")

  for (const [key, value] of Object.entries(authHeaders)) {
    if (typeof value === "string") {
      headers.set(key, value)
    }
  }

  const response = await fetch(buildSmithersUrl(baseUrl, pathname), {
    ...init,
    headers,
  })

  if (!response.ok) {
    throw new HttpError(response.status, await parseErrorMessage(response))
  }

  return (await response.json()) as T
}

async function requestGatewayApi<T>(
  baseUrl: string,
  pathname: string,
  searchParams?: URLSearchParams
): Promise<T> {
  const authHeaders = buildSmithersAuthHeaders()
  const headers = new Headers({
    accept: "application/json",
  })

  for (const [key, value] of Object.entries(authHeaders)) {
    if (typeof value === "string") {
      headers.set(key, value)
    }
  }

  const response = await fetch(buildSmithersUrl(baseUrl, pathname, searchParams), {
    headers,
  })

  if (!response.ok) {
    throw new HttpError(response.status, await parseErrorMessage(response))
  }

  const payload = (await response.json()) as unknown
  const payloadObject = asObject(payload)
  if (payloadObject?.ok === true && "data" in payloadObject) {
    return payloadObject.data as T
  }

  if (payloadObject?.ok === false) {
    const message =
      extractErrorMessage(payloadObject) ??
      `Smithers Gateway API request failed: ${response.status}`
    throw new HttpError(response.status, message)
  }

  return payload as T
}

async function requestGatewayRpc<T>(baseUrl: string, method: string, params: unknown = {}): Promise<T> {
  const frame = await requestJson<unknown>(baseUrl, `/v1/rpc/${method}`, {
    method: "POST",
    body: JSON.stringify(params),
  })
  const frameObject = asObject(frame)

  if (frameObject?.ok === true) {
    return frameObject.payload as T
  }

  if (!frameObject) {
    return frame as T
  }

  if (frameObject && !("ok" in frameObject) && !("error" in frameObject)) {
    return frame as T
  }

  const errorObject = asObject(frameObject?.error)
  const errorCode = typeof errorObject?.code === "string" ? errorObject.code : "GATEWAY_RPC_ERROR"
  const message =
    typeof errorObject?.message === "string"
      ? errorObject.message
      : `Smithers Gateway RPC failed: ${method}`

  throw new HttpError(errorCode === "NOT_FOUND" || errorCode === "RunNotFound" ? 404 : 502, message)
}

export async function callSmithersGatewayRpc(baseUrl: string, method: string, params: unknown = {}) {
  return await requestGatewayRpc<unknown>(baseUrl, method, params)
}

export async function getSmithersGatewayRunTree(
  baseUrl: string,
  runId: string,
  frameNo?: number
) {
  const searchParams = new URLSearchParams()
  if (frameNo !== undefined) {
    searchParams.set("frameNo", String(frameNo))
  }

  const snapshot = await requestGatewayApi<unknown>(
    baseUrl,
    `/v1/api/runs/${encodeURIComponent(runId)}/tree`,
    searchParams
  )
  const { flattenGatewayRunNode, snapshotToGatewayRunNode } = await import(
    "smithers-orchestrator/gateway-client"
  )
  return flattenGatewayRunNode(snapshotToGatewayRunNode(snapshot as never))
}

export async function getSmithersGatewayNodeOutput(
  baseUrl: string,
  runId: string,
  nodeId: string,
  iteration?: number
) {
  const searchParams = new URLSearchParams()
  if (iteration !== undefined) {
    searchParams.set("iteration", String(iteration))
  }

  return await requestGatewayApi<unknown>(
    baseUrl,
    `/v1/api/nodes/${encodeURIComponent(runId)}/${encodeURIComponent(nodeId)}/output`,
    searchParams
  )
}

export async function getSmithersGatewayNodeDiff(
  baseUrl: string,
  runId: string,
  nodeId: string,
  iteration?: number
) {
  const searchParams = new URLSearchParams()
  if (iteration !== undefined) {
    searchParams.set("iteration", String(iteration))
  }

  return await requestGatewayApi<unknown>(
    baseUrl,
    `/v1/api/nodes/${encodeURIComponent(runId)}/${encodeURIComponent(nodeId)}/diff`,
    searchParams
  )
}

export async function listSmithersRuns(baseUrl: string) {
  return await requestGatewayRpc<unknown>(baseUrl, "listRuns", {})
}

export async function getSmithersRun(baseUrl: string, runId: string) {
  return await requestGatewayRpc<unknown>(baseUrl, "getRun", { runId })
}

export async function createSmithersRun(baseUrl: string, payload: unknown) {
  return await requestGatewayRpc<unknown>(baseUrl, "launchRun", payload)
}

export async function resumeSmithersRun(baseUrl: string, runId: string, payload: unknown) {
  return await requestGatewayRpc<unknown>(baseUrl, "resumeRun", {
    runId,
    ...(asObject(payload)?.options ? { options: asObject(payload)?.options } : {}),
  })
}

export async function cancelSmithersRun(baseUrl: string, runId: string, payload: unknown) {
  void payload
  return await requestGatewayRpc<unknown>(baseUrl, "cancelRun", { runId })
}

export async function approveSmithersNode(
  baseUrl: string,
  runId: string,
  nodeId: string,
  payload: unknown
) {
  return await requestGatewayRpc<unknown>(baseUrl, "submitApproval", {
    runId,
    nodeId,
    decision: {
      approved: true,
      note: typeof asObject(payload)?.note === "string" ? asObject(payload)?.note : undefined,
      value: payload,
    },
  })
}

export async function denySmithersNode(
  baseUrl: string,
  runId: string,
  nodeId: string,
  payload: unknown
) {
  return await requestGatewayRpc<unknown>(baseUrl, "submitApproval", {
    runId,
    nodeId,
    decision: {
      approved: false,
      note: typeof asObject(payload)?.note === "string" ? asObject(payload)?.note : undefined,
      value: payload,
    },
  })
}

function getSmithersBearerToken() {
  const authHeaders = buildSmithersAuthHeaders()
  const authorization = authHeaders.authorization
  if (typeof authorization !== "string") {
    return undefined
  }

  const match = authorization.match(/^Bearer\s+(.+)$/i)
  return match?.[1]
}

function toSsePayload(framePayload: unknown, fallbackRunId: string, fallbackSeq: number) {
  const payloadObject = asObject(framePayload)
  const innerPayload = payloadObject ? payloadObject.payload : undefined
  const innerObject = asObject(innerPayload)
  const seq =
    typeof payloadObject?.seq === "number"
      ? payloadObject.seq
      : typeof payloadObject?.seq === "string"
        ? Number(payloadObject.seq)
        : fallbackSeq

  if (innerObject) {
    return {
      ...innerObject,
      seq,
    }
  }

  return {
    seq,
    runId: typeof payloadObject?.runId === "string" ? payloadObject.runId : fallbackRunId,
    type: typeof payloadObject?.event === "string" ? payloadObject.event : "GatewayRunEvent",
    timestamp: new Date().toISOString(),
    rawPayload: framePayload,
  }
}

function encodeSseFrame(payload: unknown) {
  return `event: smithers\ndata: ${JSON.stringify(payload)}\n\n`
}

export async function streamSmithersRunEvents(
  baseUrl: string,
  runId: string,
  afterSeq?: number,
  signal?: AbortSignal
) {
  const searchParams = new URLSearchParams()
  const authHeaders = buildSmithersAuthHeaders()
  const headers = new Headers({
    accept: "text/event-stream",
  })

  for (const [key, value] of Object.entries(authHeaders)) {
    if (typeof value === "string") {
      headers.set(key, value)
    }
  }
  if (afterSeq !== undefined) {
    searchParams.set("afterSeq", String(afterSeq))
  }

  try {
    const legacyResponse = await fetch(
      buildSmithersUrl(baseUrl, `/v1/runs/${runId}/events`, searchParams),
      {
        headers,
        signal,
      }
    )

    if (legacyResponse.ok && legacyResponse.body) {
      return legacyResponse
    }
  } catch {
    // Fall through to the Gateway WebSocket stream.
  }

  const { SmithersGatewayClient } = await import("smithers-orchestrator/gateway-client")
  const abortController = new AbortController()
  const encoder = new TextEncoder()
  let lastSeq = afterSeq ?? 0

  signal?.addEventListener(
    "abort",
    () => {
      abortController.abort()
    },
    { once: true }
  )

  const client = new SmithersGatewayClient({
    baseUrl,
    token: getSmithersBearerToken(),
  })

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const frame of client.streamRunEventsResilient(
          {
            runId,
            ...(afterSeq !== undefined ? { afterSeq } : {}),
          },
          { signal: abortController.signal }
        )) {
          const framePayloadObject = asObject(frame.payload)
          const seq =
            typeof framePayloadObject?.seq === "number" ? framePayloadObject.seq : lastSeq + 1
          lastSeq = seq
          controller.enqueue(encoder.encode(encodeSseFrame(toSsePayload(frame.payload, runId, seq))))
        }

        controller.close()
      } catch (error) {
        controller.error(error)
      }
    },
    cancel() {
      abortController.abort()
    },
  })

  return new Response(body, {
    headers: {
      "cache-control": "no-store",
      "content-type": "text/event-stream; charset=utf-8",
    },
  })
}
