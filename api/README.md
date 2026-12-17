# Future Node and Express integration

The mock provider implements [Repository](../src/data/repository.ts). The web entry point selects it in [provider.ts](../src/services/provider.ts). [contracts.ts](contracts.ts) maps the central mock operations to typed REST request and response shapes under `/api/v1`. The full endpoint inventory is on pages 17–18 of the included PRD.

## Integration sequence after approval

1. Review the current schemas, projections, tests and the client's payment and file retention policies. Confirm the production architecture before creating infrastructure.
2. Add an independent Node/Express service. Use routers and controllers for HTTP, authorization middleware for verified identities, services for domain rules, and repositories for transactions. Move reusable types, schemas and pricing rules into a shared package. Treat browser IDs and proposed totals as untrusted inputs.
3. Define UUID relationships, organization ownership and membership, constrained numeric money, timestamps, status and assignment histories, append-only payment entries, idempotency records and the scoped order sequence. Enforce tenant-safe keys and RLS. Keep finance out of workshop projections and subscription payloads.
4. Bind each mutation to a transaction. Lock in consistent order, enforce idempotency and expected versions, recompute production and balances, then commit audit and notification records. Keep pending file uploads and their compensation independent of SQL transaction lifetimes.
5. Set up private artwork uploads and authorized download intents. Apply signature checks, quarantine and size limits. Authorize every download. Resolve and rate-limit tracking tokens server-side. Hash tokens for lookup, encrypt any copy retained for admins, and return the small public tracking projection with cache prevention.
6. Add an API repository alongside the mock repository. Map API errors to user-safe messages. Replace demo sessions with verified sessions and invalidate TanStack Query on authorized realtime events. Track reconnect and use public polling as a fallback.
7. Run tenant and file-authorization tests, migration verification on an isolated database, concurrency and recovery tests, and backup restoration before release. Keep the demo provider available independently and decide separately whether any data import is needed.

The local frontend starts by itself. API contracts are versioned with the project and the PRD remains the reference for dedicated list, reporting, and file endpoints.

