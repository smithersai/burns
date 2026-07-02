import { type ReactNode, useMemo } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useWorkspaceGateway } from "@/features/gateway/context/workspace-gateway-context"
import {
  type GatewaySummaryRecord,
  useSmithersGatewaySummary,
} from "@/features/gateway/hooks/use-smithers-gateway-summary"
import { useRunSmithersCron } from "@/features/gateway/hooks/use-run-smithers-cron"
import { formatTimestamp } from "@/features/workspace/lib/format"
import { useActiveWorkspace } from "@/features/workspaces/hooks/use-active-workspace"

type Column = {
  header: string
  render: (row: GatewaySummaryRecord) => ReactNode
}

type SmithersTab = {
  id: string
  label: string
  rows: GatewaySummaryRecord[]
  columns: Column[]
  emptyLabel: string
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

function valueAt(row: GatewaySummaryRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key]
    if (value !== undefined && value !== null && value !== "") {
      return value
    }
  }

  return undefined
}

function stringAt(row: GatewaySummaryRecord, keys: string[]) {
  const value = valueAt(row, keys)

  if (typeof value === "string") {
    return value
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }

  return "-"
}

function boolAt(row: GatewaySummaryRecord, keys: string[]) {
  const value = valueAt(row, keys)
  if (typeof value === "boolean") {
    return value ? "yes" : "no"
  }

  return "-"
}

function timeAt(row: GatewaySummaryRecord, keys: string[]) {
  const value = valueAt(row, keys)
  if (typeof value === "number" && Number.isFinite(value)) {
    return formatTimestamp(new Date(value).toISOString())
  }

  if (typeof value === "string") {
    return formatTimestamp(value)
  }

  return "-"
}

function jsonAt(row: GatewaySummaryRecord, keys: string[]) {
  const value = valueAt(row, keys)
  if (typeof value === "string") {
    return value
  }

  if (value === undefined) {
    return "-"
  }

  try {
    return JSON.stringify(value)
  } catch {
    return "-"
  }
}

function CountCell({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  )
}

function DataTable({
  rows,
  columns,
  emptyLabel,
}: {
  rows: GatewaySummaryRecord[]
  columns: Column[]
  emptyLabel: string
}) {
  if (rows.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">{emptyLabel}</p>
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column) => (
            <TableHead key={column.header}>{column.header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, rowIndex) => (
          <TableRow key={`${stringAt(row, ["path", "id", "key", "cronId", "label"])}-${rowIndex}`}>
            {columns.map((column) => (
              <TableCell key={column.header} className="max-w-80 whitespace-normal break-words">
                {column.render(row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function WorkspaceSmithersPage() {
  const { workspaceId } = useActiveWorkspace()
  const gateway = useWorkspaceGateway()
  const summary = useSmithersGatewaySummary(workspaceId)
  const runCron = useRunSmithersCron(workspaceId)
  const data = summary.data
  const schemaComponents = data?.schemaSignature?.components ?? {}
  const schemaRows = useMemo(
    () =>
      Object.entries(schemaComponents).map(([name, signature]) => ({
        name,
        signature,
      })),
    [schemaComponents]
  )

  const tabs: SmithersTab[] = [
    {
      id: "tickets",
      label: "Tickets",
      rows: data?.tickets ?? [],
      emptyLabel: "No tickets returned.",
      columns: [
        { header: "Path", render: (row) => stringAt(row, ["path"]) },
        { header: "Kind", render: (row) => stringAt(row, ["kind"]) },
        { header: "Status", render: (row) => stringAt(row, ["status"]) },
        { header: "Updated", render: (row) => timeAt(row, ["updatedAtMs", "updated_at_ms"]) },
      ],
    },
    {
      id: "docs",
      label: "Docs",
      rows: data?.docs ?? [],
      emptyLabel: "No docs returned.",
      columns: [
        { header: "Path", render: (row) => stringAt(row, ["path", "id"]) },
        { header: "Kind", render: (row) => stringAt(row, ["kind", "type"]) },
        { header: "Title", render: (row) => stringAt(row, ["title", "name"]) },
        { header: "Updated", render: (row) => timeAt(row, ["updatedAtMs", "updated_at_ms"]) },
      ],
    },
    {
      id: "prompts",
      label: "Prompts",
      rows: data?.prompts ?? [],
      emptyLabel: "No prompts returned.",
      columns: [
        { header: "Name", render: (row) => stringAt(row, ["name", "id", "key"]) },
        { header: "Entry file", render: (row) => stringAt(row, ["entryFile", "entry_file", "path"]) },
        { header: "Updated", render: (row) => timeAt(row, ["updatedAtMs", "updated_at_ms"]) },
      ],
    },
    {
      id: "memory",
      label: "Memory",
      rows: data?.memoryFacts ?? [],
      emptyLabel: "No memory facts returned.",
      columns: [
        { header: "Namespace", render: (row) => stringAt(row, ["namespace"]) },
        { header: "Key", render: (row) => stringAt(row, ["key"]) },
        { header: "Value", render: (row) => jsonAt(row, ["valueJson", "value_json", "value"]) },
        { header: "Updated", render: (row) => timeAt(row, ["updatedAtMs", "updated_at_ms"]) },
      ],
    },
    {
      id: "cron",
      label: "Cron",
      rows: data?.crons ?? [],
      emptyLabel: "No cron entries returned.",
      columns: [
        { header: "ID", render: (row) => stringAt(row, ["cronId", "cron_id", "id"]) },
        { header: "Workflow", render: (row) => stringAt(row, ["workflow", "workflowKey", "workflowPath"]) },
        { header: "Pattern", render: (row) => stringAt(row, ["pattern", "schedule", "cron"]) },
        { header: "Next run", render: (row) => timeAt(row, ["nextRunAtMs", "next_run_at_ms"]) },
        {
          header: "Action",
          render: (row) => {
            const cronId = stringAt(row, ["cronId", "cron_id", "id"])
            if (cronId === "-") {
              return "-"
            }

            return (
              <Button
                size="xs"
                variant="outline"
                aria-label={`Run now ${cronId}`}
                disabled={runCron.isPending}
                onClick={() => runCron.mutate({ cronId })}
              >
                Run now
              </Button>
            )
          },
        },
      ],
    },
    {
      id: "accounts",
      label: "Accounts",
      rows: data?.accounts ?? [],
      emptyLabel: "No accounts returned.",
      columns: [
        { header: "Label", render: (row) => stringAt(row, ["label", "name", "id"]) },
        { header: "Provider", render: (row) => stringAt(row, ["provider", "kind"]) },
        { header: "Config dir", render: (row) => boolAt(row, ["hasConfigDir", "has_config_dir"]) },
        { header: "API key", render: (row) => boolAt(row, ["hasApiKey", "has_api_key"]) },
      ],
    },
    {
      id: "workflows",
      label: "Workflows",
      rows: data?.workflows ?? [],
      emptyLabel: "No Gateway workflows returned.",
      columns: [
        { header: "Key", render: (row) => stringAt(row, ["key", "id"]) },
        { header: "Name", render: (row) => stringAt(row, ["readableName", "name"]) },
        { header: "UI", render: (row) => boolAt(row, ["hasUi", "has_ui"]) },
        { header: "System", render: (row) => boolAt(row, ["system"]) },
      ],
    },
    {
      id: "schema",
      label: "Schema",
      rows: schemaRows,
      emptyLabel: "No schema components returned.",
      columns: [
        { header: "Component", render: (row) => stringAt(row, ["name"]) },
        { header: "Signature", render: (row) => stringAt(row, ["signature"]) },
      ],
    },
  ]

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-x-hidden p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-normal">Smithers resources</h1>
          <p className="text-sm text-muted-foreground">Gateway-backed workspace state.</p>
        </div>
        <Badge variant={gateway.enabled ? "secondary" : "outline"}>
          {getConnectionLabel(gateway.reason)}
        </Badge>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card size="sm" className="min-w-0">
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <CardTitle>Gateway collections</CardTitle>
              {summary.isLoading ? (
                <p className="text-sm text-muted-foreground">Syncing...</p>
              ) : summary.isError || data?.failedMethods.length ? (
                <p className="text-sm text-destructive">
                  Gateway calls failed
                  {data?.failedMethods.length ? `: ${data.failedMethods.join(", ")}` : "."}
                </p>
              ) : runCron.isError ? (
                <p className="text-sm text-destructive">{runCron.error.message}</p>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="tickets" className="min-w-0">
              <TabsList variant="line" className="flex h-auto w-full flex-wrap justify-start">
                {tabs.map((tab) => (
                  <TabsTrigger key={tab.id} value={tab.id}>
                    {tab.label}
                  </TabsTrigger>
                ))}
              </TabsList>

              {tabs.map((tab) => (
                <TabsContent key={tab.id} value={tab.id} className="mt-3 rounded-lg border">
                  <DataTable rows={tab.rows} columns={tab.columns} emptyLabel={tab.emptyLabel} />
                </TabsContent>
              ))}
            </Tabs>
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card size="sm">
            <CardHeader>
              <CardTitle>Counts</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 text-sm">
              <CountCell label="Tickets" value={data?.tickets.length ?? "-"} />
              <CountCell label="Docs" value={data?.docs.length ?? "-"} />
              <CountCell label="Prompts" value={data?.prompts.length ?? "-"} />
              <CountCell label="Memory" value={data?.memoryFacts.length ?? "-"} />
              <CountCell label="Cron" value={data?.crons.length ?? "-"} />
              <CountCell label="Accounts" value={data?.accounts.length ?? "-"} />
              <CountCell label="Workflows" value={data?.workflows.length ?? "-"} />
              <CountCell label="Schema" value={data?.schemaSignature?.schemaVersion ?? "-"} />
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader>
              <CardTitle>Schema signature</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Version</p>
                <p className="font-medium">{data?.schemaSignature?.schemaVersion ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Signature</p>
                <p className="break-all font-mono text-xs">{data?.schemaSignature?.signature ?? "-"}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
