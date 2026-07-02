export const DAEMON_HEALTH_PATH = "/api/health"
export const DAEMON_METRICS_PATH = "/api/metrics"
const startedAtMs = Date.now()

type HttpMetricKey = `${string}\t${string}\t${string}`

const httpMetrics = new Map<HttpMetricKey, { count: number; durationMsSum: number }>()

function escapeMetricLabel(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\"", "\\\"")
}

function statusClass(statusCode: number) {
  return `${Math.floor(statusCode / 100)}xx`
}

export function normalizeHttpMetricPath(pathname: string) {
  if (
    pathname === "/api/workspaces/discover-local-workflows" ||
    !pathname.startsWith("/api/workspaces/")
  ) {
    return pathname
  }

  return pathname
    .replace(/^\/api\/workspaces\/[^/]+/, "/api/workspaces/:workspaceId")
    .replace(/\/gateway\/rpc\/[^/]+/g, "/gateway/rpc/:method")
    .replace(/\/workflows\/[^/]+/g, "/workflows/:workflowId")
    .replace(/\/runs\/[^/]+/g, "/runs/:runId")
    .replace(/\/nodes\/[^/]+/g, "/nodes/:nodeId")
}

export function recordDaemonHttpRequest(params: {
  method: string
  pathname: string
  statusCode: number
  durationMs: number
}) {
  const key: HttpMetricKey = [
    params.method.toUpperCase(),
    normalizeHttpMetricPath(params.pathname),
    statusClass(params.statusCode),
  ].join("\t") as HttpMetricKey
  const current = httpMetrics.get(key) ?? { count: 0, durationMsSum: 0 }

  httpMetrics.set(key, {
    count: current.count + 1,
    durationMsSum: current.durationMsSum + params.durationMs,
  })
}

export function handleHealthRequest() {
  const memoryUsage = process.memoryUsage()

  return Response.json({
    ok: true,
    service: "burns-daemon",
    pid: process.pid,
    uptimeMs: Date.now() - startedAtMs,
    rssBytes: memoryUsage.rss,
    heapUsedBytes: memoryUsage.heapUsed,
  })
}

export function handleMetricsRequest() {
  const memoryUsage = process.memoryUsage()
  const lines = [
    "# HELP burns_daemon_uptime_seconds Seconds since the Burns daemon process started.",
    "# TYPE burns_daemon_uptime_seconds gauge",
    `burns_daemon_uptime_seconds ${Math.max(0, (Date.now() - startedAtMs) / 1000)}`,
    "# HELP burns_daemon_process_resident_memory_bytes Resident memory size in bytes.",
    "# TYPE burns_daemon_process_resident_memory_bytes gauge",
    `burns_daemon_process_resident_memory_bytes ${memoryUsage.rss}`,
    "# HELP burns_daemon_process_heap_used_bytes V8 heap used in bytes.",
    "# TYPE burns_daemon_process_heap_used_bytes gauge",
    `burns_daemon_process_heap_used_bytes ${memoryUsage.heapUsed}`,
    "# HELP burns_daemon_http_requests_total HTTP requests served by the Burns daemon.",
    "# TYPE burns_daemon_http_requests_total counter",
  ]

  for (const [key, metric] of httpMetrics.entries()) {
    const [method, pathname, responseStatusClass] = key.split("\t")
    const labels = `method="${escapeMetricLabel(method)}",path="${escapeMetricLabel(pathname)}",status_class="${escapeMetricLabel(responseStatusClass)}"`

    lines.push(`burns_daemon_http_requests_total{${labels}} ${metric.count}`)
  }

  lines.push(
    "# HELP burns_daemon_http_request_duration_ms_sum Sum of Burns daemon HTTP request durations in milliseconds.",
    "# TYPE burns_daemon_http_request_duration_ms_sum counter"
  )

  for (const [key, metric] of httpMetrics.entries()) {
    const [method, pathname, responseStatusClass] = key.split("\t")
    const labels = `method="${escapeMetricLabel(method)}",path="${escapeMetricLabel(pathname)}",status_class="${escapeMetricLabel(responseStatusClass)}"`

    lines.push(`burns_daemon_http_request_duration_ms_sum{${labels}} ${metric.durationMsSum}`)
  }

  lines.push(
    "# HELP burns_daemon_http_request_duration_ms_count Count of Burns daemon HTTP request durations.",
    "# TYPE burns_daemon_http_request_duration_ms_count counter"
  )

  for (const [key, metric] of httpMetrics.entries()) {
    const [method, pathname, responseStatusClass] = key.split("\t")
    const labels = `method="${escapeMetricLabel(method)}",path="${escapeMetricLabel(pathname)}",status_class="${escapeMetricLabel(responseStatusClass)}"`

    lines.push(`burns_daemon_http_request_duration_ms_count{${labels}} ${metric.count}`)
  }

  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; version=0.0.4; charset=utf-8",
    },
  })
}

export function resetDaemonHttpMetricsForTests() {
  httpMetrics.clear()
}
