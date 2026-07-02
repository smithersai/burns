# Smithers Local Link

Burns is temporarily pointed at the latest local Smithers checkout while the
Gateway and TanStack DB migration lands:

- The root workspace list includes `../smithers/packages/*`,
  `../smithers/apps/cli`, and `../smithers/apps/observability` so Smithers'
  internal `workspace:*` dependencies resolve during local development.
- `apps/daemon` uses workspace-linked `smithers-orchestrator` from
  `../smithers/packages/smithers`.
- `apps/web` uses workspace-linked `@smithers-orchestrator/gateway-client` and
  `@smithers-orchestrator/gateway-react` from `../smithers/packages`.

After these Smithers packages are published to npm, remove the external Smithers
workspace entries, replace the `workspace:*` Smithers dependency ranges with
published semver ranges, and run a clean install. Do not keep the local path
references for release builds.

While the local workspace link is active, keep Burns' TanStack DB package
versions aligned with the linked Smithers packages to avoid duplicate collection
types.
