import { TILE_H, TILE_W, WALL_H, WINGS, type WingId } from "./museum-layout"

export type MuseumTexturePack = {
  floors: Record<WingId, HTMLCanvasElement[]>
  walls: Record<WingId, HTMLCanvasElement>
}

const OUTLINE: [number, number, number] = [20, 22, 28]

// 4x4 Bayer matrix normalized to [-0.5, 0.5] for crisp HD-2D pixel dithering
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => v / 16 - 0.5))

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "")
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0
}

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0
  h = ((h ^ (h >> 13)) * 1274126177) | 0
  return ((h ^ (h >> 16)) >>> 0) / 4294967295
}

function setPx(data: Uint8ClampedArray, w: number, x: number, y: number, r: number, g: number, b: number, a = 255) {
  if (x < 0 || y < 0 || x >= w) return
  const idx = (y * w + x) * 4
  if (idx < 0 || idx + 3 >= data.length) return
  data[idx] = clamp(r)
  data[idx + 1] = clamp(g)
  data[idx + 2] = clamp(b)
  data[idx + 3] = a
}

function createFloorTile(baseHex: string, altHex: string, seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = TILE_W
  c.height = TILE_H
  const ctx = c.getContext("2d")!
  const img = ctx.createImageData(TILE_W, TILE_H)
  const d = img.data

  const base = hexToRgb(baseHex)
  const alt = hexToRgb(altHex)
  const hw = TILE_W / 2
  const hh = TILE_H / 2

  for (let y = 0; y < TILE_H; y++) {
    for (let x = 0; x < TILE_W; x++) {
      const nx = Math.abs(x + 0.5 - hw) / hw
      const ny = Math.abs(y + 0.5 - hh) / hh
      const dist = nx + ny
      if (dist > 1.0) continue

      const bayer = BAYER4[y & 3][x & 3]
      const grain = (hash2(x, y, seed) - 0.5) * 18
      // Subtle limestone/travertine diagonal veining
      const vein = Math.sin((x * 0.24 + y * 0.42 + seed * 3.1) + Math.sin(x * 0.11) * 1.4) * 5
      const useAlt = bayer + (grain + vein) / 44 > 0.15
      const src = useAlt ? alt : base

      let delta = grain * 0.65 + vein * 0.75 + bayer * 9

      // Subtle beveled stone tile edges + crisp pixel mortar line
      const edgeDist = 1.0 - dist
      if (edgeDist < 0.055) {
        // Dark mortar outline around tile
        setPx(d, TILE_W, x, y, src[0] * 0.68, src[1] * 0.68, src[2] * 0.68, 255)
        continue
      } else if (edgeDist < 0.11) {
        // Top-left bevel highlight, bottom-right subtle shadow
        delta += x < hw && y < hh ? 11 : -8
      }

      setPx(d, TILE_W, x, y, src[0] + delta, src[1] + delta, src[2] + delta, 255)
    }
  }

  ctx.putImageData(img, 0, 0)
  return c
}

function createWallBlock(wing: WingId): HTMLCanvasElement {
  const theme = WINGS[wing]
  const W = TILE_W
  const H = TILE_H + WALL_H
  const c = document.createElement("canvas")
  c.width = W
  c.height = H
  const ctx = c.getContext("2d")!
  const img = ctx.createImageData(W, H)
  const d = img.data

  const topCol = hexToRgb(theme.wallTop)
  const frontCol = hexToRgb(theme.wallFront)
  const sideCol = hexToRgb(theme.wallSide)
  const trimCol = hexToRgb(theme.trim)

  const hw = TILE_W / 2
  const hh = TILE_H / 2
  const seed = wing.charCodeAt(0) * 17

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // 1. Top stone cornice diamond (y in [0..TILE_H])
      if (y < TILE_H) {
        const nx = Math.abs(x + 0.5 - hw) / hw
        const ny = Math.abs(y + 0.5 - hh) / hh
        const dist = nx + ny
        if (dist <= 1.0) {
          if (dist > 0.93) {
            setPx(d, W, x, y, OUTLINE[0], OUTLINE[1], OUTLINE[2])
          } else {
            const bayer = BAYER4[y & 3][x & 3] * 10
            const grain = (hash2(x, y, seed + 1) - 0.5) * 14
            const hi = dist > 0.84 && y < hh ? 12 : 0
            setPx(d, W, x, y, topCol[0] + bayer + grain + hi, topCol[1] + bayer + grain + hi, topCol[2] + bayer + grain + hi)
          }
          continue
        }
      }

      // 2. Front-left ('S') face (x in [0..hw))
      if (x < hw) {
        const topEdge = hh + (x / hw) * hh
        const botEdge = topEdge + WALL_H
        if (y >= topEdge && y <= botEdge) {
          const v = y - topEdge // 0 at top of wall, WALL_H at floor
          const isOutline = x === 0 || x === hw - 1 || y - topEdge < 1.2 || botEdge - y < 1.3
          if (isOutline) {
            setPx(d, W, x, y, OUTLINE[0], OUTLINE[1], OUTLINE[2])
            continue
          }

          const bayer = BAYER4[y & 3][x & 3] * 12
          const grain = (hash2(x, Math.round(v), seed + 2) - 0.5) * 18

          // Gilded crown molding band
          if (v >= 3 && v <= 5.2) {
            const g = grain * 0.4 + bayer * 0.5
            setPx(d, W, x, y, trimCol[0] + g, trimCol[1] + g, trimCol[2] + g)
            continue
          }
          // Shadow right under crown molding
          let shade = 0
          if (v > 5.2 && v < 7.5) shade -= 16

          // British Museum wainscoting (bottom third recessed panel)
          if (v >= WALL_H - 13 && v <= WALL_H - 11.4) {
            // Dado rail highlight
            setPx(d, W, x, y, trimCol[0] * 0.85, trimCol[1] * 0.85, trimCol[2] * 0.85)
            continue
          }
          if (v > WALL_H - 11.4) {
            shade -= 18
            // Recessed panel border inside wainscoting
            if (v > WALL_H - 9 && v < WALL_H - 4 && x > 4 && x < hw - 4) {
              shade -= 8
              if (x === 5 || v < WALL_H - 8) shade -= 10
              if (x === hw - 5 || v > WALL_H - 5) shade += 12
            }
          }
          // Dark baseboard at very bottom
          if (v > WALL_H - 3.2) shade -= 26

          // Subtle vertical plaster gradient + painterly pixel grain
          const grad = (0.5 - v / WALL_H) * 10
          const delta = bayer + grain + shade + grad
          setPx(d, W, x, y, frontCol[0] + delta, frontCol[1] + delta, frontCol[2] + delta)
        }
      } else {
        // 3. Front-right ('E') shaded face (x in [hw..W))
        const rx = x - hw
        const topEdge = TILE_H - (rx / hw) * hh
        const botEdge = topEdge + WALL_H
        if (y >= topEdge && y <= botEdge) {
          const v = y - topEdge
          const isOutline = x === W - 1 || x === hw || y - topEdge < 1.2 || botEdge - y < 1.3
          if (isOutline) {
            setPx(d, W, x, y, OUTLINE[0], OUTLINE[1], OUTLINE[2])
            continue
          }

          const bayer = BAYER4[y & 3][x & 3] * 11
          const grain = (hash2(x, Math.round(v), seed + 3) - 0.5) * 16

          if (v >= 3 && v <= 5.2) {
            const g = grain * 0.35 + bayer * 0.4
            setPx(d, W, x, y, trimCol[0] * 0.82 + g, trimCol[1] * 0.82 + g, trimCol[2] * 0.82 + g)
            continue
          }
          let shade = 0
          if (v > 5.2 && v < 7.5) shade -= 14
          if (v >= WALL_H - 13 && v <= WALL_H - 11.4) {
            setPx(d, W, x, y, trimCol[0] * 0.68, trimCol[1] * 0.68, trimCol[2] * 0.68)
            continue
          }
          if (v > WALL_H - 11.4) {
            shade -= 15
            if (v > WALL_H - 9 && v < WALL_H - 4 && rx > 4 && rx < hw - 4) {
              shade -= 7
            }
          }
          if (v > WALL_H - 3.2) shade -= 22

          const grad = (0.5 - v / WALL_H) * 8
          const delta = bayer + grain + shade + grad
          setPx(d, W, x, y, sideCol[0] + delta, sideCol[1] + delta, sideCol[2] + delta)
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0)
  return c
}

export function buildMuseumTextures(): MuseumTexturePack {
  const wingIds: WingId[] = ["atrium", "medya", "halkla", "gorsel"]
  const floors = {} as Record<WingId, HTMLCanvasElement[]>
  const walls = {} as Record<WingId, HTMLCanvasElement>

  for (let i = 0; i < wingIds.length; i++) {
    const id = wingIds[i]
    const theme = WINGS[id]
    floors[id] = [
      createFloorTile(theme.floorA, theme.floorB, i * 11 + 1),
      createFloorTile(theme.floorB, theme.floorA, i * 11 + 2),
      createFloorTile(theme.floorA, theme.floorB, i * 11 + 3),
    ]
    walls[id] = createWallBlock(id)
  }

  return { floors, walls }
}
