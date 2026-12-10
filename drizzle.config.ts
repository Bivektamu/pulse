import { config } from "dotenv";
import type { Config } from "drizzle-kit";

// drizzle-kit runs outside the Next.js runtime, so it does not pick up
// .env.local on its own. Load .env.local first, then .env for shared values.
config({ path: [".env.local", ".env"] });

export default {
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: {
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN!,
  },
} satisfies Config;
