/**
 * Pulse cron worker.
 *
 * Runs once a minute (triggers.crons in wrangler.jsonc) and calls the Vercel
 * route handlers that probe monitors and invalidate cached status pages.
 * Lives outside the app on purpose: if probing depended on the app process,
 * an app outage would silently stop monitoring.
 *
 * Flow per tick:
 *   1. POST /api/cron/check   → probes monitors, inserts checks, returns slugs
 *   2. POST /api/revalidate   → marks `status:<slug>` cache tags stale
 *
 * Secrets: CRON_SECRET is a Worker secret (`wrangler secret put CRON_SECRET`),
 * never a var here. APP_URL is a plain var in wrangler.jsonc.
 */
const worker = {
  async scheduled(_controller, env) {
    // --- Step 1: probe monitors and record checks -------------------------
    const res = await fetch(`${env.APP_URL}/api/cron/check`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.CRON_SECRET}`,
      },
    });

    // Read the body once as text: it is logged on failure and parsed on success.
    let text = await res.text();

    // Throw on non-2xx so failed runs show as errors in Worker logs instead of
    // disappearing into a console.log.
    if (!res.ok) {
      throw new Error(`cron/check failed: ${res.status} ${text}`);
    }
    console.log(`cron/check ${res.status}: ${text}`);

    const result = JSON.parse(text);
    const slugs = result.slugs;

    // /api/cron/check is the source of which monitors were just checked.
    if (!Array.isArray(slugs)) {
      throw new Error("cron/check failed: Malformed slugs");
    }

    // No active monitors means no rows changed, so there is nothing to invalidate.
    if (slugs.length < 1) {
      console.log("no active monitor to revalidate cache");
      return;
    }

    // --- Step 2: invalidate the cached status pages for those monitors ----
    const response = await fetch(`${env.APP_URL}/api/revalidate`, {
      method: "POST",
      body: JSON.stringify({ slugs }),
      headers: {
        authorization: `Bearer ${env.CRON_SECRET}`,
        "content-type": "application/json",
      },
    });

    // Read before checking status so the error/log includes the response body.
    text = await response.text();

    if (!response.ok) {
      throw new Error(`cache/revalidate failed: ${response.status} ${text}`);
    }
    console.log(`cache/revalidate ${response.status}: ${text}`);
  },
};

export default worker;
