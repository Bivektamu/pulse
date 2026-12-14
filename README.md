# Pulse

> Uptime and incident monitoring, built around one hard constraint: **the public status page must stay truthful while the application is down.**

**Live:** [pulse-swart-gamma.vercel.app](https://pulse-swart-gamma.vercel.app)
**Status:** Phase 0 — rails (deployment, database, caching model)

---

## The problem

Every uptime monitor makes the same promise: when your service breaks, we will tell you. That promise is only worth something if the monitoring product itself survives the failure mode it is reporting on.

Most status pages are server-rendered. When the app dies, the status page dies with it, and users see an error page instead of the incident they came to read. Pulse is designed so that cannot happen: the status page is prerendered, cached at the edge, and invalidated out of band by the checker. If every server process stops, the page still answers with the last known state, how long ago it was checked, and a degraded banner.

That constraint is not a feature. It is the constraint that dictates the architecture.

## What it does

- Registers HTTP monitors and probes them on a one-minute schedule
- Records every check and derives uptime over rolling windows
- Opens and closes incidents from consecutive failures, with flap debouncing
- Sends one alert per incident transition, not one per failed check
- Publishes a per-monitor status page that survives application failure
- Keeps the operator UI behind a session, the status page fully public

## Architecture

```
Cloudflare Worker  ──1 min cron──►  /api/cron/check          (Vercel, Node)
                                          │
                                          ├─► Turso (libSQL)   checks, incidents
                                          │
                                          ├─► after()          alert dispatch (Gmail)
                                          │
                                          └─► /api/revalidate  revalidateTag → CDN purge
                                                                     │
Browser ──────────────────► status page (prerendered, edge-cached) ──┘
Browser ──────────────────► dashboard (dynamic, session-gated)
```

The checker lives outside the app on purpose. If probing depended on the same process that serves the dashboard, an app outage would silently stop monitoring — the exact failure the product exists to detect.

## Architectural decisions

| Decision | Choice | Why |
|---|---|---|
| Caching model | Cache Components (`cacheComponents: true`), `use cache` + `cacheLife` + `cacheTag` | Next 16 replaces PPR/dynamicIO. The status page needs static output with surgical invalidation, not time-based revalidation. |
| Invalidation | Worker calls `/api/revalidate`, which calls `revalidateTag` | Out-of-band: the app never has to render to stay correct. Time-based `revalidate` would serve stale data for its full window. |
| Status page rendering | Prerendered + CDN, never SSR | SSR makes correctness depend on the process being alive. This is the entire premise. |
| Scheduler | Cloudflare Workers cron (1 min) | Vercel Hobby cron is once per day. The probe cadence is a product requirement, not a preference. |
| Email dispatch | Node route handler, inside `after()` | Workers cannot do SMTP reliably; `after()` keeps the response off the critical path. Behind `lib/notify` with `gmail`, `resend`, `console` drivers. |
| Request boundary | `proxy.ts` (Next 16 rename of `middleware.ts`), Node runtime | One place for the auth gate, public-API rate limiting and route rewrites. |
| Database | Turso (SQLite/libSQL) + Drizzle, all access behind `lib/db` | Portable, free, and a single seam for testing and future migration. |
| Check indexes | `checks(monitor_id, checked_at)` from day one | The read path is time-ranged queries over a hot table; this is the index that decides whether the dashboard is usable. |
| Rollups | Hourly and daily tables created in Phase 1, unused at first | Adding them later means a backfill over the hottest table. Creating them early costs nothing. |
| Probe provenance | Nullable `source` on `checks` | Multi-region probing becomes a data change rather than a schema migration. No separate `check_runs` table in Phase 1. |
| Regions | Designed for, not built | Out of scope, but the schema should not have to change to admit them. |

## Scope

**In scope**

| Tier | Contents |
|---|---|
| 1 — core | Session auth, monitors, checks, incidents, email alerts, public status page, kill-the-app behaviour |
| 2 — breadth | Organisations and membership, live dashboard (polling, then SSE), badge SVG with ETag, inbound/outbound webhooks, maintenance windows, SSL expiry checks, rate-limited public API, intercepting-route incident modal |
| 3 — depth | Load testing (k6) with published latencies, idempotency keys on checks and alert dispatch, hourly/daily rollups with before-after query numbers, postmortems with auto-generated timelines, self-host compose file |

**Out of scope**

Multi-region probes, customer custom domains, billing, i18n, draft mode.

Stated explicitly because scope discipline is the difference between a finished project and an abandoned one.

## Limits

Honest boundaries of a zero-cost deployment:

| Limit | Consequence |
|---|---|
| Single region (Vercel) | No geographic probe diversity; a regional outage is reported as the target's outage only if the probe also fails |
| Gmail SMTP, ~500 recipients/day | Alerting is real but rate-capped; a mass-cascade incident would hit the cap |
| No custom domain | Status pages live at `/status/[slug]` on the deployment host, not `status.example.com` |
| No billing, no plans | Monitoring is free and unmetered; there is no commercial layer |
| $0/month, no credit card | Every component is on a free tier; the stack is chosen around that constraint rather than around it |

## Status

| Phase | Build | State |
|---|---|---|
| 0 | Deploy scaffold, Turso + Drizzle, Cache Components, `proxy.ts`, CI | in progress |
| 1 | Schema, `/api/cron/check`, worker, status page, `/api/revalidate`, kill-the-app test | not started |
| 2 | Session auth and route groups | not started |
| 3 | Streaming dashboard, monitor detail, incident history | not started |
| 4 | Server Actions for the write path | not started |
| 5 | Incident state machine and alert dispatch | not started |
| 6 | Metadata, OG images, error boundaries, demo | not started |

The status page is considered done only when the application can be killed and the page still serves correct state. That test is run against production, not against a development server.
