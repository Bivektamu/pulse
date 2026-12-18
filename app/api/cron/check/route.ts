import { db } from "@/lib/db/client";
import { checks, monitors } from "@/lib/db/schema";
import type { NewCheck } from "@/lib/db/schema";
import probe from "@/lib/probe";
import secretMatches from "@/utils/secretMatches";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

// Response shape is shared with the Worker: `slugs` tells it which status
// pages need cache invalidation after this run.
interface EnrichedResponseType {
    checked: number,
    ok: number,
    failed: number,
    durationMs: number,
    slugs: string[],
    error: string
}

/**
 * Probes every unpaused monitor and inserts one `checks` row per probe.
 * Called once a minute by the Cloudflare Worker, authenticated with
 * Bearer CRON_SECRET. The Worker then calls /api/revalidate with `slugs`.
 */
export async function POST(request: NextRequest) {
    const enrichedResponse: EnrichedResponseType = {
        checked: 0,
        ok: 0,
        failed: 0,
        durationMs: 0,
        // Empty by default: early returns (auth failure, no active monitors)
        // must not leave a placeholder slug for the Worker to invalidate.
        slugs: [],
        error: ''
    }
    try {
        // Start the timer before work so durationMs covers auth + probes + insert.
        const now = performance.now()

        // Fail closed: never run checks or expose results without a secret.
        if (!process.env.CRON_SECRET) {
            console.error("cron.check: CRON_SECRET is not set")
            enrichedResponse.error = 'Server misconfigured'
            return NextResponse.json(enrichedResponse, {
                status: 500
            })
        }

        // Bearer <CRON_SECRET> auth header check.
        const authHeader = request.headers.get('authorization')
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            enrichedResponse.error = 'Missing or invalid authorization header'
            return NextResponse.json(enrichedResponse, {
                status: 401
            })
        }

        const cron_secret = authHeader.split(' ')[1]

        // Constant-time comparison so a wrong secret cannot be timing-probed.
        if (!secretMatches(cron_secret, process.env.CRON_SECRET)) {
            enrichedResponse.error = 'Invalid authorization header'
            return NextResponse.json(enrichedResponse, {
                status: 401
            })
        }

        // Paused monitors are skipped; only active ones are probed and revalidated.
        const active = await db.select().from(monitors).where(eq(monitors.paused, false))

        if (active.length < 1) {
            // Valid outcome: 200 with slugs: [], so the Worker skips revalidation.
            return NextResponse.json(enrichedResponse, {
                status: 200
            })
        }

        // Probe in parallel so a slow target does not delay the others.
        const responses = await Promise.all(active.map(probe))

        // One batch insert for all checks from this run.
        const rows: NewCheck[] = responses
        await db.insert(checks).values(rows)

        enrichedResponse.checked = rows.length
        enrichedResponse.durationMs = Math.round(performance.now() - now)
        enrichedResponse.failed = rows.filter(res => !res.ok).length
        enrichedResponse.ok = rows.filter(res => res.ok).length
        // Slugs of the monitors that actually changed → tags to invalidate.
        enrichedResponse.slugs = active.map(mon => mon.slug)

        return NextResponse.json(enrichedResponse, {
            status: 200
        })
    } catch (error) {
        console.error("cron.check error:", error)
        enrichedResponse.error = 'Internal Server Error'
        return NextResponse.json(enrichedResponse, {
            status: 500
        })
    }
}
