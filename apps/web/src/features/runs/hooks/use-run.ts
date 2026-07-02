import { useMemo } from "react"
import { useLiveQuery } from "@tanstack/react-db"
import { useQuery } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { mapGatewayRunToRun } from "@/features/gateway/lib/gateway-mappers"
import { burnsClient } from "@/lib/api/client"

export function useRun(workspaceId?: string, runId?: string) {
  const gateway = useWorkspaceGateway()
  const collection = gateway.enabled && runId ? gateway.collections?.run(runId) : undefined
  const live = useLiveQuery(
    (query) => (collection ? query.from({ row: collection }) : undefined),
    [collection]
  )

  const fallbackQuery = useQuery({
    queryKey: ["run", workspaceId, runId],
    queryFn: () => burnsClient.getRun(workspaceId!, runId!),
    enabled: Boolean(workspaceId && runId && !gateway.enabled),
    refetchInterval: 5000,
  })

  const gatewayRun = useMemo(() => {
    const row = live.data?.[0]
    return workspaceId && row ? mapGatewayRunToRun(workspaceId, row) : undefined
  }, [live.data, workspaceId])

  if (!gateway.enabled) {
    return fallbackQuery
  }

  return {
    ...fallbackQuery,
    data: gatewayRun,
    isLoading: Boolean(runId) && !live.isReady && gatewayRun === undefined,
    isPending: Boolean(runId) && !live.isReady && gatewayRun === undefined,
    error: live.isError ? new Error("Failed to sync run from Smithers Gateway.") : null,
    refetch: async () => {
      if (runId) {
        await gateway.collections?.invalidate(["runs"])
      }
      return await fallbackQuery.refetch()
    },
  }
}
