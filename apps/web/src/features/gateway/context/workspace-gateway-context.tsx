import {
  createContext,
  type PropsWithChildren,
  useContext,
  useMemo,
} from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  type SmithersCollections,
  type SmithersDataClient,
  type WorkspaceMode,
} from "@smithers-orchestrator/gateway-client"
import {
  SmithersCollectionsProvider,
  useSmithersCollections,
} from "@smithers-orchestrator/gateway-react"

import { useWorkspaceSmithersRuntimeConfig } from "@/features/workspace/hooks/use-workspace-runtime-config"

type WorkspaceGatewayContextValue = {
  enabled: boolean
  baseUrl: string | null
  client: SmithersDataClient | null
  collections: SmithersCollections | null
  reason: "ready" | "missing-workspace" | "pending-runtime" | "browser-auth-token" | "loading" | "unavailable"
}

const disabledValue: WorkspaceGatewayContextValue = {
  enabled: false,
  baseUrl: null,
  client: null,
  collections: null,
  reason: "missing-workspace",
}

const WorkspaceGatewayContext = createContext<WorkspaceGatewayContextValue>(disabledValue)

function WorkspaceGatewayReadyProvider({
  baseUrl,
  children,
}: PropsWithChildren<{ baseUrl: string }>) {
  const { client, collections } = useSmithersCollections()
  const value = useMemo<WorkspaceGatewayContextValue>(
    () => ({
      enabled: true,
      baseUrl,
      client,
      collections,
      reason: "ready",
    }),
    [baseUrl, client, collections]
  )

  return (
    <WorkspaceGatewayContext.Provider value={value}>
      {children}
    </WorkspaceGatewayContext.Provider>
  )
}

export function WorkspaceGatewayProvider({
  workspaceId,
  children,
}: PropsWithChildren<{ workspaceId?: string | null }>) {
  const queryClient = useQueryClient()
  const runtimeConfig = useWorkspaceSmithersRuntimeConfig(workspaceId ?? undefined)
  const config = runtimeConfig.data
  const canUseGateway =
    Boolean(config?.baseUrl) &&
    config?.hasSmithersAuthToken === false

  const gatewayMode = useMemo<WorkspaceMode | null>(() => {
    if (!canUseGateway || !config?.baseUrl) {
      return null
    }

    return {
      kind: "local",
      apiBaseUrl: config.baseUrl,
    }
  }, [canUseGateway, config?.baseUrl])

  const disabledGatewayValue = useMemo<WorkspaceGatewayContextValue>(() => {
    if (!workspaceId) {
      return disabledValue
    }

    if (runtimeConfig.isLoading) {
      return {
        enabled: false,
        baseUrl: null,
        client: null,
        collections: null,
        reason: "loading",
      }
    }

    if (!config?.baseUrl) {
      return {
        enabled: false,
        baseUrl: null,
        client: null,
        collections: null,
        reason: "pending-runtime",
      }
    }

    if (config.hasSmithersAuthToken) {
      return {
        enabled: false,
        baseUrl: config.baseUrl,
        client: null,
        collections: null,
        reason: "browser-auth-token",
      }
    }

    if (!gatewayMode) {
      return {
        enabled: false,
        baseUrl: config.baseUrl,
        client: null,
        collections: null,
        reason: "unavailable",
      }
    }

    return {
      enabled: false,
      baseUrl: config.baseUrl,
      client: null,
      collections: null,
      reason: "unavailable",
    }
  }, [config?.baseUrl, config?.hasSmithersAuthToken, gatewayMode, runtimeConfig.isLoading, workspaceId])

  if (!gatewayMode || !config?.baseUrl) {
    return (
      <WorkspaceGatewayContext.Provider value={disabledGatewayValue}>
        {children}
      </WorkspaceGatewayContext.Provider>
    )
  }

  return (
    <SmithersCollectionsProvider mode={gatewayMode} queryClient={queryClient}>
      <WorkspaceGatewayReadyProvider baseUrl={config.baseUrl}>
        {children}
      </WorkspaceGatewayReadyProvider>
    </SmithersCollectionsProvider>
  )
}

export function useWorkspaceGateway() {
  return useContext(WorkspaceGatewayContext)
}
