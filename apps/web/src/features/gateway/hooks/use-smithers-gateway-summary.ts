import { useQuery } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { burnsClient } from "@/lib/api/client"

type GatewaySummaryCall = {
  method: string
  params?: unknown
}

type GatewaySummaryTicket = {
  path: string
  kind?: string
  status?: string | null
  updatedAtMs?: number
}

export type GatewaySummaryRecord = Record<string, unknown>

type GatewaySummarySchemaSignature = {
  schemaVersion?: string
  signature?: string
  components?: Record<string, string>
}

export type SmithersGatewaySummary = {
  tickets: GatewaySummaryTicket[]
  docs: GatewaySummaryRecord[]
  prompts: GatewaySummaryRecord[]
  memoryFacts: GatewaySummaryRecord[]
  crons: GatewaySummaryRecord[]
  accounts: GatewaySummaryRecord[]
  workflows: GatewaySummaryRecord[]
  schemaSignature: GatewaySummarySchemaSignature | null
  failedMethods: string[]
}

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function asRecordArray(value: unknown) {
  return asArray(value).filter(
    (entry): entry is GatewaySummaryRecord =>
      typeof entry === "object" && entry !== null && !Array.isArray(entry)
  )
}

function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown) {
  return typeof value === "string" ? value : undefined
}

async function requestDirectGatewaySummaryResponse(url: string, token?: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })

  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (!response.ok) {
    const message =
      typeof payload?.message === "string"
        ? payload.message
        : typeof payload?.error === "object" && payload.error !== null
          ? String((payload.error as Record<string, unknown>).message)
          : `Gateway API request failed with HTTP ${response.status}`

    throw new Error(message)
  }

  if (payload && "ok" in payload && payload.ok === false) {
    throw new Error(
      typeof payload.error === "object" && payload.error !== null
        ? String((payload.error as Record<string, unknown>).message ?? "Gateway API request failed")
        : "Gateway API request failed"
    )
  }

  if (payload && "ok" in payload && payload.ok === true && "data" in payload) {
    return payload.data
  }

  return payload
}

function mapTicket(value: unknown): GatewaySummaryTicket {
  const ticket = asObject(value) ?? {}
  return {
    path: asString(ticket.path) ?? "unknown",
    kind: asString(ticket.kind),
    status: asString(ticket.status) ?? null,
    updatedAtMs: asNumber(ticket.updatedAtMs),
  }
}

function mapSchemaSignature(value: unknown): GatewaySummarySchemaSignature | null {
  const schema = asObject(value)
  if (!schema) {
    return null
  }

  return {
    schemaVersion: asString(schema.schemaVersion),
    signature: asString(schema.signature),
    components:
      schema.components && typeof schema.components === "object" && !Array.isArray(schema.components)
        ? Object.fromEntries(
            Object.entries(schema.components).filter(
              (entry): entry is [string, string] => typeof entry[1] === "string"
            )
          )
        : undefined,
  }
}

export function useSmithersGatewaySummary(workspaceId?: string) {
  const gateway = useWorkspaceGateway()

  return useQuery({
    queryKey: ["smithers-gateway-summary", workspaceId, gateway.enabled, gateway.baseUrl],
    enabled: Boolean(workspaceId && gateway.reason !== "loading"),
    refetchInterval: 10_000,
    queryFn: async (): Promise<SmithersGatewaySummary> => {
      const calls: GatewaySummaryCall[] = [
        { method: "listTickets", params: {} },
        { method: "listDocs", params: { filter: { limit: 100 } } },
        { method: "listPrompts", params: {} },
        { method: "listMemoryFacts", params: {} },
        { method: "cronList", params: {} },
        { method: "listAccounts", params: {} },
        { method: "listWorkflows", params: { filter: { includeSystem: true } } },
        { method: "getSchemaSignature", params: {} },
      ]

      const callGateway = async (call: GatewaySummaryCall) => {
        if (gateway.enabled && gateway.client) {
          const api = gateway.client.api
          switch (call.method) {
            case "listTickets":
              return await api.listTickets(call.params as Parameters<typeof api.listTickets>[0])
            case "listDocs":
              return await api.listDocs(call.params as Parameters<typeof api.listDocs>[0])
            case "listPrompts":
              return await api.listPrompts()
            case "listAccounts":
              const accountsClient = (api as unknown as {
                listAccounts?: () => Promise<GatewaySummaryRecord[]>
              })
              if (typeof accountsClient.listAccounts === "function") {
                return await accountsClient.listAccounts()
              }
              if (!gateway.baseUrl) {
                break
              }
              return await requestDirectGatewaySummaryResponse(
                `${new URL("/v1/api/accounts", gateway.baseUrl)}`,
                gateway.client.mode.token
              )
            case "listMemoryFacts":
              return await api.listMemoryFacts(call.params as Parameters<typeof api.listMemoryFacts>[0])
            case "cronList":
              return await api.cronList(call.params as Parameters<typeof api.cronList>[0])
            case "listWorkflows":
              return await api.listWorkflows(call.params as Parameters<typeof api.listWorkflows>[0])
            case "getSchemaSignature":
              return await api.getSchemaSignature()
          }
        }

        return await burnsClient.callWorkspaceGatewayRpc(workspaceId!, call.method, call.params ?? {})
      }

      const results = await Promise.allSettled(calls.map((call) => callGateway(call)))
      const failedMethods = results.flatMap((result, index) =>
        result.status === "rejected" ? [calls[index]!.method] : []
      )
      const valueAt = (index: number) =>
        results[index]?.status === "fulfilled" ? results[index].value : undefined

      return {
        tickets: asArray(valueAt(0)).map(mapTicket),
        docs: asRecordArray(valueAt(1)),
        prompts: asRecordArray(valueAt(2)),
        memoryFacts: asRecordArray(valueAt(3)),
        crons: asRecordArray(valueAt(4)),
        accounts: asRecordArray(valueAt(5)),
        workflows: asRecordArray(valueAt(6)),
        schemaSignature: mapSchemaSignature(valueAt(7)),
        failedMethods,
      }
    },
  })
}
