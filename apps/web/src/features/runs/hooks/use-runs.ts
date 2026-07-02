import { useMemo } from "react"
import { useLiveQuery } from "@tanstack/react-db"
import { useQuery } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { mapGatewayRunToRun } from "@/features/gateway/lib/gateway-mappers"
import { burnsClient } from "@/lib/api/client"

export function useRuns(workspaceId?: string) {
  const gateway = useWorkspaceGateway()
  const runsParams = useMemo(() => ({ filter: { limit: 100 } }), [])
  const collection = gateway.enabled ? gateway.collections?.runs(runsParams) : undefined
  const live = useLiveQuery(
    (query) => (collection ? query.from({ row: collection }) : undefined),
    [collection]
  )

  const fallbackQuery = useQuery({
    queryKey: ["runs", workspaceId],
    queryFn: () => burnsClient.listRuns(workspaceId!),
    enabled: Boolean(workspaceId && !gateway.enabled),
    refetchInterval: 5000,
  })

  const gatewayRuns = useMemo(
    () => (live.data ?? []).map((row) => mapGatewayRunToRun(workspaceId!, row)),
    [live.data, workspaceId]
  )

  if (!gateway.enabled) {
    return fallbackQuery
  }

  return {
    ...fallbackQuery,
    data: gatewayRuns,
    isLoading: !live.isReady && gatewayRuns.length === 0,
    isPending: !live.isReady && gatewayRuns.length === 0,
    error: live.isError ? new Error("Failed to sync runs from Smithers Gateway.") : null,
    refetch: async () => {
      await gateway.collections?.invalidate(["runs"])
      return await fallbackQuery.refetch()
    },
  }
}
