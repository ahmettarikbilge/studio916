"use client"
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { Clapperboard, Compass, Film, Info, Play, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react"
import { urlFor, type Show } from "./model"
import {
  COLS,
  ROWS,
  SPAWN,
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

const PIXEL_SCALE = 2
const OUTLINE = "#14161c"

// Custom 8-bit/16-bit pixel avatar inspired by 12_8bit.png:
// spiky dark hair, oval black sunglasses, checkered charcoal cardigan with silver buttons,
// black tee + silver chain, dark tailored trousers + belt buckle, chunky black boots.
function drawPixelAvatar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: Facing,
  step: number,
  walking: boolean,
) {
  const s = 1.85
  const frame = walking ? Math.floor(step * 4) % 4 : 0
  const bob = walking ? (frame % 2 === 1 ? 2 : 0) : 0
  const flip = facing === "sw" || facing === "nw" ? -1 : 1
  const back = facing === "ne" || facing === "nw"
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0

  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))

  // Pixel oval floor shadow
  ctx.fillStyle = "rgba(14, 16, 24, 0.42)"
  ctx.fillRect(-10, -2, 20, 5)
  ctx.fillRect(-7, -4, 14, 9)

  ctx.translate(0, -bob)
  ctx.scale(flip, 1)

  const p = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(gx * s), Math.round(gy * s), Math.round(gw * s), Math.round(gh * s))
  }

  // Outer silhouette black outline (chunky 8-bit border)
  p(-5, -24, 10, 8, OUTLINE) // head & hair outline
  p(-6, -16, 12, 9, OUTLINE) // cardigan & arms outline
  p(-4, -7, 8, 7, OUTLINE) // trousers & boots outline

  // Chunky black boots + stride
  const lY = stride > 0 ? -1 : 0
  const rY = stride < 0 ? -1 : 0
  p(-4, -2 + lY, 3.5, 2.2, "#12141a")
  p(-3.5, -1.6 + lY, 1.5, 0.8, "#565b66") // leather shine
  p(0.5, -2 + rY, 3.5, 2.2, "#12141a")
  p(1.2, -1.6 + rY, 1.5, 0.8, "#565b66")

  // Dark charcoal tailored trousers
  p(-3.5, -7 + lY * 0.5, 3, 5.2, "#2a2d35")
  p(0.5, -7 + rY * 0.5, 3, 5.2, "#22252c")
  p(-0.3, -7, 0.7, 5, OUTLINE) // trouser split

  // Black belt + silver buckle
  p(-3.5, -8, 7, 1.2, "#15171d")
  if (!back) p(-0.8, -8, 1.6, 1.2, "#d8dee8")

  // Charcoal checkered knit cardigan (2-tone weave)
  p(-5, -15, 10, 7.2, "#575c65")
  for (let cy = 0; cy < 6; cy++) {
    for (let cx = 0; cx < 9; cx++) {
      if ((cx + cy) % 2 === 0) {
        p(-4.6 + cx, -14.8 + cy * 1.1, 1, 1.1, "#41454d")
      }
    }
  }
  // Cardigan ribbed cuffs & arms
  p(-5.6, -14.5 - stride * 0.4, 1.8, 5.4, "#4b5059")
  p(3.8, -14.5 + stride * 0.4, 1.8, 5.4, "#3e424a")
  // Hands
  p(-5.5, -9.2 - stride * 0.4, 1.6, 1.5, "#efb482")
  p(3.9, -9.2 + stride * 0.4, 1.6, 1.5, "#d89868")

  if (!back) {
    // Black inner crew-neck tee
    p(-1.6, -15.2, 3.2, 7.2, "#171920")
    // Silver chain necklace
    p(-1.3, -14.5, 0.7, 0.9, "#e2e8f2")
    p(-0.6, -13.7, 1.2, 0.8, "#e2e8f2")
    p(0.6, -14.5, 0.7, 0.9, "#e2e8f2")
    // Silver cardigan buttons
    p(1.7, -13.8, 0.9, 0.9, "#dce2ec")
    p(1.7, -11.6, 0.9, 0.9, "#dce2ec")
    p(1.7, -9.4, 0.9, 0.9, "#dce2ec")
  }

  // Neck & head
  p(-1.4, -16.5, 2.8, 1.6, "#d99869")
  p(-3.6, -22, 7.2, 6, "#f0b684")
  p(-3.6, -17.4, 7.2, 1.4, "#d69a6e") // subtle stubble / jaw shade

  // Spiky textured dark hair
  p(-4.2, -24.2, 8.4, 2.8, "#241b16")
  p(-3.4, -25, 2, 1.2, "#241b16")
  p(-0.8, -25.2, 2.2, 1.4, "#3a2b22")
  p(1.8, -24.8, 2, 1.2, "#241b16")
  if (back) {
    p(-4.2, -22, 8.4, 5.2, "#241b16")
    p(-2.5, -21, 5, 2.5, "#36281f")
  } else {
    p(-4.2, -22, 1.5, 3.4, "#241b16") // sideburn
    // Iconic oval black sunglasses with white glint!
    p(-2.8, -20.5, 2.6, 1.8, "#101218")
    p(0.6, -20.5, 2.6, 1.8, "#101218")
    p(-0.3, -20.1, 1, 0.7, "#101218") // bridge
    p(-2.2, -20.1, 0.8, 0.6, "#eef2f8") // lens highlight
    p(1.2, -20.1, 0.8, 0.6, "#eef2f8")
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

  // Top cap
  ctx.fillStyle = theme.wallTop
  ctx.beginPath()
  ctx.moveTo(top.x, top.y - WALL_H)
  ctx.lineTo(right.x, right.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(left.x, left.y - WALL_H)
  ctx.closePath()
  ctx.fill()

  // Front-left face ('S')
  ctx.fillStyle = theme.wallFront
  ctx.beginPath()
  ctx.moveTo(left.x, left.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(left.x, left.y)
  ctx.closePath()
  ctx.fill()

  // Front-right face ('E')
  ctx.fillStyle = theme.wallSide
  ctx.beginPath()
  ctx.moveTo(right.x, right.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(right.x, right.y)
  ctx.closePath()
  ctx.fill()

  // British Museum wainscoting (darker lower panel band)
  ctx.fillStyle = "rgba(12, 14, 20, 0.24)"
  ctx.beginPath()
  ctx.moveTo(left.x, left.y - 11)
  ctx.lineTo(bottom.x, bottom.y - 11)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(left.x, left.y)
  ctx.closePath()
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(right.x, right.y - 11)
  ctx.lineTo(bottom.x, bottom.y - 11)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(right.x, right.y)
  ctx.closePath()
  ctx.fill()

  // Gold crown molding + dado rail
  ctx.strokeStyle = theme.trim
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(left.x, left.y - WALL_H + 4)
  ctx.lineTo(bottom.x, bottom.y - WALL_H + 4)
  ctx.lineTo(right.x, right.y - WALL_H + 4)
  ctx.stroke()

  // Crisp 8-bit dark pixel outlines
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(top.x, top.y - WALL_H)
  ctx.lineTo(right.x, right.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(left.x, left.y - WALL_H)
  ctx.closePath()
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(left.x, left.y - WALL_H)
  ctx.lineTo(left.x, left.y)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.lineTo(right.x, right.y)
  ctx.lineTo(right.x, right.y - WALL_H)
  ctx.moveTo(bottom.x, bottom.y - WALL_H)
  ctx.lineTo(bottom.x, bottom.y)
  ctx.stroke()
}

function drawPillar(ctx: CanvasRenderingContext2D, col: number, row: number) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  const h = WALL_H - 2

  // Base pedestal with 8-bit outline
  ctx.fillStyle = "#b8ab95"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(c.x, c.y - 11)
  ctx.lineTo(c.x + 15, c.y - 2)
  ctx.lineTo(c.x, c.y + 7)
  ctx.lineTo(c.x - 15, c.y - 2)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Fluted classical shaft
  ctx.fillStyle = "#ded3bf"
  ctx.fillRect(c.x - 9, c.y - h, 18, h - 2)
  ctx.fillStyle = "#c4b69e"
  ctx.fillRect(c.x + 1, c.y - h, 8, h - 2)
  ctx.fillStyle = "#f2eadb"
  ctx.fillRect(c.x - 6, c.y - h + 4, 2, h - 10)
  ctx.fillRect(c.x - 1, c.y - h + 4, 2, h - 10)
  ctx.strokeRect(c.x - 9, c.y - h, 18, h - 2)

  // Capital
  ctx.fillStyle = "#e8dcc6"
  ctx.fillRect(c.x - 12, c.y - h - 6, 24, 7)
  ctx.strokeRect(c.x - 12, c.y - h - 6, 24, 7)
}

function drawBench(ctx: CanvasRenderingContext2D, col: number, row: number) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  ctx.fillStyle = "rgba(12,14,20,0.34)"
  ctx.fillRect(c.x - 16, c.y - 2, 32, 8)

  ctx.fillStyle = "#5a3d28"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.6
  ctx.fillRect(c.x - 13, c.y - 7, 5, 9)
  ctx.strokeRect(c.x - 13, c.y - 7, 5, 9)
  ctx.fillRect(c.x + 8, c.y - 7, 5, 9)
  ctx.strokeRect(c.x + 8, c.y - 7, 5, 9)

  // Burgundy velvet cushion
  ctx.fillStyle = "#7a2c32"
  ctx.beginPath()
  ctx.moveTo(c.x, c.y - 18)
  ctx.lineTo(c.x + 18, c.y - 7)
  ctx.lineTo(c.x, c.y + 4)
  ctx.lineTo(c.x - 18, c.y - 7)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#963941"
  ctx.fillRect(c.x - 6, c.y - 10, 12, 4)
}

function drawPlant(ctx: CanvasRenderingContext2D, col: number, row: number) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.6

  // Stone planter
  ctx.fillStyle = "#a89882"
  ctx.fillRect(c.x - 9, c.y - 12, 18, 12)
  ctx.strokeRect(c.x - 9, c.y - 12, 18, 12)
  ctx.fillStyle = "#c7b9a4"
  ctx.fillRect(c.x - 11, c.y - 16, 22, 5)
  ctx.strokeRect(c.x - 11, c.y - 16, 22, 5)

  // Chunky pixel laurel leaves with black outline
  const blobs = [
    [-7, -23, 6, "#2d5c43"],
    [6, -22, 6, "#234a35"],
    [0, -29, 7, "#3a7354"],
    [-3, -35, 5, "#4d916b"],
    [4, -32, 5, "#33694c"],
  ] as const
  for (const [dx, dy, r, color] of blobs) {
    ctx.fillStyle = OUTLINE
    ctx.fillRect(c.x + dx - r - 1.5, c.y + dy - r - 1.5, r * 2 + 3, r * 2 + 3)
  }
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

  const ux = p1.x - p0.x
  const uy = p1.y - p0.y

  const uA = 0.18
  const uB = 0.82
  const topY = -WALL_H + 8
  const botY = -WALL_H + 36

  const tl = { x: p0.x + ux * uA, y: p0.y + uy * uA + topY }
  const tr = { x: p0.x + ux * uB, y: p0.y + uy * uB + topY }
  const br = { x: p0.x + ux * uB, y: p0.y + uy * uB + botY }
  const bl = { x: p0.x + ux * uA, y: p0.y + uy * uA + botY }

  const cx = (tl.x + br.x) / 2
  const cy = (tl.y + br.y) / 2

  // Warm museum spotlight cone above active films
  if (slot.show) {
    const pulse = 0.24 + Math.sin(time * 2 + slot.index) * 0.04
    const grad = ctx.createLinearGradient(cx, tl.y - 8, cx, bl.y + 10)
    grad.addColorStop(0, `rgba(255, 224, 155, ${highlighted ? 0.5 : pulse})`)
    grad.addColorStop(1, "rgba(255, 224, 155, 0)")
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(cx - 4, tl.y - 6)
    ctx.lineTo(cx + 4, tl.y - 6)
    ctx.lineTo(br.x + 7, br.y + 5)
    ctx.lineTo(bl.x - 7, bl.y + 5)
    ctx.closePath()
    ctx.fill()

    // Brass lamp pixel bar
    ctx.fillStyle = "#f2cb7a"
    ctx.fillRect(Math.round((tl.x + tr.x) / 2 - 5), Math.round((tl.y + tr.y) / 2 - 6), 10, 3)
  }

  // Gilded outer frame with crisp 8-bit outline
  ctx.fillStyle = highlighted ? "#ffe5a3" : slot.show ? "#d9b15f" : "#6e6556"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(tl.x, tl.y)
  ctx.lineTo(tr.x, tr.y)
  ctx.lineTo(br.x, br.y)
  ctx.lineTo(bl.x, bl.y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Skewed inner poster
  const pad = 2.4
  const itl = { x: tl.x + (tr.x - tl.x) * 0.12, y: tl.y + (tr.y - tl.y) * 0.12 + pad }
  const itr = { x: tr.x - (tr.x - tl.x) * 0.12, y: tr.y - (tr.y - tl.y) * 0.12 + pad }
  const ibl = { x: bl.x + (br.x - bl.x) * 0.12, y: bl.y + (br.y - bl.y) * 0.12 - pad }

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
    ctx.strokeStyle = slot.show ? "rgba(255,209,146,0.6)" : "rgba(255,255,255,0.14)"
    ctx.lineWidth = 6
    ctx.strokeRect(10, 10, 80, 80)
    ctx.fillStyle = slot.show ? "#ffd192" : "rgba(255,255,255,0.22)"
    ctx.font = "bold 26px monospace"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText("9:16", 50, 52)
  }
  ctx.restore()

  if (highlighted && slot.show) {
    ctx.strokeStyle = "#fff5cc"
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(tl.x, tl.y)
    ctx.lineTo(tr.x, tr.y)
    ctx.lineTo(br.x, br.y)
    ctx.lineTo(bl.x, bl.y)
    ctx.closePath()
    ctx.stroke()
  }

  return { slot, cx, cy, rx: 19, ry: 22 }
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
    y: isoToScreen(SPAWN.col, SPAWN.row).y - 14,
  })
  const keysRef = useRef(new Set<string>())
  const hitBoxesRef = useRef<HitBox[]>([])
  const imagesRef = useRef<Record<string, HTMLImageElement>>({})
  const hoverIdRef = useRef<number | null>(null)

  const [zoom, setZoom] = useState(0.95)
  const [activeWing, setActiveWing] = useState<WingId>("atrium")
  const [selected, setSelected] = useState<PanelSlot | null>(null)
  const [nearby, setNearby] = useState<PanelSlot | null>(null)
  const [hoveredSlot, setHoveredSlot] = useState<PanelSlot | null>(null)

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

  useEffect(() => {
    const down = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (selected) setSelected(null)
        else onExit()
        return
      }
      if (selected) return
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D"].includes(
          ev.key,
        )
      ) {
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

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let raf = 0
    let last = performance.now()
    let wingTick = 0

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

      // True chunky 8-bit/16-bit pixel buffer (scaled up via CSS image-rendering: pixelated)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      const bw = Math.max(1, Math.floor(w / PIXEL_SCALE))
      const bh = Math.max(1, Math.floor(h / PIXEL_SCALE))
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw
        canvas.height = bh
      }

      const p = playerRef.current
      const speed = 4.8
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

      p.step += dt * (walking ? 2.4 : 0.8)
      if (p.targetMarker) {
        p.targetMarker.ttl -= dt
        if (p.targetMarker.ttl <= 0) p.targetMarker = null
      }

      const pScreen = isoToScreen(p.col, p.row)
      cameraRef.current.x += (pScreen.x - cameraRef.current.x) * Math.min(1, dt * 6.5)
      cameraRef.current.y += (pScreen.y - 14 - cameraRef.current.y) * Math.min(1, dt * 6.5)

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

      // Render into chunky pixel buffer
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.fillStyle = "#0a0d14"
      ctx.fillRect(0, 0, bw, bh)

      ctx.save()
      ctx.translate(Math.round(bw / 2), Math.round(bh / 2))
      ctx.scale(zoom / PIXEL_SCALE, zoom / PIXEL_SCALE)
      ctx.translate(-Math.round(cameraRef.current.x), -Math.round(cameraRef.current.y))

      // Floor tiles with crisp pixel grout lines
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

          ctx.strokeStyle = "rgba(20, 22, 28, 0.14)"
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }

      // Center atrium inlaid floor medallion
      const mc = isoToScreen(SPAWN.col, SPAWN.row)
      ctx.strokeStyle = "rgba(166, 124, 56, 0.65)"
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.ellipse(mc.x, mc.y, 58, 38, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(mc.x, mc.y, 42, 27, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = "rgba(92, 68, 34, 0.72)"
      ctx.font = "bold 12px monospace"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText("STUDIO 9:16", mc.x, mc.y)

      // Pixel destination diamond marker
      if (p.targetMarker) {
        const tm = isoToScreen(p.targetMarker.col, p.targetMarker.row)
        const pulse = 1 + Math.sin(t * 10) * 0.2
        ctx.strokeStyle = `rgba(255, 209, 146, ${Math.min(1, p.targetMarker.ttl)})`
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.moveTo(tm.x, tm.y - 8 * pulse)
        ctx.lineTo(tm.x + 12 * pulse, tm.y)
        ctx.lineTo(tm.x, tm.y + 8 * pulse)
        ctx.lineTo(tm.x - 12 * pulse, tm.y)
        ctx.closePath()
        ctx.stroke()
      }

      // Depth-sorted walls, paintings, decor, and pixel avatar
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
          drawPixelAvatar(ctx, pScreen.x, pScreen.y, p.facing, p.step, walking)
          playerDrawn = true
        }
      }
      if (!playerDrawn) {
        drawPixelAvatar(ctx, pScreen.x, pScreen.y, p.facing, p.step, walking)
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
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
          >
            <ZoomOut size={17} />
          </button>
          <button
            type="button"
            aria-label="Yakınlaştır"
            className="secondary"
            onClick={() => setZoom((z) => Math.min(1.55, Number((z + 0.15).toFixed(2))))}
          >
            <ZoomIn size={17} />
          </button>
          <button type="button" className="primary" onClick={onExit}>
            <Compass size={16} /> Akış
          </button>
        </div>
      </div>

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
