import type { Show } from "./model"

export const COLS = 26
export const ROWS = 24
export const TILE_W = 54
export const TILE_H = 38
export const WALL_H = 64
export const SPAWN = { col: 12.5, row: 13.0 }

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
    waypoint: { col: 12, row: 13 },
  },
  medya: {
    id: "medya",
    label: "Medya ve İletişim",
    short: "Medya",
    dept: "Medya ve İletişim",
    wallFront: "#263c59",
    wallSide: "#1b2c44",
    wallTop: "#334d6e",
    trim: "#d8b46c",
    floorA: "#b9aa92",
    floorB: "#afa087",
    accent: "#8ec5ff",
    waypoint: { col: 7, row: 3 },
  },
  halkla: {
    id: "halkla",
    label: "Halkla İlişkiler ve Reklamcılık",
    short: "Halkla İlişkiler",
    dept: "Halkla İlişkiler ve Reklamcılık",
    wallFront: "#6e2e32",
    wallSide: "#512024",
    wallTop: "#853b40",
    trim: "#e1bc74",
    floorA: "#bfa993",
    floorB: "#b39d87",
    accent: "#ffb59e",
    waypoint: { col: 18, row: 10 },
  },
  gorsel: {
    id: "gorsel",
    label: "Görsel İletişim Tasarımı",
    short: "Görsel İletişim",
    dept: "Görsel İletişim Tasarımı",
    wallFront: "#2b4d44",
    wallSide: "#1e3932",
    wallTop: "#396157",
    trim: "#dcc07b",
    floorA: "#b6b19b",
    floorB: "#aba58f",
    accent: "#9be5c8",
    waypoint: { col: 10, row: 17 },
  },
}

export type TileKind = "floor" | "wall" | "flag-tr" | "flag-itu"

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
  decor: { col: number; row: number; kind: "flag-tr" | "flag-itu" }[]
}

function wingAt(col: number, row: number): WingId {
  if (col >= 7 && col <= 17 && row >= 8 && row <= 14) return "atrium"
  if (row >= 15 || (col <= 5 && row >= 12)) return "gorsel"
  if (col <= 12) return "medya"
  return "halkla"
}

export function buildMuseumMap(shows: Show[]): MuseumMap {
  const grid: TileKind[][] = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => "floor"),
  )
  const wingGrid: WingId[][] = Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => wingAt(c, r)),
  )

  // Outer north-west (col=0) and north-east (row=0) museum perimeter walls
  for (let c = 0; c < COLS; c++) grid[0][c] = "wall"
  for (let r = 0; r < ROWS; r++) grid[r][0] = "wall"

  const setWall = (c: number, r: number, wing: WingId) => {
    grid[r][c] = "wall"
    wingGrid[r][c] = wing
  }

  // Curatorial sightline-first gallery architecture:
  // Every exhibition wall has 4-7 open floor tiles directly in front of it so NO artwork is ever hidden.

  // Atrium North Gallery Wall (row=7) with a grand 3-tile central archway (col 12..14)
  for (let c = 6; c <= 11; c++) setWall(c, 7, "medya")
  for (let c = 15; c <= 24; c++) setWall(c, 7, "halkla")

  // South Gallery Wall (row=15) with a grand archway (col 17..18)
  for (let c = 6; c <= 16; c++) setWall(c, 15, "gorsel")
  for (let c = 19; c <= 24; c++) setWall(c, 15, "halkla")

  // South-West Pavilion Wall (row=20) — 4 full tiles south of row=15 (clear sightlines!)
  for (let c = 6; c <= 12; c++) setWall(c, 20, "gorsel")

  // Ceremonial Flagpoles in the Center Atrium:
  // İstanbul Ticaret Üniversitesi at back-left (11, 10), Türk Bayrağı clearly in FOREGROUND at (14, 11)
  const decor: MuseumMap["decor"] = [
    { col: 11, row: 10, kind: "flag-itu" },
    { col: 14, row: 11, kind: "flag-tr" },
  ]
  for (const d of decor) grid[d.row][d.col] = d.kind

  // 40 unobstructed exhibition panels (14 Medya + 13 Halkla + 13 Görsel)
  const rawSlots: Omit<PanelSlot, "index" | "viewCol" | "viewRow">[] = [
    // Medya ve İletişim (14 panels)
    { wing: "medya", col: 2, row: 0, facing: "S" },
    { wing: "medya", col: 4, row: 0, facing: "S" },
    { wing: "medya", col: 6, row: 0, facing: "S" },
    { wing: "medya", col: 8, row: 0, facing: "S" },
    { wing: "medya", col: 10, row: 0, facing: "S" },
    { wing: "medya", col: 12, row: 0, facing: "S" },
    { wing: "medya", col: 0, row: 2, facing: "E" },
    { wing: "medya", col: 0, row: 4, facing: "E" },
    { wing: "medya", col: 0, row: 6, facing: "E" },
    { wing: "medya", col: 0, row: 8, facing: "E" },
    { wing: "medya", col: 0, row: 10, facing: "E" },
    { wing: "medya", col: 7, row: 7, facing: "S" },
    { wing: "medya", col: 9, row: 7, facing: "S" },
    { wing: "medya", col: 11, row: 7, facing: "S" },

    // Halkla İlişkiler ve Reklamcılık (13 panels)
    { wing: "halkla", col: 14, row: 0, facing: "S" },
    { wing: "halkla", col: 16, row: 0, facing: "S" },
    { wing: "halkla", col: 18, row: 0, facing: "S" },
    { wing: "halkla", col: 20, row: 0, facing: "S" },
    { wing: "halkla", col: 22, row: 0, facing: "S" },
    { wing: "halkla", col: 24, row: 0, facing: "S" },
    { wing: "halkla", col: 16, row: 7, facing: "S" },
    { wing: "halkla", col: 18, row: 7, facing: "S" },
    { wing: "halkla", col: 20, row: 7, facing: "S" },
    { wing: "halkla", col: 22, row: 7, facing: "S" },
    { wing: "halkla", col: 24, row: 7, facing: "S" },
    { wing: "halkla", col: 20, row: 15, facing: "S" },
    { wing: "halkla", col: 22, row: 15, facing: "S" },

    // Görsel İletişim Tasarımı (13 panels)
    { wing: "gorsel", col: 0, row: 13, facing: "E" },
    { wing: "gorsel", col: 0, row: 15, facing: "E" },
    { wing: "gorsel", col: 0, row: 17, facing: "E" },
    { wing: "gorsel", col: 0, row: 19, facing: "E" },
    { wing: "gorsel", col: 0, row: 21, facing: "E" },
    { wing: "gorsel", col: 7, row: 15, facing: "S" },
    { wing: "gorsel", col: 9, row: 15, facing: "S" },
    { wing: "gorsel", col: 11, row: 15, facing: "S" },
    { wing: "gorsel", col: 13, row: 15, facing: "S" },
    { wing: "gorsel", col: 15, row: 15, facing: "S" },
    { wing: "gorsel", col: 7, row: 20, facing: "S" },
    { wing: "gorsel", col: 9, row: 20, facing: "S" },
    { wing: "gorsel", col: 11, row: 20, facing: "S" },
  ]

  const distToCenter = (c: number, r: number) =>
    Math.hypot(c - SPAWN.col, r - SPAWN.row)

  const slots: PanelSlot[] = rawSlots.map((s, index) => ({
    ...s,
    index,
    viewCol: s.facing === "E" ? s.col + 1 : s.col,
    viewRow: s.facing === "S" ? s.row + 1 : s.row,
  }))

  const byWing: Record<Exclude<WingId, "atrium">, PanelSlot[]> = {
    medya: slots
      .filter((s) => s.wing === "medya")
      .sort((a, b) => distToCenter(a.col, a.row) - distToCenter(b.col, b.row)),
    halkla: slots
      .filter((s) => s.wing === "halkla")
      .sort((a, b) => distToCenter(a.col, a.row) - distToCenter(b.col, b.row)),
    gorsel: slots
      .filter((s) => s.wing === "gorsel")
      .sort((a, b) => distToCenter(a.col, a.row) - distToCenter(b.col, b.row)),
  }

  const deptToWing = (dept: string): Exclude<WingId, "atrium"> => {
    if (dept.includes("Halkla")) return "halkla"
    if (dept.includes("Görsel")) return "gorsel"
    return "medya"
  }

  const remaining: Show[] = []
  for (const show of shows) {
    const preferred = byWing[deptToWing(show.dept)]
    const free = preferred.find((slot) => !slot.show)
    if (free) free.show = show
    else remaining.push(show)
  }

  const allFree = slots
    .filter((s) => !s.show)
    .sort((a, b) => distToCenter(a.col, a.row) - distToCenter(b.col, b.row))
  for (let i = 0; i < remaining.length && i < allFree.length; i++) {
    allFree[i].show = remaining[i]
  }

  return { grid, wingGrid, slots, decor }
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
