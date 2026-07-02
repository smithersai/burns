import type { StartRunInput } from "@burns/shared"

import { useMutation, useQueryClient } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { mapGatewayRunToRun } from "@/features/gateway/lib/gateway-mappers"
import { burnsClient } from "@/lib/api/client"

export function useStartRun(workspaceId?: string) {
  const queryClient = useQueryClient()
  const gateway = useWorkspaceGateway()

  return useMutation({
    mutationFn: async (input: StartRunInput) => {
      if (!gateway.enabled || !gateway.client) {
        return await burnsClient.startRun(workspaceId!, input)
      }

      const launchedResult = await gateway.client.api.launchRun({
        workflow: input.workflowId,
        input: input.input ?? {},
      })
      const launched = launchedResult.data
      const row = await gateway.client.api.getRun({ runId: launched.runId }).catch(() => ({
        runId: launched.runId,
        workflowKey: launched.workflow,
        status: "running",
      }))

      return mapGatewayRunToRun(workspaceId!, row)
    },
    onSuccess: async (run) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["runs", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["run", workspaceId, run.id] }),
        gateway.collections?.invalidate(["runs"]),
      ])
    },
  })
}
