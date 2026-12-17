"use client"
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { Clapperboard, Compass, Film, Info, Play, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react"
import { urlFor, type Show } from "./model"
import {
  COLS,
  ROWS,
  SPAWN,
  TILE_H,
  TILE_W,
  WALL_H,
  WINGS,
  buildMuseumMap,
  findPath,
  isoToScreen,
  screenToIso,
  type PanelSlot,
  type WingId,
} from "./museum-layout"

type GalleryProps = {
  shows: Show[]
  onWatch: (show: Show, episodeIndex?: number) => void
  onExit: () => void
}

type HitBox = {
  slot: PanelSlot
  cx: number
  cy: number
  rx: number
  ry: number
}

type Facing = "se" | "sw" | "ne" | "nw"

function drawPixelVisitor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: Facing,
  step: number,
  walking: boolean,
) {
  const px = 2.4
  const bob = walking ? Math.abs(Math.sin(step * Math.PI)) * 2.5 : Math.sin(step * 1.4) * 0.6
  const swing = walking ? Math.sin(step * Math.PI * 2) * 2.2 : 0
  const flip = facing === "sw" || facing === "nw" ? -1 : 1
  const back = facing === "ne" || facing === "nw"

  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))

  // Soft floor shadow
  ctx.fillStyle = "rgba(10, 13, 20, 0.36)"
  ctx.beginPath()
  ctx.ellipse(0, 1, 10, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.translate(0, -bob)
  ctx.scale(flip, 1)

  const rect = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(gx * px), Math.round(gy * px), Math.round(gw * px), Math.round(gh * px))
  }

  // Shoes & legs (animated stride)
  const legL = Math.round(swing * 0.5)
  const legR = -legL
  rect(-2.5, -4 + legL * 0.25, 2, 4, "#242936")
  rect(0.5, -4 + legR * 0.25, 2, 4, "#1c202b")
  rect(-2.7, -1 + legL * 0.25, 2.4, 1.3, "#12141b")
  rect(0.3, -1 + legR * 0.25, 2.4, 1.3, "#12141b")

  // Museum trench / gallery coat
  rect(-3.5, -10, 7, 6.2, "#2f3d56")
  rect(-2.5, -10, 5, 5.5, "#3a4b68")
  // Warm gold scarf
  rect(-3, -10.5, 6, 1.6, "#ffd192")
  if (!back) rect(0.5, -9, 1.4, 2.5, "#e6b46f")

  // Arms
  rect(-4.6, -9.2 - legL * 0.18, 1.4, 4.4, "#283449")
  rect(3.2, -9.2 - legR * 0.18, 1.4, 4.4, "#283449")
  rect(-4.5, -5.2 - legL * 0.18, 1.2, 1.1, "#f2c9a0")
  rect(3.3, -5.2 - legR * 0.18, 1.2, 1.1, "#f2c9a0")

  // Head
  rect(-2.8, -15.5, 5.6, 5, "#f4cba2")
  // Hair
  rect(-3.1, -16.8, 6.2, 2.3, "#2b211d")
  if (back) {
    rect(-3.1, -15, 6.2, 3.8, "#2b211d")
  } else {
    rect(-3.1, -15.2, 1.4, 2.4, "#2b211d")
    // Eyes
    rect(0.1, -13.4, 0.9, 1.1, "#181920")
    rect(1.7, -13.4, 0.9, 1.1, "#181920")
  }

  ctx.restore()
}

function drawWallBlock(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  theme: (typeof WINGS)[WingId],
) {
  const top = isoToScreen(col, row)
  const right = isoToScreen(col + 1, row)
  const bottom = isoToScreen(col + 1, row + 1)
  const left = isoToScreen(col, row + 1)

  // Top face
  ctx.fillStyle = theme.wallTop
  ctx.beginPath()
  ctx.moveTo(top.x, top.y - WALL_H)
  ctx.lineTo(right.x, right.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(left.x, left.y - WALL_H)
  ctx.closePath()
  ctx.fill()

  // South-west facing wall (visible along col -> col+1 at row+1) -> facing 'S'
  ctx.fillStyle = theme.wallFront
  ctx.beginPath()
  ctx.moveTo(left.x, left.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(left.x, left.y)
  ctx.closePath()
  ctx.fill()

  // South-east facing wall (visible along row -> row+1 at col+1) -> facing 'E'
  ctx.fillStyle = theme.wallSide
  ctx.beginPath()
  ctx.moveTo(right.x, right.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(right.x, right.y)
  ctx.closePath()
  ctx.fill()

  // Classical British Museum crown molding + baseboard trim
  ctx.strokeStyle = theme.trim
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(left.x, left.y - WALL_H + 4)
  ctx.lineTo(bottom.x, bottom.y - WALL_H + 4)
  ctx.lineTo(right.x, right.y - WALL_H + 4)
  ctx.stroke()

  ctx.strokeStyle = "rgba(18, 16, 14, 0.35)"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(left.x, left.y - 4)
  ctx.lineTo(bottom.x, bottom.y - 4)
  ctx.lineTo(right.x, right.y - 4)
  ctx.stroke()
}

function drawPillar(ctx: CanvasRenderingContext2D, col: number, row: number) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  const h = WALL_H - 4

  // Base pedestal
  ctx.fillStyle = "#b8ab95"
  ctx.beginPath()
  ctx.moveTo(c.x, c.y - 10)
  ctx.lineTo(c.x + 15, c.y - 2)
  ctx.lineTo(c.x, c.y + 6)
  ctx.lineTo(c.x - 15, c.y - 2)
  ctx.closePath()
  ctx.fill()

  // Fluted classical column shaft
  ctx.fillStyle = "#ded3bf"
  ctx.fillRect(c.x - 9, c.y - h, 18, h - 2)
  ctx.fillStyle = "#c8baa2"
  ctx.fillRect(c.x + 1, c.y - h, 8, h - 2)
  ctx.fillStyle = "#eee5d5"
  ctx.fillRect(c.x - 6, c.y - h + 4, 2, h - 10)
  ctx.fillRect(c.x - 1, c.y - h + 4, 2, h - 10)

  // Capital
  ctx.fillStyle = "#e8dcc6"
  ctx.fillRect(c.x - 12, c.y - h - 5, 24, 6)
  ctx.fillStyle = "#c4b49a"
  ctx.fillRect(c.x - 11, c.y - h + 1, 22, 2)
}

function drawBench(ctx: CanvasRenderingContext2D, col: number, row: number) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  // Shadow
  ctx.fillStyle = "rgba(10,12,18,0.28)"
  ctx.beginPath()
  ctx.ellipse(c.x, c.y + 2, 18, 9, 0, 0, Math.PI * 2)
  ctx.fill()

  // Wooden base legs
  ctx.fillStyle = "#5a3d28"
  ctx.fillRect(c.x - 13, c.y - 7, 4, 8)
  ctx.fillRect(c.x + 9, c.y - 7, 4, 8)

  // Velvet museum cushion (isometric top)
  ctx.fillStyle = "#7a2c32"
  ctx.beginPath()
  ctx.moveTo(c.x, c.y - 16)
  ctx.lineTo(c.x + 18, c.y - 7)
  ctx.lineTo(c.x, c.y + 2)
  ctx.lineTo(c.x - 18, c.y - 7)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = "#d9b56c"
  ctx.lineWidth = 1
  ctx.stroke()
}

function drawPlant(ctx: CanvasRenderingContext2D, col: number, row: number) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  // Stone planter
  ctx.fillStyle = "#a89882"
  ctx.fillRect(c.x - 9, c.y - 12, 18, 12)
  ctx.fillStyle = "#c7b9a4"
  ctx.fillRect(c.x - 11, c.y - 15, 22, 4)

  // Pixel laurel leaves
  const blobs = [
    [-7, -22, 6, "#2d5c43"],
    [6, -21, 6, "#244c37"],
    [0, -28, 7, "#3a7354"],
    [-3, -34, 5, "#488965"],
    [4, -31, 5, "#33694c"],
  ] as const
  for (const [dx, dy, r, color] of blobs) {
    ctx.fillStyle = color
    ctx.fillRect(c.x + dx - r, c.y + dy - r, r * 2, r * 2)
  }
}

function drawPaintingOnWall(
  ctx: CanvasRenderingContext2D,
  slot: PanelSlot,
  img: HTMLImageElement | undefined,
  highlighted: boolean,
  time: number,
): HitBox {
  const right = isoToScreen(slot.col + 1, slot.row)
  const bottom = isoToScreen(slot.col + 1, slot.row + 1)
  const left = isoToScreen(slot.col, slot.row + 1)

  const isS = slot.facing === "S"
  const p0 = isS ? left : bottom
  const p1 = isS ? bottom : right

  // Wall surface vector (u along wall width, v downward along wall height)
  const ux = p1.x - p0.x
  const uy = p1.y - p0.y

  // Frame corners in normalized wall coords: u in [0.22, 0.78], height from top [10, 44]
  const uA = 0.2
  const uB = 0.8
  const topY = -WALL_H + 10
  const botY = -WALL_H + 44

  const tl = { x: p0.x + ux * uA, y: p0.y + uy * uA + topY }
  const tr = { x: p0.x + ux * uB, y: p0.y + uy * uB + topY }
  const br = { x: p0.x + ux * uB, y: p0.y + uy * uB + botY }
  const bl = { x: p0.x + ux * uA, y: p0.y + uy * uA + botY }

  const cx = (tl.x + br.x) / 2
  const cy = (tl.y + br.y) / 2

  // Warm museum spotlight cone above active student films
  if (slot.show) {
    const pulse = 0.22 + Math.sin(time * 2 + slot.index) * 0.04
    const grad = ctx.createLinearGradient(cx, tl.y - 10, cx, bl.y + 12)
    grad.addColorStop(0, `rgba(255, 224, 155, ${highlighted ? 0.45 : pulse})`)
    grad.addColorStop(1, "rgba(255, 224, 155, 0)")
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(cx - 4, tl.y - 7)
    ctx.lineTo(cx + 4, tl.y - 7)
    ctx.lineTo(br.x + 8, br.y + 6)
    ctx.lineTo(bl.x - 8, bl.y + 6)
    ctx.closePath()
    ctx.fill()

    // Brass gallery lamp bar
    ctx.strokeStyle = "#f2cb7a"
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo((tl.x + tr.x) / 2 - 5, (tl.y + tr.y) / 2 - 5)
    ctx.lineTo((tl.x + tr.x) / 2 + 5, (tl.y + tr.y) / 2 - 5)
    ctx.stroke()
  }

  // Gilded outer frame
  ctx.fillStyle = highlighted ? "#ffe5a3" : slot.show ? "#d9b15f" : "#6e6556"
  ctx.beginPath()
  ctx.moveTo(tl.x, tl.y)
  ctx.lineTo(tr.x, tr.y)
  ctx.lineTo(br.x, br.y)
  ctx.lineTo(bl.x, bl.y)
  ctx.closePath()
  ctx.fill()

  // Inner canvas area (skewed affine transform so real 9:16 poster maps onto the isometric wall!)
  const pad = 2.4
  const itl = { x: tl.x + (tr.x - tl.x) * 0.1, y: tl.y + (tr.y - tl.y) * 0.1 + pad }
  const itr = { x: tr.x - (tr.x - tl.x) * 0.1, y: tr.y - (tr.y - tl.y) * 0.1 + pad }
  const ibl = { x: bl.x + (br.x - bl.x) * 0.1, y: bl.y + (br.y - bl.y) * 0.1 - pad }

  ctx.save()
  ctx.transform(
    (itr.x - itl.x) / 100,
    (itr.y - itl.y) / 100,
    (ibl.x - itl.x) / 100,
    (ibl.y - itl.y) / 100,
    itl.x,
    itl.y,
  )
  if (slot.show && img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, 0, 0, 100, 100)
  } else {
    ctx.fillStyle = slot.show ? "#182030" : "#1d222b"
    ctx.fillRect(0, 0, 100, 100)
    ctx.strokeStyle = slot.show ? "rgba(255,209,146,0.55)" : "rgba(255,255,255,0.12)"
    ctx.lineWidth = 4
    ctx.strokeRect(10, 10, 80, 80)
    ctx.fillStyle = slot.show ? "#ffd192" : "rgba(255,255,255,0.22)"
    ctx.font = "bold 24px Georgia, serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText("9:16", 50, 52)
  }
  ctx.restore()

  if (highlighted && slot.show) {
    ctx.strokeStyle = "#fff3c4"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(tl.x, tl.y)
    ctx.lineTo(tr.x, tr.y)
    ctx.lineTo(br.x, br.y)
    ctx.lineTo(bl.x, bl.y)
    ctx.closePath()
    ctx.stroke()
  }

  return { slot, cx, cy, rx: 18, ry: 22 }
}

export function Gallery({ shows, onWatch, onExit }: GalleryProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const map = useMemo(() => buildMuseumMap(shows), [shows])

  const playerRef = useRef({
    col: SPAWN.col,
    row: SPAWN.row,
    facing: "se" as Facing,
    step: 0,
    path: [] as { col: number; row: number }[],
    pendingSlot: null as PanelSlot | null,
    targetMarker: null as { col: number; row: number; ttl: number } | null,
  })
  const cameraRef = useRef({
    x: isoToScreen(SPAWN.col, SPAWN.row).x,
    y: isoToScreen(SPAWN.col, SPAWN.row).y - 20,
  })
  const keysRef = useRef(new Set<string>())
  const hitBoxesRef = useRef<HitBox[]>([])
  const imagesRef = useRef<Record<string, HTMLImageElement>>({})
  const hoverIdRef = useRef<number | null>(null)

  const [zoom, setZoom] = useState(1.1)
  const [activeWing, setActiveWing] = useState<WingId>("atrium")
  const [selected, setSelected] = useState<PanelSlot | null>(null)
  const [nearby, setNearby] = useState<PanelSlot | null>(null)
  const [hoveredSlot, setHoveredSlot] = useState<PanelSlot | null>(null)

  // Preload all active show posters
  useEffect(() => {
    for (const show of shows) {
      const src = urlFor(show, 0)
      if (!imagesRef.current[src]) {
        const img = new Image()
        img.src = src
        imagesRef.current[src] = img
      }
    }
  }, [shows])

  // Keyboard navigation (WASD / Arrows + Enter to open nearby painting)
  useEffect(() => {
    const down = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (selected) setSelected(null)
        else onExit()
        return
      }
      if (selected) return
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D"].includes(ev.key)) {
        ev.preventDefault()
        keysRef.current.add(ev.key.toLowerCase())
      }
      if ((ev.key === "Enter" || ev.key === " ") && nearby?.show) {
        ev.preventDefault()
        setSelected(nearby)
      }
    }
    const up = (ev: KeyboardEvent) => keysRef.current.delete(ev.key.toLowerCase())
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  }, [nearby, onExit, selected])

  // Main animation & rendering loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let raf = 0
    let last = performance.now()
    let wingTick = 0

    // Group panels by their wall tile key for back-to-front painting
    const panelsByWall = new Map<string, PanelSlot[]>()
    for (const slot of map.slots) {
      const k = `${slot.col},${slot.row}`
      const arr = panelsByWall.get(k)
      if (arr) arr.push(slot)
      else panelsByWall.set(k, [slot])
    }

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const t = now / 1000

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }

      // 1. Update character movement (keyboard overrides click path)
      const p = playerRef.current
      const speed = 4.6
      let walking = false

      const keys = keysRef.current
      let kdx = 0
      let kdy = 0
      if (keys.has("arrowup") || keys.has("w")) {
        kdx -= 1
        kdy -= 1
      }
      if (keys.has("arrowdown") || keys.has("s")) {
        kdx += 1
        kdy += 1
      }
      if (keys.has("arrowleft") || keys.has("a")) {
        kdx -= 1
        kdy += 1
      }
      if (keys.has("arrowright") || keys.has("d")) {
        kdx += 1
        kdy -= 1
      }

      if (kdx !== 0 || kdy !== 0) {
        p.path = []
        p.pendingSlot = null
        const len = Math.hypot(kdx, kdy)
        const nx = p.col + (kdx / len) * speed * dt
        const ny = p.row + (kdy / len) * speed * dt
        const tryCol = Math.floor(nx)
        const tryRow = Math.floor(ny)
        if (map.grid[tryRow]?.[tryCol] === "floor") {
          p.col = nx
          p.row = ny
        } else if (map.grid[Math.floor(p.row)]?.[tryCol] === "floor") {
          p.col = nx
        } else if (map.grid[tryRow]?.[Math.floor(p.col)] === "floor") {
          p.row = ny
        }
        p.facing = kdx >= 0 ? (kdy >= 0 ? "se" : "ne") : kdy >= 0 ? "sw" : "nw"
        walking = true
      } else if (p.path.length > 0) {
        const next = p.path[0]
        const dx = next.col - p.col
        const dy = next.row - p.row
        const dist = Math.hypot(dx, dy)
        if (dist <= speed * dt + 0.05) {
          p.col = next.col
          p.row = next.row
          p.path.shift()
          if (p.path.length === 0 && p.pendingSlot) {
            const arrived = p.pendingSlot
            p.pendingSlot = null
            if (arrived.show) setSelected(arrived)
          }
        } else {
          p.col += (dx / dist) * speed * dt
          p.row += (dy / dist) * speed * dt
          p.facing = dx >= 0 ? (dy >= 0 ? "se" : "ne") : dy >= 0 ? "sw" : "nw"
          walking = true
        }
      }

      p.step += dt * (walking ? 3.2 : 1)
      if (p.targetMarker) {
        p.targetMarker.ttl -= dt
        if (p.targetMarker.ttl <= 0) p.targetMarker = null
      }

      // Smooth camera follow
      const pScreen = isoToScreen(p.col, p.row)
      cameraRef.current.x += (pScreen.x - cameraRef.current.x) * Math.min(1, dt * 6.5)
      cameraRef.current.y += (pScreen.y - 24 - cameraRef.current.y) * Math.min(1, dt * 6.5)

      // Periodically update current wing badge & nearby active painting
      wingTick += dt
      if (wingTick > 0.14) {
        wingTick = 0
        const pc = Math.max(0, Math.min(COLS - 1, Math.floor(p.col)))
        const pr = Math.max(0, Math.min(ROWS - 1, Math.floor(p.row)))
        setActiveWing(map.wingGrid[pr]?.[pc] ?? "atrium")

        let closest: PanelSlot | null = null
        let bestD = 2.05
        for (const slot of map.slots) {
          if (!slot.show) continue
          const d = Math.hypot(p.col - (slot.viewCol + 0.5), p.row - (slot.viewRow + 0.5))
          if (d < bestD) {
            bestD = d
            closest = slot
          }
        }
        setNearby((prev) => (prev?.index === closest?.index ? prev : closest))
      }

      // 2. Render frame
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = "#0a0d14"
      ctx.fillRect(0, 0, w, h)

      ctx.save()
      ctx.translate(w / 2, h / 2)
      ctx.scale(zoom, zoom)
      ctx.translate(-cameraRef.current.x, -cameraRef.current.y)

      // 2a. Floor tiles
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (map.grid[r][c] === "wall") continue
          const theme = WINGS[map.wingGrid[r][c]]
          const top = isoToScreen(c, r)
          const right = isoToScreen(c + 1, r)
          const bottom = isoToScreen(c + 1, r + 1)
          const left = isoToScreen(c, r + 1)

          ctx.fillStyle = (c + r) % 2 === 0 ? theme.floorA : theme.floorB
          ctx.beginPath()
          ctx.moveTo(top.x, top.y)
          ctx.lineTo(right.x, right.y)
          ctx.lineTo(bottom.x, bottom.y)
          ctx.lineTo(left.x, left.y)
          ctx.closePath()
          ctx.fill()
        }
      }

      // Center atrium inlaid limestone/gold medallion
      const mc = isoToScreen(SPAWN.col, SPAWN.row)
      ctx.strokeStyle = "rgba(176, 134, 62, 0.5)"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(mc.x, mc.y, 64, 32, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(mc.x, mc.y, 46, 23, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = "rgba(115, 88, 46, 0.55)"
      ctx.font = "bold 11px Georgia, serif"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText("STUDIO 9:16", mc.x, mc.y)

      // Floor destination marker
      if (p.targetMarker) {
        const tm = isoToScreen(p.targetMarker.col, p.targetMarker.row)
        const pulse = 1 + Math.sin(t * 9) * 0.2
        ctx.strokeStyle = `rgba(255, 209, 146, ${Math.min(1, p.targetMarker.ttl)})`
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.ellipse(tm.x, tm.y, 12 * pulse, 6 * pulse, 0, 0, Math.PI * 2)
        ctx.stroke()
      }

      // 2b. Depth-sorted walls, paintings, decor, and pixel visitor
      const hitBoxes: HitBox[] = []
      const playerDepth = Math.floor(p.col) + Math.floor(p.row)
      let playerDrawn = false

      for (let depth = 0; depth <= COLS + ROWS; depth++) {
        for (let r = 0; r < ROWS; r++) {
          const c = depth - r
          if (c < 0 || c >= COLS) continue
          const kind = map.grid[r][c]
          if (kind === "wall") {
            drawWallBlock(ctx, c, r, WINGS[map.wingGrid[r][c]])
            const wallPanels = panelsByWall.get(`${c},${r}`)
            if (wallPanels) {
              for (const slot of wallPanels) {
                const img = slot.show ? imagesRef.current[urlFor(slot.show, 0)] : undefined
                const isHigh = hoverIdRef.current === slot.index || nearby?.index === slot.index
                const hb = drawPaintingOnWall(ctx, slot, img, isHigh, t)
                hitBoxes.push(hb)
              }
            }
          } else if (kind === "pillar") {
            drawPillar(ctx, c, r)
          } else if (kind === "bench") {
            drawBench(ctx, c, r)
          } else if (kind === "plant") {
            drawPlant(ctx, c, r)
          }
        }

        if (!playerDrawn && depth === playerDepth) {
          drawPixelVisitor(ctx, pScreen.x, pScreen.y, p.facing, p.step, walking)
          playerDrawn = true
        }
      }
      if (!playerDrawn) {
        drawPixelVisitor(ctx, pScreen.x, pScreen.y, p.facing, p.step, walking)
      }

      hitBoxesRef.current = hitBoxes
      ctx.restore()

      raf = requestAnimationFrame(render)
    }

    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [map, nearby?.index, zoom])

  function toWorld(ev: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const sx = ev.clientX - rect.left
    const sy = ev.clientY - rect.top
    return {
      wx: (sx - rect.width / 2) / zoom + cameraRef.current.x,
      wy: (sy - rect.height / 2) / zoom + cameraRef.current.y,
    }
  }

  function findHitSlot(wx: number, wy: number): PanelSlot | null {
    // Check in reverse order (frontmost paintings first)
    const boxes = hitBoxesRef.current
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i]
      if (Math.abs(wx - b.cx) <= b.rx && Math.abs(wy - b.cy) <= b.ry) {
        return b.slot
      }
    }
    return null
  }

  function walkTo(goalCol: number, goalRow: number, slot: PanelSlot | null = null) {
    const p = playerRef.current
    const path = findPath(map.grid, p.col, p.row, goalCol, goalRow)
    if (path.length === 0) {
      if (slot?.show) setSelected(slot)
      return
    }
    p.path = path
    p.pendingSlot = slot
    const end = path[path.length - 1]
    p.targetMarker = { col: end.col, row: end.row, ttl: 1.1 }
  }

  function handlePointerDown(ev: ReactPointerEvent<HTMLCanvasElement>) {
    if (!ev.isPrimary) return
    const { wx, wy } = toWorld(ev)
    const hit = findHitSlot(wx, wy)
    if (hit) {
      if (hit.show) {
        const p = playerRef.current
        const dist = Math.hypot(p.col - (hit.viewCol + 0.5), p.row - (hit.viewRow + 0.5))
        if (dist < 1.35) setSelected(hit)
        else walkTo(hit.viewCol, hit.viewRow, hit)
      } else {
        walkTo(hit.viewCol, hit.viewRow, null)
      }
      return
    }
    const tile = screenToIso(wx, wy)
    walkTo(tile.col, tile.row, null)
  }

  function handlePointerMove(ev: ReactPointerEvent<HTMLCanvasElement>) {
    if (ev.pointerType !== "mouse") return
    const { wx, wy } = toWorld(ev)
    const hit = findHitSlot(wx, wy)
    const id = hit?.show ? hit.index : null
    if (hoverIdRef.current !== id) {
      hoverIdRef.current = id
      setHoveredSlot(hit?.show ? hit : null)
    }
  }

  const filledCount = useMemo(() => map.slots.filter((s) => s.show).length, [map])
  const wingInfo = WINGS[activeWing]

  return (
    <div className="galleryStage">
      <canvas
        ref={canvasRef}
        className="galleryCanvas"
        style={{ cursor: hoveredSlot ? "pointer" : "crosshair" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      />

      {/* Top Museum HUD */}
      <div className="galleryTop">
        <div className="galleryBrand">
          <span className="brand">
            STUDIO <b>9:16</b>
          </span>
          <span className="galleryWingTag" style={{ borderColor: wingInfo.accent }}>
            <Sparkles size={13} /> {wingInfo.label} · {filledCount}/40 pano
          </span>
        </div>
        <div className="galleryControls">
          <button
            type="button"
            aria-label="Uzaklaştır"
            className="secondary"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.2).toFixed(2))))}
          >
            <ZoomOut size={17} />
          </button>
          <button
            type="button"
            aria-label="Yakınlaştır"
            className="secondary"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.2).toFixed(2))))}
          >
            <ZoomIn size={17} />
          </button>
          <button type="button" className="primary" onClick={onExit}>
            <Compass size={16} /> Akış
          </button>
        </div>
      </div>

      {/* Wing Quick-Jump Bar */}
      <div className="galleryWings">
        {(["atrium", "medya", "halkla", "gorsel"] as WingId[]).map((id) => {
          const w = WINGS[id]
          return (
            <button
              key={id}
              type="button"
              className={activeWing === id ? "wingBtn active" : "wingBtn"}
              onClick={() => walkTo(w.waypoint.col, w.waypoint.row, null)}
            >
              <span className="wingDot" style={{ background: w.wallFront }} />
              {w.short}
            </button>
          )
        })}
      </div>

      {/* Hover / Hint / Nearby Film Bar */}
      <div className="galleryBottom">
        {nearby?.show ? (
          <button
            type="button"
            className="primary galleryPrompt"
            onClick={() => setSelected(nearby)}
          >
            <Film size={18} />
            <span>
              <b>{nearby.show.title}</b> · İzle
            </span>
          </button>
        ) : hoveredSlot?.show ? (
          <div className="galleryHint">
            <Clapperboard size={15} /> {hoveredSlot.show.title} — tıklayıp yaklaş ve izle
          </div>
        ) : (
          <div className="galleryHint">
            Zemine dokun/tıkla ve gez · Duvardaki afişe dokunup filmi izle
          </div>
        )}
      </div>

      {/* Selected Film Modal Sheet */}
      {selected?.show && (
        <div className="shade" onClick={() => setSelected(null)}>
          <div
            className="drawer gallerySheet"
            role="dialog"
            aria-modal="true"
            aria-label={selected.show.title}
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="drawerTop">
              <h2>{selected.show.title}</h2>
              <button autoFocus aria-label="Kapat" onClick={() => setSelected(null)}>
                <X />
              </button>
            </div>
            <div className="galleryCard">
              <img src={urlFor(selected.show, 0)} alt={selected.show.title} />
              <div>
                <div className="meta">
                  {selected.show.genre} · {selected.show.episodes.length} bölüm
                </div>
                <small>{selected.show.dept}</small>
                <p>{selected.show.story}</p>
              </div>
            </div>
            <button
              type="button"
              className="primary wide"
              onClick={() => {
                const show = selected.show!
                setSelected(null)
                onWatch(show, 0)
              }}
            >
              <Play size={17} fill="currentColor" /> 1. Bölümü İzle
            </button>
            {selected.show.episodes.length > 1 && (
              <div className="galleryEps">
                {selected.show.episodes.map((epName, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="ep"
                    onClick={() => {
                      const show = selected.show!
                      setSelected(null)
                      onWatch(show, idx)
                    }}
                  >
                    <span>{String(idx + 1).padStart(2, "0")}</span>
                    {epName}
                    <Play size={16} />
                  </button>
                ))}
              </div>
            )}
            <h3>
              <Info size={15} /> Künye
            </h3>
            <p>{selected.show.crew}</p>
          </div>
        </div>
      )}
    </div>
  )
}
