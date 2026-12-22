import type { Show } from "./model"

export const COLS = 42
export const ROWS = 34
export const TILE_W = 54
export const TILE_H = 38
export const WALL_H = 64
export const SPAWN = { col: 16.5, row: 17.2 }
export const MAILBOX = { col: 28, row: 18, viewCol: 28, viewRow: 19 }
export const SAMOVAR = { col: 29, row: 6, viewCol: 29, viewRow: 7 }
export const HERMES = { col: 6, row: 6, viewCol: 6, viewRow: 7 }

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
  if (row >= 19 && col <= 29) return "gorsel"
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

  // 2. North-West Wing (Medya ve İletişim) — wide interconnected L-corridor
  for (let c = 0; c <= 6; c++) setWall(c, 5, "medya")
  for (let r = 5; r <= 9; r++) setWall(5, r, "medya")
  for (let c = 4; c <= 10; c++) setWall(c, 13, "medya")
  for (let c = 2; c <= 7; c++) setWall(c, 17, "medya")

  // 3. North-East & East Wing (Halkla İlişkiler ve Reklamcılık) — wide interconnected L-corridor + East exhibition halls
  for (let c = 23; c <= 29; c++) setWall(c, 5, "halkla")
  for (let r = 5; r <= 9; r++) setWall(28, r, "halkla")
  for (let c = 26; c <= 41; c++) setWall(c, 13, "halkla")
  for (let c = 31; c <= 41; c++) setWall(c, 18, "halkla")
  for (let c = 31; c <= 41; c++) setWall(c, 24, "halkla")
  for (let c = 31; c <= 41; c++) setWall(c, 29, "halkla")

  // 4. South Wing (Görsel İletişim Tasarımı) — wide connected exhibition halls
  for (let c = 0; c <= 7; c++) setWall(c, 21, "gorsel")
  for (let c = 5; c <= 14; c++) setWall(c, 25, "gorsel")
  for (let c = 18; c <= 29; c++) setWall(c, 24, "gorsel")
  for (let r = 19; r <= 20; r++) setWall(23, r, "gorsel")

  // Ceremonial Flagpoles side-by-side in Center Atrium
  // + Compact 3x2 Rectangular Display Table with 3D Sutluce Campus Model in North Plaza (col 16..18, row 4..5)
  // + Red Vintage Mailbox with Messenger Pigeon at Green/Red Junction (col 26, row 17)
  // + Exhibition Reception Lounge in NE Red Wing: 1x1 Samovar table at (29, 6) + 3 round white-cloth bistro tables
  const decor: MuseumMap["decor"] = [
    { col: 15, row: 14, kind: "flag-tr" },
    { col: 16, row: 13, kind: "flag-itu" },
    { col: 18, row: 5, kind: "campus-model" },
    { col: MAILBOX.col, row: MAILBOX.row, kind: "mailbox" },
    { col: SAMOVAR.col, row: SAMOVAR.row, kind: "samovar" },
    { col: 31, row: 4, kind: "bistro" },
    { col: 34, row: 4, kind: "bistro" },
    { col: 36, row: 5, kind: "bistro" },
    { col: 32, row: 6, kind: "bistro" },
    { col: 35, row: 7, kind: "bistro" },
    { col: 31, row: 8, kind: "bistro" },
    { col: 34, row: 9, kind: "bistro" },
    { col: 36, row: 10, kind: "bistro" },
    { col: 30, row: 10, kind: "bistro" },
    { col: HERMES.col, row: HERMES.row, kind: "hermes" },
  ]
  for (const d of decor) grid[d.row][d.col] = d.kind
  for (let r = 4; r <= 5; r++) {
    for (let c = 16; c <= 18; c++) {
      if (c === 18 && r === 5) continue
      grid[r][c] = "campus-pad"
    }
  }

  // 69 generously spaced exhibition panels (>=3 tiles apart on every wall: 20 Medya + 31 Halkla + 18 Görsel)
  const rawSlots: Omit<PanelSlot, "index" | "viewCol" | "viewRow">[] = [
    // Medya ve İletişim (20 panels)
    { wing: "medya", col: 2, row: 0, facing: "S" },
    { wing: "medya", col: 5, row: 0, facing: "S" },
    { wing: "medya", col: 8, row: 0, facing: "S" },
    { wing: "medya", col: 11, row: 0, facing: "S" },
    { wing: "medya", col: 14, row: 0, facing: "S" },
    { wing: "medya", col: 0, row: 2, facing: "E" },
    { wing: "medya", col: 0, row: 7, facing: "E" },
    { wing: "medya", col: 0, row: 10, facing: "E" },
    { wing: "medya", col: 0, row: 13, facing: "E" },
    { wing: "medya", col: 2, row: 5, facing: "S" },
    { wing: "medya", col: 5, row: 8, facing: "E" },
    { wing: "medya", col: 10, row: 6, facing: "E" },
    { wing: "medya", col: 11, row: 9, facing: "S" },
    { wing: "medya", col: 14, row: 9, facing: "S" },
    { wing: "medya", col: 10, row: 14, facing: "E" },
    { wing: "medya", col: 10, row: 17, facing: "E" },
    { wing: "medya", col: 4, row: 13, facing: "S" },
    { wing: "medya", col: 7, row: 13, facing: "S" },
    { wing: "medya", col: 3, row: 17, facing: "S" },
    { wing: "medya", col: 6, row: 17, facing: "S" },

    // Halkla İlişkiler ve Reklamcılık (31 panels)
    { wing: "halkla", col: 17, row: 0, facing: "S" },
    { wing: "halkla", col: 20, row: 0, facing: "S" },
    { wing: "halkla", col: 23, row: 0, facing: "S" },
    { wing: "halkla", col: 26, row: 0, facing: "S" },
    { wing: "halkla", col: 29, row: 0, facing: "S" },
    { wing: "halkla", col: 32, row: 0, facing: "S" },
    { wing: "halkla", col: 35, row: 0, facing: "S" },
    { wing: "halkla", col: 38, row: 0, facing: "S" },
    { wing: "halkla", col: 41, row: 0, facing: "S" },
    { wing: "halkla", col: 24, row: 5, facing: "S" },
    { wing: "halkla", col: 23, row: 6, facing: "E" },
    { wing: "halkla", col: 19, row: 9, facing: "S" },
    { wing: "halkla", col: 22, row: 9, facing: "S" },
    { wing: "halkla", col: 28, row: 8, facing: "E" },
    { wing: "halkla", col: 27, row: 13, facing: "S" },
    { wing: "halkla", col: 30, row: 13, facing: "S" },
    { wing: "halkla", col: 33, row: 13, facing: "S" },
    { wing: "halkla", col: 36, row: 13, facing: "S" },
    { wing: "halkla", col: 39, row: 13, facing: "S" },
    { wing: "halkla", col: 32, row: 18, facing: "S" },
    { wing: "halkla", col: 35, row: 18, facing: "S" },
    { wing: "halkla", col: 38, row: 18, facing: "S" },
    { wing: "halkla", col: 41, row: 18, facing: "S" },
    { wing: "halkla", col: 32, row: 24, facing: "S" },
    { wing: "halkla", col: 35, row: 24, facing: "S" },
    { wing: "halkla", col: 38, row: 24, facing: "S" },
    { wing: "halkla", col: 41, row: 24, facing: "S" },
    { wing: "halkla", col: 32, row: 29, facing: "S" },
    { wing: "halkla", col: 35, row: 29, facing: "S" },
    { wing: "halkla", col: 38, row: 29, facing: "S" },
    { wing: "halkla", col: 41, row: 29, facing: "S" },

    // Görsel İletişim Tasarımı (18 panels)
    { wing: "gorsel", col: 0, row: 19, facing: "E" },
    { wing: "gorsel", col: 0, row: 23, facing: "E" },
    { wing: "gorsel", col: 0, row: 26, facing: "E" },
    { wing: "gorsel", col: 0, row: 29, facing: "E" },
    { wing: "gorsel", col: 0, row: 32, facing: "E" },
    { wing: "gorsel", col: 11, row: 19, facing: "S" },
    { wing: "gorsel", col: 14, row: 19, facing: "S" },
    { wing: "gorsel", col: 18, row: 19, facing: "S" },
    { wing: "gorsel", col: 21, row: 19, facing: "S" },
    { wing: "gorsel", col: 2, row: 21, facing: "S" },
    { wing: "gorsel", col: 5, row: 21, facing: "S" },
    { wing: "gorsel", col: 6, row: 25, facing: "S" },
    { wing: "gorsel", col: 9, row: 25, facing: "S" },
    { wing: "gorsel", col: 12, row: 25, facing: "S" },
    { wing: "gorsel", col: 19, row: 24, facing: "S" },
    { wing: "gorsel", col: 22, row: 24, facing: "S" },
    { wing: "gorsel", col: 25, row: 24, facing: "S" },
    { wing: "gorsel", col: 28, row: 24, facing: "S" },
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

  // 1) Fixed placement for main series (Diziler) on their department walls
  const series = shows.filter((s) => s.genre !== "Bireysel")
  const bireysel = shows
    .filter((s) => s.genre === "Bireysel")
    .sort((a, b) => (likeCounts[b.id] ?? 0) - (likeCounts[a.id] ?? 0))

  const placeList = (list: Show[]) => {
    const overflow: Show[] = []
    for (const show of list) {
      const preferred = byWing[deptToWing(show.dept)]
      const free = preferred.find((slot) => !slot.show)
      if (free) free.show = show
      else overflow.push(show)
    }
    const allFree = slots
      .filter((s) => !s.show)
      .sort((a, b) => distToCenter(a.col, a.row) - distToCenter(b.col, b.row))
    for (let i = 0; i < overflow.length && i < allFree.length; i++) {
      allFree[i].show = overflow[i]
    }
  }

  placeList(series)
  // 2) Dynamically fill remaining open gallery walls with the most-liked Bireysel works
  placeList(bireysel)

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
