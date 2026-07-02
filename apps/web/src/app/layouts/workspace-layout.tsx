import { Navigate, Outlet } from "react-router-dom"

import { WorkspaceGatewayProvider } from "@/features/gateway/context/workspace-gateway-context"
import { useActiveWorkspace } from "@/features/workspaces/hooks/use-active-workspace"

export function WorkspaceLayout() {
  const { workspace, workspaces, isLoading } = useActiveWorkspace()

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading workspace…</div>
  }

  if (!workspace && workspaces[0]) {
    return <Navigate to={`/w/${workspaces[0].id}/overview`} replace />
  }

  if (!workspace) {
    return <div className="p-6 text-sm text-muted-foreground">Workspace not found.</div>
  }

  return (
    <WorkspaceGatewayProvider workspaceId={workspace.id}>
      <Outlet />
    </WorkspaceGatewayProvider>
  )
}
