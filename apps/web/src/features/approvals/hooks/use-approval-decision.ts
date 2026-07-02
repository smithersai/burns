import type { Approval, ApprovalDecisionInput } from "@burns/shared"

import { useMutation, useQueryClient } from "@tanstack/react-query"

import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { burnsClient } from "@/lib/api/client"

export function useApprovalDecision(workspaceId?: string) {
  const queryClient = useQueryClient()
  const gateway = useWorkspaceGateway()

  return useMutation({
    mutationFn: async (params: {
      runId: string
      nodeId: string
      decision: "approved" | "denied"
      input: ApprovalDecisionInput
    }) => {
      if (gateway.enabled && gateway.client) {
        const result = (await gateway.client.api.submitApproval({
          runId: params.runId,
          nodeId: params.nodeId,
          decision: {
            approved: params.decision === "approved",
            value: params.input,
            note: params.input.note,
          },
        })).data

        if (params.decision === "approved") {
          await gateway.client.api.resumeRun({ runId: params.runId, options: { force: true } }).catch(() => undefined)
        }

        return {
          id: `${workspaceId}:${result.runId}:${result.nodeId}:${result.iteration}`,
          workspaceId: workspaceId!,
          runId: result.runId,
          nodeId: result.nodeId,
          label: `Approval for ${result.nodeId}`,
          status: result.approved ? "approved" : "denied",
          waitMinutes: 0,
          note: params.input.note,
          decidedBy: params.input.decidedBy,
          decidedAt: new Date().toISOString(),
        } satisfies Approval
      }

      if (params.decision === "approved") {
        return await burnsClient.approveNode(workspaceId!, params.runId, params.nodeId, params.input)
      }

      return await burnsClient.denyNode(workspaceId!, params.runId, params.nodeId, params.input)
    },
    onSuccess: async (approval) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["approvals", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["runs", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["run", workspaceId, approval.runId] }),
        queryClient.invalidateQueries({ queryKey: ["run-events", workspaceId, approval.runId] }),
        gateway.collections?.invalidate(["approvals", "runs", "events"]),
      ])
    },
  })
}
