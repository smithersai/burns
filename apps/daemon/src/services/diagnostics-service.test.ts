import { describe, expect, it } from "bun:test"

import { getDoctorSummary } from "@/services/diagnostics-service"

describe("diagnostics service", () => {
  it("returns the daemon doctor summary", () => {
    expect(getDoctorSummary()).toEqual({
      ok: true,
      checks: [
        { id: "daemon", status: "pass", message: "Burns daemon is running." },
        { id: "workspace-registry", status: "pass", message: "Workspace registry loaded." },
      ],
    })
  })
})
