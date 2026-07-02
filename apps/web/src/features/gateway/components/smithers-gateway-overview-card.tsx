import { useMemo } from "react"
import { useLiveQuery, type Collection } from "@tanstack/react-db"
import type {
  GatewayCronRow,
  GatewayMemoryFactRow,
  GatewayPromptRow,
  GatewayTicketRow,
} from "@smithers-orchestrator/gateway-client"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { useSmithersGatewaySummary } from "@/features/gateway/hooks/use-smithers-gateway-summary"
import { formatTimestamp } from "@/features/workspace/lib/format"

function useCollectionRows<T extends object, TKey extends string | number = string>(
  collection?: Collection<T, TKey>
) {
  const live = useLiveQuery(
    (query) => (collection ? query.from({ row: collection }) : undefined),
    [collection]
  )

  return {
    rows: (live.data ?? []) as T[],
    isReady: live.isReady,
    isError: live.isError,
  }
}

function getConnectionLabel(reason: ReturnType<typeof useWorkspaceGateway>["reason"]) {
  if (reason === "ready") {
    return "direct gateway"
  }

  if (reason === "browser-auth-token") {
    return "daemon proxy"
  }

  if (reason === "pending-runtime" || reason === "loading") {
    return "starting"
  }

  return "fallback"
}

type SmithersGatewayOverviewCardProps = {
  workspaceId?: string
}

function CountCell({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  )
}

export function SmithersGatewayOverviewCard({ workspaceId }: SmithersGatewayOverviewCardProps) {
  const gateway = useWorkspaceGateway()
  const summary = useSmithersGatewaySummary(workspaceId)
  const ticketsCollection = gateway.enabled ? gateway.collections?.tickets({}) : undefined
  const promptsCollection = gateway.enabled ? gateway.collections?.prompts() : undefined
  const memoryCollection = gateway.enabled ? gateway.collections?.memoryFacts({}) : undefined
  const cronsCollection = gateway.enabled ? gateway.collections?.crons({}) : undefined

  const tickets = useCollectionRows<GatewayTicketRow>(ticketsCollection)
  const prompts = useCollectionRows<GatewayPromptRow>(promptsCollection)
  const memoryFacts = useCollectionRows<GatewayMemoryFactRow>(memoryCollection)
  const crons = useCollectionRows<GatewayCronRow>(cronsCollection)
  const ticketRows =
    gateway.enabled && tickets.isReady ? tickets.rows : (summary.data?.tickets ?? [])
  const promptRows =
    gateway.enabled && prompts.isReady ? prompts.rows : (summary.data?.prompts ?? [])
  const memoryRows =
    gateway.enabled && memoryFacts.isReady ? memoryFacts.rows : (summary.data?.memoryFacts ?? [])
  const cronRows =
    gateway.enabled && crons.isReady ? crons.rows : (summary.data?.crons ?? [])

  const recentTickets = useMemo(
    () =>
      [...ticketRows]
        .sort((left, right) => (right.updatedAtMs ?? 0) - (left.updatedAtMs ?? 0))
        .slice(0, 3),
    [ticketRows]
  )

  const isLoading =
    summary.isLoading ||
    (gateway.enabled &&
      (!tickets.isReady || !prompts.isReady || !memoryFacts.isReady || !crons.isReady))
  const hasError =
    summary.isError ||
    tickets.isError ||
    prompts.isError ||
    memoryFacts.isError ||
    crons.isError ||
    Boolean(summary.data?.failedMethods.length)

  return (
    <Card size="sm" className="shrink-0">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle>Smithers Gateway</CardTitle>
          <Badge variant={gateway.enabled ? "secondary" : "outline"}>
            {getConnectionLabel(gateway.reason)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <CountCell label="Workflows" value={summary.data?.workflows.length ?? "—"} />
          <CountCell label="Docs" value={summary.data?.docs.length ?? "—"} />
          <CountCell label="Tickets" value={ticketRows.length} />
          <CountCell label="Prompts" value={promptRows.length} />
          <CountCell label="Memory facts" value={memoryRows.length} />
          <CountCell label="Crons" value={cronRows.length} />
          <CountCell label="Accounts" value={summary.data?.accounts.length ?? "—"} />
          <CountCell label="Schema" value={summary.data?.schemaSignature?.schemaVersion ?? "—"} />
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Syncing gateway collections...</p>
        ) : hasError ? (
          <p className="text-sm text-destructive">
            Gateway sync failed
            {summary.data?.failedMethods.length
              ? ` for ${summary.data.failedMethods.join(", ")}.`
              : "."}
          </p>
        ) : recentTickets.length > 0 ? (
          <div className="flex flex-col gap-2">
            {recentTickets.map((ticket) => (
              <div key={ticket.path} className="rounded-lg border px-3 py-2 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate font-medium">{ticket.path}</p>
                  {ticket.status ? <Badge variant="outline">{ticket.status}</Badge> : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatTimestamp(ticket.updatedAtMs ? new Date(ticket.updatedAtMs).toISOString() : null)}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
