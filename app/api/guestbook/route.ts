import { env } from "cloudflare:workers"
import { getAdminUser } from "../../admin-auth"
import { z } from "zod"

export const dynamic = "force-dynamic"

export type GuestbookNote = {
  id: string
  author: string
  message: string
  created: number
  likes: number
  parentId: string
}

const postSchema = z.object({
  author: z.string().trim().max(48).optional().default(""),
  message: z.string().trim().min(2, "Not en az 2 karakter olmalı.").max(280, "Not en fazla 280 karakter olabilir."),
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
      "CREATE TABLE IF NOT EXISTS guestbook_notes (id TEXT PRIMARY KEY NOT NULL, author TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL, likes INTEGER NOT NULL DEFAULT 0, parent_id TEXT NOT NULL DEFAULT '')",
    )
    .run()
  const info = await db.prepare("PRAGMA table_info(guestbook_notes)").all<{ name: string }>()
  const cols = new Set((info.results ?? []).map((r) => r.name))
  if (!cols.has("likes")) {
    await db.prepare("ALTER TABLE guestbook_notes ADD COLUMN likes INTEGER NOT NULL DEFAULT 0").run()
  }
  if (!cols.has("parent_id")) {
    await db.prepare("ALTER TABLE guestbook_notes ADD COLUMN parent_id TEXT NOT NULL DEFAULT ''").run()
  }
}

export async function GET() {
  try {
    const db = getDb()
    await ensureTable(db)
    const { results } = await db
      .prepare(
        "SELECT id, author, message, created, likes, parent_id AS parentId FROM guestbook_notes ORDER BY likes DESC, created DESC LIMIT 200",
      )
      .all<GuestbookNote>()
    return Response.json({ notes: results ?? [] })
  } catch {
    return Response.json({ notes: [] }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const parsed = postSchema.safeParse(body)
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Geçersiz not." },
        { status: 400 },
      )
    }
    const db = getDb()
    await ensureTable(db)
    const note: GuestbookNote = {
      id: crypto.randomUUID(),
      author: parsed.data.author || "Ziyaretçi",
      message: parsed.data.message,
      created: Date.now(),
      likes: 0,
      parentId: parsed.data.parentId || "",
    }
    await db
      .prepare(
        "INSERT INTO guestbook_notes (id, author, message, created, likes, parent_id) VALUES (?, ?, ?, ?, 0, ?)",
      )
      .bind(note.id, note.author, note.message, note.created, note.parentId)
      .run()
    return Response.json({ note }, { status: 201 })
  } catch {
    return Response.json({ error: "Not kaydedilemedi." }, { status: 500 })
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
      .prepare("UPDATE guestbook_notes SET likes = MAX(0, likes + ?) WHERE id = ?")
      .bind(parsed.data.delta, parsed.data.id)
      .run()
    const row = await db
      .prepare("SELECT likes FROM guestbook_notes WHERE id = ?")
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
  const url = new URL(req.url)
  const id = url.searchParams.get("id")?.trim()
  if (!id) return Response.json({ error: "id gerekli." }, { status: 400 })
  const db = getDb()
  await ensureTable(db)
  await db.prepare("DELETE FROM guestbook_notes WHERE id = ? OR parent_id = ?").bind(id, id).run()
  return Response.json({ ok: true })
}
