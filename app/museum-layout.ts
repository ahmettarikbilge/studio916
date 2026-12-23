import type { Show } from "./model"

export const COLS = 37
export const ROWS = 28
export const TILE_W = 54
export const TILE_H = 38
export const WALL_H = 64
export const SPAWN = { col: 18.5, row: 14.5 }
export const MAILBOX = { col: 21, row: 18, viewCol: 21, viewRow: 17 }
export const SAMOVAR = { col: 29, row: 6, viewCol: 29, viewRow: 7 }
export const HERMES = { col: 1, row: 1, viewCol: 1, viewRow: 2 }
export const LINKEDIN_FRAME = {
  col: 0,
  row: 27,
  facing: "E" as const,
  viewCol: 1,
  viewRow: 27,
  url: "https://www.linkedin.com/in/ahmettarikbilge",
}

export type WingId = "atrium" | "medya" | "halkla" | "gorsel"

export type WingTheme = {
  id: WingId
  label: string
  short: string
  dept: string
  wallFront: string
  wallSide: string
  wallTop: string
  trim: string
  floorA: string
  floorB: string
  accent: string
  waypoint: { col: number; row: number }
}

export const WINGS: Record<WingId, WingTheme> = {
  atrium: {
    id: "atrium",
    label: "Merkez Avlu",
    short: "Merkez",
    dept: "",
    wallFront: "#c8b99e",
    wallSide: "#a8987d",
    wallTop: "#ded2bc",
    trim: "#e8c882",
    floorA: "#d8ccb8",
    floorB: "#cfc2ac",
    accent: "#ffd192",
    waypoint: { col: 16, row: 17 },
  },
  medya: {
    id: "medya",
    label: "Medya ve İletişim",
    short: "Bölüm A",
    dept: "Medya ve İletişim",
    wallFront: "#263c59",
    wallSide: "#1b2c44",
    wallTop: "#334d6e",
    trim: "#d8b46c",
    floorA: "#b9aa92",
    floorB: "#afa087",
    accent: "#8ec5ff",
    waypoint: { col: 7, row: 8 },
  },
  halkla: {
    id: "halkla",
    label: "Halkla İlişkiler ve Reklamcılık",
    short: "Bölüm B",
    dept: "Halkla İlişkiler ve Reklamcılık",
    wallFront: "#6e2e32",
    wallSide: "#512024",
    wallTop: "#853b40",
    trim: "#e1bc74",
    floorA: "#bfa993",
    floorB: "#b39d87",
    accent: "#ffb59e",
    waypoint: { col: 25, row: 9 },
  },
  gorsel: {
    id: "gorsel",
    label: "Görsel İletişim Tasarımı",
    short: "Bölüm C",
    dept: "Görsel İletişim Tasarımı",
    wallFront: "#2b4d44",
    wallSide: "#1e3932",
    wallTop: "#396157",
    trim: "#dcc07b",
    floorA: "#b6b19b",
    floorB: "#aba58f",
    accent: "#9be5c8",
    waypoint: { col: 14, row: 22 },
  },
}

export type TileKind =
  | "floor"
  | "wall"
  | "flag-tr"
  | "flag-itu"
  | "campus-model"
  | "campus-pad"
  | "mailbox"
  | "samovar"
  | "bistro"
  | "hermes"

export type PanelSlot = {
  index: number
  wing: Exclude<WingId, "atrium">
  col: number
  row: number
  facing: "S" | "E"
  viewCol: number
  viewRow: number
  show?: Show
}

export type MuseumMap = {
  grid: TileKind[][]
  wingGrid: WingId[][]
  slots: PanelSlot[]
  decor: {
    col: number
    row: number
    kind: "flag-tr" | "flag-itu" | "campus-model" | "mailbox" | "samovar" | "bistro" | "hermes"
  }[]
}

function wingAt(col: number, row: number): WingId {
  if (col >= 11 && col <= 22 && row >= 10 && row <= 18) return "atrium"
  if (row >= 19 && col <= 24) return "gorsel"
  if (col <= 16) return "medya"
  return "halkla"
}

export function buildMuseumMap(shows: Show[], likeCounts: Record<string, number> = {}): MuseumMap {
  const grid: TileKind[][] = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => "floor"),
  )
  const wingGrid: WingId[][] = Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => wingAt(c, r)),
  )

  // Outer perimeter walls (north row=0 and west col=0)
  for (let c = 0; c < COLS; c++) grid[0][c] = "wall"
  for (let r = 0; r < ROWS; r++) grid[r][0] = "wall"

  const setWall = (c: number, r: number, wing: WingId) => {
    grid[r][c] = "wall"
    wingGrid[r][c] = wing
  }

  // Wide Interconnected Grand Labyrinth Architecture (4-6 tile wide corridors, clear sightlines!)

  // 1. Central Atrium Perimeter (col 10..23, row 9..19) with wide 3-tile archways on all 4 sides
  for (let c = 10; c <= 14; c++) setWall(c, 9, "medya")
  for (let c = 18; c <= 23; c++) setWall(c, 9, "halkla")
  for (let r = 5; r <= 9; r++) setWall(10, r, "medya")
  for (let r = 13; r <= 19; r++) setWall(10, r, "medya")
  for (let r = 5; r <= 9; r++) setWall(23, r, "halkla")
  for (let r = 13; r <= 19; r++) setWall(23, r, "halkla")
  for (let c = 10; c <= 14; c++) setWall(c, 19, "gorsel")
  for (let c = 18; c <= 23; c++) setWall(c, 19, "gorsel")

  // 2. North-West Wing (Medya ve İletişim) — interconnected labyrinthine gallery chambers
  for (let c = 0; c <= 6; c++) setWall(c, 5, "medya")
  for (let r = 5; r <= 9; r++) setWall(5, r, "medya")
  for (let c = 4; c <= 10; c++) setWall(c, 13, "medya")
  for (let r = 13; r <= 17; r++) setWall(4, r, "medya")
  for (let c = 4; c <= 7; c++) setWall(c, 17, "medya")

  // 3. North-East & East Wing (Halkla İlişkiler ve Reklamcılık) — tea lounge + 4 staggered curatorial L-alcove pavilions
  for (let c = 23; c <= 28; c++) setWall(c, 5, "halkla")
  for (let r = 5; r <= 9; r++) setWall(28, r, "halkla")
  // Pavilion 1: Upper-West L-alcove facing banner promenade & central court
  for (let c = 26; c <= 31; c++) setWall(c, 12, "halkla")
  for (let r = 12; r <= 17; r++) setWall(26, r, "halkla")
  // Pavilion 2: Upper-East L-alcove stepped down from Tea Lounge
  for (let c = 31; c <= 36; c++) setWall(c, 15, "halkla")
  for (let r = 15; r <= 18; r++) setWall(31, r, "halkla")
  // Pavilion 3: Lower-West C-alcove with open east courtyard
  for (let c = 26; c <= 30; c++) setWall(c, 20, "halkla")
  for (let r = 20; r <= 24; r++) setWall(26, r, "halkla")
  for (let c = 26; c <= 30; c++) setWall(c, 24, "halkla")
  // Pavilion 4: Lower-East L-alcove opening to south promenade
  for (let c = 33; c <= 36; c++) setWall(c, 21, "halkla")
  for (let r = 21; r <= 25; r++) setWall(33, r, "halkla")

  // 4. South & South-West Wing (Görsel İletişim Tasarımı) — compact labyrinthine exhibition halls
  for (let c = 0; c <= 7; c++) setWall(c, 21, "gorsel")
  for (let r = 22; r <= 24; r++) setWall(14, r, "gorsel")
  for (let c = 4; c <= 14; c++) setWall(c, 24, "gorsel")
  for (let c = 18; c <= 23; c++) setWall(c, 23, "gorsel")
  for (let r = 19; r <= 20; r++) setWall(23, r, "gorsel")

  // Ceremonial Flagpoles side-by-side in Center Atrium
  // + Compact 3x2 Rectangular Display Table with 3D Sutluce Campus Model in North Plaza (col 16..18, row 4..5)
  // + Red Vintage Mailbox with Messenger Pigeon at Green/Red Junction (col 28, row 18)
  // + Exhibition Reception Lounge in NE Red Wing: 1x1 Samovar table at (29, 6) + 9 bistro tables
  const decor: MuseumMap["decor"] = [
    { col: 15, row: 14, kind: "flag-tr" },
    { col: 16, row: 13, kind: "flag-itu" },
    { col: 16, row: 5, kind: "campus-model" },
    { col: MAILBOX.col, row: MAILBOX.row, kind: "mailbox" },
    { col: SAMOVAR.col, row: SAMOVAR.row, kind: "samovar" },
    { col: 31, row: 3, kind: "bistro" },
    { col: 34, row: 3, kind: "bistro" },
    { col: 32, row: 5, kind: "bistro" },
    { col: 35, row: 5, kind: "bistro" },
    { col: 31, row: 7, kind: "bistro" },
    { col: 34, row: 7, kind: "bistro" },
    { col: 30, row: 9, kind: "bistro" },
    { col: 33, row: 9, kind: "bistro" },
    { col: 35, row: 10, kind: "bistro" },
    { col: HERMES.col, row: HERMES.row, kind: "hermes" },
  ]
  for (const d of decor) grid[d.row][d.col] = d.kind
  for (let r = 4; r <= 5; r++) {
    for (let c = 14; c <= 16; c++) {
      if (c === 16 && r === 5) continue
      grid[r][c] = "campus-pad"
    }
  }

  // Auto-curate strictly interior, non-edge, generously spaced (>=3 tiles apart) exhibition panels
  const isW = (c: number, r: number) =>
    c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[r][c] === "wall"

  const candidates: Omit<PanelSlot, "index" | "viewCol" | "viewRow">[] = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!isW(c, r)) continue
      const wing = wingGrid[r][c]
      if (wing === "atrium") continue
      // South-facing interior wall tile: wall on BOTH left & right (never on wall edge!), clear floor in front, zero occlusion
      if (
        isW(c - 1, r) &&
        isW(c + 1, r) &&
        r + 1 < ROWS &&
        grid[r + 1][c] === "floor" &&
        !isW(c + 1, r + 1) &&
        !isW(c - 1, r + 1)
      ) {
        candidates.push({ wing, col: c, row: r, facing: "S" })
      }
      // East-facing interior wall tile: wall BOTH above & below (never on wall edge!), clear floor in front, never on banner
      if (
        isW(c, r - 1) &&
        isW(c, r + 1) &&
        c + 1 < COLS &&
        grid[r][c + 1] === "floor" &&
        !isW(c + 1, r + 1) &&
        !isW(c + 1, r - 1) &&
        !(c === 23 && r >= 13 && r <= 20) &&
        !(c === LINKEDIN_FRAME.col && r === LINKEDIN_FRAME.row)
      ) {
        candidates.push({ wing, col: c, row: r, facing: "E" })
      }
    }
  }

  const deptToWing = (dept: string): Exclude<WingId, "atrium"> => {
    if (dept.includes("Halkla")) return "halkla"
    if (dept.includes("Görsel")) return "gorsel"
    return "medya"
  }

  const wingNeed: Record<Exclude<WingId, "atrium">, number> = { medya: 0, halkla: 0, gorsel: 0 }
  for (const show of shows) wingNeed[deptToWing(show.dept)]++

  // Prioritize central / inner walls over outer perimeter walls (r=0, c=0, r=24),
  // ordered by proximity to the Atrium center so paintings cluster naturally around the heart of the museum
  // and avoid the farthest outer edges.
  const isOuterWall = (c: { col: number; row: number }) => c.row === 0 || c.col === 0 || c.row === 24
  const centerDist = (c: { col: number; row: number }) => Math.hypot(c.col - 16.5, c.row - 14.5)

  const pickForWing = (wing: Exclude<WingId, "atrium">, minStep: number, minDiag: number) => {
    const sorted = candidates
      .filter((cand) => cand.wing === wing)
      .sort((a, b) => Number(isOuterWall(a)) - Number(isOuterWall(b)) || centerDist(a) - centerDist(b))

    const out: Omit<PanelSlot, "index" | "viewCol" | "viewRow">[] = []
    for (const cand of sorted) {
      const tooClose = out.some((p) => {
        if (p.facing === cand.facing && p.facing === "S" && p.row === cand.row && Math.abs(p.col - cand.col) < minStep)
          return true
        if (p.facing === cand.facing && p.facing === "E" && p.col === cand.col && Math.abs(p.row - cand.row) < minStep)
          return true
        if (Math.hypot(p.col - cand.col, p.row - cand.row) < minDiag) return true
        return false
      })
      if (!tooClose) out.push(cand)
    }
    return out
  }

  const rawSlots: Omit<PanelSlot, "index" | "viewCol" | "viewRow">[] = []
  for (const w of ["medya", "halkla", "gorsel"] as const) {
    const pool = pickForWing(w, 2, 1.6)
    // Keep only the most central slots needed for this wing (inner walls first, never farthest outer edges)
    rawSlots.push(...pool.slice(0, Math.max(wingNeed[w], 1)))
  }

  const shuffleArr = <T,>(arr: T[]): T[] => {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = a[i]
      a[i] = a[j]
      a[j] = tmp
    }
    return a
  }

  const slots: PanelSlot[] = rawSlots.map((s, index) => ({
    ...s,
    index,
    viewCol: s.facing === "E" ? s.col + 1 : s.col,
    viewRow: s.facing === "S" ? s.row + 1 : s.row,
  }))

  // Randomly distribute artworks across the selected central, balanced slots in each department wing
  const byWing: Record<Exclude<WingId, "atrium">, PanelSlot[]> = {
    medya: shuffleArr(slots.filter((s) => s.wing === "medya")),
    halkla: shuffleArr(slots.filter((s) => s.wing === "halkla")),
    gorsel: shuffleArr(slots.filter((s) => s.wing === "gorsel")),
  }

  const placeList = (list: Show[]) => {
    const overflow: Show[] = []
    for (const show of list) {
      const preferred = byWing[deptToWing(show.dept)]
      const free = preferred.find((slot) => !slot.show)
      if (free) free.show = show
      else overflow.push(show)
    }
    const allFree = shuffleArr(slots.filter((s) => !s.show))
    for (let i = 0; i < overflow.length && i < allFree.length; i++) {
      allFree[i].show = overflow[i]
    }
  }

  // Randomly place all works (series + individual) within their own department's wing
  const orderedShows = shuffleArr(shows).sort((a, b) => (likeCounts[b.id] ?? 0) - (likeCounts[a.id] ?? 0))
  placeList(orderedShows)

  // Only keep occupied slots so no empty placeholder frames appear on the walls
  const filledSlots = slots
    .filter((s) => Boolean(s.show))
    .map((s, index) => ({ ...s, index }))

  return { grid, wingGrid, slots: filledSlots, decor }
}

export function isoToScreen(col: number, row: number) {
  return {
    x: (col - row) * (TILE_W / 2),
    y: (col + row) * (TILE_H / 2),
  }
}

export function screenToIso(x: number, y: number) {
  const halfW = TILE_W / 2
  const halfH = TILE_H / 2
  return {
    col: (x / halfW + y / halfH) / 2,
    row: (y / halfH - x / halfW) / 2,
  }
}

export function findPath(
  grid: TileKind[][],
  startCol: number,
  startRow: number,
  goalCol: number,
  goalRow: number,
): { col: number; row: number }[] {
  const sc = Math.max(1, Math.min(COLS - 1, Math.floor(startCol)))
  const sr = Math.max(1, Math.min(ROWS - 1, Math.floor(startRow)))
  let gc = Math.max(1, Math.min(COLS - 1, Math.floor(goalCol)))
  let gr = Math.max(1, Math.min(ROWS - 1, Math.floor(goalRow)))

  if (grid[gr]?.[gc] !== "floor") {
    let best: { c: number; r: number; d: number } | null = null
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const nr = gr + dr
        const nc = gc + dc
        if (nr >= 1 && nr < ROWS && nc >= 1 && nc < COLS && grid[nr][nc] === "floor") {
          const d = Math.hypot(dc, dr)
          if (!best || d < best.d) best = { c: nc, r: nr, d }
        }
      }
    }
    if (!best) return []
    gc = best.c
    gr = best.r
  }

  if (sc === gc && sr === gr) return [{ col: gc + 0.5, row: gr + 0.5 }]

  const key = (c: number, r: number) => r * COLS + c
  const visited = new Uint8Array(COLS * ROWS)
  const parent = new Int32Array(COLS * ROWS).fill(-1)
  const queue: number[] = [key(sc, sr)]
  visited[key(sc, sr)] = 1

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]

  let found = false
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head]
    const cc = cur % COLS
    const cr = Math.floor(cur / COLS)
    if (cc === gc && cr === gr) {
      found = true
      break
    }
    for (const [dc, dr] of dirs) {
      const nc = cc + dc
      const nr = cr + dr
      if (nc < 1 || nc >= COLS || nr < 1 || nr >= ROWS) continue
      if (grid[nr][nc] !== "floor") continue
      if (dc !== 0 && dr !== 0) {
        if (grid[cr][nc] !== "floor" || grid[nr][cc] !== "floor") continue
      }
      const nk = key(nc, nr)
      if (!visited[nk]) {
        visited[nk] = 1
        parent[nk] = cur
        queue.push(nk)
      }
    }
  }

  if (!found) return []
  const path: { col: number; row: number }[] = []
  let cur = key(gc, gr)
  while (cur !== -1 && cur !== key(sc, sr)) {
    path.push({ col: (cur % COLS) + 0.5, row: Math.floor(cur / COLS) + 0.5 })
    cur = parent[cur]
  }
  path.reverse()
  return path
}
