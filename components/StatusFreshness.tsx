"use client"

import { useEffect, useState } from "react"

interface Props {
    lastCheckedAt: number | null
    intervalSeconds: number
}

function formatAge(ageMs: number): string {
    const seconds = Math.floor(ageMs / 1_000)
    if (seconds < 1) return "just now"
    if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"} ago`

    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`

    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`

    const days = Math.floor(hours / 24)
    return `${days} day${days === 1 ? "" : "s"} ago`
}

const StatusFreshness = ({
    lastCheckedAt, intervalSeconds
}: Props) => {
    const [now, setNow] = useState<number | null>(null)

    useEffect(() => {
        const initial = setTimeout(() => setNow(Date.now()), 0)
        const id = setInterval(() => setNow(Date.now()), 30_000)
        return () => {
            clearTimeout(initial)
            clearInterval(id)
        }
    }, [])

    if (lastCheckedAt === null) {
        return <span>No checks yet</span>
    }

    if (now === null) {
        return <span>Last checked at {new Date(lastCheckedAt).toISOString()}</span>
    }

    const ageMs = Math.max(0, now - lastCheckedAt)
    const degraded = ageMs > intervalSeconds * 1_000 * 2

    return (
        <div>
            <span>Last checked {formatAge(ageMs)}</span>
            {degraded && (
                <p role="status">
                    Status data may be stale — monitoring has not reported recently.
                </p>
            )}
        </div>
    )
}

export default StatusFreshness
