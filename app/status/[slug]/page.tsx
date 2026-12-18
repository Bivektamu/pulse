import StatusFreshness from "@/components/StatusFreshness"
import { db } from "@/lib/db/client"
import { checks, monitors } from "@/lib/db/schema"
import { desc, eq } from "drizzle-orm"
import { cacheLife, cacheTag } from "next/cache"
import { notFound } from "next/navigation"

export async function generateStaticParams() {
    const rows = await db.select({ slug: monitors.slug }).from(monitors)
    return rows.map(row => ({ slug: row.slug }))
}

async function getStatusData(slug: string) {
    'use cache'
    cacheLife('max')
    cacheTag(`status:${slug}`)

    const monitorRows = await db
        .select()
        .from(monitors)
        .where(eq(monitors.slug, slug))
        .limit(1)

    if (monitorRows.length < 1) {
        return null
    }

    const monitor = monitorRows[0]

    const checkRows = await db
        .select()
        .from(checks)
        .where(eq(checks.monitorId, monitor.id))
        .orderBy(desc(checks.checkedAt))
        .limit(1)

    const lastCheck = checkRows[0]

    return { monitor, lastCheck }

}

export default async function Page({ params }: PageProps<'/status/[slug]'>) {
    const { slug } = await params

    const statusData = await getStatusData(slug)
    if (!statusData) return notFound()

    const { monitor, lastCheck } = statusData

    return <StatusFreshness
        lastCheckedAt={lastCheck?.checkedAt.getTime() ?? null}
        intervalSeconds={monitor.intervalSeconds}
    />


}


