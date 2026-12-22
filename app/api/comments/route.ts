import { env } from "cloudflare:workers"
import { getAdminUser } from "../../admin-auth"
import { z } from "zod"

export const dynamic = "force-dynamic"

export type ProjectComment = {
  id: string
  projectId: string
  author: string
  message: string
  created: number
  likes: number
  parentId: string
}

const postSchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  author: z.string().trim().max(48).optional().default(""),
  message: z
    .string()
    .trim()
    .min(1, "Yorum boş olamaz.")
    .max(320, "Yorum en fazla 320 karakter olabilir."),
  parentId: z.string().trim().max(80).optional().default(""),
})

const likeSchema = z.object({
  id: z.string().trim().min(1).max(80),
  delta: z.union([z.literal(1), z.literal(-1)]),
})

function getDb() {
  return (env as unknown as { DB: D1Database }).DB
}

async function ensureTable(db: D1Database) {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS project_comments (id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, author TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL, likes INTEGER NOT NULL DEFAULT 0, parent_id TEXT NOT NULL DEFAULT '')",
    )
    .run()
  await db
    .prepare("CREATE INDEX IF NOT EXISTS idx_project_comments_pid ON project_comments(project_id)")
    .run()
}

export async function GET(req: Request) {
  try {
    const db = getDb()
    await ensureTable(db)
    const projectId = new URL(req.url).searchParams.get("projectId")?.trim()
    if (!projectId) {
      const { results } = await db
        .prepare("SELECT project_id AS projectId, COUNT(*) AS cnt FROM project_comments GROUP BY project_id")
        .all<{ projectId: string; cnt: number }>()
      const counts: Record<string, number> = {}
      for (const r of results ?? []) counts[r.projectId] = Number(r.cnt) || 0
      return Response.json({ counts })
    }
    const { results } = await db
      .prepare(
        "SELECT id, project_id AS projectId, author, message, created, likes, parent_id AS parentId FROM project_comments WHERE project_id = ? ORDER BY likes DESC, created DESC LIMIT 200",
      )
      .bind(projectId)
      .all<ProjectComment>()
    return Response.json({ comments: results ?? [] })
  } catch {
    return Response.json({ comments: [], counts: {} }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const parsed = postSchema.safeParse(await req.json())
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Geçersiz yorum." },
        { status: 400 },
      )
    }
    const db = getDb()
    await ensureTable(db)
    const comment: ProjectComment = {
      id: crypto.randomUUID(),
      projectId: parsed.data.projectId,
      author: parsed.data.author || "Ziyaretçi",
      message: parsed.data.message,
      created: Date.now(),
      likes: 0,
      parentId: parsed.data.parentId || "",
    }
    await db
      .prepare(
        "INSERT INTO project_comments (id, project_id, author, message, created, likes, parent_id) VALUES (?, ?, ?, ?, ?, 0, ?)",
      )
      .bind(
        comment.id,
        comment.projectId,
        comment.author,
        comment.message,
        comment.created,
        comment.parentId,
      )
      .run()
    return Response.json({ comment }, { status: 201 })
  } catch {
    return Response.json({ error: "Yorum kaydedilemedi." }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  try {
    const parsed = likeSchema.safeParse(await req.json())
    if (!parsed.success) {
      return Response.json({ error: "Geçersiz istek." }, { status: 400 })
    }
    const db = getDb()
    await ensureTable(db)
    await db
      .prepare("UPDATE project_comments SET likes = MAX(0, likes + ?) WHERE id = ?")
      .bind(parsed.data.delta, parsed.data.id)
      .run()
    const row = await db
      .prepare("SELECT likes FROM project_comments WHERE id = ?")
      .bind(parsed.data.id)
      .first<{ likes: number }>()
    return Response.json({ id: parsed.data.id, likes: row?.likes ?? 0 })
  } catch {
    return Response.json({ error: "Beğeni güncellenemedi." }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const admin = await getAdminUser(req)
  if (!admin) {
    return Response.json({ error: "Yetkisiz." }, { status: 403 })
  }
  const id = new URL(req.url).searchParams.get("id")?.trim()
  if (!id) return Response.json({ error: "id gerekli." }, { status: 400 })
  const db = getDb()
  await ensureTable(db)
  await db.prepare("DELETE FROM project_comments WHERE id = ? OR parent_id = ?").bind(id, id).run()
  return Response.json({ ok: true })
}
