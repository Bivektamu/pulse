import type { Monitor } from "./db/schema";

async function probe(monitor: Monitor) {
    const started = performance.now()
    try {
        const res = await fetch(monitor.url, {
            method: monitor.method,
            signal: AbortSignal.timeout(monitor.timeoutMs)
        })

        const latencyMs = Math.round(performance.now() - started)
        res.body?.cancel()
        return {
            monitorId: monitor.id,
            checkedAt: new Date(),
            ok: res.status === monitor.expectedStatus,
            statusCode: res.status,
            latencyMs,
            error: null,
            source: null
        }

    } catch (err) {
        return {
            monitorId: monitor.id,
            checkedAt: new Date(),
            ok: false,
            statusCode: null,
            latencyMs: Math.round(performance.now() - started),
            error: err instanceof Error ? err.message : String(err),
            source: null
        }

    }
}

export default probe