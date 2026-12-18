import { createHash, timingSafeEqual } from "node:crypto";

// Constant-time secret comparison used by the cron and revalidate routes.
// Hash both sides to fixed-length SHA-256 digests first, because
// timingSafeEqual throws on mismatched buffer lengths.
function secretMatches(provided: string, expected: string): boolean {
    const a = createHash("sha256").update(provided).digest();
    const b = createHash("sha256").update(expected).digest();
    return timingSafeEqual(a, b);
}

export default secretMatches;
