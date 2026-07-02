import { useMemo } from "react"
import { useLiveQuery } from "@tanstack/react-db"
import { useQuery } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { mapGatewayApprovalToApproval } from "@/features/gateway/lib/gateway-mappers"
import { burnsClient } from "@/lib/api/client"

export function useApprovals(workspaceId?: string) {
  const gateway = useWorkspaceGateway()
  const approvalsParams = useMemo(() => ({ filter: { limit: 100 } }), [])
  const collection = gateway.enabled ? gateway.collections?.approvals(approvalsParams) : undefined
  const live = useLiveQuery(
    (query) => (collection ? query.from({ row: collection }) : undefined),
    [collection]
  )

  const fallbackQuery = useQuery({
    queryKey: ["approvals", workspaceId],
    queryFn: () => burnsClient.listApprovals(workspaceId!),
    enabled: Boolean(workspaceId && !gateway.enabled),
  })

  const gatewayApprovals = useMemo(
    () => (live.data ?? []).map((row) => mapGatewayApprovalToApproval(workspaceId!, row)),
    [live.data, workspaceId]
  )

  if (!gateway.enabled) {
    return fallbackQuery
  }

  return {
    ...fallbackQuery,
    data: gatewayApprovals,
    isLoading: !live.isReady && gatewayApprovals.length === 0,
    isPending: !live.isReady && gatewayApprovals.length === 0,
    error: live.isError ? new Error("Failed to sync approvals from Smithers Gateway.") : null,
    refetch: async () => {
      await gateway.collections?.invalidate(["approvals"])
      return await fallbackQuery.refetch()
    },
  }
}
