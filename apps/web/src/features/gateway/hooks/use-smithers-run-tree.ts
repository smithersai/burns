import { useMemo } from "react"
import { useLiveQuery } from "@tanstack/react-db"
import { useQuery } from "@tanstack/react-query"
import type { GatewayRunNode } from "@smithers-orchestrator/gateway-client"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { burnsClient } from "@/lib/api/client"

function isGatewayRunNode(value: unknown): value is GatewayRunNode {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).id === "string" &&
    typeof (value as Record<string, unknown>).name === "string" &&
    typeof (value as Record<string, unknown>).kind === "string" &&
    typeof (value as Record<string, unknown>).status === "string"
  )
}

function asGatewayRunNodes(value: unknown): GatewayRunNode[] {
  return Array.isArray(value) ? value.filter(isGatewayRunNode) : []
}

export function useSmithersRunTree(workspaceId?: string, runId?: string) {
  const gateway = useWorkspaceGateway()
  const collection = gateway.enabled && runId ? gateway.collections?.runTree(runId) : undefined
  const live = useLiveQuery(
    (query) => (collection ? query.from({ row: collection }) : undefined),
    [collection]
  )

  const fallbackQuery = useQuery({
    queryKey: ["smithers-run-tree", workspaceId, runId],
    queryFn: async () => asGatewayRunNodes(await burnsClient.getWorkspaceGatewayRunTree(workspaceId!, runId!)),
    enabled: Boolean(workspaceId && runId && !gateway.enabled && gateway.reason !== "loading"),
    refetchInterval: 5000,
  })

  const gatewayRows = useMemo(
    () => ((live.data ?? []) as GatewayRunNode[]).slice().sort(compareGatewayRunNodes),
    [live.data]
  )

  if (!gateway.enabled) {
    return fallbackQuery
  }

  return {
    ...fallbackQuery,
    data: gatewayRows,
    isLoading: Boolean(runId) && !live.isReady && gatewayRows.length === 0,
    isPending: Boolean(runId) && !live.isReady && gatewayRows.length === 0,
    error: live.isError ? new Error("Failed to sync Smithers run tree.") : null,
    refetch: async () => {
      await gateway.collections?.invalidate(["nodes"])
      return await fallbackQuery.refetch()
    },
  }
}

export function compareGatewayRunNodes(left: GatewayRunNode, right: GatewayRunNode) {
  const leftKey = left.key ?? left.id
  const rightKey = right.key ?? right.id
  return leftKey.localeCompare(rightKey, undefined, { numeric: true })
}
