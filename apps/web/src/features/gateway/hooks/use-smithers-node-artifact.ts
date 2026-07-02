import { useQuery } from "@tanstack/react-query"
import type { GatewayRunNode } from "@smithers-orchestrator/gateway-client"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { burnsClient } from "@/lib/api/client"

export type SmithersNodeArtifactKind = "output" | "diff"

export function useSmithersNodeArtifact(params: {
  workspaceId?: string
  runId?: string
  node?: GatewayRunNode
  kind: SmithersNodeArtifactKind
}) {
  const gateway = useWorkspaceGateway()
  const { workspaceId, runId, node, kind } = params
  const nodeId = node?.id
  const iteration = node?.iteration

  return useQuery({
    queryKey: ["smithers-node-artifact", workspaceId, runId, nodeId, iteration, kind, gateway.enabled],
    enabled: Boolean(workspaceId && runId && nodeId && gateway.reason !== "loading"),
    queryFn: async () => {
      if (!workspaceId || !runId || !nodeId) {
        return null
      }

      if (gateway.enabled && gateway.client) {
        return kind === "output"
          ? await gateway.client.api.getNodeOutput({ runId, nodeId, iteration })
          : await gateway.client.api.getNodeDiff({ runId, nodeId, iteration })
      }

      return kind === "output"
        ? await burnsClient.getWorkspaceGatewayNodeOutput(workspaceId, runId, nodeId, iteration)
        : await burnsClient.getWorkspaceGatewayNodeDiff(workspaceId, runId, nodeId, iteration)
    },
    retry: 1,
  })
}
