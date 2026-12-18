import secretMatches from "@/utils/secretMatches";
import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

// Must stay in sync with cacheTag(`status:${slug}`) in app/status/[slug]/page.tsx.
const statusTag = (slug: string) => `status:${slug}`;

// Lowercase letters, digits and single hyphens; max 249 chars so the full
// `status:<slug>` tag stays within Next's 256-character tag limit.
const slugRegex = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,248}$/;

// Hard cap so one request cannot trigger an unbounded number of invalidations.
const MAX_SLUGS_PER_REQUEST = 100;

function isValidSlug(value: unknown): value is string {
    // typeof guard is required: RegExp.test() coerces numbers/null to strings.
    return typeof value === "string" && slugRegex.test(value);
}

// Returns the validated slug list, or null when the body shape/content is invalid.
function parseSlugs(body: unknown): string[] | null {
    if (typeof body !== "object" || body === null) return null;

    const { slugs } = body as { slugs?: unknown };
    if (!Array.isArray(slugs) || slugs.length > MAX_SLUGS_PER_REQUEST) return null;

    const validSlugs: string[] = [];
    for (const slug of slugs) {
        if (!isValidSlug(slug)) return null;
        validSlugs.push(slug);
    }

    return validSlugs;
}

/**
 * Out-of-band cache invalidation for the static status pages.
 *
 * Called by the Cloudflare Worker after /api/cron/check writes new checks.
 * This route does not write data or render a page: it only marks the
 * `status:<slug>` cache tags stale so the next status-page request rebuilds
 * with the latest check. Authenticated with the same Bearer secret as the cron.
 */
export async function POST(request: NextRequest) {
    try {
        // Fail closed: never allow invalidation without a configured secret.
        if (!process.env.CRON_SECRET) {
            console.error("cache/revalidate: CRON_SECRET is not set");
            return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
        }

        // Bearer <CRON_SECRET>, compared in constant time.
        const authHeader = request.headers.get("authorization");
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return NextResponse.json(
                { error: "Missing or invalid authorization header" },
                { status: 401 },
            );
        }

        const providedSecret = authHeader.slice("Bearer ".length);
        if (!secretMatches(providedSecret, process.env.CRON_SECRET)) {
            return NextResponse.json({ error: "Invalid authorization header" }, { status: 401 });
        }

        // Authenticate before parsing so unauthenticated callers cannot make
        // the route throw on malformed or missing JSON.
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
        }

        const slugs = parseSlugs(body);
        if (!slugs) {
            return NextResponse.json({ error: "Malformed slugs" }, { status: 400 });
        }

        // Zero active monitors is a valid cron outcome, not an error.
        if (slugs.length === 0) {
            return NextResponse.json({ revalidated: false, tags: [] }, { status: 200 });
        }

        const tags: string[] = [];
        for (const slug of slugs) {
            const tag = statusTag(slug);
            // expire: 0 means the next visitor blocks for fresh data instead of
            // being served stale HTML ("max" is stale-while-revalidate and wrong here).
            revalidateTag(tag, { expire: 0 });
            tags.push(tag);
        }

        return NextResponse.json({ revalidated: true, tags }, { status: 200 });
    } catch (err) {
        // Only unexpected failures (e.g. revalidateTag itself throwing) reach here.
        console.error("cache/revalidate error:", err);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
