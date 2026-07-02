import type { CancelRunInput } from "@burns/shared"

import { useMutation, useQueryClient } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { mapGatewayRunToRun } from "@/features/gateway/lib/gateway-mappers"
import { burnsClient } from "@/lib/api/client"

export function useCancelRun(workspaceId?: string, runId?: string) {
  const queryClient = useQueryClient()
  const gateway = useWorkspaceGateway()

  return useMutation({
    mutationFn: async (input: CancelRunInput = {}) => {
      if (!gateway.enabled || !gateway.client) {
        return await burnsClient.cancelRun(workspaceId!, runId!, input)
      }

      void input
      await gateway.client.api.cancelRun({ runId: runId! })
      const row = await gateway.client.api.getRun({ runId: runId! }).catch(() => ({
        runId: runId!,
        status: "cancelled",
      }))
      return mapGatewayRunToRun(workspaceId!, row)
    },
    onSuccess: async (run) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["runs", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["run", workspaceId, run.id] }),
        queryClient.invalidateQueries({ queryKey: ["run-events", workspaceId, run.id] }),
        gateway.collections?.invalidate(["runs", "events"]),
      ])
    },
  })
}
