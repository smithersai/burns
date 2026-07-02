import { useQuery } from "@tanstack/react-query"

import { burnsClient } from "@/lib/api/client"

export function useWorkspaceSmithersRuntimeConfig(workspaceId?: string) {
  return useQuery({
    queryKey: ["workspace-runtime-config", workspaceId],
    queryFn: () => burnsClient.getWorkspaceSmithersRuntimeConfig(workspaceId!),
    enabled: Boolean(workspaceId),
    refetchInterval: 10_000,
  })
}
