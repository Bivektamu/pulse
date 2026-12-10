import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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

export type Monitor = typeof monitors.$inferSelect;
export type NewMonitor = typeof monitors.$inferInsert;
