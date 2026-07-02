import { useMemo } from "react"
import { useLiveQuery } from "@tanstack/react-db"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import { formatTimestamp } from "@/features/workspace/lib/format"

type GatewayScoreRow = {
  runId: string
  nodeId: string
  iteration: number
  attempt: number
  scorerId: string
  scorerName: string
  score: number
  reason?: string | null
  scoredAtMs: number
}

export function SmithersRunScoresCard({ runId }: { runId?: string }) {
  const gateway = useWorkspaceGateway()
  const collection = gateway.enabled && runId ? gateway.collections?.scores({ runId }) : undefined
  const live = useLiveQuery(
    (query) => (collection ? query.from({ row: collection }) : undefined),
    [collection]
  )

  const rows = useMemo(
    () =>
      ((live.data ?? []) as GatewayScoreRow[])
        .slice()
        .sort((left, right) => right.scoredAtMs - left.scoredAtMs),
    [live.data]
  )

  if (!gateway.enabled || rows.length === 0) {
    return null
  }

  return (
    <Card className="shrink-0">
      <CardHeader>
        <CardTitle>Scores</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        {rows.slice(0, 4).map((row) => (
          <div key={`${row.nodeId}:${row.iteration}:${row.attempt}:${row.scorerId}`} className="rounded-lg border px-3 py-2 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{row.scorerName}</p>
                <p className="text-xs text-muted-foreground">
                  {row.nodeId} · {formatTimestamp(new Date(row.scoredAtMs).toISOString())}
                </p>
              </div>
              <Badge variant={row.score >= 0.8 ? "secondary" : row.score >= 0.5 ? "outline" : "destructive"}>
                {Math.round(row.score * 100)}%
              </Badge>
            </div>
            {row.reason ? <p className="mt-1 text-xs text-muted-foreground">{row.reason}</p> : null}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
