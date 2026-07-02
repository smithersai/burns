import { useMutation, useQueryClient } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { burnsClient } from "@/lib/api/client"

export function useRunSmithersCron(workspaceId?: string) {
  const gateway = useWorkspaceGateway()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: { cronId: string }) => {
      if (!workspaceId) {
        throw new Error("Workspace is required to run a Smithers cron.")
      }

      if (gateway.enabled && gateway.client) {
        return await gateway.client.api.cronRun({ cronId: params.cronId })
      }

      return await burnsClient.callWorkspaceGatewayRpc(workspaceId, "cronRun", {
        cronId: params.cronId,
      })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["runs", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["smithers-gateway-summary", workspaceId] }),
        gateway.collections?.invalidate(["runs", "crons"]),
      ])
    },
  })
}
