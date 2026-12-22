import { env } from "cloudflare:workers"
import { z } from "zod"

export const dynamic = "force-dynamic"

const postSchema = z.object({
  id: z.string().trim().min(1).max(80),
  delta: z.union([z.literal(1), z.literal(-1)]).default(1),
})

function getDb() {
  return (env as unknown as { DB: D1Database }).DB
}

async function ensureTable(db: D1Database) {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS project_likes (id TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL DEFAULT 0)")
    .run()
}

export async function GET() {
  try {
    const db = getDb()
    await ensureTable(db)
    const { results } = await db
      .prepare("SELECT id, count FROM project_likes")
      .all<{ id: string; count: number }>()
    const likes: Record<string, number> = {}
    for (const row of results ?? []) likes[row.id] = row.count
    return Response.json({ likes })
  } catch {
    return Response.json({ likes: {} }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const parsed = postSchema.safeParse(await req.json())
    if (!parsed.success) {
      return Response.json({ error: "Geçersiz istek." }, { status: 400 })
    }
    const { id, delta } = parsed.data
    const db = getDb()
    await ensureTable(db)
    if (delta === 1) {
      await db
        .prepare("INSERT INTO project_likes (id, count) VALUES (?, 1) ON CONFLICT(id) DO UPDATE SET count = count + 1")
        .bind(id)
        .run()
    } else {
      await db
        .prepare("INSERT INTO project_likes (id, count) VALUES (?, 0) ON CONFLICT(id) DO UPDATE SET count = MAX(0, count - 1)")
        .bind(id)
        .run()
    }
    const row = await db
      .prepare("SELECT count FROM project_likes WHERE id = ?")
      .bind(id)
      .first<{ count: number }>()
    return Response.json({ id, count: row?.count ?? 0 })
  } catch {
    return Response.json({ error: "Beğeni kaydedilemedi." }, { status: 500 })
  }
}
