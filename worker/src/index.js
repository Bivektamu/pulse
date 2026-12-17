/**
 * Pulse cron worker.
 *
 * Runs once a minute (triggers.crons in wrangler.jsonc) and calls the Vercel
 * route handler that probes monitors and writes checks. Lives outside the app
 * on purpose: if probing depended on the app process, an app outage would
 * silently stop monitoring.
 *
 * Secrets: CRON_SECRET is a Worker secret (`wrangler secret put CRON_SECRET`),
 * never a var here. APP_URL is a plain var in wrangler.jsonc.
 */
const worker = {
  async scheduled(_controller, env) {
    const res = await fetch(`${env.APP_URL}/api/cron/check`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });

    const text = await res.text();

    // Throw on non-2xx so failed runs show as errors in Worker logs instead of
    // disappearing into a console.log.
    if (!res.ok) {
      throw new Error(`cron/check failed: ${res.status} ${text}`);
    }

    console.log(`cron/check ${res.status}: ${text}`);
  },
};

export default worker;
