import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const monitors = sqliteTable("monitors", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  url: text("url").notNull(),
  slug: text("slug").notNull().unique(),
  method: text("method", { enum: ["GET", "HEAD"] }).notNull().default("GET"),
  expectedStatus: integer("expected_status").notNull().default(200),
  timeoutMs: integer("timeout_ms").notNull().default(10_000),
  intervalSeconds: integer("interval_seconds").notNull().default(60),
  paused: integer("paused", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

// One row per probe. `ok` is the derived truth used by uptime maths; `statusCode`
// stays nullable because a timeout or DNS failure never produced one.
// `source` is nullable on purpose: multi-region probing becomes a data change,
// not a schema migration (DECISIONS.md §4.6). No `check_runs` table in Phase 1.
export const checks = sqliteTable(
  "checks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    monitorId: integer("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    checkedAt: integer("checked_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    ok: integer("ok", { mode: "boolean" }).notNull(),
    statusCode: integer("status_code"),
    latencyMs: integer("latency_ms"),
    error: text("error"),
    source: text("source"),
  },
  (table) => [
    // Column order is load-bearing: serves both
    // `where monitor_id = ? order by checked_at desc limit n`
    // and `select max(checked_at) where monitor_id = ?`.
    index("checks_monitor_checked_idx").on(table.monitorId, table.checkedAt),
  ],
);

// Open/closed is derived from `resolvedAt` alone — never store a second state column.
// `restrict` keeps incident history from disappearing when a monitor is deleted.
export const incidents = sqliteTable(
  "incidents",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    monitorId: integer("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "restrict" }),
    openedAt: integer("opened_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
    cause: text("cause"),
  },
  (table) => [
    index("incidents_monitor_opened_idx").on(table.monitorId, table.openedAt),
  ],
);

export type Monitor = typeof monitors.$inferSelect;
export type NewMonitor = typeof monitors.$inferInsert;
export type Check = typeof checks.$inferSelect;
export type NewCheck = typeof checks.$inferInsert;
export type Incident = typeof incidents.$inferSelect;
export type NewIncident = typeof incidents.$inferInsert;
