import { useQuery } from "@tanstack/react-query"

import { burnsClient } from "@/lib/api/client"

export function useDaemonHealth() {
  return useQuery({
    queryKey: ["daemon-health"],
    queryFn: () => burnsClient.getHealth(),
    refetchInterval: 10_000,
  })
}

export function useDaemonMetrics() {
  return useQuery({
    queryKey: ["daemon-metrics"],
    queryFn: () => burnsClient.getDaemonMetrics(),
    refetchInterval: 30_000,
  })
}
