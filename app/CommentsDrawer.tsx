"use client"
import { useEffect, useState, type FormEvent } from "react"
import { CornerDownRight, Heart, Send, Trash2, UserRound, X } from "lucide-react"

export type ProjectComment = {
  id: string
  projectId: string
  author: string
  message: string
  created: number
  likes: number
  parentId: string
}

type Props = {
  projectId: string
  title: string
  isAdmin?: boolean
  onClose: () => void
  onCountChange?: (projectId: string, count: number) => void
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) || "null") as T) ?? fallback
  } catch {
    return fallback
  }
}

function formatTime(ts: number) {
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diff < 60) return "şimdi"
  if (diff < 3600) return `${Math.floor(diff / 60)} dk`
  if (diff < 86400) return `${Math.floor(diff / 3600)} sa`
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" }).format(new Date(ts))
}

function initials(name: string) {
  const clean = name.trim()
  if (!clean || clean === "Anonim" || clean === "Ziyaretçi") return ""
  const parts = clean.split(/\s+/)
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toLocaleUpperCase("tr-TR")
}

export function CommentsDrawer({ projectId, title, isAdmin = false, onClose, onCountChange }: Props) {
  const [comments, setComments] = useState<ProjectComment[]>([])
  const [loading, setLoading] = useState(true)
  const [author, setAuthor] = useState("")
  const [showNameInput, setShowNameInput] = useState(false)
  const [message, setMessage] = useState("")
  const [replyTo, setReplyTo] = useState<ProjectComment | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [liked, setLiked] = useState<string[]>([])

  useEffect(() => {
    const studentName = readStorage<string>("916-student-name", "")
    const savedAuthor = readStorage<string>("916-comment-author", "")
    setAuthor((studentName || savedAuthor || "").trim())
    setLiked(readStorage<string[]>("916-comment-likes", []))
  }, [])

  useEffect(() => {
    let alive = true
    setLoading(true)
    fetch(`/api/comments?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { comments: [] }))
      .then((j: { comments?: ProjectComment[] }) => {
        if (!alive) return
        const list = j.comments ?? []
        setComments(list)
        onCountChange?.(projectId, list.length)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [projectId])

  async function submit(ev: FormEvent) {
    ev.preventDefault()
    const trimmed = message.trim()
    if (!trimmed || busy) return
    setBusy(true)
    setErr("")
    try {
      const cleanAuthor = author.trim()
      try {
        localStorage.setItem("916-comment-author", JSON.stringify(cleanAuthor))
      } catch {}
      const r = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          author: cleanAuthor,
          message: trimmed,
          parentId: replyTo ? replyTo.parentId || replyTo.id : "",
        }),
      })
      const j = (await r.json()) as { comment?: ProjectComment; error?: string }
      if (!r.ok || !j.comment) {
        setErr(j.error || "Yorum gönderilemedi.")
        return
      }
      const next = [j.comment, ...comments]
      setComments(next)
      onCountChange?.(projectId, next.length)
      setMessage("")
      setReplyTo(null)
      setShowNameInput(false)
    } catch {
      setErr("Bağlantı hatası, tekrar deneyin.")
    } finally {
      setBusy(false)
    }
  }

  async function toggleLike(id: string) {
    const has = liked.includes(id)
    const delta: 1 | -1 = has ? -1 : 1
    const nextLiked = has ? liked.filter((x) => x !== id) : [...liked, id]
    setLiked(nextLiked)
    try {
      localStorage.setItem("916-comment-likes", JSON.stringify(nextLiked))
    } catch {}
    setComments((prev) =>
      prev.map((c) => (c.id === id ? { ...c, likes: Math.max(0, c.likes + delta) } : c)),
    )
    try {
      const r = await fetch("/api/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, delta }),
      })
      if (r.ok) {
        const j = (await r.json()) as { id: string; likes: number }
        setComments((prev) => prev.map((c) => (c.id === j.id ? { ...c, likes: j.likes } : c)))
      }
    } catch {}
  }

  async function removeComment(id: string) {
    try {
      const r = await fetch(`/api/comments?id=${encodeURIComponent(id)}`, { method: "DELETE" })
      if (r.ok) {
        const next = comments.filter((c) => c.id !== id && c.parentId !== id)
        setComments(next)
        onCountChange?.(projectId, next.length)
      }
    } catch {}
  }

  const roots = comments.filter((c) => !c.parentId)
  const repliesByParent = new Map<string, ProjectComment[]>()
  for (const c of comments) {
    if (!c.parentId) continue
    const arr = repliesByParent.get(c.parentId)
    if (arr) arr.push(c)
    else repliesByParent.set(c.parentId, [c])
  }
  for (const arr of repliesByParent.values()) {
    arr.sort((a, b) => a.created - b.created)
  }

  return (
    <div className="shade commentsShade" onClick={onClose}>
      <div
        className="drawer commentsDrawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} yorumları`}
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="drawerHandle" aria-hidden="true" />
        <div className="drawerTop">
          <div>
            <h2>
              Yorumlar {comments.length > 0 && <span className="commentsBadge">{comments.length}</span>}
            </h2>
            <small>{title}</small>
          </div>
          <button autoFocus aria-label="Kapat" onClick={onClose}>
            <X />
          </button>
        </div>

        <div className="commentsList">
          {loading ? (
            <p className="commentsEmpty">Yükleniyor...</p>
          ) : roots.length === 0 ? (
            <p className="commentsEmpty">Henüz yorum yok. İlk yorumu sen yaz!</p>
          ) : (
            roots.map((c) => {
              const isL = liked.includes(c.id)
              const reps = repliesByParent.get(c.id) ?? []
              const ini = initials(c.author)
              return (
                <div key={c.id} className="commentItem">
                  <div className="commentRow">
                    <div className="commentAvatar" aria-hidden="true">
                      {ini || <UserRound size={14} />}
                    </div>
                    <div className="commentBody">
                      <div className="commentMeta">
                        <b>{c.author}</b>
                        <span>{formatTime(c.created)}</span>
                      </div>
                      <p className="commentText">{c.message}</p>
                      <div className="commentActions">
                        <button type="button" onClick={() => setReplyTo(c)}>
                          <CornerDownRight size={13} /> Yanıtla
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="commentDel"
                            onClick={() => void removeComment(c.id)}
                          >
                            <Trash2 size={13} /> Sil
                          </button>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={"commentLike" + (isL ? " on" : "")}
                      aria-label="Yorumu beğen"
                      aria-pressed={isL}
                      onClick={() => void toggleLike(c.id)}
                    >
                      <Heart size={15} fill={isL ? "currentColor" : "none"} />
                      {c.likes > 0 && <span>{c.likes}</span>}
                    </button>
                  </div>

                  {reps.length > 0 && (
                    <div className="commentReplies">
                      {reps.map((r) => {
                        const rL = liked.includes(r.id)
                        const rIni = initials(r.author)
                        return (
                          <div key={r.id} className="commentRow commentReply">
                            <div className="commentAvatar small" aria-hidden="true">
                              {rIni || <UserRound size={12} />}
                            </div>
                            <div className="commentBody">
                              <div className="commentMeta">
                                <b>{r.author}</b>
                                <span>{formatTime(r.created)}</span>
                              </div>
                              <p className="commentText">{r.message}</p>
                              {isAdmin && (
                                <div className="commentActions">
                                  <button
                                    type="button"
                                    className="commentDel"
                                    onClick={() => void removeComment(r.id)}
                                  >
                                    <Trash2 size={13} /> Sil
                                  </button>
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              className={"commentLike" + (rL ? " on" : "")}
                              aria-label="Yanıtı beğen"
                              aria-pressed={rL}
                              onClick={() => void toggleLike(r.id)}
                            >
                              <Heart size={14} fill={rL ? "currentColor" : "none"} />
                              {r.likes > 0 && <span>{r.likes}</span>}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        <form className="commentForm" onSubmit={submit}>
          {replyTo && (
            <div className="commentReplying">
              <span>
                <b>{replyTo.author}</b> yorumuna yanıt veriliyor
              </span>
              <button type="button" aria-label="Yanıtı iptal et" onClick={() => setReplyTo(null)}>
                <X size={14} />
              </button>
            </div>
          )}
          {err && <div className="commentErr">{err}</div>}
          <div className="commentIdentityBar">
            <button
              type="button"
              className="commentIdentityBtn"
              onClick={() => setShowNameInput((v) => !v)}
            >
              <UserRound size={13} />
              <span>
                {author.trim() ? (
                  <>
                    <b>{author.trim()}</b> · Değiştir
                  </>
                ) : (
                  "Anonim · İsim ekle (isteğe bağlı)"
                )}
              </span>
            </button>
          </div>
          {showNameInput && (
            <input
              type="text"
              value={author}
              onChange={(ev) => setAuthor(ev.target.value)}
              placeholder="İsim (boş bırakırsan Anonim görünür)"
              maxLength={48}
              className="commentNameInput"
            />
          )}
          <div className="commentMsgRow">
            <input
              type="text"
              value={message}
              onChange={(ev) => setMessage(ev.target.value)}
              placeholder={replyTo ? "Yanıtını yaz..." : "Yorum yaz..."}
              maxLength={320}
              className="commentMsgInput"
            />
            <button
              type="submit"
              className="primary commentSend"
              disabled={busy || !message.trim()}
              aria-label="Yorum gönder"
            >
              <Send size={16} />
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
