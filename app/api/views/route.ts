import { env } from "cloudflare:workers"
import { z } from "zod"

export const dynamic = "force-dynamic"

const postSchema = z.object({
  id: z.string().trim().min(1).max(80),
})

function getDb() {
  return (env as unknown as { DB: D1Database }).DB
}

async function ensureTable(db: D1Database) {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS project_views (id TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL DEFAULT 0)")
    .run()
}

export async function GET() {
  try {
    const db = getDb()
    await ensureTable(db)
    const { results } = await db
      .prepare("SELECT id, count FROM project_views")
      .all<{ id: string; count: number }>()
    const views: Record<string, number> = {}
    for (const row of results ?? []) views[row.id] = row.count
    return Response.json({ views })
  } catch {
    return Response.json({ views: {} }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const parsed = postSchema.safeParse(await req.json())
    if (!parsed.success) {
      return Response.json({ error: "Geçersiz id." }, { status: 400 })
    }
    const db = getDb()
    await ensureTable(db)
    await db
      .prepare(
        "INSERT INTO project_views (id, count) VALUES (?, 1) ON CONFLICT(id) DO UPDATE SET count = count + 1",
      )
      .bind(parsed.data.id)
      .run()
    const row = await db
      .prepare("SELECT count FROM project_views WHERE id = ?")
      .bind(parsed.data.id)
      .first<{ count: number }>()
    return Response.json({ id: parsed.data.id, count: row?.count ?? 1 })
  } catch {
    return Response.json({ error: "Kayıt başarısız." }, { status: 500 })
  }
}
