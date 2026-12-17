import { db } from "@/lib/db/client";
import { checks, monitors } from "@/lib/db/schema";
import type { NewCheck } from "@/lib/db/schema";
import probe from "@/lib/probe";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";

// Constant-time comparison: hash both sides to equal-length digests first,
// because timingSafeEqual throws on mismatched buffer lengths.
function secretMatches(provided: string, expected: string): boolean {
    const a = createHash("sha256").update(provided).digest();
    const b = createHash("sha256").update(expected).digest();
    return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
    const enrichedResponse = {
        checked: 0,
        ok: 0,
        failed: 0,
        durationMs: 0,
        error: ''
    }
    try {
        const now = performance.now()
        if (!process.env.CRON_SECRET) {
            console.error("cron.check: CRON_SECRET is not set")
            enrichedResponse.error = 'Server misconfigured'
            return NextResponse.json(enrichedResponse, {
                status: 500
            })
        }

        const authHeader = request.headers.get('authorization')
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            enrichedResponse.error = 'Missing or invalid authorization header'
            return NextResponse.json(enrichedResponse, {
                status: 401
            })
        }

          
        const cron_secret = authHeader.split(' ')[1]

        if (!secretMatches(cron_secret, process.env.CRON_SECRET)) {
            enrichedResponse.error = 'Invalid authorization header'
            return NextResponse.json(enrichedResponse, {
                status: 401
            })
        }

        const active = await db.select().from(monitors).where(eq(monitors.paused, false))

        if (active.length < 1) {
            return NextResponse.json(enrichedResponse, {
                status: 200
            })
        }

        const responses = await Promise.all(active.map(probe))

        const rows: NewCheck[] = responses
        await db.insert(checks).values(rows)

        enrichedResponse.checked = rows.length
        enrichedResponse.durationMs = Math.round(performance.now() - now)
        enrichedResponse.failed = rows.filter(res => !res.ok).length
        enrichedResponse.ok = rows.filter(res => res.ok).length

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