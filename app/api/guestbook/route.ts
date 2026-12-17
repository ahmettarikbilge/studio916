import { env } from "cloudflare:workers"
import { getAdminUser } from "../../admin-auth"
import { z } from "zod"

export const dynamic = "force-dynamic"

export type GuestbookNote = {
  id: string
  author: string
  message: string
  created: number
}

const postSchema = z.object({
  author: z.string().trim().max(48).optional().default(""),
  message: z.string().trim().min(2, "Not en az 2 karakter olmalı.").max(280, "Not en fazla 280 karakter olabilir."),
})

function getDb() {
  return (env as unknown as { DB: D1Database }).DB
}

async function ensureTable(db: D1Database) {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS guestbook_notes (id TEXT PRIMARY KEY NOT NULL, author TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL)",
    )
    .run()
}

export async function GET() {
  try {
    const db = getDb()
    await ensureTable(db)
    const { results } = await db
      .prepare("SELECT id, author, message, created FROM guestbook_notes ORDER BY created DESC LIMIT 120")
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
    }
    await db
      .prepare("INSERT INTO guestbook_notes (id, author, message, created) VALUES (?, ?, ?, ?)")
      .bind(note.id, note.author, note.message, note.created)
      .run()
    return Response.json({ note }, { status: 201 })
  } catch {
    return Response.json({ error: "Not kaydedilemedi." }, { status: 500 })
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
  await db.prepare("DELETE FROM guestbook_notes WHERE id = ?").bind(id).run()
  return Response.json({ ok: true })
}
