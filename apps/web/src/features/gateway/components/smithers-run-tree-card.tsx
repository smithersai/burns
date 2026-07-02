import { useMemo, useState } from "react"
import type { GatewayRunNode } from "@smithers-orchestrator/gateway-client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  type SmithersNodeArtifactKind,
  useSmithersNodeArtifact,
} from "@/features/gateway/hooks/use-smithers-node-artifact"
import { useSmithersRunTree } from "@/features/gateway/hooks/use-smithers-run-tree"
import { cn } from "@/lib/utils"

type TreeNodeView = GatewayRunNode & {
  depth: number
}

const CONTAINER_KINDS = new Set(["workflow", "parallel", "loop", "saga", "try-catch"])

function nodeKey(node: GatewayRunNode) {
  return node.key ?? node.id
}

function buildTreeNodeViews(rows: GatewayRunNode[]): TreeNodeView[] {
  const byKey = new Map(rows.map((row) => [nodeKey(row), row]))
  const depthFor = (row: GatewayRunNode) => {
    let depth = 0
    let parentId = row.parentId
    const seen = new Set<string>()

    while (parentId && byKey.has(parentId) && !seen.has(parentId)) {
      seen.add(parentId)
      depth += 1
      parentId = byKey.get(parentId)?.parentId
    }

    return depth
  }

  return rows.map((row) => ({ ...row, depth: depthFor(row) }))
}

function formatArtifact(value: unknown) {
  if (value === null || value === undefined) {
    return "No artifact returned."
  }

  if (typeof value === "string") {
    return value
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    const objectValue = value as Record<string, unknown>
    for (const key of ["text", "output", "content", "diff"]) {
      const entry = objectValue[key]
      if (typeof entry === "string" && entry.trim()) {
        return entry
      }
    }
  }

  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function isTaskLikeNode(node: GatewayRunNode) {
  return !CONTAINER_KINDS.has(node.kind)
}

export function SmithersRunTreeCard({
  workspaceId,
  runId,
}: {
  workspaceId?: string
  runId?: string
}) {
  const runTree = useSmithersRunTree(workspaceId, runId)
  const rows = runTree.data ?? []
  const treeRows = useMemo(() => buildTreeNodeViews(rows), [rows])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selectedNode =
    treeRows.find((row) => nodeKey(row) === selectedKey) ??
    treeRows.find(isTaskLikeNode) ??
    treeRows[0]
  const [artifactKind, setArtifactKind] = useState<SmithersNodeArtifactKind>("output")
  const artifact = useSmithersNodeArtifact({
    workspaceId,
    runId,
    node: selectedNode,
    kind: artifactKind,
  })

  return (
    <Card size="sm" className="shrink-0">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle>Run tree</CardTitle>
          <Badge variant="outline">{treeRows.length}</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {runTree.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading run tree...</p>
        ) : runTree.error ? (
          <p className="text-sm text-destructive">{runTree.error.message}</p>
        ) : treeRows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No run tree returned.</p>
        ) : (
          <>
            <div className="max-h-56 overflow-auto rounded-md border">
              {treeRows.map((node) => {
                const key = nodeKey(node)
                const isSelected = selectedNode && nodeKey(selectedNode) === key

                return (
                  <button
                    key={key}
                    type="button"
                    className={cn(
                      "flex w-full items-start justify-between gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-accent",
                      isSelected && "bg-accent"
                    )}
                    style={{ paddingLeft: `${12 + node.depth * 16}px` }}
                    onClick={() => setSelectedKey(key)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{node.name || node.id}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {node.id}
                        {node.iteration !== undefined ? ` · iteration ${node.iteration}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <Badge variant="outline">{node.kind}</Badge>
                      <Badge variant={node.status === "failed" ? "destructive" : "secondary"}>
                        {node.status}
                      </Badge>
                    </span>
                  </button>
                )
              })}
            </div>

            {selectedNode ? (
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-medium">{selectedNode.name}</p>
                  <div className="flex items-center gap-1">
                    <Button
                      size="xs"
                      variant={artifactKind === "output" ? "secondary" : "outline"}
                      onClick={() => setArtifactKind("output")}
                    >
                      Output
                    </Button>
                    <Button
                      size="xs"
                      variant={artifactKind === "diff" ? "secondary" : "outline"}
                      onClick={() => setArtifactKind("diff")}
                    >
                      Diff
                    </Button>
                  </div>
                </div>
                {artifact.isLoading ? (
                  <p className="text-sm text-muted-foreground">Loading node {artifactKind}...</p>
                ) : artifact.error ? (
                  <p className="text-sm text-destructive">{artifact.error.message}</p>
                ) : (
                  <pre className="max-h-56 overflow-auto rounded-md border bg-muted/20 p-3 text-xs whitespace-pre-wrap break-words">
                    {formatArtifact(artifact.data)}
                  </pre>
                )}
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}
