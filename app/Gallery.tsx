"use client"
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react"
import { Clapperboard, Coffee, Compass, CornerDownRight, ExternalLink, Film, Heart, Home, Info, Lock, Mail, MessageCircle, Play, Send, Volume2, VolumeX, X } from "lucide-react"
import { CommentsDrawer } from "./CommentsDrawer"

function TicaretEmblemIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {/* Solid monochrome (dark/navy parts of the emblem) */}
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.8" fill="currentColor" />
      <rect x="9.75" y="2.5" width="4.5" height="19" rx="0.8" fill="currentColor" />
      <rect x="17" y="2.5" width="4.5" height="4.5" rx="0.8" fill="currentColor" />
      {/* Outlined / light-tinted monochrome (yellow parts of the emblem) */}
      <rect x="2.5" y="9.5" width="4.5" height="12" rx="0.8" fill="currentColor" fillOpacity="0.2" />
      <rect x="17" y="9.5" width="4.5" height="12" rx="0.8" fill="currentColor" fillOpacity="0.2" />
    </svg>
  )
}
import { urlFor, type Show } from "./model"
import {
  COLS,
  HERMES,
  LINKEDIN_FRAME,
  MAILBOX,
  ROWS,
  SAMOVAR,
  SPAWN,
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
import { buildMuseumTextures, type MuseumTexturePack } from "./museum-textures"

type GalleryProps = {
  shows: Show[]
  likeCounts?: Record<string, number>
  commentCounts?: Record<string, number>
  isAdmin?: boolean
  onLikeCountChange?: (id: string, count: number) => void
  onCommentCountChange?: (id: string, count: number) => void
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

type MailboxHit = {
  cx: number
  cy: number
  rx: number
  ry: number
}

type GuestbookNote = {
  id: string
  author: string
  message: string
  created: number
  likes: number
  parentId: string
}

type NpcAgent = {
  key: string
  backKey: string
  role: "admire" | "chat" | "tea"
  col: number
  row: number
  facing: Facing
  restFacing: Facing
  path: { col: number; row: number }[]
  wait: number
  speed: number
  dist: number
  phase: number
  stuckTime: number
}

type Facing = "se" | "sw" | "ne" | "nw"

function facingFromDelta(dx: number, dy: number, prev: Facing): Facing {
  // In isometric projection: screenDx = dx - dy (+right / -left), screenDy = dx + dy (+down/front / -up/back)
  const sdx = dx - dy
  const sdy = dx + dy
  const right = Math.abs(sdx) < 0.001 ? prev === "se" || prev === "ne" : sdx > 0
  const down = Math.abs(sdy) < 0.001 ? prev === "se" || prev === "sw" : sdy > 0
  return down ? (right ? "se" : "sw") : right ? "ne" : "nw"
}

const AVATAR_CELL = 160
const OUTLINE = "#14161c"

type AvatarPose = "idle" | "think" | "walk"

type NpcRig = {
  full: HTMLImageElement
  fullShadow: HTMLCanvasElement
  torso: HTMLCanvasElement
  leftLeg: HTMLCanvasElement
  rightLeg: HTMLCanvasElement
  torsoShadow: HTMLCanvasElement
  leftLegShadow: HTMLCanvasElement
  rightLegShadow: HTMLCanvasElement
  w: number
  h: number
  hipY: number
  kneeY: number
  leftHipX: number
  rightHipX: number
  leftKneeX: number
  rightKneeX: number
}

function makeSilhouette(img: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const w = "naturalWidth" in img ? img.naturalWidth : img.width
  const h = "naturalHeight" in img ? img.naturalHeight : img.height
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const sctx = c.getContext("2d")!
  sctx.drawImage(img, 0, 0)
  sctx.globalCompositeOperation = "source-in"
  sctx.fillStyle = "#0a0d16"
  sctx.fillRect(0, 0, w, h)
  return c
}

function buildNpcRig(
  img: HTMLImageElement,
  opts?: { cropW?: number; cropH?: number; hipRatio?: number; kneeRatio?: number },
): NpcRig {
  const w = opts?.cropW ?? img.naturalWidth
  const h = opts?.cropH ?? img.naturalHeight
  const hipY = Math.round(h * (opts?.hipRatio ?? 0.56))
  const kneeY = Math.round(h * (opts?.kneeRatio ?? 0.77))
  const hipTuck = 6 // tuck leg top deeply behind torso/jacket so hip NEVER detaches

  const srcCanvas = document.createElement("canvas")
  srcCanvas.width = w
  srcCanvas.height = h
  const sctx = srcCanvas.getContext("2d")!
  sctx.drawImage(img, 0, 0, w, h, 0, 0, w, h)
  const srcData = sctx.getImageData(0, 0, w, h)
  const px = srcData.data

  // Find actual opaque body horizontal bounds (handles both tightly trimmed faculty & padded 160x160 avatar cells)
  let bodyMinX = w
  let bodyMaxX = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] > 40) {
        if (x < bodyMinX) bodyMinX = x
        if (x > bodyMaxX) bodyMaxX = x
      }
    }
  }
  if (bodyMinX >= bodyMaxX) {
    bodyMinX = 0
    bodyMaxX = w - 1
  }
  const bodyW = bodyMaxX - bodyMinX + 1

  // Measure pure trouser width strictly below jacket/cardigan hem & hands so hem/hand scraps NEVER leak into legs
  let trouserMinX = bodyMaxX
  let trouserMaxX = bodyMinX
  for (let y = Math.min(h - 1, hipY + 3); y <= Math.min(h - 1, hipY + 14); y++) {
    for (let x = bodyMinX; x <= bodyMaxX; x++) {
      if (px[(y * w + x) * 4 + 3] > 40) {
        // Ignore isolated outer fingertips if any remain at top of this band
        if (x < bodyMinX + bodyW * 0.14 || x > bodyMaxX - bodyW * 0.14) continue
        if (x < trouserMinX) trouserMinX = x
        if (x > trouserMaxX) trouserMaxX = x
      }
    }
  }
  if (trouserMinX >= trouserMaxX) {
    trouserMinX = bodyMinX
    trouserMaxX = bodyMaxX
  }

  // Scan each row from hip to feet to find exact per-row leg runs, gap, hip centers & knee centers
  type Run = { x0: number; x1: number }
  const rowRuns: Run[][] = new Array(h)
  const rowSplit: number[] = new Array(h).fill(-1)
  let lHipSum = 0
  let lHipCnt = 0
  let rHipSum = 0
  let rHipCnt = 0
  let lKneeSum = 0
  let lKneeCnt = 0
  let rKneeSum = 0
  let rKneeCnt = 0

  const minSplit = Math.floor(bodyMinX + bodyW * 0.36)
  const maxSplit = Math.ceil(bodyMinX + bodyW * 0.64)

  for (let y = Math.max(0, hipY - hipTuck); y < h; y++) {
    const runs: Run[] = []
    let x = 0
    while (x < w) {
      if (px[(y * w + x) * 4 + 3] > 40) {
        const x0 = x
        while (x < w && px[(y * w + x) * 4 + 3] > 40) x++
        if (x - x0 >= 2) runs.push({ x0, x1: x - 1 })
      } else {
        x++
      }
    }
    rowRuns[y] = runs

    // Only accept a transparent gap between two runs that lies strictly inside the central leg band [36%..64%] of bodyW.
    if (y >= Math.round(h * 0.62) && y < Math.round(h * 0.95) && runs.length >= 2) {
      for (let i = 0; i < runs.length - 1; i++) {
        const L = runs[i]
        const R = runs[i + 1]
        if (L.x1 - L.x0 < 2 || R.x1 - R.x0 < 2) continue
        const mid = Math.round((L.x1 + R.x0) / 2)
        if (mid >= minSplit && mid <= maxSplit) {
          rowSplit[y] = mid
          const lc = (L.x0 + L.x1) / 2
          const rc = (R.x0 + R.x1) / 2
          if (y >= Math.round(h * 0.62) && y <= Math.round(h * 0.72)) {
            lHipSum += lc
            lHipCnt++
            rHipSum += rc
            rHipCnt++
          }
          if (y >= Math.round(h * 0.72) && y <= Math.round(h * 0.82)) {
            lKneeSum += lc
            lKneeCnt++
            rKneeSum += rc
            rKneeCnt++
          }
          break
        }
      }
    }
  }

  const validSplits = rowSplit.filter((v) => v >= 0)
  const leftKneeX = lKneeCnt > 0 ? lKneeSum / lKneeCnt : bodyMinX + bodyW * 0.37
  const rightKneeX = rKneeCnt > 0 ? rKneeSum / rKneeCnt : bodyMinX + bodyW * 0.63
  const leftHipX = lHipCnt > 0 ? lHipSum / lHipCnt : leftKneeX
  const rightHipX = rHipCnt > 0 ? rHipSum / rHipCnt : rightKneeX
  const defaultSplit =
    validSplits.length > 0
      ? Math.round(validSplits.reduce((a, b) => a + b, 0) / validSplits.length)
      : Math.round(bodyMinX + bodyW * 0.5)

  // Fill any merged hip/skirt rows with nearest valid central leg split (bottom-up)
  let lastValid = defaultSplit
  for (let y = h - 1; y >= Math.max(0, hipY - hipTuck); y--) {
    if (rowSplit[y] >= 0) lastValid = rowSplit[y]
    else rowSplit[y] = lastValid
  }

  const makeLayer = () => {
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const cctx = c.getContext("2d")!
    return { c, cctx, imgData: cctx.createImageData(w, h) }
  }
  const torsoL = makeLayer()
  const leftL = makeLayer()
  const rightL = makeLayer()

  const copyPx = (dst: Uint8ClampedArray, idx: number) => {
    dst[idx] = px[idx]
    dst[idx + 1] = px[idx + 1]
    dst[idx + 2] = px[idx + 2]
    dst[idx + 3] = px[idx + 3]
  }

  const outerLeftBound = bodyMinX + bodyW * 0.24
  const outerRightBound = bodyMinX + bodyW * 0.76

  for (let y = 0; y < h; y++) {
    const split = rowSplit[y] >= 0 ? rowSplit[y] : defaultSplit
    const runs = rowRuns[y] ?? []
    const isOuterHandX = (x: number) => {
      if (y >= Math.round(h * 0.67) || runs.length < 2) return false
      for (const r of runs) {
        if (x >= r.x0 && x <= r.x1) {
          return r.x1 < outerLeftBound || r.x0 > outerRightBound
        }
      }
      return false
    }

    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4
      if (px[idx + 3] === 0) continue

      // Torso covers everything down to hipY + 3 so the jacket/cardigan hem sits cleanly over the hip sockets
      if (y <= hipY + 3) {
        copyPx(torsoL.imgData.data, idx)
      }
      if (y >= hipY - hipTuck) {
        // Above hipY + 2 (tucked hip zone), clamp strictly to pure trouser bounds so cardigan/blazer flaps & hands stay ONLY on torso
        if (isOuterHandX(x) || (y <= hipY + 2 && (x < trouserMinX || x > trouserMaxX))) {
          copyPx(torsoL.imgData.data, idx)
        } else if (x < split) {
          copyPx(leftL.imgData.data, idx)
        } else {
          copyPx(rightL.imgData.data, idx)
        }
      }
    }
  }

  torsoL.cctx.putImageData(torsoL.imgData, 0, 0)
  leftL.cctx.putImageData(leftL.imgData, 0, 0)
  rightL.cctx.putImageData(rightL.imgData, 0, 0)

  return {
    full: img,
    fullShadow: makeSilhouette(srcCanvas),
    torso: torsoL.c,
    leftLeg: leftL.c,
    rightLeg: rightL.c,
    torsoShadow: makeSilhouette(torsoL.c),
    leftLegShadow: makeSilhouette(leftL.c),
    rightLegShadow: makeSilhouette(rightL.c),
    w,
    h,
    hipY,
    kneeY,
    leftHipX,
    rightHipX,
    leftKneeX,
    rightKneeX,
  }
}

function drawRigWalk(
  ctx: CanvasRenderingContext2D,
  rig: NpcRig,
  isShadow: boolean,
  targetW: number,
  targetH: number,
  walkPhase: number,
) {
  const s = Math.sin(walkPhase)
  const c = Math.cos(walkPhase)
  const bob = -Math.abs(s) * 0.9
  const { w: sw, h: sh, hipY, kneeY, leftHipX, rightHipX, leftKneeX, rightKneeX } = rig
  const scaleX = targetW / sw
  const scaleY = targetH / sh
  const ox = -targetW / 2
  const oy = -targetH + 4 + bob
  const hipTuck = 6
  const kneeOverlap = 5

  const drawBentLeg = (
    legLayer: HTMLCanvasElement,
    hipX: number,
    kneeX: number,
    phaseOffset: number,
  ) => {
    const ls = Math.sin(walkPhase + phaseOffset)
    const lc = Math.cos(walkPhase + phaseOffset)
    const thighAngle = -ls * 0.2
    const kneeBend = Math.max(0.02, (lc * 0.5 + 0.5) * 0.28 + Math.max(0, -ls) * 0.12)

    const px = ox + hipX * scaleX
    const py = oy + hipY * scaleY
    const thighDx = (kneeX - hipX) * scaleX
    const thighDy = (kneeY - hipY) * scaleY

    const thighTop = Math.max(0, hipY - hipTuck)
    const thighBot = Math.min(sh, kneeY + kneeOverlap)
    const shinTop = Math.max(0, kneeY - kneeOverlap)

    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(thighAngle)
    ctx.drawImage(
      legLayer,
      0,
      thighTop,
      sw,
      thighBot - thighTop,
      -hipX * scaleX,
      (thighTop - hipY) * scaleY,
      targetW,
      (thighBot - thighTop) * scaleY,
    )
    ctx.translate(thighDx, thighDy)
    ctx.rotate(kneeBend)
    ctx.drawImage(
      legLayer,
      0,
      shinTop,
      sw,
      sh - shinTop,
      -kneeX * scaleX,
      (shinTop - kneeY) * scaleY,
      targetW,
      (sh - shinTop) * scaleY,
    )
    ctx.restore()
  }

  drawBentLeg(isShadow ? rig.rightLegShadow : rig.rightLeg, rightHipX, rightKneeX, Math.PI)
  drawBentLeg(isShadow ? rig.leftLegShadow : rig.leftLeg, leftHipX, leftKneeX, 0)

  const torsoLayer = isShadow ? rig.torsoShadow : rig.torso
  ctx.save()
  ctx.translate(ox + (sw * 0.5) * scaleX, oy + hipY * scaleY)
  ctx.rotate(s * 0.018 + c * 0.006)
  ctx.drawImage(
    torsoLayer,
    0,
    0,
    sw,
    sh,
    -(sw * 0.5) * scaleX,
    -hipY * scaleY,
    targetW,
    targetH,
  )
  ctx.restore()
}

function drawArticulatedBody(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  pose: AvatarPose,
  walkPhase: number,
) {
  const drawSize = 60
  const scale = drawSize / AVATAR_CELL
  const prevSmooth = ctx.imageSmoothingEnabled
  ctx.imageSmoothingEnabled = false

  if (pose !== "walk") {
    const cellCol = pose === "think" ? 1 : 0
    ctx.drawImage(
      source,
      cellCol * AVATAR_CELL,
      0,
      AVATAR_CELL,
      AVATAR_CELL,
      -drawSize / 2,
      -drawSize + 4,
      drawSize,
      drawSize,
    )
    ctx.imageSmoothingEnabled = prevSmooth
    return
  }

  // Natural 2-segment (thigh + bent knee/calf) smaller-step stride from the clean Idle sprite (cell 0,0)
  const s = Math.sin(walkPhase)
  const c = Math.cos(walkPhase)
  const bodyBob = -Math.abs(s) * 1.4
  const waistY = 88
  const kneeY = 122
  const splitX = 79
  const ox = -drawSize / 2
  const oy = -drawSize + 4 + bodyBob

  const drawBentLeg = (sx: number, sw: number, hipX: number, phaseOffset: number) => {
    const ls = Math.sin(walkPhase + phaseOffset)
    const lc = Math.cos(walkPhase + phaseOffset)
    // Smaller, natural thigh swing: negative = forward (+x), positive = backward (-x)
    const thighAngle = -ls * 0.21
    // Human knee always bends backward (+angle in Canvas 2D), peaking during swing-through & push-off
    const kneeBend = Math.max(0.03, (lc * 0.5 + 0.5) * 0.34 + Math.max(0, -ls) * 0.16)
    const hipLift = Math.max(0, lc) * 1.2

    const px = ox + hipX * scale
    const py = oy + waistY * scale - hipLift
    const thighLen = (kneeY - waistY) * scale

    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(thighAngle)

    // Upper leg (hip to knee, with subtle overlap so no seam appears)
    ctx.drawImage(
      source,
      sx,
      waistY - 4,
      sw,
      kneeY - (waistY - 4) + 3,
      (sx - hipX) * scale,
      -4 * scale,
      sw * scale,
      (kneeY - (waistY - 4) + 3) * scale,
    )

    // Lower leg (knee to shoe, bent naturally backward)
    ctx.translate(0, thighLen)
    ctx.rotate(kneeBend)
    ctx.drawImage(
      source,
      sx,
      kneeY - 3,
      sw,
      AVATAR_CELL - (kneeY - 3),
      (sx - hipX) * scale,
      -3 * scale,
      sw * scale,
      (AVATAR_CELL - (kneeY - 3)) * scale,
    )

    ctx.restore()
  }

  // Right (far) leg and left (near) leg in exact 180-degree natural opposition
  drawBentLeg(splitX, AVATAR_CELL - splitX, 86, Math.PI)
  drawBentLeg(0, splitX + 2, 72, 0)

  // Upper body (torso, cardigan, sunglasses, arms) with gentle natural sway
  ctx.save()
  ctx.translate(ox + 80 * scale, oy + waistY * scale)
  ctx.rotate(s * 0.022 + c * 0.008)
  ctx.drawImage(
    source,
    0,
    0,
    AVATAR_CELL,
    waistY + 4,
    -80 * scale,
    -waistY * scale,
    drawSize,
    (waistY + 4) * scale,
  )
  ctx.restore()

  ctx.imageSmoothingEnabled = prevSmooth
}

function drawAvatarSprite(
  ctx: CanvasRenderingContext2D,
  frontSheet: HTMLImageElement | null,
  backSheet: HTMLImageElement | null,
  frontShadow: HTMLCanvasElement | null,
  backShadow: HTMLCanvasElement | null,
  frontRig: NpcRig | null,
  backRig: NpcRig | null,
  x: number,
  y: number,
  facing: Facing,
  pose: AvatarPose,
  walkPhase: number,
  time: number,
  tea?: { sipsLeft: number; sipping: number; toastText: string; toastAlpha: number },
) {
  const isBack = facing === "ne" || facing === "nw"
  const sheet = isBack ? backSheet : frontSheet
  const shadowSheet = isBack ? backShadow : frontShadow
  const rig = isBack ? backRig : frontRig
  const flip = facing === "sw" || facing === "nw" ? -1 : 1
  const drawSize = 60

  ctx.save()
  ctx.translate(x, y)

  // Real projected silhouette shadow matching the exact articulated 2-leg stride
  if (pose === "walk" && rig) {
    ctx.save()
    ctx.globalAlpha = 0.28
    ctx.transform(flip, 0, 0.52, 0.28, 0, 2)
    ctx.imageSmoothingEnabled = false
    drawRigWalk(ctx, rig, true, drawSize, drawSize, walkPhase)
    ctx.restore()
  } else if (shadowSheet) {
    ctx.save()
    ctx.globalAlpha = 0.28
    ctx.transform(flip, 0, 0.52, 0.28, 0, 2)
    drawArticulatedBody(ctx, shadowSheet, pose, walkPhase)
    ctx.restore()
  }

  ctx.save()
  ctx.scale(flip, 1)

  if (pose === "walk" && rig) {
    const prevSmooth = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false
    drawRigWalk(ctx, rig, false, drawSize, drawSize, walkPhase)
    ctx.imageSmoothingEnabled = prevSmooth
  } else if (sheet && sheet.complete && sheet.naturalWidth > 0) {
    drawArticulatedBody(ctx, sheet, pose, walkPhase)
  } else {
    ctx.fillStyle = "#2b303a"
    ctx.fillRect(-7, -34, 14, 32)
  }
  ctx.restore()

  // Subtle pixel thought bubble while admiring a painting in front of a wall
  if (pose === "think" && !(tea && tea.toastAlpha > 0.05)) {
    const floatY = Math.sin(time * 2.6) * 2
    const bx = 14
    const by = -62 + floatY
    ctx.fillStyle = "#fffaf0"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 1.4
    // Small trailing dots
    ctx.fillRect(bx - 7, by + 11, 3, 3)
    ctx.strokeRect(bx - 7, by + 11, 3, 3)
    ctx.fillRect(bx - 3, by + 7, 4, 4)
    ctx.strokeRect(bx - 3, by + 7, 4, 4)
    // Thought cloud pill
    ctx.beginPath()
    ctx.roundRect(bx - 1, by - 7, 22, 13, 6)
    ctx.fill()
    ctx.stroke()
    // Animated 3 dots inside
    const activeDot = Math.floor(time * 2.5) % 3
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === activeDot ? "#c48c2c" : "#5e6573"
      ctx.fillRect(bx + 4 + i * 5, by - 2, 2.5, 2.5)
    }
  }

  // Pixel-art Turkish tea glass (ince belli bardak) held by the player with sipping animation & steam
  if (tea && tea.sipsLeft > 0) {
    const sipLift = tea.sipping > 0 ? Math.sin(Math.min(1, tea.sipping / 1.45) * Math.PI) : 0
    const walkBob = pose === "walk" ? Math.abs(Math.sin(walkPhase)) * 1.4 : 0
    const gx = Math.round(flip * (isBack ? 8 : 9) - flip * sipLift * 3.5)
    const gy = Math.round(-30 - walkBob - sipLift * 12)

    ctx.save()
    ctx.translate(gx, gy)
    if (sipLift > 0.05) ctx.rotate(-flip * sipLift * 0.42)
    // Tiny white saucer
    ctx.fillStyle = "#f2eee6"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.ellipse(0, 3.8, 4.4, 1.5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    // Ince belli glass silhouette
    ctx.fillStyle = "rgba(230, 240, 250, 0.78)"
    ctx.beginPath()
    ctx.moveTo(-2.6, -4.4)
    ctx.quadraticCurveTo(-1.5, -1.2, -2.8, 2.6)
    ctx.lineTo(2.8, 2.6)
    ctx.quadraticCurveTo(1.5, -1.2, 2.6, -4.4)
    ctx.closePath()
    ctx.fill()
    // Rich amber-ruby Turkish tea fill (scales with sips left)
    const fillFrac = Math.max(0.25, tea.sipsLeft / 4)
    const teaTop = 2.2 - fillFrac * 5.4
    ctx.fillStyle = "#b83a14"
    ctx.beginPath()
    ctx.moveTo(-2.0, teaTop)
    ctx.quadraticCurveTo(-1.4, (teaTop + 2.4) / 2, -2.4, 2.4)
    ctx.lineTo(2.4, 2.4)
    ctx.quadraticCurveTo(1.4, (teaTop + 2.4) / 2, 2.0, teaTop)
    ctx.closePath()
    ctx.fill()
    // Highlight glint + crisp outline
    ctx.fillStyle = "#ffd192"
    ctx.fillRect(-1.2, teaTop + 0.5, 0.9, Math.max(1, 1.6 - teaTop))
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.moveTo(-2.6, -4.4)
    ctx.quadraticCurveTo(-1.5, -1.2, -2.8, 2.6)
    ctx.lineTo(2.8, 2.6)
    ctx.quadraticCurveTo(1.5, -1.2, 2.6, -4.4)
    ctx.closePath()
    ctx.stroke()
    ctx.restore()

    // Gentle rising hot-tea steam wisps
    for (let i = 0; i < 2; i++) {
      const ph = (time * 1.15 + i * 0.5) % 1
      const stX = gx + Math.sin(time * 4 + i * 2.5) * 1.6
      const stY = gy - 6 - ph * 10
      const stA = Math.sin(ph * Math.PI) * 0.55
      ctx.fillStyle = `rgba(255, 248, 235, ${stA.toFixed(2)})`
      ctx.beginPath()
      ctx.arc(stX, stY, 1.1 + ph * 1.2, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Cozy floating tea speech pill ("Afiyet olsun", "Oh, mis gibi!" etc.)
  if (tea && tea.toastAlpha > 0.04 && tea.toastText) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, tea.toastAlpha)
    ctx.font = "600 9.5px -apple-system, BlinkMacSystemFont, sans-serif"
    const tw = ctx.measureText(tea.toastText).width
    const bw = Math.round(tw + 14)
    const bh = 16
    const bx = Math.round(-bw / 2)
    const by = Math.round(-76 - (1 - Math.min(1, tea.toastAlpha)) * 6)
    ctx.fillStyle = "#fffaf0"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.roundRect(bx, by, bw, bh, 7)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = "#2b1d12"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(tea.toastText, 0, by + bh / 2 + 0.5)
    ctx.restore()
  }

  ctx.restore()
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, rOuter: number, rInner: number) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const r = i % 2 === 0 ? rOuter : rInner
    const px = cx + Math.cos(a) * r
    const py = cy + Math.sin(a) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
}

function drawFlagpole(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  kind: "flag-tr" | "flag-itu",
  ticaretLogo: HTMLImageElement | null,
  time: number,
) {
  const c = isoToScreen(col + 0.5, row + 0.5)
  const poleH = 98
  const fw = 48
  const fh = 30
  const phase = kind === "flag-tr" ? 0 : 1.5
  const waveTip = Math.sin(time * 3.2 + 4.5 + phase) * 2.4

  // Real projected angled pole + waving flag shadow onto the stone floor (no pedestal)
  ctx.save()
  ctx.fillStyle = "rgba(10, 13, 22, 0.2)"
  ctx.strokeStyle = "rgba(10, 13, 22, 0.24)"
  ctx.lineWidth = 2.4
  const tipX = c.x + 40
  const tipY = c.y + 20
  ctx.beginPath()
  ctx.moveTo(c.x + 1, c.y)
  ctx.lineTo(tipX, tipY)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(tipX - 10, tipY - 5)
  ctx.lineTo(tipX + 14, tipY - 2 + waveTip * 0.45)
  ctx.lineTo(tipX + 20, tipY + 8 + waveTip * 0.45)
  ctx.lineTo(tipX - 4, tipY + 5)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Small metallic floor socket directly flush with the stone floor (no raised pedestal)
  ctx.fillStyle = "#5d6472"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.1
  ctx.fillRect(c.x - 3.5, c.y - 2.5, 7, 3.5)
  ctx.strokeRect(c.x - 3.5, c.y - 2.5, 7, 3.5)

  // Tall pixel-shaded steel/brass pole directly from the floor
  ctx.fillStyle = "#c8cdd6"
  ctx.fillRect(c.x - 2, c.y - poleH, 4, poleH - 1)
  ctx.fillStyle = "#eef1f6"
  ctx.fillRect(c.x - 1.2, c.y - poleH, 1.3, poleH - 1)
  ctx.fillStyle = "#8a919e"
  ctx.fillRect(c.x + 0.8, c.y - poleH, 1.2, poleH - 1)
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.2
  ctx.strokeRect(c.x - 2, c.y - poleH, 4, poleH - 1)

  // Golden finial sphere at top
  ctx.fillStyle = "#f2cb6e"
  ctx.beginPath()
  ctx.arc(c.x, c.y - poleH - 2.5, 3.8, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = "#fff3c4"
  ctx.fillRect(c.x - 1.6, c.y - poleH - 4, 1.6, 1.6)

  // Pixel-textured waving flag cloth (matches wall/floor HD pixel dithering!)
  const fx = c.x + 2
  const fy = c.y - poleH + 2
  const slices = 14
  const sw = fw / slices
  const waveY = (u: number) => Math.sin(time * 3.2 + u * 4.6 + phase) * 2.4 * u

  for (let i = 0; i < slices; i++) {
    const u0 = i / slices
    const u1 = (i + 1) / slices
    const x0 = Math.round(fx + i * sw)
    const x1 = Math.round(fx + (i + 1) * sw) + 0.6
    const y0 = fy + waveY(u0)
    const y1 = fy + waveY(u1)
    const shade = Math.cos(time * 3.2 + u0 * 4.6 + phase) * 16

    if (kind === "flag-tr") {
      const r = Math.max(0, Math.min(255, Math.round(224 + shade)))
      const g = Math.max(0, Math.min(255, Math.round(14 + shade * 0.25)))
      const b = Math.max(0, Math.min(255, Math.round(24 + shade * 0.25)))
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
    } else {
      const v = Math.max(216, Math.min(255, Math.round(244 + shade * 0.85)))
      ctx.fillStyle = `rgb(${v}, ${v}, ${Math.min(255, v + 3)})`
    }

    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.lineTo(x1, y1 + fh)
    ctx.lineTo(x0, y0 + fh)
    ctx.closePath()
    ctx.fill()

    // Subtle pixel-weave dithering dots on cloth to match museum pixel texture
    ctx.fillStyle = kind === "flag-tr" ? "rgba(20, 8, 12, 0.14)" : "rgba(18, 28, 48, 0.08)"
    for (let py = 2; py < fh - 2; py += 4) {
      if ((i + (py >> 2)) % 2 === 0) {
        ctx.fillRect(x0 + 1, Math.round(y0 + py), 2, 2)
      }
    }
  }

  // Flag emblems
  if (kind === "flag-tr") {
    const wy = waveY(0.42)
    const cx = fx + 17
    const cy = fy + fh / 2 + wy
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.arc(cx, cy, 6.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = "#e00e18"
    ctx.beginPath()
    ctx.arc(cx + 2.2, cy, 5.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = "#ffffff"
    drawStar(ctx, cx + 9.5, cy, 3.4, 1.45)
  } else {
    const wy = waveY(0.5)
    if (ticaretLogo && ticaretLogo.complete && ticaretLogo.naturalWidth > 0) {
      const prevSmooth = ctx.imageSmoothingEnabled
      ctx.imageSmoothingEnabled = false
      const mh = fh - 7
      const mw = mh * (ticaretLogo.naturalWidth / ticaretLogo.naturalHeight)
      ctx.drawImage(ticaretLogo, Math.round(fx + (fw - mw) / 2), Math.round(fy + 3.5 + wy * 0.65), Math.round(mw), Math.round(mh))
      ctx.imageSmoothingEnabled = prevSmooth
    }
  }

  // Crisp 8-bit dark outline around flag
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(fx, fy)
  for (let i = 1; i <= slices; i++) {
    const u = i / slices
    ctx.lineTo(fx + i * sw, fy + waveY(u))
  }
  for (let i = slices; i >= 0; i--) {
    const u = i / slices
    ctx.lineTo(fx + i * sw, fy + fh + waveY(u))
  }
  ctx.closePath()
  ctx.stroke()
}

function drawCampusModel(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  _modelImg: HTMLImageElement | null,
  _modelShadow: HTMLCanvasElement | null,
) {
  // True 3D isometric Miniatürk-style architectural scale model of İstanbul Ticaret Üniversitesi Sütlüce Kampüsü
  // Built directly in museum (col, row, z) coordinates on a compact 3x2 walnut display table (col-2..col, row-1..row)
  const inset = 0.1
  const c0 = col - 2 + inset
  const c1 = col + 1 - inset
  const r0 = row - 1 + inset
  const r1 = row + 1 - inset

  const tableH = 22
  const rimH = 8
  const p3 = (c: number, r: number, z = 0) => {
    const s = isoToScreen(c, r)
    return { x: s.x, y: s.y - tableH - z }
  }

  const fN = isoToScreen(c0, r0)
  const fE = isoToScreen(c1, r0)
  const fS = isoToScreen(c1, r1)
  const fW = isoToScreen(c0, r1)

  const tN = p3(c0, r0, 0)
  const tE = p3(c1, r0, 0)
  const tS = p3(c1, r1, 0)
  const tW = p3(c0, r1, 0)

  const poly = (pts: { x: number; y: number }[], fill: string, stroke?: string, lw = 1) => {
    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = lw
      ctx.stroke()
    }
  }

  const drawBox = (
    bc0: number,
    bc1: number,
    br0: number,
    br1: number,
    z0: number,
    z1: number,
    topCol: string,
    frontCol: string,
    sideCol: string,
    outline = OUTLINE,
    lw = 1,
  ) => {
    const bSW = p3(bc0, br1, z0)
    const bSE = p3(bc1, br1, z0)
    const bNE = p3(bc1, br0, z0)
    const tNW = p3(bc0, br0, z1)
    const tNE = p3(bc1, br0, z1)
    const tSE = p3(bc1, br1, z1)
    const tSW = p3(bc0, br1, z1)
    // Front face (r = br1, facing down-left)
    poly([tSW, tSE, bSE, bSW], frontCol, outline, lw)
    // Side face (c = bc1, facing down-right)
    poly([tSE, tNE, bNE, bSE], sideCol, outline, lw)
    // Top roof face
    poly([tNW, tNE, tSE, tSW], topCol, outline, lw)
  }

  // 1. Cast floor shadow under the walnut museum table
  poly(
    [
      { x: fN.x + 6, y: fN.y + 3 },
      { x: fE.x + 11, y: fE.y + 5 },
      { x: fS.x + 9, y: fS.y + 5 },
      { x: fW.x + 5, y: fW.y + 3 },
    ],
    "rgba(10, 13, 22, 0.24)",
  )

  // 2. Four pixel-shaded walnut legs grounded on the exact 4 isometric floor corners
  const drawLeg = (px: number, py: number, dark = false) => {
    const lw = 6
    const lh = tableH - rimH + 2
    const x = Math.round(px - lw / 2)
    const y = Math.round(py - lh)
    ctx.fillStyle = dark ? "#4a2f1d" : "#6c4529"
    ctx.fillRect(x, y, lw, lh)
    ctx.fillStyle = dark ? "#3b2415" : "#51321c"
    ctx.fillRect(x + Math.ceil(lw / 2), y, Math.floor(lw / 2), lh)
    ctx.fillStyle = dark ? "#5b3a24" : "#875938"
    ctx.fillRect(x + 1, y, 2, lh)
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 1.1
    ctx.strokeRect(x, y, lw, lh)
  }
  drawLeg(fN.x, fN.y + 2, true)
  drawLeg(fW.x + 4, fW.y - 1)
  drawLeg(fE.x - 4, fE.y - 1)
  drawLeg(fS.x, fS.y - 2)

  // 3. Walnut tabletop apron + tiny golden brass museum plaque on front apron
  poly(
    [tW, tS, { x: tS.x, y: tS.y + rimH }, { x: tW.x, y: tW.y + rimH }],
    "#6c4529",
    OUTLINE,
    1.3,
  )
  poly(
    [tS, tE, { x: tE.x, y: tE.y + rimH }, { x: tS.x, y: tS.y + rimH }],
    "#4d2f1b",
    OUTLINE,
    1.3,
  )
  // Small brass nameplate centered on front-left walnut apron
  const pMidC = (c0 + c1) / 2
  poly(
    [
      p3(pMidC - 0.34, r1, -2),
      p3(pMidC + 0.34, r1, -2),
      p3(pMidC + 0.34, r1, -6),
      p3(pMidC - 0.34, r1, -6),
    ],
    "#e8c26b",
    "#3a2414",
    0.8,
  )

  // 4. Walnut tabletop + landscaped architectural diorama plinth
  poly([tN, tE, tS, tW], "#8a5c3a", OUTLINE, 1.4)

  const mC0 = c0 + 0.12
  const mC1 = c1 - 0.12
  const mR0 = r0 + 0.12
  const mR1 = r1 - 0.12
  // Stone/courtyard plinth base
  drawBox(mC0, mC1, mR0, mR1, 0, 2.5, "#d8d1c2", "#b7ae9c", "#978e7d", "#4c3624", 0.9)

  // Front landscaped green lawn strip (signature Sütlüce campus front garden)
  const lawnR0 = mR1 - 0.46
  poly(
    [p3(mC0 + 0.03, lawnR0, 2.7), p3(mC1 - 0.03, lawnR0, 2.7), p3(mC1 - 0.03, mR1 - 0.03, 2.7), p3(mC0 + 0.03, mR1 - 0.03, 2.7)],
    "#5d8c46",
    "#3b5d2b",
    0.7,
  )
  // Signature curved yellow-green boxwood hedge pattern on lawn
  ctx.strokeStyle = "#b6c758"
  ctx.lineWidth = 1.6
  ctx.beginPath()
  for (let i = 0; i <= 16; i++) {
    const u = i / 16
    const hc = mC0 + 0.12 + u * (mC1 - mC0 - 0.24)
    const hr = lawnR0 + 0.23 + Math.sin(u * Math.PI * 3.5) * 0.1
    const pt = p3(hc, hr, 3.2)
    if (i === 0) ctx.moveTo(pt.x, pt.y)
    else ctx.lineTo(pt.x, pt.y)
  }
  ctx.stroke()

  // Raised stone terrace strip right in front of the 3 blocks (Kahve Dünyası terrace)
  const terR0 = lawnR0 - 0.24
  drawBox(mC0 + 0.06, mC1 - 0.06, terR0, lawnR0, 2.5, 5.5, "#e0d8c8", "#c2b8a4", "#9e9482", "#554a3c", 0.7)

  // 5. Rear D-Block connecting spine (behind the 3 faculty blocks, true to KG Mimarlık layout)
  const bR0 = mR0 + 0.08
  const bR1 = terR0 + 0.02
  const span = mC1 - mC0 - 0.16
  const gap = 0.1
  const blkW = (span - gap * 2) / 3
  const blkH = 26

  // Glass connector bridges between Block A-B and Block B-C
  for (let i = 0; i < 2; i++) {
    const gc0 = mC0 + 0.08 + (i + 1) * blkW + i * gap - 0.02
    const gc1 = gc0 + gap + 0.04
    drawBox(gc0, gc1, bR0 + 0.14, bR1 - 0.12, 2.5, blkH - 3, "#6d96b0", "#3a6988", "#274a63", OUTLINE, 0.8)
  }

  // 6. Three chunky Sütlüce Campus Faculty Blocks (İSTANBUL · TİCARET · ÜNİVERSİTESİ) in exact 3D isometric projection
  for (let i = 0; i < 3; i++) {
    const bc0 = mC0 + 0.08 + i * (blkW + gap)
    const bc1 = bc0 + blkW

    // Main travertine & blue-glass block volume
    drawBox(bc0, bc1, bR0, bR1, 2.5, blkH, "#dcd4c4", "#d6ccb8", "#b4aa96", OUTLINE, 1.0)

    // Front blue reflective glass curtain wall recessed inside travertine frame
    poly(
      [p3(bc0 + 0.07, bR1, blkH - 4), p3(bc1 - 0.07, bR1, blkH - 4), p3(bc1 - 0.07, bR1, 4.5), p3(bc0 + 0.07, bR1, 4.5)],
      "#366c8e",
      "#234861",
      0.7,
    )
    // Bright glass sky reflection panes + horizontal floor slab mullions on front facade
    for (let fl = 1; fl <= 3; fl++) {
      const zf = 4.5 + ((blkH - 8.5) * fl) / 4
      const pL = p3(bc0 + 0.07, bR1, zf)
      const pR = p3(bc1 - 0.07, bR1, zf)
      ctx.strokeStyle = "#c9bfa8"
      ctx.lineWidth = 0.85
      ctx.beginPath()
      ctx.moveTo(pL.x, pL.y)
      ctx.lineTo(pR.x, pR.y)
      ctx.stroke()
    }
    for (let m = 1; m <= 2; m++) {
      const cm = bc0 + 0.07 + ((bc1 - bc0 - 0.14) * m) / 3
      const pT = p3(cm, bR1, blkH - 4)
      const pB = p3(cm, bR1, 4.5)
      ctx.strokeStyle = "#dfd6c4"
      ctx.lineWidth = 1.0
      ctx.beginPath()
      ctx.moveTo(pT.x, pT.y)
      ctx.lineTo(pB.x, pB.y)
      ctx.stroke()
    }

    // Right-side blue glass curtain wall (c = bc1)
    poly(
      [p3(bc1, bR1 - 0.08, blkH - 4), p3(bc1, bR0 + 0.08, blkH - 4), p3(bc1, bR0 + 0.08, 4.5), p3(bc1, bR1 - 0.08, 4.5)],
      "#254d69",
      "#18354a",
      0.7,
    )
    for (let fl = 1; fl <= 3; fl++) {
      const zf = 4.5 + ((blkH - 8.5) * fl) / 4
      const pF = p3(bc1, bR1 - 0.08, zf)
      const pBk = p3(bc1, bR0 + 0.08, zf)
      ctx.strokeStyle = "#9c9380"
      ctx.lineWidth = 0.75
      ctx.beginPath()
      ctx.moveTo(pF.x, pF.y)
      ctx.lineTo(pBk.x, pBk.y)
      ctx.stroke()
    }

    // Curved vaulted steel-blue skylight roof on top of each block
    const vC0 = bc0 + 0.1
    const vC1 = bc1 - 0.1
    const vR0 = bR0 + 0.12
    const vR1 = bR1 - 0.12
    drawBox(vC0, vC1, vR0, vR1, blkH, blkH + 3.2, "#8ca3b8", "#6b8299", "#52677d", "#2c3a4a", 0.8)
    // Bright skylight ridge highlight along vault center
    const rA = p3(vC0 + 0.05, (vR0 + vR1) / 2, blkH + 3.6)
    const rB = p3(vC1 - 0.05, (vR0 + vR1) / 2, blkH + 3.6)
    ctx.strokeStyle = "#c8d9e8"
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(rA.x, rA.y)
    ctx.lineTo(rB.x, rB.y)
    ctx.stroke()

    // Golden signage plaque along the top parapet cornice ("İSTANBUL" / "TİCARET" / "ÜNİVERSİTESİ")
    const sC0 = bc0 + 0.16
    const sC1 = bc1 - 0.14
    poly(
      [p3(sC0, bR1, blkH - 0.6), p3(sC1, bR1, blkH - 0.6), p3(sC1, bR1, blkH - 3.1), p3(sC0, bR1, blkH - 3.1)],
      "#eab849",
      "#6e4c11",
      0.6,
    )
    // Tiny black-yellow İTİCÜ emblem badge on the left edge of Block 1
    if (i === 0) {
      poly(
        [p3(bc0 + 0.04, bR1, blkH - 0.4), p3(bc0 + 0.13, bR1, blkH - 0.4), p3(bc0 + 0.13, bR1, blkH - 3.6), p3(bc0 + 0.04, bR1, blkH - 3.6)],
        "#121a28",
        "#f2cb6e",
        0.5,
      )
    }
  }

  // 7. Tiny red Kahve Dünyası cafe umbrellas on the front raised terrace
  for (let u = 0; u < 5; u++) {
    const uc = mC0 + 0.28 + u * ((mC1 - mC0 - 0.56) / 4)
    const ur = terR0 + 0.11
    const base = p3(uc, ur, 5.5)
    const top = p3(uc, ur, 9.2)
    ctx.strokeStyle = "#3c352e"
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.moveTo(base.x, base.y)
    ctx.lineTo(top.x, top.y)
    ctx.stroke()
    ctx.fillStyle = "#b82430"
    ctx.strokeStyle = "#5a1017"
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.ellipse(top.x, top.y, 4.2, 2.2, 0, Math.PI, Math.PI * 2)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }

  // 8. Miniature autumn orange/gold trees dotting the front green garden (from user's real photo!)
  const treeColors = ["#d97828", "#e3a432", "#c95f24", "#98a836", "#de8a2c", "#d66826"]
  for (let t = 0; t < treeColors.length; t++) {
    const tc = mC0 + 0.2 + t * ((mC1 - mC0 - 0.4) / (treeColors.length - 1))
    const tr = lawnR0 + (t % 2 === 0 ? 0.14 : 0.31)
    const foot = p3(tc, tr, 2.8)
    const crown = p3(tc, tr, 9.5)
    ctx.strokeStyle = "#5a3c24"
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(foot.x, foot.y)
    ctx.lineTo(crown.x, crown.y + 2)
    ctx.stroke()
    ctx.fillStyle = treeColors[t]
    ctx.strokeStyle = "#2d1d12"
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.arc(crown.x, crown.y, 3.8, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = "rgba(255, 240, 180, 0.35)"
    ctx.fillRect(crown.x - 1.5, crown.y - 2, 1.5, 1.5)
  }

  // 9. Subtle museum glass vitrine corner reflection lines (authentic hotel/museum scale model case!)
  const vitH = blkH + 10
  const vNW = p3(mC0, mR0, vitH)
  const vNE = p3(mC1, mR0, vitH)
  const vSE = p3(mC1, mR1, vitH)
  const vSW = p3(mC0, mR1, vitH)
  ctx.save()
  ctx.strokeStyle = "rgba(215, 236, 255, 0.38)"
  ctx.lineWidth = 1.0
  // Top glass rim
  ctx.beginPath()
  ctx.moveTo(vNW.x, vNW.y)
  ctx.lineTo(vNE.x, vNE.y)
  ctx.lineTo(vSE.x, vSE.y)
  ctx.lineTo(vSW.x, vSW.y)
  ctx.closePath()
  ctx.stroke()
  // Vertical glass corner edges
  const corners = [
    [p3(mC0, mR1, 2.5), vSW],
    [p3(mC1, mR1, 2.5), vSE],
    [p3(mC1, mR0, 2.5), vNE],
  ]
  for (const [bPt, tPt] of corners) {
    ctx.beginPath()
    ctx.moveTo(bPt.x, bPt.y)
    ctx.lineTo(tPt.x, tPt.y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawMailboxWithPigeon(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  highlighted: boolean,
  time: number,
): MailboxHit {
  const c = isoToScreen(col + 0.5, row + 0.5)
  const bx = Math.round(c.x)
  const by = Math.round(c.y)
  const u = 2 // 2px crisp pixel-art unit matching museum decor

  const px = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(bx + gx * u, by + gy * u, gw * u, gh * u)
  }

  // 1. Projected angled floor shadow
  ctx.save()
  ctx.fillStyle = "rgba(10, 13, 22, 0.28)"
  ctx.beginPath()
  ctx.ellipse(bx + 7, by + 3, 17, 7, 0.18, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Warm golden highlight halo when hovered or nearby
  if (highlighted) {
    ctx.save()
    ctx.strokeStyle = "rgba(255, 214, 136, 0.9)"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(bx, by + 1, 18, 9, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 2. Classic Vintage Red Pillar Post Box (crisp 2px pixel art, centered on tile)
  const OL = "#16121a"

  // Stepped dark cast-iron plinth base
  px(-7, 0, 14, 2, OL)
  px(-6, -1, 12, 2, "#24212c")
  px(-5, -1, 4, 1, "#3f3b4d")
  px(2, -1, 3, 1, "#18151f")
  px(-6, -3, 12, 2, OL)
  px(-5, -3, 10, 2, "#2e2a38")
  px(-4, -3, 3, 1, "#4a4559")

  // Main cylindrical crimson body (x: -6..+6, y: -21..-3)
  px(-6, -21, 12, 18, OL)
  // 5-band cylindrical pixel shading (left-lit, right-shaded)
  px(-5, -20, 1, 17, "#e63b47") // bright rim
  px(-4, -20, 1, 17, "#ff7882") // crisp specular highlight
  px(-3, -20, 4, 17, "#d1202c") // rich classic red
  px(1, -20, 2, 17, "#a61620")  // mid shadow red
  px(3, -20, 2, 17, "#730d15")  // deep right shadow

  // Lower cast-iron decorative collar + golden trim line
  px(-5, -4, 10, 1, "#5c0910")
  px(-5, -5, 10, 1, "#f2cb6e")
  px(2, -5, 3, 1, "#b58b35")

  // Upper decorative collar under cap
  px(-5, -20, 10, 1, "#5c0910")

  // Iconic front mail slot with brass hood + tiny cream envelope peeking out
  px(-4, -18, 8, 3, OL)
  px(-3, -18, 6, 1, "#f2cb6e") // golden brass hood
  px(-3, -18, 2, 1, "#fff2be") // brass shine
  px(-3, -17, 6, 1, "#1a0608") // dark mail slot opening
  // Tiny cream envelope tucked in the slot with red wax seal
  px(-2, -16, 4, 2, "#f8f0dc")
  px(-2, -16, 4, 1, "#e5d7b8")
  px(0, -16, 1, 1, "#d1202c")

  // Centered golden brass "916" plaque on front face
  px(-4, -13, 8, 6, OL)
  px(-3, -12, 6, 4, "#241920")
  px(-3, -13, 6, 1, "#f2cb6e")
  px(-3, -8, 6, 1, "#c99b40")
  ctx.fillStyle = "#ffd66b"
  ctx.font = "bold 8px monospace"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("916", bx, by - 10 * u + 0.5)

  // Overhanging cast-iron cap brim + stepped pixel dome
  px(-7, -23, 14, 3, OL)
  px(-6, -22, 12, 1, "#5c0910") // underside shadow
  px(-6, -23, 12, 1, "#d1202c")
  px(-5, -23, 3, 1, "#ff7882")
  px(2, -23, 4, 1, "#8c111a")
  // Stepped dome tiers
  px(-5, -25, 10, 2, OL)
  px(-4, -24, 8, 1, "#c91c28")
  px(-4, -24, 2, 1, "#f04d58")
  px(2, -24, 2, 1, "#7a0e16")
  px(-3, -26, 6, 1, OL)
  px(-2, -25, 4, 1, "#d92532")
  px(-2, -25, 1, 1, "#ff7882")
  // Golden finial knob on very top
  px(-1, -27, 2, 1, "#f2cb6e")
  px(-1, -27, 1, 1, "#fff2be")

  // 3. Original Animated Messenger Pigeon perched naturally on top of the domed mailbox cap
  const pX = bx
  const pY = by - 25 * u
  const breathe = Math.sin(time * 2.8) * 0.65
  const lookCycle = time % 4.6
  const headBob =
    lookCycle < 0.45
      ? Math.sin((lookCycle / 0.45) * Math.PI) * 1.8
      : lookCycle > 2.2 && lookCycle < 2.65
        ? Math.sin(((lookCycle - 2.2) / 0.45) * Math.PI) * 1.4
        : 0
  const lookRight = Math.sin(time * 0.45) > -0.25 ? 1 : -1
  const ruffleCycle = time % 6.8
  const wingRuffle = ruffleCycle < 0.5 ? Math.sin(ruffleCycle * 28) * 1.6 : 0

  // Tiny orange feet gripping the red dome
  ctx.strokeStyle = "#e08e36"
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(pX - 2, pY + 1)
  ctx.lineTo(pX - 2, pY - 2)
  ctx.moveTo(pX + 2, pY + 1)
  ctx.lineTo(pX + 2, pY - 2)
  ctx.stroke()

  // Tiny white parchment scroll tied to messenger pigeon's leg
  ctx.fillStyle = "#f7eed6"
  ctx.fillRect(pX + 1, pY - 2.5, 4, 2.5)
  ctx.fillStyle = "#c91c28"
  ctx.fillRect(pX + 2.5, pY - 2.5, 1, 2.5)

  // Tail feathers
  ctx.fillStyle = "#525b6a"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(pX - 4 * lookRight, pY - 5 + breathe)
  ctx.lineTo(pX - 11 * lookRight, pY - 3 + breathe)
  ctx.lineTo(pX - 9 * lookRight, pY - 7 + breathe)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Pigeon plump body
  ctx.fillStyle = "#a8b2c0"
  ctx.beginPath()
  ctx.ellipse(pX, pY - 6 + breathe, 6.2, 4.4, -0.15 * lookRight, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Lighter chest highlight
  ctx.fillStyle = "#d5dce6"
  ctx.beginPath()
  ctx.ellipse(pX + 2 * lookRight, pY - 5.5 + breathe, 3.2, 2.6, 0, 0, Math.PI * 2)
  ctx.fill()

  // Folded wing with dark pigeon bars + occasional ruffle
  ctx.fillStyle = "#7e8999"
  ctx.beginPath()
  ctx.ellipse(pX - 1 * lookRight, pY - 6.2 + breathe - wingRuffle * 0.6, 4.8, 2.8 + Math.abs(wingRuffle) * 0.4, -0.18 * lookRight, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = "#414957"
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(pX - 3.5 * lookRight, pY - 5.5 + breathe - wingRuffle * 0.5)
  ctx.lineTo(pX + 1 * lookRight, pY - 7.5 + breathe - wingRuffle * 0.5)
  ctx.stroke()

  // Iridescent green/violet neck sheen
  const hx = pX + (4.2 + headBob * 0.6) * lookRight
  const hy = pY - 11.2 + breathe + headBob * 0.4
  ctx.fillStyle = "#4b9178"
  ctx.beginPath()
  ctx.ellipse(pX + 3.2 * lookRight, pY - 8.6 + breathe, 2.6, 2.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // Head
  ctx.fillStyle = "#b8c1ce"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(hx, hy, 3.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Eye + tiny orange beak
  ctx.fillStyle = "#0e121a"
  ctx.fillRect(hx + 0.8 * lookRight - 0.6, hy - 0.9, 1.4, 1.4)
  ctx.fillStyle = "#e89a3c"
  ctx.beginPath()
  ctx.moveTo(hx + 2.6 * lookRight, hy - 0.6)
  ctx.lineTo(hx + 5.6 * lookRight, hy + 0.3)
  ctx.lineTo(hx + 2.6 * lookRight, hy + 1.2)
  ctx.closePath()
  ctx.fill()

  return { cx: bx, cy: by - 26, rx: 24, ry: 34 }
}

function drawSamovarTable(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  highlighted: boolean,
  time: number,
): MailboxHit {
  // 1x1 square white-cloth reception table with boiling 2-tap cylindrical semaver, teapot, sugar, coffee & stacked cups
  const inset = 0.08
  const c0 = col + inset
  const c1 = col + 1 - inset
  const r0 = row + inset
  const r1 = row + 1 - inset
  const tableH = 22

  const fN = isoToScreen(c0, r0)
  const fE = isoToScreen(c1, r0)
  const fS = isoToScreen(c1, r1)
  const fW = isoToScreen(c0, r1)
  const tN = { x: fN.x, y: fN.y - tableH }
  const tE = { x: fE.x, y: fE.y - tableH }
  const tS = { x: fS.x, y: fS.y - tableH }
  const tW = { x: fW.x, y: fW.y - tableH }

  // 1. Floor shadow
  ctx.fillStyle = "rgba(10, 13, 22, 0.22)"
  ctx.beginPath()
  ctx.moveTo(fN.x + 5, fN.y + 3)
  ctx.lineTo(fE.x + 8, fE.y + 4)
  ctx.lineTo(fS.x + 6, fS.y + 4)
  ctx.lineTo(fW.x + 4, fW.y + 3)
  ctx.closePath()
  ctx.fill()

  // 2. Floor-length draped cream-linen tablecloth with pixel-art folds & gold hem trim
  ctx.fillStyle = "#ece4d5"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(tW.x, tW.y)
  ctx.lineTo(tS.x, tS.y)
  ctx.lineTo(fS.x, fS.y - 1)
  ctx.lineTo(fW.x, fW.y - 1)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#d2c6b2"
  ctx.beginPath()
  ctx.moveTo(tS.x, tS.y)
  ctx.lineTo(tE.x, tE.y)
  ctx.lineTo(fE.x, fE.y - 1)
  ctx.lineTo(fS.x, fS.y - 1)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Subtle gold embroidered border near cloth hem + woven pixel pleat shading
  ctx.strokeStyle = "#c9a255"
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(fW.x + 1, fW.y - 4)
  ctx.lineTo(fS.x, fS.y - 4)
  ctx.lineTo(fE.x - 1, fE.y - 4)
  ctx.stroke()

  for (const frac of [0.22, 0.48, 0.74]) {
    const lx = tW.x + (tS.x - tW.x) * frac
    const ly = tW.y + (tS.y - tW.y) * frac
    ctx.fillStyle = "rgba(122, 108, 88, 0.28)"
    ctx.fillRect(Math.round(lx), Math.round(ly + 3), 2, tableH - 7)
    ctx.fillStyle = "rgba(255, 252, 245, 0.45)"
    ctx.fillRect(Math.round(lx - 1.5), Math.round(ly + 3), 1.5, tableH - 7)

    const rx = tS.x + (tE.x - tS.x) * frac
    const ry = tS.y + (tE.y - tS.y) * frac
    ctx.fillStyle = "rgba(92, 80, 64, 0.28)"
    ctx.fillRect(Math.round(rx), Math.round(ry + 3), 2, tableH - 7)
  }

  // Warm linen square tabletop with subtle woven dither
  ctx.fillStyle = "#faf5ea"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(tN.x, tN.y)
  ctx.lineTo(tE.x, tE.y)
  ctx.lineTo(tS.x, tS.y)
  ctx.lineTo(tW.x, tW.y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Subtle inner burgundy-gold table runner accent
  const cx = (tN.x + tS.x) / 2
  const cy = (tN.y + tS.y) / 2
  ctx.strokeStyle = "rgba(184, 140, 64, 0.35)"
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(tN.x + (cx - tN.x) * 0.22, tN.y + (cy - tN.y) * 0.22)
  ctx.lineTo(tE.x + (cx - tE.x) * 0.22, tE.y + (cy - tE.y) * 0.22)
  ctx.lineTo(tS.x + (cx - tS.x) * 0.22, tS.y + (cy - tS.y) * 0.22)
  ctx.lineTo(tW.x + (cx - tW.x) * 0.22, tW.y + (cy - tW.y) * 0.22)
  ctx.closePath()
  ctx.stroke()

  // 3. Cylindrical 2-tap stainless-steel Turkish semaver (center-back of table)
  const sx = Math.round(cx - 1)
  const sy = Math.round(cy - 2)
  const sw = 15
  const sh = 19

  // Black base ring + drip tray
  ctx.fillStyle = "#242934"
  ctx.beginPath()
  ctx.ellipse(sx, sy + 1, sw / 2 + 1.5, 4.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // Cylindrical chrome body
  ctx.fillStyle = "#c4ccd8"
  ctx.fillRect(sx - sw / 2, sy - sh, sw, sh)
  ctx.fillStyle = "#eef3fa"
  ctx.fillRect(sx - sw / 2 + 2, sy - sh, 4, sh)
  ctx.fillStyle = "#8791a2"
  ctx.fillRect(sx + sw / 2 - 4, sy - sh, 4, sh)
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.1
  ctx.strokeRect(sx - sw / 2, sy - sh, sw, sh)

  // Bottom curved rim + top elliptical lid
  ctx.fillStyle = "#a4aebd"
  ctx.beginPath()
  ctx.ellipse(sx, sy, sw / 2, 3.2, 0, 0, Math.PI)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = "#dfe6f0"
  ctx.beginPath()
  ctx.ellipse(sx, sy - sh, sw / 2, 3.4, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Two black/chrome side taps (2 musluklu) + warm glowing indicator light
  ctx.fillStyle = "#1b202a"
  ctx.fillRect(sx - 5.5, sy - 6.5, 2.5, 4.5)
  ctx.fillRect(sx - 6.5, sy - 6.5, 4.2, 1.8)
  ctx.fillRect(sx + 3.0, sy - 6.5, 2.5, 4.5)
  ctx.fillRect(sx + 2.3, sy - 6.5, 4.2, 1.8)
  // Tiny pulsing warm amber pilot lamp on front of semaver
  const lampPulse = 0.72 + Math.sin(time * 4.5) * 0.28
  ctx.fillStyle = `rgba(255, 168, 56, ${lampPulse.toFixed(2)})`
  ctx.fillRect(sx - 1, sy - 11.5, 2, 2)

  // Matching stainless-steel teapot (demlik) perched on top of the semaver
  const ty = sy - sh - 1
  ctx.fillStyle = "#cfd7e2"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.ellipse(sx, ty - 4.5, 5.6, 4.8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Bright highlight on teapot
  ctx.fillStyle = "#f4f8ff"
  ctx.fillRect(sx - 3, ty - 7, 2.2, 4.5)
  // Teapot spout (left) & handle (right)
  ctx.strokeStyle = "#485160"
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(sx - 5, ty - 4)
  ctx.lineTo(sx - 9, ty - 7.5)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(sx + 5.5, ty - 4.5, 2.8, -Math.PI / 2, Math.PI / 2)
  ctx.stroke()
  // Lid knob
  ctx.fillStyle = "#1d222c"
  ctx.fillRect(sx - 1.2, ty - 10.6, 2.4, 2)

  // 4. Rising boiling steam wisps (kaynasın dursun!)
  for (let i = 0; i < 4; i++) {
    const phase = (time * 0.9 + i * 0.25) % 1
    const steamX = sx - 8 + Math.sin(time * 3.2 + i * 2.1) * 2.5 + i * 1.4
    const steamY = ty - 9 - phase * 18
    const alpha = Math.sin(phase * Math.PI) * 0.58
    const r = 1.8 + phase * 2.4
    ctx.fillStyle = `rgba(240, 245, 255, ${alpha.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(steamX, steamY, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 5. Stacked paper/foam cups (üst üste bardaklar) on front-left of table
  const cupX = Math.round(cx - 12)
  const cupY = Math.round(cy + 3)
  for (let s = 0; s < 4; s++) {
    const y = cupY - s * 2.4
    ctx.fillStyle = s % 2 === 0 ? "#ffffff" : "#eae6dc"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.8
    ctx.fillRect(cupX - 2.5, y - 3, 5, 3.2)
    ctx.strokeRect(cupX - 2.5, y - 3, 5, 3.2)
  }

  // 6. Coffee jar (kahve) + sugar bowl (şeker) on front-right of table
  const cofX = Math.round(cx + 10)
  const cofY = Math.round(cy + 2)
  // Coffee jar with dark brown contents & red lid
  ctx.fillStyle = "#4d2c19"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 0.8
  ctx.fillRect(cofX - 2.5, cofY - 6, 5, 6)
  ctx.strokeRect(cofX - 2.5, cofY - 6, 5, 6)
  ctx.fillStyle = "#c92b33"
  ctx.fillRect(cofX - 2.5, cofY - 7.5, 5, 1.8)
  ctx.strokeRect(cofX - 2.5, cofY - 7.5, 5, 1.8)

  // Sugar bowl (şekerlik) with white sugar cubes
  const sugX = Math.round(cx + 3)
  const sugY = Math.round(cy + 6)
  ctx.fillStyle = "#e8ecf2"
  ctx.beginPath()
  ctx.ellipse(sugX, sugY, 3.5, 2.2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(sugX - 2, sugY - 2, 1.8, 1.8)
  ctx.fillRect(sugX + 0.2, sugY - 2.2, 1.8, 1.8)

  if (highlighted) {
    ctx.strokeStyle = "#ffd192"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(tN.x, tN.y - 1)
    ctx.lineTo(tE.x + 1, tE.y)
    ctx.lineTo(tS.x, tS.y + 1)
    ctx.lineTo(tW.x - 1, tW.y)
    ctx.closePath()
    ctx.stroke()
  }

  return { cx, cy: cy - 10, rx: 28, ry: 34 }
}

function drawBistroTable(ctx: CanvasRenderingContext2D, col: number, row: number, time: number) {
  // Rich pixel-art draped cocktail/bistro table with linen pleats, satin bow, flowers, Turkish tea & treats!
  const c = isoToScreen(col + 0.5, row + 0.5)
  const bx = Math.round(c.x)
  const by = Math.round(c.y)
  const h = 30
  const variant = (col * 5 + row * 3) % 3

  // Layered ambient + directional floor shadow
  ctx.fillStyle = "rgba(10, 13, 22, 0.24)"
  ctx.beginPath()
  ctx.ellipse(bx + 5, by + 2.5, 15, 7.5, 0.14, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = "rgba(10, 13, 22, 0.16)"
  ctx.beginPath()
  ctx.ellipse(bx + 1, by + 2, 11.5, 5.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // Hourglass cream-linen cloth skirt (flared at top & bottom, cinched at waist)
  ctx.fillStyle = "#ede5d6"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(bx - 12.5, by - h + 3)
  ctx.quadraticCurveTo(bx - 4.2, by - h * 0.46, bx - 10.5, by)
  ctx.quadraticCurveTo(bx - 5, by + 3.5, bx, by + 4.4)
  ctx.quadraticCurveTo(bx + 5, by + 3.5, bx + 10.5, by)
  ctx.quadraticCurveTo(bx + 4.2, by - h * 0.46, bx + 12.5, by - h + 3)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Warm sunlit highlight on left drape + deeper shadow on right drape
  ctx.fillStyle = "rgba(255, 252, 244, 0.52)"
  ctx.beginPath()
  ctx.moveTo(bx - 11.5, by - h + 4)
  ctx.quadraticCurveTo(bx - 4.8, by - h * 0.46, bx - 9.2, by - 0.5)
  ctx.lineTo(bx - 4.5, by + 2.2)
  ctx.quadraticCurveTo(bx - 2.2, by - h * 0.46, bx - 5, by - h + 5)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = "rgba(122, 108, 90, 0.30)"
  ctx.beginPath()
  ctx.moveTo(bx + 1, by - h + 4)
  ctx.quadraticCurveTo(bx + 3.2, by - h * 0.46, bx + 2.2, by + 3.2)
  ctx.quadraticCurveTo(bx + 7, by + 2.6, bx + 10, by - 0.2)
  ctx.quadraticCurveTo(bx + 4.2, by - h * 0.46, bx + 11.8, by - h + 3.5)
  ctx.closePath()
  ctx.fill()

  // Pixel-art linen vertical drapery folds (dark groove + bright ridge pairs)
  const folds = [
    [-6.5, -2.8, -7.8],
    [-2.5, -1.0, -3.2],
    [2.0, 1.0, 2.8],
    [6.0, 2.8, 7.2],
  ]
  for (const [topX, midX, botX] of folds) {
    ctx.strokeStyle = "rgba(104, 92, 74, 0.42)"
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.moveTo(bx + topX, by - h + 6)
    ctx.quadraticCurveTo(bx + midX, by - h * 0.46, bx + botX, by + 1.5)
    ctx.stroke()
    ctx.strokeStyle = "rgba(255, 252, 245, 0.55)"
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(bx + topX - 1.1, by - h + 6)
    ctx.quadraticCurveTo(bx + midX - 1.1, by - h * 0.46, bx + botX - 1.1, by + 1.5)
    ctx.stroke()
  }

  // Subtle pixel-art woven hem dots along skirt bottom
  ctx.fillStyle = "rgba(182, 146, 82, 0.65)"
  for (let i = -8; i <= 8; i += 4) {
    const arcY = Math.round(by + 2.2 - (i * i) * 0.032)
    ctx.fillRect(bx + i, arcY, 2, 1.2)
  }

  // Cinched burgundy satin sash with gold trim + cute tied ribbon tails
  const wy = Math.round(by - h * 0.48)
  ctx.fillStyle = "#7a262f"
  ctx.fillRect(bx - 5.8, wy, 11.6, 3.2)
  ctx.fillStyle = "#e1bc74"
  ctx.fillRect(bx - 5.8, wy, 11.6, 0.8)
  ctx.fillRect(bx - 5.8, wy + 2.4, 11.6, 0.8)
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 0.8
  ctx.strokeRect(bx - 5.8, wy, 11.6, 3.2)
  // Small bow knot & fluttering tails on front-left of sash
  ctx.fillStyle = "#94323c"
  ctx.fillRect(bx - 3.4, wy + 2.5, 1.8, 3.6)
  ctx.fillRect(bx - 1.2, wy + 2.5, 1.8, 4.2)
  ctx.fillStyle = "#b03d48"
  ctx.fillRect(bx - 3.6, wy + 0.4, 4.4, 2.2)

  // Round isometric linen tabletop with subtle overhanging cloth rim
  ctx.fillStyle = "#e2d8c6"
  ctx.beginPath()
  ctx.ellipse(bx, by - h + 1.5, 14.8, 8.8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = "#fbf7ee"
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.ellipse(bx, by - h, 14.8, 8.6, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Delicate stitched linen edge ring on tabletop
  ctx.strokeStyle = "rgba(186, 152, 92, 0.38)"
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.ellipse(bx, by - h, 12.2, 6.8, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Centerpiece variation so every bistro feels cozy and hand-set!
  if (variant === 0) {
    // Tiny porcelain flower vase with red/gold blooms + cookies + 2 steaming teas
    const vx = bx - 6.5
    const vy = by - h - 2.2
    ctx.fillStyle = "#dce4ee"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.7
    ctx.fillRect(vx - 1.5, vy - 4.2, 3, 4.2)
    ctx.strokeRect(vx - 1.5, vy - 4.2, 3, 4.2)
    ctx.fillStyle = "#3c7c4a"
    ctx.fillRect(vx - 1.8, vy - 6.2, 3.6, 2.2)
    ctx.fillStyle = "#d93b48"
    ctx.fillRect(vx - 2.2, vy - 7.6, 2, 2)
    ctx.fillStyle = "#ffd166"
    ctx.fillRect(vx + 0.2, vy - 8.2, 2, 2)
  } else if (variant === 1) {
    // Small folded napkin holder + simit/pastry plate
    const nx = bx - 7.2
    const ny = by - h - 1.4
    ctx.fillStyle = "#f4efe6"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.7
    ctx.fillRect(nx - 2, ny - 3.5, 4, 3.5)
    ctx.strokeRect(nx - 2, ny - 3.5, 4, 3.5)
    ctx.fillStyle = "#7a262f"
    ctx.fillRect(nx - 2, ny - 1.4, 4, 1.4)
  } else {
    // Tiny warm brass tea-light candle / yellow flower bud
    const cx0 = bx - 6.8
    const cy0 = by - h - 2.0
    ctx.fillStyle = "#d4a84f"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.7
    ctx.fillRect(cx0 - 1.6, cy0 - 2.8, 3.2, 2.8)
    ctx.strokeRect(cx0 - 1.6, cy0 - 2.8, 3.2, 2.8)
    const flicker = 0.75 + Math.sin(time * 7 + col) * 0.25
    ctx.fillStyle = `rgba(255, 210, 96, ${flicker.toFixed(2)})`
    ctx.fillRect(cx0 - 0.8, cy0 - 4.8, 1.6, 2)
  }

  // Porcelain treat plate in center-left (cookies / simit / lokum)
  const plX = bx - 1.5
  const plY = by - h + 1.2
  ctx.fillStyle = "#ffffff"
  ctx.strokeStyle = "#9aa0ab"
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.ellipse(plX, plY, 5.4, 2.9, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  if (variant === 1) {
    // Golden sesame simit ring!
    ctx.strokeStyle = "#b8742a"
    ctx.lineWidth = 1.9
    ctx.beginPath()
    ctx.ellipse(plX, plY - 0.2, 2.8, 1.4, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = "#f7e3b5"
    ctx.fillRect(plX - 2.2, plY - 1.0, 1, 0.8)
    ctx.fillRect(plX + 1.2, plY - 0.8, 1, 0.8)
  } else {
    // 3 golden-brown cookies with chocolate chips (or lokum on variant 2)
    const treats = [
      [-2.0, -0.6],
      [1.7, -0.7],
      [0.0, 0.8],
    ]
    for (let i = 0; i < treats.length; i++) {
      const [ox, oy] = treats[i]
      ctx.fillStyle = variant === 2 ? (i === 1 ? "#e07b8a" : "#e5c26b") : "#c98b44"
      ctx.beginPath()
      ctx.ellipse(plX + ox, plY + oy, 1.8, 1.1, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = variant === 2 ? "#ffffff" : "#4d2b15"
      ctx.fillRect(plX + ox - 0.5, plY + oy - 0.4, 1, 1)
    }
  }

  // Two pinched Turkish tulip tea glasses (ince belli çay bardağı) on saucers with steam
  const cups = [
    [bx + 6.4, by - h - 1.4],
    [bx + 2.8, by - h + 3.4],
  ]
  for (let i = 0; i < cups.length; i++) {
    const [gx, gy] = cups[i]
    // Tiny saucer
    ctx.fillStyle = "#f0ebe1"
    ctx.strokeStyle = "#8a909c"
    ctx.lineWidth = 0.6
    ctx.beginPath()
    ctx.ellipse(gx, gy, 3.0, 1.5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    // Pinched amber-ruby tulip tea glass
    ctx.fillStyle = "#b83214"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.moveTo(gx - 1.6, gy - 4.4)
    ctx.quadraticCurveTo(gx - 0.9, gy - 2.2, gx - 1.7, gy - 0.2)
    ctx.lineTo(gx + 1.7, gy - 0.2)
    ctx.quadraticCurveTo(gx + 0.9, gy - 2.2, gx + 1.6, gy - 4.4)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    // Glass glint
    ctx.fillStyle = "rgba(255, 240, 210, 0.7)"
    ctx.fillRect(gx - 0.9, gy - 4.0, 0.7, 3.0)
    // Rising warm steam pixel
    const sp = (time * 0.85 + col * 0.3 + row * 0.2 + i * 0.5) % 1
    ctx.fillStyle = `rgba(255, 248, 236, ${(Math.sin(sp * Math.PI) * 0.48).toFixed(2)})`
    ctx.fillRect(gx - 0.5 + Math.sin(time * 3 + i) * 0.9, gy - 5.8 - sp * 6, 1.3, 1.3)
  }
}

function drawNpcSprite(
  ctx: CanvasRenderingContext2D,
  frontRig: NpcRig | undefined,
  backRig: NpcRig | undefined,
  x: number,
  y: number,
  facing: Facing,
  walking: boolean,
  walkPhase: number,
  time: number,
  phase: number,
  showBubble: boolean,
) {
  const isBack = facing === "ne" || facing === "nw"
  const rig = (isBack ? backRig : frontRig) ?? frontRig
  if (!rig) return

  const flip = facing === "sw" || facing === "nw" ? -1 : 1
  const targetH = 60
  const aspect = rig.w / rig.h
  const targetW = targetH * aspect
  const s = walking ? Math.sin(walkPhase) : 0
  const c = walking ? Math.cos(walkPhase) : 0
  const bob = walking ? -Math.abs(s) * 0.9 : Math.sin(time * 2.0 + phase) * 0.4

  const drawBody = (isShadow: boolean) => {
    const prevSmooth = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false

    if (!walking) {
      const src = isShadow ? rig.fullShadow : rig.full
      ctx.drawImage(src, Math.round(-targetW / 2), Math.round(-targetH + 4 + bob), Math.round(targetW), Math.round(targetH))
      ctx.imageSmoothingEnabled = prevSmooth
      return
    }

    drawRigWalk(ctx, rig, isShadow, targetW, targetH, walkPhase)
    ctx.imageSmoothingEnabled = prevSmooth
  }

  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))

  // Real projected silhouette shadow matching the exact articulated 2-leg stride
  ctx.save()
  ctx.globalAlpha = 0.26
  ctx.transform(flip, 0, 0.52, 0.28, 0, 2)
  drawBody(true)
  ctx.restore()

  ctx.save()
  ctx.scale(flip, 1)
  drawBody(false)
  ctx.restore()

  // Subtle contextual bubble ONLY when conversing in a group or admiring an artwork (never randomly in open space)
  if (showBubble) {
    const bx = flip < 0 ? -12 : 12
    const by = -targetH - 4 + Math.sin(time * 2.6 + phase) * 1.1
    ctx.fillStyle = "rgba(255, 250, 240, 0.92)"
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.roundRect(bx - 10, by - 7, 20, 12, 5)
    ctx.fill()
    ctx.stroke()
    const step = Math.floor(time * 2.4 + phase) % 3
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === step ? "#f6b81a" : "#6c7382"
      ctx.fillRect(bx - 5 + i * 4, by - 2.5, 2.2, 2.2)
    }
  }

  ctx.restore()
}

function drawHermesStatue(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  statueImg: HTMLImageElement | null,
  statueShadow: HTMLCanvasElement | null,
  highlighted: boolean,
): MailboxHit | null {
  if (!statueImg || !statueImg.complete || statueImg.naturalWidth === 0) return null
  const base = isoToScreen(col + 1, row + 1)
  const w = 50
  const h = w * (statueImg.naturalHeight / statueImg.naturalWidth)
  const bx = Math.round(base.x)
  const by = Math.round(base.y - 2)

  // Real projected angled marble statue shadow on the stone floor
  if (statueShadow) {
    ctx.save()
    ctx.translate(bx + 4, by - 4)
    ctx.globalAlpha = 0.24
    ctx.transform(1, 0.2, 0.55, 0.26, 0, 0)
    ctx.drawImage(statueShadow, -w / 2, -h, w, h)
    ctx.restore()
  }

  if (highlighted) {
    ctx.save()
    ctx.strokeStyle = "rgba(255, 209, 146, 0.85)"
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.ellipse(bx, by - 4, 18, 9, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  const prevSmooth = ctx.imageSmoothingEnabled
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(statueImg, Math.round(bx - w / 2), Math.round(by - h), Math.round(w), Math.round(h))
  ctx.imageSmoothingEnabled = prevSmooth
  return { cx: bx, cy: Math.round(by - h * 0.5), rx: 24, ry: Math.round(h * 0.52) }
}

function drawFloorWallShadow(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  wallNorth: boolean,
  wallWest: boolean,
) {
  if (!wallNorth && !wallWest) return
  const top = isoToScreen(col, row)
  const right = isoToScreen(col + 1, row)
  const left = isoToScreen(col, row + 1)
  ctx.fillStyle = "rgba(12, 14, 22, 0.22)"
  if (wallNorth) {
    ctx.beginPath()
    ctx.moveTo(top.x, top.y)
    ctx.lineTo(right.x, right.y)
    ctx.lineTo(right.x - 6, right.y + 4)
    ctx.lineTo(top.x - 6, top.y + 4)
    ctx.closePath()
    ctx.fill()
  }
  if (wallWest) {
    ctx.beginPath()
    ctx.moveTo(top.x, top.y)
    ctx.lineTo(left.x, left.y)
    ctx.lineTo(left.x + 6, left.y + 4)
    ctx.lineTo(top.x + 6, top.y + 4)
    ctx.closePath()
    ctx.fill()
  }
}

function buildWelcomeBannerCanvas(): HTMLCanvasElement {
  const W = 768
  const H = 168
  const canvas = document.createElement("canvas")
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d")!

  const padX = 14
  const topBase = 12
  const botBase = H - 14
  const pins = [padX + 16, W * 0.35, W * 0.65, W - padX - 16]

  // Natural gentle cloth wave (şile bezi pinned at 4 points, softly draped between pins)
  const topY = (x: number) => {
    let minD = 999
    for (const px of pins) minD = Math.min(minD, Math.abs(x - px))
    const swag = Math.min(1, minD / 115)
    return topBase + swag * swag * 4.5 + Math.sin(x * 0.045) * 0.8
  }
  const botY = (x: number) =>
    botBase + Math.sin(x * 0.032 + 0.8) * 2.6 + Math.cos(x * 0.085) * 1.1

  const traceCloth = (offsetY = 0) => {
    ctx.beginPath()
    ctx.moveTo(padX, topY(padX) + offsetY)
    for (let x = padX + 8; x <= W - padX; x += 8) {
      ctx.lineTo(x, topY(x) + offsetY)
    }
    ctx.lineTo(W - padX, botY(W - padX) + offsetY)
    for (let x = W - padX - 8; x >= padX; x -= 8) {
      ctx.lineTo(x, botY(x) + offsetY)
    }
    ctx.closePath()
  }

  // 1. Soft cast shadow onto the burgundy museum wall
  ctx.save()
  ctx.fillStyle = "rgba(18, 6, 8, 0.36)"
  ctx.translate(3, 5)
  traceCloth(0)
  ctx.fill()
  ctx.restore()

  // 2. Unbleached natural cream şile bezi cotton body
  ctx.save()
  traceCloth(0)
  const baseGrad = ctx.createLinearGradient(0, topBase, 0, botBase)
  baseGrad.addColorStop(0, "#f5edd9")
  baseGrad.addColorStop(0.5, "#efe4cd")
  baseGrad.addColorStop(1, "#e5d7bc")
  ctx.fillStyle = baseGrad
  ctx.fill()
  ctx.clip()

  // Signature şile bezi crinkled vertical gauze ripples
  for (let x = padX; x < W - padX; x += 14) {
    const wave = Math.sin(x * 0.13) * 0.5 + 0.5
    ctx.fillStyle =
      wave > 0.5
        ? `rgba(255, 250, 238, ${(0.12 + wave * 0.14).toFixed(2)})`
        : `rgba(142, 118, 86, ${(0.08 + (1 - wave) * 0.12).toFixed(2)})`
    ctx.beginPath()
    ctx.moveTo(x, topBase - 4)
    ctx.bezierCurveTo(x + 4, H * 0.33, x - 3, H * 0.66, x + 2, botBase + 6)
    ctx.lineTo(x + 9, botBase + 6)
    ctx.bezierCurveTo(x + 4, H * 0.66, x + 11, H * 0.33, x + 7, topBase - 4)
    ctx.closePath()
    ctx.fill()
  }

  // Fine woven cotton cross-hatch threads (şile bezi dokusu)
  ctx.fillStyle = "rgba(130, 108, 78, 0.11)"
  for (let y = topBase; y < botBase; y += 4) {
    ctx.fillRect(padX, y, W - padX * 2, 1)
  }
  ctx.fillStyle = "rgba(130, 108, 78, 0.09)"
  for (let x = padX; x < W - padX; x += 5) {
    ctx.fillRect(x, topBase, 1, botBase - topBase)
  }

  // Subtle top & bottom stitched linen hem lines
  ctx.strokeStyle = "rgba(138, 112, 78, 0.42)"
  ctx.lineWidth = 1.4
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  for (let x = padX + 8; x <= W - padX - 8; x += 12) {
    if (x === padX + 8) ctx.moveTo(x, topY(x) + 7)
    else ctx.lineTo(x, topY(x) + 7)
  }
  ctx.stroke()
  ctx.beginPath()
  for (let x = padX + 8; x <= W - padX - 8; x += 12) {
    if (x === padX + 8) ctx.moveTo(x, botY(x) - 7)
    else ctx.lineTo(x, botY(x) - 7)
  }
  ctx.stroke()
  ctx.setLineDash([])

  // 3. Handwritten exhibition typography with clear hierarchy
  const titleText = "Dönem Sonu Sergimize Hoş Geldiniz"
  const subText = "dijital medyada içerik tasarımı"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"

  // Primary course title — guaranteed single line with generous horizontal breathing room
  let titleSize = 54
  ctx.font = `700 ${titleSize}px 'Caveat', 'Bradley Hand', 'Segoe Script', 'Apple Chancery', cursive`
  while (ctx.measureText(titleText).width > W - padX * 2 - 56 && titleSize > 34) {
    titleSize -= 2
    ctx.font = `700 ${titleSize}px 'Caveat', 'Bradley Hand', 'Segoe Script', 'Apple Chancery', cursive`
  }
  ctx.fillStyle = "#231a14"
  ctx.fillText(titleText, W / 2, H * 0.41)

  // Delicate hand-drawn ink flourish between title and subtitle
  ctx.strokeStyle = "rgba(116, 86, 54, 0.55)"
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(W * 0.34, H * 0.59)
  ctx.quadraticCurveTo(W * 0.5, H * 0.56, W * 0.66, H * 0.59)
  ctx.stroke()

  // Secondary welcome line
  ctx.font = "500 35px 'Caveat', 'Bradley Hand', 'Segoe Script', 'Apple Chancery', cursive"
  ctx.fillStyle = "#4d3b2d"
  ctx.fillText(subText, W / 2, H * 0.74)

  ctx.restore()

  // Crisp subtle 8-bit outline around cloth edge
  traceCloth(0)
  ctx.strokeStyle = "#3a2b20"
  ctx.lineWidth = 1.8
  ctx.stroke()

  // 4 small brass hanging pins along the top edge
  for (const px of pins) {
    const py = topY(px) + 5
    ctx.fillStyle = "#d9ad54"
    ctx.strokeStyle = "#2b1d12"
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.arc(px, py, 3.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = "#fff5d2"
    ctx.fillRect(px - 1.3, py - 1.5, 1.4, 1.4)
  }

  return canvas
}

function drawWelcomeBannerSlice(
  ctx: CanvasRenderingContext2D,
  banner: HTMLCanvasElement,
  col: number,
  row: number,
) {
  // Spans East-facing wall at col = 23, row = 14..19 (6 tiles: 1 green + 5 burgundy, leaving 1 green left & 1 burgundy right)
  const totalTiles = 6
  const tileIdx = 19 - row // 0 at bottom-left (r=19) -> 5 at top-right (r=14)
  if (tileIdx < 0 || tileIdx >= totalTiles) return

  const p0 = isoToScreen(col + 1, row + 1)
  const p1 = isoToScreen(col + 1, row)
  const topY = -WALL_H + 8
  const botY = -WALL_H + 54

  const tl = { x: p0.x, y: p0.y + topY }
  const tr = { x: p1.x, y: p1.y + topY }
  const bl = { x: p0.x, y: p0.y + botY }

  const sliceW = banner.width / totalTiles
  const sx = tileIdx * sliceW
  const drawW = tileIdx < totalTiles - 1 ? sliceW + 1.5 : sliceW

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.transform(
    (tr.x - tl.x) / sliceW,
    (tr.y - tl.y) / sliceW,
    (bl.x - tl.x) / banner.height,
    (bl.y - tl.y) / banner.height,
    tl.x,
    tl.y,
  )
  ctx.drawImage(banner, sx, 0, drawW, banner.height, 0, 0, drawW, banner.height)
  ctx.restore()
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

  const uA = 0.16
  const uB = 0.84
  const topY = -WALL_H + 10
  const botY = -WALL_H + 49

  const tl = { x: p0.x + ux * uA, y: p0.y + uy * uA + topY }
  const tr = { x: p0.x + ux * uB, y: p0.y + uy * uB + topY }
  const br = { x: p0.x + ux * uB, y: p0.y + uy * uB + botY }
  const bl = { x: p0.x + ux * uA, y: p0.y + uy * uA + botY }

  const cx = (tl.x + br.x) / 2
  const cy = (tl.y + br.y) / 2

  // Warm museum spotlight cone above every active exhibition panel
  const pulse = slot.show
    ? 0.26 + Math.sin(time * 2 + slot.index) * 0.04
    : 0.16 + Math.sin(time * 1.6 + slot.index) * 0.03
  const grad = ctx.createLinearGradient(cx, tl.y - 8, cx, bl.y + 10)
  grad.addColorStop(0, `rgba(255, 224, 155, ${highlighted ? 0.52 : pulse})`)
  grad.addColorStop(1, "rgba(255, 224, 155, 0)")
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(cx - 4, tl.y - 6)
  ctx.lineTo(cx + 4, tl.y - 6)
  ctx.lineTo(br.x + 7, br.y + 5)
  ctx.lineTo(bl.x - 7, bl.y + 5)
  ctx.closePath()
  ctx.fill()

  // Brass gallery lamp bar
  ctx.fillStyle = "#f2cb7a"
  ctx.fillRect(Math.round((tl.x + tr.x) / 2 - 5), Math.round((tl.y + tr.y) / 2 - 6), 10, 3)

  // Gilded outer frame with crisp 8-bit outline (all 40 panels active)
  ctx.fillStyle = highlighted ? "#ffe5a3" : "#d9b15f"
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

  // Skewed inner poster or active "PROJE N" exhibition plaque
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
  } else if (img && img.complete && img.naturalWidth > 0) {
    ctx.fillStyle = "#000000"
    ctx.fillRect(0, 0, 100, 100)
    const ar = img.naturalWidth / img.naturalHeight
    const dh = 100 / ar
    ctx.drawImage(img, 0, (100 - dh) / 2, 100, dh)
  } else {
    ctx.fillStyle = "#161d2b"
    ctx.fillRect(0, 0, 100, 100)
    ctx.strokeStyle = "rgba(255, 209, 146, 0.55)"
    ctx.lineWidth = 5
    ctx.strokeRect(8, 8, 84, 84)
    ctx.fillStyle = "rgba(255, 209, 146, 0.8)"
    ctx.font = "bold 16px monospace"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText("PROJE", 50, 38)
    ctx.fillStyle = "#fff5d6"
    ctx.font = "bold 30px Georgia, serif"
    ctx.fillText(String(slot.index + 1), 50, 68)
  }
  ctx.restore()

  if (highlighted) {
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

function drawLinkedinFrameOnWall(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  highlighted: boolean,
  time: number,
): MailboxHit {
  const bottom = isoToScreen(col + 1, row + 1)
  const right = isoToScreen(col + 1, row)
  const p0 = bottom
  const p1 = right
  const ux = p1.x - p0.x
  const uy = p1.y - p0.y
  const uA = 0.14
  const uB = 0.86
  const topY = -WALL_H + 10
  const botY = -WALL_H + 49

  const tl = { x: p0.x + ux * uA, y: p0.y + uy * uA + topY }
  const tr = { x: p0.x + ux * uB, y: p0.y + uy * uB + topY }
  const br = { x: p0.x + ux * uB, y: p0.y + uy * uB + botY }
  const bl = { x: p0.x + ux * uA, y: p0.y + uy * uA + botY }

  const cx = (tl.x + br.x) / 2
  const cy = (tl.y + br.y) / 2

  // Warm museum spotlight cone above the LinkedIn frame
  const pulse = 0.24 + Math.sin(time * 2.2) * 0.04
  const grad = ctx.createLinearGradient(cx, tl.y - 8, cx, bl.y + 10)
  grad.addColorStop(0, `rgba(130, 198, 255, ${highlighted ? 0.56 : pulse})`)
  grad.addColorStop(1, "rgba(130, 198, 255, 0)")
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(cx - 4, tl.y - 6)
  ctx.lineTo(cx + 4, tl.y - 6)
  ctx.lineTo(br.x + 7, br.y + 5)
  ctx.lineTo(bl.x - 7, bl.y + 5)
  ctx.closePath()
  ctx.fill()

  // Brass gallery lamp bar
  ctx.fillStyle = "#f2cb7a"
  ctx.fillRect(Math.round((tl.x + tr.x) / 2 - 5), Math.round((tl.y + tr.y) / 2 - 6), 10, 3)

  // Gilded outer frame with crisp outline
  ctx.fillStyle = highlighted ? "#ffe5a3" : "#d9b15f"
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

  // Skewed inner 100x100 LinkedIn plaque
  const pad = 2.4
  const itl = { x: tl.x + (tr.x - tl.x) * 0.11, y: tl.y + (tr.y - tl.y) * 0.11 + pad }
  const itr = { x: tr.x - (tr.x - tl.x) * 0.11, y: tr.y - (tr.y - tl.y) * 0.11 + pad }
  const ibl = { x: bl.x + (br.x - bl.x) * 0.11, y: bl.y + (br.y - bl.y) * 0.11 - pad }

  ctx.save()
  ctx.transform(
    (itr.x - itl.x) / 100,
    (itr.y - itl.y) / 100,
    (ibl.x - itl.x) / 100,
    (ibl.y - itl.y) / 100,
    itl.x,
    itl.y,
  )
  const bg = ctx.createLinearGradient(0, 0, 0, 100)
  bg.addColorStop(0, "#0a66c2")
  bg.addColorStop(1, "#004182")
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 100, 100)

  // Crisp inner white border
  ctx.strokeStyle = "rgba(255,255,255,0.28)"
  ctx.lineWidth = 4
  ctx.strokeRect(6, 6, 88, 88)

  // Iconic LinkedIn "in" rounded square badge
  ctx.fillStyle = "#ffffff"
  ctx.beginPath()
  ctx.roundRect(22, 16, 56, 48, 10)
  ctx.fill()
  ctx.fillStyle = "#0a66c2"
  ctx.font = "900 36px -apple-system, BlinkMacSystemFont, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("in", 50, 42)

  // Subtle monogram underneath
  ctx.fillStyle = "#ffffff"
  ctx.font = "bold 12px monospace"
  ctx.fillText("ATB", 50, 81)
  ctx.restore()

  if (highlighted) {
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

  return { cx, cy, rx: 22, ry: 25 }
}

const NPC_DIALOGUES: Record<string, { speaker: "player" | "npc"; text: string }[][]> = {
  "faculty-01": [
    [
      { speaker: "player", text: "Hocam, Don Kişot: Gerçeğin Peşinde'yi okudum!" },
      { speaker: "npc", text: "Nasıl buldun? Don Kişot ve Sancho bu kez günümüze geldiler." },
      { speaker: "player", text: "Kurtuba'daki o gizemli karşılaşma çok etkileyiciydi." },
      { speaker: "npc", text: "Modern dünyanın vaatleri arasında hakikati arıyorlar." },
      { speaker: "npc", text: "Ben birkaç esere daha bakayım, sonra görüşürüz!" },
    ],
    [
      { speaker: "player", text: "Hocam, kitaptaki yarı yanmış günlük fikrine bayıldım." },
      { speaker: "npc", text: "Sancho'nun efendisinden gizli notları bambaşka bir gerçek saklıyor." },
      { speaker: "player", text: "Sanat, kimlik ve delilik çizgisi çok düşündürdü." },
      { speaker: "npc", text: "Gerçeğin peşine düşmek biraz Don Kişot cesareti ister." },
      { speaker: "npc", text: "Eserleri incelemeye devam edeyim, sergiyi gezerken görüşürüz!" },
    ],
    [
      { speaker: "npc", text: "Hoş geldin! Öğrencilerin dikey işleri harika olmuş, değil mi?" },
      { speaker: "player", text: "Gerçekten çok yaratıcı işler var hocam, tek tek izliyorum." },
      { speaker: "npc", text: "Yeni medyada hikâye anlatıcılığı bambaşka bir yere gidiyor." },
      { speaker: "npc", text: "Ben diğer salondaki eserlere de göz atayım, sonra görüşürüz!" },
    ],
    [
      { speaker: "npc", text: "Sergide tekrar karşılaştık, hangi bölümü gezdin?" },
      { speaker: "player", text: "Az önce mavi ve yeşil salonları dolaştım hocam." },
      { speaker: "npc", text: "Her köşede farklı bir ritim ve emek var, çok sevindim." },
      { speaker: "npc", text: "Ben eserleri incelemeye devam edeyim, görüşmek üzere!" },
    ],
  ],
  "faculty-02": [
    [
      { speaker: "player", text: "Hocam, Zamanın Ustaları belgeselinizi çok beğendim!" },
      { speaker: "npc", text: "Çok teşekkür ederim! Bitlis'in kadim zanaatlarını kaydetmek özeldi." },
      { speaker: "player", text: "Baston ustası Cumali Birol'un sahneleri çok etkileyiciydi." },
      { speaker: "npc", text: "Evet, o ellerde yılların hafızası yaşıyor." },
      { speaker: "npc", text: "Ben sergiyi gezmeye devam edeyim, sonra görüşürüz!" },
    ],
    [
      { speaker: "npc", text: "Festival ödüllerini duymuşsundur, çok güzel dönüşler alıyoruz." },
      { speaker: "player", text: "Tebrikler hocam! Sofya'dan ve uluslararası jürilerden ödüller gelmiş." },
      { speaker: "npc", text: "Ahlat taşı ve harik ustalarının emeği izleyicide karşılık buldu." },
      { speaker: "npc", text: "Eserlere biraz daha göz atayım, görüşmek üzere!" },
    ],
    [
      { speaker: "player", text: "Zamanın Ustaları'nın AKM galası nasıl geçti hocam?" },
      { speaker: "npc", text: "Salon çok sıcaktı, Ömer Yıldırım ve Adem Yeşilay'la güzel bir ekip olduk." },
      { speaker: "player", text: "Üçlemenin devamını da merakla bekliyoruz." },
      { speaker: "npc", text: "Yeni hikâyeler yolda, ben şimdilik salonlara bakayım, görüşürüz!" },
    ],
    [
      { speaker: "npc", text: "Merhaba! Öğrencilerin dikey filmlerini nasıl buldun?" },
      { speaker: "player", text: "Çok samimi ve tempolu işler çıkmış hocam." },
      { speaker: "npc", text: "Kısa biçimde duygusal iz bırakmak gerçekten ustalık istiyor." },
      { speaker: "npc", text: "Ben diğer eserlere de uğrayayım, serginin tadını çıkar!" },
    ],
  ],
}

function drawChatBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  isDean: boolean,
  time: number,
) {
  ctx.save()
  ctx.font = "600 10.5px -apple-system, BlinkMacSystemFont, sans-serif"
  const maxW = 164
  const words = text.split(" ")
  const lines: string[] = []
  let cur = ""
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur)
      cur = w
    } else {
      cur = test
    }
  }
  if (cur) lines.push(cur)

  let textW = 0
  for (const ln of lines) textW = Math.max(textW, ctx.measureText(ln).width)
  const padX = 10
  const padY = 7
  const lineH = 13.5
  const bw = Math.ceil(textW + padX * 2)
  const bh = Math.ceil(lines.length * lineH + padY * 2)
  const floatY = Math.sin(time * 2.8) * 1.4
  const bx = Math.round(x - bw / 2)
  const by = Math.round(y - bh - 10 + floatY)

  // Soft shadow
  ctx.fillStyle = "rgba(10, 13, 22, 0.28)"
  ctx.beginPath()
  ctx.roundRect(bx + 1.5, by + 2.5, bw, bh, 10)
  ctx.fill()

  // Bubble fill & crisp border
  ctx.fillStyle = isDean ? "rgba(255, 250, 238, 0.97)" : "rgba(240, 247, 255, 0.97)"
  ctx.strokeStyle = isDean ? "#c7952a" : "#4b8ad6"
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(bx, by, bw, bh, 10)
  ctx.fill()
  ctx.stroke()

  // Little downward pointer tail
  const tx = Math.round(x)
  const ty = by + bh
  ctx.fillStyle = isDean ? "rgba(255, 250, 238, 0.97)" : "rgba(240, 247, 255, 0.97)"
  ctx.beginPath()
  ctx.moveTo(tx - 5, ty - 1)
  ctx.lineTo(tx, ty + 6)
  ctx.lineTo(tx + 5, ty - 1)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(tx - 5, ty)
  ctx.lineTo(tx, ty + 6)
  ctx.lineTo(tx + 5, ty)
  ctx.stroke()

  // Text lines
  ctx.fillStyle = "#181b24"
  ctx.textAlign = "center"
  ctx.textBaseline = "top"
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], bx + bw / 2, by + padY + i * lineH)
  }
  ctx.restore()
}

export function Gallery({
  shows,
  likeCounts,
  commentCounts,
  isAdmin = false,
  onLikeCountChange,
  onCommentCountChange,
  onWatch,
  onExit,
}: GalleryProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const initialLikesRef = useRef(likeCounts)
  const map = useMemo(() => buildMuseumMap(shows, initialLikesRef.current), [shows])

  const playerRef = useRef({
    col: SPAWN.col,
    row: SPAWN.row,
    facing: "se" as Facing,
    dist: 0,
    idleTime: 0,
    path: [] as { col: number; row: number }[],
    pendingSlot: null as PanelSlot | null,
    pendingMailbox: false,
    pendingSamovar: false,
    pendingHermes: false,
    pendingLinkedin: false,
    targetMarker: null as { col: number; row: number; ttl: number } | null,
  })
  const cameraRef = useRef({
    x: isoToScreen(SPAWN.col, SPAWN.row).x,
    y: isoToScreen(SPAWN.col, SPAWN.row).y - 14,
  })
  const keysRef = useRef(new Set<string>())
  const joystickRef = useRef({
    pointerId: -1,
    originX: 0,
    originY: 0,
    currX: 0,
    currY: 0,
    active: false,
    vx: 0,
    vy: 0,
    strength: 0,
    downWx: 0,
    downWy: 0,
  })
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef({ active: false, startDist: 0, startZoom: 1.05 })
  const zoomRef = useRef(1.05)
  const hitBoxesRef = useRef<HitBox[]>([])
  const mailboxHitRef = useRef<MailboxHit | null>(null)
  const hoverMailboxRef = useRef(false)
  const nearMailboxRef = useRef(false)
  const samovarHitRef = useRef<MailboxHit | null>(null)
  const hoverSamovarRef = useRef(false)
  const nearSamovarRef = useRef(false)
  const hermesHitRef = useRef<MailboxHit | null>(null)
  const hoverHermesRef = useRef(false)
  const nearHermesRef = useRef(false)
  const linkedinHitRef = useRef<MailboxHit | null>(null)
  const hoverLinkedinRef = useRef(false)
  const nearLinkedinRef = useRef(false)
  const teaRef = useRef({
    sipsLeft: 0,
    sipping: 0,
    autoSipCooldown: 0,
    toastText: "",
    toastTtl: 0,
  })
  const npcChatRef = useRef<{
    activeKey: string | null
    step: number
    timer: number
    state: Record<string, { convIdx: number; cooldown: number }>
  }>({
    activeKey: null,
    step: 0,
    timer: 0,
    state: {
      "faculty-01": { convIdx: 0, cooldown: 0 },
      "faculty-02": { convIdx: 0, cooldown: 0 },
    },
  })
  const imagesRef = useRef<Record<string, HTMLImageElement>>({})
  const frontAvatarRef = useRef<HTMLImageElement | null>(null)
  const backAvatarRef = useRef<HTMLImageElement | null>(null)
  const frontShadowRef = useRef<HTMLCanvasElement | null>(null)
  const backShadowRef = useRef<HTMLCanvasElement | null>(null)
  const frontAvatarRigRef = useRef<NpcRig | null>(null)
  const backAvatarRigRef = useRef<NpcRig | null>(null)
  const ticaretLogoRef = useRef<HTMLImageElement | null>(null)
  const campusImgRef = useRef<HTMLImageElement | null>(null)
  const campusShadowRef = useRef<HTMLCanvasElement | null>(null)
  const hermesImgRef = useRef<HTMLImageElement | null>(null)
  const hermesShadowRef = useRef<HTMLCanvasElement | null>(null)
  const placeholderImgRef = useRef<HTMLImageElement | null>(null)
  const npcImgsRef = useRef<Record<string, HTMLImageElement>>({})
  const npcRigsRef = useRef<Record<string, NpcRig>>({})
  const npcsRef = useRef<NpcAgent[]>([])
  const welcomeBannerRef = useRef<HTMLCanvasElement | null>(null)
  const texturesRef = useRef<MuseumTexturePack | null>(null)
  const hoverIdRef = useRef<number | null>(null)
  const gbSwipeRef = useRef<{ x: number; y: number } | null>(null)

  const [activeWing, setActiveWing] = useState<WingId>("atrium")
  const [selected, setSelected] = useState<PanelSlot | null>(null)
  const [reelCommentsOpen, setReelCommentsOpen] = useState(false)
  const [reelInfoOpen, setReelInfoOpen] = useState(false)
  const [reelAudioHud, setReelAudioHud] = useState<"on" | "off" | null>(null)
  const [reelHeartBurst, setReelHeartBurst] = useState(0)
  const [reelLikedIds, setReelLikedIds] = useState<string[]>([])
  const [reelDragX, setReelDragX] = useState(0)
  const [reelDragY, setReelDragY] = useState(0)
  const [reelDismissX, setReelDismissX] = useState<number | null>(null)
  const [reelSpeed2x, setReelSpeed2x] = useState(false)
  const [reelLocked2x, setReelLocked2x] = useState(false)
  const [reelElapsed, setReelElapsed] = useState(0)
  const [reelDuration, setReelDuration] = useState(0)
  const [reelLeaving, setReelLeaving] = useState<{
    key: string
    poster: string
    title: string
    creators: string
    dir: number
    startY: number
  } | null>(null)
  const [reelEnterFrom, setReelEnterFrom] = useState<number | null>(null)
  const [reelDir, setReelDir] = useState(1)
  const reelSwipeRef = useRef({ active: false, x0: 0, y0: 0, t0: 0, axis: "" as "" | "x" | "y" })
  const reelWheelRef = useRef(0)
  const reelLeaveTimerRef = useRef(0)
  const reelDismissTimerRef = useRef(0)
  const reelHoldTimerRef = useRef(0)
  const reelIs2xRef = useRef(false)
  const reelLocked2xRef = useRef(false)
  const reelSkipTapRef = useRef(0)
  const reelAudioTimerRef = useRef(0)
  const reelHeartTimerRef = useRef(0)
  const exhibitedSlots = useMemo(() => map.slots.filter((sl) => Boolean(sl.show)), [map.slots])

  function stopReel2x() {
    clearTimeout(reelHoldTimerRef.current)
    if (!reelIs2xRef.current) return false
    reelIs2xRef.current = false
    const keep = reelLocked2xRef.current
    setReelSpeed2x(keep)
    if (reelVideoRef.current) reelVideoRef.current.playbackRate = keep ? 2 : 1
    return true
  }

  function unlockReel2x() {
    reelLocked2xRef.current = false
    reelIs2xRef.current = false
    setReelLocked2x(false)
    setReelSpeed2x(false)
    if (reelVideoRef.current) reelVideoRef.current.playbackRate = 1
  }

  function closeReel(dismissOffset?: number) {
    clearTimeout(reelHoldTimerRef.current)
    clearTimeout(reelDismissTimerRef.current)
    reelIs2xRef.current = false
    setReelCommentsOpen(false)
    setReelInfoOpen(false)
    if (typeof dismissOffset === "number") {
      setReelDismissX(dismissOffset)
      reelDismissTimerRef.current = window.setTimeout(() => {
        setReelDismissX(null)
        setReelDragX(0)
        setReelDragY(0)
        setReelLeaving(null)
        setReelEnterFrom(null)
        setSelected(null)
      }, 200)
      return
    }
    setReelDismissX(null)
    setReelDragX(0)
    setReelDragY(0)
    setReelLeaving(null)
    setReelEnterFrom(null)
    setSelected(null)
  }

  function stepReel(delta: number, startOffset = 0) {
    if (!selected || !exhibitedSlots.length) return
    const curIdx = exhibitedSlots.findIndex((sl) => sl.index === selected.index)
    const nextIdx = curIdx >= 0 ? (curIdx + delta + exhibitedSlots.length) % exhibitedSlots.length : 0
    const nextSlot = exhibitedSlots[nextIdx]
    if (!nextSlot || !nextSlot.show) return
    if (selected.show && nextSlot.index !== selected.index) {
      const curShow = selected.show
      const curCreators =
        curShow.members && curShow.members.length
          ? curShow.members.map((m) => (m.last && m.last !== "-" ? `${m.first} ${m.last}` : m.first)).join(" & ")
          : curShow.crew.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join(" & ")
      clearTimeout(reelLeaveTimerRef.current)
      setReelLeaving({
        key: `${curShow.id}-${Date.now()}`,
        poster: urlFor(curShow, 0),
        title: curShow.title,
        creators:
          curCreators.toLocaleLowerCase("tr-TR") !== curShow.title.toLocaleLowerCase("tr-TR") ? curCreators : "",
        dir: delta,
        startY: startOffset,
      })
      setReelDir(delta)
      setReelEnterFrom(startOffset)
      reelLeaveTimerRef.current = window.setTimeout(() => {
        setReelLeaving(null)
        setReelEnterFrom(null)
      }, 360)
    }
    clearTimeout(reelHoldTimerRef.current)
    reelIs2xRef.current = false
    const keep2x = reelLocked2xRef.current
    setReelSpeed2x(keep2x)
    setReelCommentsOpen(false)
    setReelInfoOpen(false)
    setReelDragX(0)
    setReelDragY(0)
    setReelElapsed(0)
    setReelDuration(0)
    setSelected(nextSlot)
    const v = reelVideoRef.current
    if (v) {
      const nextSrc = urlFor(nextSlot.show, 1)
      v.poster = urlFor(nextSlot.show, 0)
      if (v.getAttribute("src") !== nextSrc) v.src = nextSrc
      v.muted = reelMuted
      v.playbackRate = keep2x ? 2 : 1
      v.play().catch(() => {})
    }
  }
  const [reelMuted, setReelMuted] = useState(false)
  const [reelPaused, setReelPaused] = useState(false)
  const reelVideoRef = useRef<HTMLVideoElement | null>(null)
  const [nearby, setNearby] = useState<PanelSlot | null>(null)
  const [hoveredSlot, setHoveredSlot] = useState<PanelSlot | null>(null)
  const [hoverMailbox, setHoverMailbox] = useState(false)
  const [nearMailbox, setNearMailbox] = useState(false)
  const [hoverSamovar, setHoverSamovar] = useState(false)
  const [nearSamovar, setNearSamovar] = useState(false)
  const [hoverHermes, setHoverHermes] = useState(false)
  const [nearHermes, setNearHermes] = useState(false)
  const [hermesOpen, setHermesOpen] = useState(false)
  const [nearLinkedin, setNearLinkedin] = useState(false)
  const [linkedinOpen, setLinkedinOpen] = useState(false)
  const [hasTea, setHasTea] = useState(false)
  const [mailboxOpen, setMailboxOpen] = useState(false)
  const [notes, setNotes] = useState<GuestbookNote[]>([])
  const [notesLoading, setNotesLoading] = useState(false)
  const [noteAuthor, setNoteAuthor] = useState("")
  const [noteText, setNoteText] = useState("")
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteStatus, setNoteStatus] = useState("")
  const [likedNotes, setLikedNotes] = useState<string[]>([])
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [replyAuthor, setReplyAuthor] = useState("")
  const [replyText, setReplyText] = useState("")
  const [replyBusy, setReplyBusy] = useState(false)

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("916-gb-likes") || "[]")
      if (Array.isArray(saved)) setLikedNotes(saved)
    } catch {
      // ignore
    }
    try {
      const savedLikes = JSON.parse(localStorage.getItem("916-likes") || "[]")
      if (Array.isArray(savedLikes)) setReelLikedIds(savedLikes)
    } catch {
      // ignore
    }
    try {
      const savedName = JSON.parse(localStorage.getItem("916-student-name") || "null")
      if (typeof savedName === "string" && savedName.trim()) {
        setNoteAuthor((prev) => prev || savedName.trim())
        setReplyAuthor((prev) => prev || savedName.trim())
      }
    } catch {
      // ignore
    }
    return () => {
      clearTimeout(reelAudioTimerRef.current)
      clearTimeout(reelHeartTimerRef.current)
      clearTimeout(reelLeaveTimerRef.current)
    }
  }, [])

  async function toggleNoteLike(id: string) {
    const already = likedNotes.includes(id)
    const delta: 1 | -1 = already ? -1 : 1
    const nextLiked = already ? likedNotes.filter((x) => x !== id) : [...likedNotes, id]
    setLikedNotes(nextLiked)
    try {
      localStorage.setItem("916-gb-likes", JSON.stringify(nextLiked))
    } catch {
      // ignore
    }
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, likes: Math.max(0, (n.likes ?? 0) + delta) } : n)),
    )
    try {
      const res = await fetch("/api/guestbook", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, delta }),
      })
      if (res.ok) {
        const json = (await res.json()) as { id: string; likes: number }
        setNotes((prev) => prev.map((n) => (n.id === json.id ? { ...n, likes: json.likes } : n)))
      }
    } catch {
      // ignore
    }
  }

  async function submitReply(ev: FormEvent, parentId: string) {
    ev.preventDefault()
    const msg = replyText.trim()
    if (msg.length < 2 || replyBusy) return
    setReplyBusy(true)
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          author: replyAuthor.trim() || noteAuthor.trim(),
          message: msg,
          parentId,
        }),
      })
      const json = (await res.json()) as { note?: GuestbookNote }
      if (res.ok && json.note) {
        setNotes((prev) => [...prev, json.note!])
        setReplyText("")
        setReplyingTo(null)
        setActiveNoteId(parentId)
      }
    } catch {
      // ignore
    } finally {
      setReplyBusy(false)
    }
  }

  async function loadGuestbook() {
    setNotesLoading(true)
    try {
      const res = await fetch("/api/guestbook", { cache: "no-store" })
      if (res.ok) {
        const json = (await res.json()) as { notes?: GuestbookNote[] }
        setNotes(json.notes ?? [])
      }
    } catch {
      // ignore transient network errors
    } finally {
      setNotesLoading(false)
    }
  }

  function openMailbox() {
    setSelected(null)
    try {
      const savedName = JSON.parse(localStorage.getItem("916-student-name") || "null")
      if (typeof savedName === "string" && savedName.trim()) {
        setNoteAuthor((prev) => prev || savedName.trim())
        setReplyAuthor((prev) => prev || savedName.trim())
      }
    } catch {
      // ignore
    }
    setMailboxOpen(true)
    setNoteStatus("")
    void loadGuestbook()
  }

  async function submitGuestbookNote(ev: FormEvent) {
    ev.preventDefault()
    const msg = noteText.trim()
    if (msg.length < 2 || noteBusy) return
    setNoteBusy(true)
    setNoteStatus("")
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author: noteAuthor.trim(), message: msg }),
      })
      const json = (await res.json()) as { note?: GuestbookNote; error?: string }
      if (!res.ok || !json.note) {
        setNoteStatus(json.error || "Not gönderilemedi.")
      } else {
        setNotes((prev) => [json.note!, ...prev])
        setNoteText("")
        setNoteStatus("Notun güvercinle hatıra defterine bırakıldı!")
      }
    } catch {
      setNoteStatus("Bağlantı hatası, lütfen tekrar dene.")
    } finally {
      setNoteBusy(false)
    }
  }

  useEffect(() => {
    if (!frontAvatarRef.current) {
      const avF = new Image()
      avF.onload = () => {
        frontShadowRef.current = makeSilhouette(avF)
        frontAvatarRigRef.current = buildNpcRig(avF, {
          cropW: AVATAR_CELL,
          cropH: AVATAR_CELL,
          hipRatio: 94 / AVATAR_CELL,
          kneeRatio: 122 / AVATAR_CELL,
        })
      }
      avF.src = "/avatar-front.png"
      frontAvatarRef.current = avF
    }
    if (!backAvatarRef.current) {
      const avB = new Image()
      avB.onload = () => {
        backShadowRef.current = makeSilhouette(avB)
        backAvatarRigRef.current = buildNpcRig(avB, {
          cropW: AVATAR_CELL,
          cropH: AVATAR_CELL,
          hipRatio: 94 / AVATAR_CELL,
          kneeRatio: 122 / AVATAR_CELL,
        })
      }
      avB.src = "/avatar-back.png"
      backAvatarRef.current = avB
    }
    if (!ticaretLogoRef.current) {
      const logo = new Image()
      logo.src = "/ticaret-mark.png"
      ticaretLogoRef.current = logo
    }
    if (!campusImgRef.current) {
      const cm = new Image()
      cm.onload = () => {
        campusShadowRef.current = makeSilhouette(cm)
      }
      cm.src = "/campus-diorama.png"
      campusImgRef.current = cm
    }
    if (!placeholderImgRef.current) {
      const ph = new Image()
      ph.src = "/buraya-bakarlar.jpg"
      placeholderImgRef.current = ph
    }
    if (!hermesImgRef.current) {
      const hm = new Image()
      hm.onload = () => {
        hermesShadowRef.current = makeSilhouette(hm)
      }
      hm.src = "/hermes-statue.png"
      hermesImgRef.current = hm
    }
    // Load all 24 anonymous faculty & leadership front + back sprites (full 4-direction support like main avatar!)
    for (let i = 1; i <= 24; i++) {
      const pad = String(i).padStart(2, "0")
      for (const key of [`faculty-${pad}`, `faculty-back-${pad}`]) {
        if (!npcImgsRef.current[key]) {
          const im = new Image()
          im.onload = () => {
            npcRigsRef.current[key] = buildNpcRig(im)
          }
          im.src = `/npcs/${key}.png?v=4`
          npcImgsRef.current[key] = im
        }
      }
    }
    if (npcsRef.current.length === 0) {
      const shuffle = <T,>(arr: T[]): T[] => {
        const a = [...arr]
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          const tmp = a[i]
          a[i] = a[j]
          a[j] = tmp
        }
        return a
      }

      const facultyIds = shuffle(Array.from({ length: 24 }, (_, i) => i + 1))
      const agents: NpcAgent[] = []

      // Pool of quiet 2-3 person conversation clusters across the museum — randomly sampled each visit
      const chatClusters: [number, number, Facing][][] = shuffle([
        [
          [13.6, 16.3, "se"],
          [14.7, 15.9, "sw"],
          [14.1, 17.0, "ne"],
        ],
        [
          [14.8, 7.4, "se"],
          [15.9, 7.1, "sw"],
        ],
        [
          [15.8, 22.3, "se"],
          [16.9, 22.0, "sw"],
        ],
        [
          [18.3, 15.6, "se"],
          [19.4, 15.3, "sw"],
        ],
        [
          [10.4, 13.5, "se"],
          [11.4, 13.2, "sw"],
        ],
      ])
      const isOpenFloor = (col: number, row: number) =>
        map.grid[Math.floor(row)]?.[Math.floor(col)] === "floor"
      const chosenChatSpots = chatClusters
        .filter((cluster) => cluster.every(([c, r]) => isOpenFloor(c, r)))
        .slice(0, 3)
        .flat()
        .slice(0, 6)

      // Pool of tea & cookie reception spots around all 5 bistro tables — randomly sampled each visit
      const teaPool: [number, number, Facing][] = shuffle([
        [30.45, 7.25, "se"],
        [31.75, 7.6, "sw"],
        [29.55, 10.25, "se"],
        [30.55, 4.4, "se"],
        [31.5, 9.2, "sw"],
        [32.4, 6.8, "sw"],
      ]).filter(([c, r]) => isOpenFloor(c, r))
      const chosenTeaSpots = teaPool.slice(0, 4)

      const shuffledSlots = shuffle(map.slots)
      let cursor = 0

      for (const [col, row, facing] of chosenChatSpots) {
        if (cursor >= facultyIds.length) break
        const id = facultyIds[cursor++]
        const pad = String(id).padStart(2, "0")
        agents.push({
          key: `faculty-${pad}`,
          backKey: `faculty-back-${pad}`,
          role: "chat",
          col,
          row,
          facing,
          restFacing: facing,
          path: [],
          wait: 8 + Math.random() * 18,
          speed: 0.56 + Math.random() * 0.16,
          dist: 0,
          phase: Math.random() * Math.PI * 2,
          stuckTime: 0,
        })
      }

      for (const [col, row, facing] of chosenTeaSpots) {
        if (cursor >= facultyIds.length) break
        const id = facultyIds[cursor++]
        const pad = String(id).padStart(2, "0")
        agents.push({
          key: `faculty-${pad}`,
          backKey: `faculty-back-${pad}`,
          role: "tea",
          col,
          row,
          facing,
          restFacing: facing,
          path: [],
          wait: 10 + Math.random() * 18,
          speed: 0.55 + Math.random() * 0.15,
          dist: 0,
          phase: Math.random() * Math.PI * 2,
          stuckTime: 0,
        })
      }

      // Remaining faculty start at random exhibition panels across all 3 wings
      let slotIdx = 0
      while (cursor < facultyIds.length) {
        const id = facultyIds[cursor++]
        const pad = String(id).padStart(2, "0")
        const slot = shuffledSlots[slotIdx % shuffledSlots.length]
        slotIdx++
        const wallFacing: Facing = slot.facing === "S" ? "ne" : "nw"
        agents.push({
          key: `faculty-${pad}`,
          backKey: `faculty-back-${pad}`,
          role: "admire",
          col: slot.viewCol + 0.5,
          row: slot.viewRow + 0.5,
          facing: wallFacing,
          restFacing: wallFacing,
          path: [],
          wait: 1.5 + Math.random() * 14,
          speed: 0.58 + Math.random() * 0.17,
          dist: 0,
          phase: Math.random() * Math.PI * 2,
          stuckTime: 0,
        })
      }

      // Immediately start a random handful (5) strolling so the museum feels alive right away
      const initialStrollers = shuffle(agents).slice(0, 5)
      for (const npc of initialStrollers) {
        if (map.slots.length > 0) {
          const dest = map.slots[Math.floor(Math.random() * map.slots.length)]
          const route = findPath(map.grid, npc.col, npc.row, dest.viewCol, dest.viewRow)
          if (route.length > 0 && route.length <= 24) {
            npc.path = route
            npc.restFacing = dest.facing === "S" ? "ne" : "nw"
            npc.role = "admire"
          }
        }
      }

      npcsRef.current = agents
    }
    for (const show of shows) {
      const src = urlFor(show, 0)
      if (!imagesRef.current[src]) {
        const img = new Image()
        img.src = src
        imagesRef.current[src] = img
      }
    }
  }, [shows])

  function takeOrSipTea() {
    const tea = teaRef.current
    const p = playerRef.current
    if (nearSamovarRef.current) {
      p.facing = "ne"
    }
    if (tea.sipsLeft <= 0) {
      tea.sipsLeft = 4
      tea.sipping = 1.45
      tea.autoSipCooldown = 6.5
      tea.toastText = "Afiyet olsun ☕"
      tea.toastTtl = 2.4
      setHasTea(true)
    } else if (nearSamovarRef.current && tea.sipsLeft <= 1) {
      tea.sipsLeft = 4
      tea.sipping = 1.45
      tea.autoSipCooldown = 6.5
      tea.toastText = "Çay tazelendi ☕"
      tea.toastTtl = 2.2
      setHasTea(true)
    } else {
      tea.sipsLeft = Math.max(0, tea.sipsLeft - 1)
      tea.sipping = 1.45
      tea.autoSipCooldown = 6.5
      const lines = ["Oh, mis gibi!", "Taze demlenmiş ☕", "Bir yudum daha..."]
      tea.toastText = tea.sipsLeft === 0 ? "Eline sağlık ☕" : lines[tea.sipsLeft % lines.length]
      tea.toastTtl = 2.0
      if (tea.sipsLeft === 0) setHasTea(false)
    }
  }

  useEffect(() => {
    const down = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (reelCommentsOpen) setReelCommentsOpen(false)
        else if (reelInfoOpen) setReelInfoOpen(false)
        else if (hermesOpen) setHermesOpen(false)
        else if (linkedinOpen) setLinkedinOpen(false)
        else if (mailboxOpen) setMailboxOpen(false)
        else if (selected) setSelected(null)
        else onExit()
        return
      }
      if (mailboxOpen || hermesOpen || linkedinOpen || reelCommentsOpen || reelInfoOpen) return
      if (!ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        if (ev.key === "+" || ev.key === "=" || ev.code === "NumpadAdd") {
          ev.preventDefault()
          zoomRef.current = Math.min(1.75, Number((zoomRef.current + 0.14).toFixed(2)))
          return
        }
        if (ev.key === "-" || ev.key === "_" || ev.code === "NumpadSubtract") {
          ev.preventDefault()
          zoomRef.current = Math.max(0.6, Number((zoomRef.current - 0.14).toFixed(2)))
          return
        }
        if (ev.key === "0") {
          ev.preventDefault()
          zoomRef.current = 1.05
          return
        }
      }
      if (selected) {
        if (ev.key === "ArrowDown") {
          ev.preventDefault()
          stepReel(1)
          return
        }
        if (ev.key === "ArrowUp") {
          ev.preventDefault()
          stepReel(-1)
          return
        }
      }
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D"].includes(
          ev.key,
        )
      ) {
        if (selected) setSelected(null)
        ev.preventDefault()
        keysRef.current.add(ev.key.toLowerCase())
      }
      if ((ev.key === "Enter" || ev.key === " ") && !selected) {
        if (nearMailbox) {
          ev.preventDefault()
          openMailbox()
        } else if (nearHermes) {
          ev.preventDefault()
          setHermesOpen(true)
        } else if (nearLinkedin) {
          ev.preventDefault()
          setLinkedinOpen(true)
        } else if (nearSamovar) {
          ev.preventDefault()
          takeOrSipTea()
        } else if (nearby) {
          ev.preventDefault()
          setSelected(nearby)
        }
      }
    }
    const up = (ev: KeyboardEvent) => keysRef.current.delete(ev.key.toLowerCase())
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  }, [hermesOpen, linkedinOpen, mailboxOpen, nearHermes, nearLinkedin, nearMailbox, nearSamovar, nearby, onExit, reelCommentsOpen, reelInfoOpen, selected])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    if (!texturesRef.current) {
      texturesRef.current = buildMuseumTextures()
    }
    if (!welcomeBannerRef.current) {
      welcomeBannerRef.current = buildWelcomeBannerCanvas()
    }
    if (typeof document !== "undefined" && document.fonts) {
      Promise.all([
        document.fonts.load("700 54px Caveat"),
        document.fonts.load("500 35px Caveat"),
        document.fonts.ready,
      ])
        .then(() => {
          welcomeBannerRef.current = buildWelcomeBannerCanvas()
        })
        .catch(() => {})
    }
    const textures = texturesRef.current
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

      // Crisp HD-2D high-resolution rendering
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      const bw = Math.max(1, Math.round(w * dpr))
      const bh = Math.max(1, Math.round(h * dpr))
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw
        canvas.height = bh
      }

      const p = playerRef.current
      const prevCol = p.col
      const prevRow = p.row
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
        p.facing = facingFromDelta(kdx, kdy, p.facing)
        walking = true
      } else if (joystickRef.current.active && joystickRef.current.strength > 0.04) {
        const js = joystickRef.current
        p.path = []
        p.pendingSlot = null
        p.pendingMailbox = false
        const jdc = (js.vx / 27 + js.vy / 19) / 2
        const jdr = (js.vy / 19 - js.vx / 27) / 2
        const jlen = Math.hypot(jdc, jdr) || 1
        const jSpeed = speed * (0.38 + 0.62 * js.strength)
        const nx = p.col + (jdc / jlen) * jSpeed * dt
        const ny = p.row + (jdr / jlen) * jSpeed * dt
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
        p.facing = facingFromDelta(jdc, jdr, p.facing)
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
          if (p.path.length > 0 || dist > 0.001) {
            walking = true
          }
          if (p.path.length === 0 && p.pendingSlot) {
            const arrived = p.pendingSlot
            p.pendingSlot = null
            setSelected(arrived)
          } else if (p.path.length === 0 && p.pendingMailbox) {
            p.pendingMailbox = false
            openMailbox()
          } else if (p.path.length === 0 && p.pendingSamovar) {
            p.pendingSamovar = false
            takeOrSipTea()
          } else if (p.path.length === 0 && p.pendingHermes) {
            p.pendingHermes = false
            setHermesOpen(true)
          } else if (p.path.length === 0 && p.pendingLinkedin) {
            p.pendingLinkedin = false
            setLinkedinOpen(true)
          }
        } else {
          p.col += (dx / dist) * speed * dt
          p.row += (dy / dist) * speed * dt
          p.facing = facingFromDelta(dx, dy, p.facing)
          walking = true
        }
      }

      const moved = Math.hypot(p.col - prevCol, p.row - prevRow)
      const isMoving = walking || p.path.length > 0
      if (isMoving && moved > 0.0005) {
        p.dist += moved
        p.idleTime = 0
      } else if (isMoving) {
        p.idleTime = 0
      } else {
        p.idleTime += dt
      }

      // Determine grounded pose: natural bent-knee smaller-step walk, idle standing, or thinking only when stopped
      let pose: AvatarPose = "idle"
      const walkPhase = p.dist * Math.PI * 3.1
      if (isMoving) {
        pose = moved > 0.0005 || p.path.length > 0 ? "walk" : "idle"
      } else if (p.idleTime > 0.45) {
        const pc = Math.max(0, Math.min(COLS - 1, Math.floor(p.col)))
        const pr = Math.max(0, Math.min(ROWS - 1, Math.floor(p.row)))
        const wallNorth = pr > 0 && map.grid[pr - 1]?.[pc] === "wall"
        const wallWest = pc > 0 && map.grid[pr]?.[pc - 1] === "wall"
        if (wallNorth || wallWest) {
          // Turn naturally toward the wall / artwork and enter thinking pose only after stopping
          p.facing = wallNorth ? "ne" : "nw"
          pose = "think"
        } else if (p.idleTime > 2.2) {
          pose = "think"
        } else {
          pose = "idle"
        }
      }

      if (p.targetMarker) {
        p.targetMarker.ttl -= dt
        if (p.targetMarker.ttl <= 0) p.targetMarker = null
      }

      // Tea sipping & cozy toast timers
      const teaState = teaRef.current
      if (teaState.sipping > 0) {
        teaState.sipping = Math.max(0, teaState.sipping - dt)
      }
      if (teaState.toastTtl > 0) {
        teaState.toastTtl = Math.max(0, teaState.toastTtl - dt)
      }
      if (teaState.sipsLeft > 0 && !isMoving && teaState.sipping <= 0) {
        teaState.autoSipCooldown -= dt
        if (teaState.autoSipCooldown <= 0) {
          teaState.sipsLeft -= 1
          teaState.sipping = 1.45
          teaState.autoSipCooldown = 7.0
          if (teaState.sipsLeft <= 0) {
            teaState.toastText = "Çay bitti ☕"
            teaState.toastTtl = 1.9
            setHasTea(false)
          }
        }
      }

      // Calm, rotating museum choreography for the 24 anonymous faculty & leadership visitors:
      // Up to 10 stroll slowly in turns, standing side-by-side at artworks & politely steering around each other and the player.
      const npcs = npcsRef.current
      const isFloor = (c: number, r: number) => map.grid[Math.floor(r)]?.[Math.floor(c)] === "floor"
      const pickArtworkSpot = (slot: PanelSlot, self: NpcAgent): { col: number; row: number } | null => {
        const candidates =
          slot.facing === "S"
            ? [
                { col: slot.viewCol + 0.5, row: slot.viewRow + 0.5 },
                { col: slot.viewCol + 0.16, row: slot.viewRow + 0.55 },
                { col: slot.viewCol + 0.84, row: slot.viewRow + 0.55 },
              ]
            : [
                { col: slot.viewCol + 0.5, row: slot.viewRow + 0.5 },
                { col: slot.viewCol + 0.55, row: slot.viewRow + 0.16 },
                { col: slot.viewCol + 0.55, row: slot.viewRow + 0.84 },
              ]
        for (const cand of candidates) {
          if (!isFloor(cand.col, cand.row)) continue
          let occupied = false
          for (const other of npcs) {
            if (other === self) continue
            const target = other.path.length > 0 ? other.path[other.path.length - 1] : other
            if (Math.hypot(other.col - cand.col, other.row - cand.row) < 0.58) {
              occupied = true
              break
            }
            if (Math.hypot(target.col - cand.col, target.row - cand.row) < 0.55) {
              occupied = true
              break
            }
          }
          if (!occupied) return cand
        }
        return null
      }

      let activeWalkers = 0
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i].path.length > 0) activeWalkers++
      }
      const chat = npcChatRef.current
      for (const st of Object.values(chat.state)) {
        if (st.cooldown > 0) st.cooldown = Math.max(0, st.cooldown - dt)
      }
      const prevPos = npcs.map((n) => ({ col: n.col, row: n.row }))
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        // Side-by-side non-looping small-talk when player meets Prof. Dr. Ridvan Senturk (faculty-01) or Doc. Dr. Gozde Sunal (faculty-02)
        const dialogues = NPC_DIALOGUES[npc.key]
        if (dialogues) {
          const st = chat.state[npc.key] || (chat.state[npc.key] = { convIdx: 0, cooldown: 0 })
          const dPlayer = Math.hypot(p.col - npc.col, p.row - npc.row)
          const isActive = chat.activeKey === npc.key
          const conv = dialogues[st.convIdx % dialogues.length]
          if (dPlayer < 2.25 && (isActive || (!chat.activeKey && st.cooldown <= 0))) {
            if (!isActive) {
              chat.activeKey = npc.key
              chat.step = 0
              chat.timer = 0
            } else {
              chat.timer += dt
              if (chat.timer >= 3.6) {
                chat.timer = 0
                chat.step += 1
                if (chat.step >= conv.length) {
                  // Conversation finished naturally; switch to next topic for later and resume strolling
                  chat.activeKey = null
                  chat.step = 0
                  st.convIdx = (st.convIdx + 1) % dialogues.length
                  st.cooldown = 18
                  npc.wait = 0.5
                }
              }
            }
            if (chat.activeKey === npc.key) {
              if (npc.path.length > 0) {
                npc.path = []
                activeWalkers = Math.max(0, activeWalkers - 1)
              }
              const pdx = p.col - npc.col
              const pdy = p.row - npc.row
              const sdx = pdx - pdy
              const sdy = pdx + pdy
              npc.facing = sdy >= 0 ? (sdx >= 0 ? "se" : "sw") : sdx >= 0 ? "ne" : "nw"
              npc.wait = Math.max(npc.wait, 2.0)
              continue
            }
          } else if (isActive && dPlayer > 2.65) {
            chat.activeKey = null
            chat.timer = 0
            chat.step = 0
            st.convIdx = (st.convIdx + 1) % dialogues.length
            st.cooldown = 8
          }
        }
        if (npc.path.length > 0) {
          // If an intermediate waypoint is occupied by someone standing still, skip straight to the next waypoint!
          if (npc.path.length > 1) {
            const wp = npc.path[0]
            let wpBlocked = false
            for (let j = 0; j < npcs.length; j++) {
              if (j === i || npcs[j].path.length > 0) continue
              if (Math.hypot(npcs[j].col - wp.col, npcs[j].row - wp.row) < 0.45) {
                wpBlocked = true
                break
              }
            }
            if (wpBlocked && Math.hypot(wp.col - npc.col, wp.row - npc.row) < 0.85) {
              npc.path.shift()
            }
          }

          const next = npc.path[0]
          const dx = next.col - npc.col
          const dy = next.row - npc.row
          const dist = Math.hypot(dx, dy)
          if (dist <= npc.speed * dt + 0.08) {
            npc.col = next.col
            npc.row = next.row
            npc.path.shift()
            npc.stuckTime = 0
            if (npc.path.length === 0) {
              npc.facing = npc.restFacing
              npc.wait = 11 + ((i * 2.9 + t) % 14)
              activeWalkers = Math.max(0, activeWalkers - 1)
            }
          } else {
            const step = npc.speed * dt
            npc.col += (dx / dist) * step
            npc.row += (dy / dist) * step
            npc.dist += step
            // Exact isometric 4-direction facing matching screen movement vector
            npc.facing = facingFromDelta(dx, dy, npc.facing)
          }
        } else {
          npc.stuckTime = 0
          npc.wait -= dt
          if (npc.wait <= 0) {
            if (activeWalkers >= 10) {
              npc.wait = 5 + (i % 5) * 2.2
            } else if (map.slots.length > 0) {
              let assigned = false
              for (let tries = 0; tries < 5; tries++) {
                const pick = map.slots[Math.floor(Math.random() * map.slots.length)]
                const spot = pickArtworkSpot(pick, npc)
                if (!spot) continue
                const route = findPath(map.grid, npc.col, npc.row, pick.viewCol, pick.viewRow)
                if (route.length > 0 && route.length <= 22) {
                  route[route.length - 1] = spot
                  npc.path = route
                  npc.restFacing = pick.facing === "S" ? "ne" : "nw"
                  npc.role = "admire"
                  npc.stuckTime = 0
                  activeWalkers++
                  assigned = true
                  break
                }
              }
              if (!assigned) {
                npc.wait = 5 + (i % 4) * 2
              }
            }
          }
        }
      }

      // Deadlock-free personal-space separation: pass-on-the-right sidestep + anti-stuck recovery
      const minSep = 0.48
      const tryNudge = (agent: NpcAgent, ox: number, oy: number) => {
        const nc = agent.col + ox
        const nr = agent.row + oy
        if (isFloor(nc, nr)) {
          agent.col = nc
          agent.row = nr
        } else if (isFloor(nc, agent.row)) {
          agent.col = nc
        } else if (isFloor(agent.col, nr)) {
          agent.row = nr
        }
      }
      for (let i = 0; i < npcs.length; i++) {
        const a = npcs[i]
        // 1) Steer NPC smoothly around the main player using right-hand sidestep
        const pdx = a.col - p.col
        const pdy = a.row - p.row
        const pdist = Math.hypot(pdx, pdy)
        if (pdist < minSep) {
          const ang = pdist > 0.001 ? Math.atan2(pdy, pdx) : a.phase
          const ux = Math.cos(ang)
          const uy = Math.sin(ang)
          const push = Math.min(0.035, (minSep - pdist) * dt * 3.8)
          const side = a.path.length > 0 ? push * 0.75 : 0
          tryNudge(a, ux * push - uy * side, uy * push + ux * side)
        }
        // 2) Keep personal space between every pair of NPCs with right-hand pass-by sidestep (no head-on deadlocks!)
        for (let j = i + 1; j < npcs.length; j++) {
          const b = npcs[j]
          const dx = a.col - b.col
          const dy = a.row - b.row
          const d = Math.hypot(dx, dy)
          if (d < minSep) {
            const ang = d > 0.001 ? Math.atan2(dy, dx) : i * 1.7 + j * 0.9
            const ux = Math.cos(ang)
            const uy = Math.sin(ang)
            const push = Math.min(0.032, (minSep - d) * dt * 3.6)
            const aWalk = a.path.length > 0
            const bWalk = b.path.length > 0
            if (aWalk && bWalk) {
              // Both walking -> strong opposite tangential sidestep so they glide smoothly past each other!
              const side = push * 0.95
              tryNudge(a, ux * push * 0.35 - uy * side, uy * push * 0.35 + ux * side)
              tryNudge(b, -ux * push * 0.35 + uy * side, -uy * push * 0.35 - ux * side)
            } else {
              const wA = aWalk && !bWalk ? 0.85 : !aWalk && bWalk ? 0.15 : 0.5
              const wB = 1 - wA
              const sideA = aWalk && !bWalk ? push * 0.8 : 0
              const sideB = bWalk && !aWalk ? push * 0.8 : 0
              tryNudge(a, ux * push * wA - uy * sideA, uy * push * wA + ux * sideA)
              tryNudge(b, -ux * push * wB + uy * sideB, -uy * push * wB - ux * sideB)
            }
          }
        }
      }

      // Anti-stuck safeguard: if any walker makes negligible progress for >1.2s, calmly stop & repick shortly
      for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        if (npc.path.length === 0) continue
        const netMove = Math.hypot(npc.col - prevPos[i].col, npc.row - prevPos[i].row)
        if (netMove < npc.speed * dt * 0.22) {
          npc.stuckTime += dt
          if (npc.stuckTime > 1.2) {
            npc.path = []
            npc.stuckTime = 0
            npc.wait = 1.8 + Math.random() * 2.5
          }
        } else {
          npc.stuckTime = Math.max(0, npc.stuckTime - dt * 2)
        }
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
          const d = Math.hypot(p.col - (slot.viewCol + 0.5), p.row - (slot.viewRow + 0.5))
          if (d < bestD) {
            bestD = d
            closest = slot
          }
        }
        setNearby((prev) => (prev?.index === closest?.index ? prev : closest))
        const mbDist = Math.hypot(p.col - (MAILBOX.col + 0.5), p.row - (MAILBOX.row + 0.5))
        const isNearMb = mbDist < 2.2
        nearMailboxRef.current = isNearMb
        setNearMailbox((prev) => (prev === isNearMb ? prev : isNearMb))
        const smDist = Math.hypot(p.col - (SAMOVAR.col + 0.5), p.row - (SAMOVAR.row + 0.5))
        const isNearSm = smDist < 2.15
        nearSamovarRef.current = isNearSm
        setNearSamovar((prev) => (prev === isNearSm ? prev : isNearSm))
        const hmDist = Math.hypot(p.col - (HERMES.col + 0.5), p.row - (HERMES.row + 0.5))
        const isNearHm = hmDist < 2.15
        nearHermesRef.current = isNearHm
        setNearHermes((prev) => (prev === isNearHm ? prev : isNearHm))
        const liDist = Math.hypot(p.col - (LINKEDIN_FRAME.viewCol + 0.5), p.row - (LINKEDIN_FRAME.viewRow + 0.5))
        const isNearLi = liDist < 1.85
        nearLinkedinRef.current = isNearLi
        setNearLinkedin((prev) => (prev === isNearLi ? prev : isNearLi))
      }

      // Render crisp HD-2D museum scene
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = "#0a0d14"
      ctx.fillRect(0, 0, w, h)

      ctx.save()
      ctx.translate(w / 2, h / 2)
      ctx.scale(zoomRef.current, zoomRef.current)
      ctx.translate(-cameraRef.current.x, -cameraRef.current.y)

      // Pixel-textured museum floor tiles matching avatar pixel density
      ctx.imageSmoothingEnabled = false
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (map.grid[r][c] === "wall") continue
          const wing = map.wingGrid[r][c]
          const variants = textures.floors[wing]
          const sprite = variants[(c * 7 + r * 13) % variants.length]
          const top = isoToScreen(c, r)
          ctx.drawImage(sprite, Math.round(top.x - TILE_W / 2), Math.round(top.y))
          drawFloorWallShadow(
            ctx,
            c,
            r,
            r > 0 && map.grid[r - 1][c] === "wall",
            c > 0 && map.grid[r][c - 1] === "wall",
          )
        }
      }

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

      // Depth-sorted walls, paintings, decor, NPCs, and pixel avatar
      const hitBoxes: HitBox[] = []
      const playerDepth = Math.floor(p.col) + Math.floor(p.row)
      let playerDrawn = false
      const npcsByDepth = new Map<number, NpcAgent[]>()
      for (const npc of npcs) {
        const d = Math.max(0, Math.min(COLS + ROWS, Math.floor(npc.col) + Math.floor(npc.row)))
        const arr = npcsByDepth.get(d)
        if (arr) arr.push(npc)
        else npcsByDepth.set(d, [npc])
      }

      for (let depth = 0; depth <= COLS + ROWS; depth++) {
        for (let r = 0; r < ROWS; r++) {
          const c = depth - r
          if (c < 0 || c >= COLS) continue
          const kind = map.grid[r][c]
          if (kind === "wall") {
            const top = isoToScreen(c, r)
            ctx.imageSmoothingEnabled = false
            ctx.drawImage(
              textures.walls[map.wingGrid[r][c]],
              Math.round(top.x - TILE_W / 2),
              Math.round(top.y - WALL_H),
            )
            if (c === 23 && r >= 14 && r <= 19 && welcomeBannerRef.current) {
              drawWelcomeBannerSlice(ctx, welcomeBannerRef.current, c, r)
            }
            if (c === LINKEDIN_FRAME.col && r === LINKEDIN_FRAME.row) {
              linkedinHitRef.current = drawLinkedinFrameOnWall(
                ctx,
                c,
                r,
                hoverLinkedinRef.current || nearLinkedinRef.current,
                t,
              )
            }
            const wallPanels = panelsByWall.get(`${c},${r}`)
            if (wallPanels) {
              for (const slot of wallPanels) {
                const img = slot.show
                  ? imagesRef.current[urlFor(slot.show, 0)]
                  : placeholderImgRef.current ?? undefined
                const isHigh = hoverIdRef.current === slot.index || nearby?.index === slot.index
                const hb = drawPaintingOnWall(ctx, slot, img, isHigh, t)
                hitBoxes.push(hb)
              }
            }
          } else if (kind === "flag-tr" || kind === "flag-itu") {
            drawFlagpole(ctx, c, r, kind, ticaretLogoRef.current, t)
          } else if (kind === "campus-model") {
            drawCampusModel(ctx, c, r, campusImgRef.current, campusShadowRef.current)
          } else if (kind === "mailbox") {
            mailboxHitRef.current = drawMailboxWithPigeon(
              ctx,
              c,
              r,
              hoverMailboxRef.current || nearMailboxRef.current,
              t,
            )
          } else if (kind === "samovar") {
            samovarHitRef.current = drawSamovarTable(
              ctx,
              c,
              r,
              hoverSamovarRef.current || nearSamovarRef.current,
              t,
            )
          } else if (kind === "bistro") {
            drawBistroTable(ctx, c, r, t)
          } else if (kind === "hermes") {
            hermesHitRef.current = drawHermesStatue(
              ctx,
              c,
              r,
              hermesImgRef.current,
              hermesShadowRef.current,
              hoverHermesRef.current || nearHermesRef.current,
            )
          }
        }

        const layerNpcs = npcsByDepth.get(depth)
        const drawPlayerHere = !playerDrawn && depth === playerDepth
        if (layerNpcs || drawPlayerHere) {
          const actors: { sortKey: number; npc?: NpcAgent; isPlayer?: boolean }[] = []
          if (layerNpcs) {
            for (const npc of layerNpcs) actors.push({ sortKey: npc.col + npc.row, npc })
          }
          if (drawPlayerHere) {
            actors.push({ sortKey: p.col + p.row, isPlayer: true })
            playerDrawn = true
          }
          actors.sort((a, b) => a.sortKey - b.sortKey)
          for (const actor of actors) {
            if (actor.isPlayer) {
              drawAvatarSprite(
                ctx,
                frontAvatarRef.current,
                backAvatarRef.current,
                frontShadowRef.current,
                backShadowRef.current,
                frontAvatarRigRef.current,
                backAvatarRigRef.current,
                pScreen.x,
                pScreen.y,
                p.facing,
                pose,
                walkPhase,
                t,
                {
                  sipsLeft: teaRef.current.sipsLeft,
                  sipping: teaRef.current.sipping,
                  toastText: teaRef.current.toastText,
                  toastAlpha: Math.min(1, teaRef.current.toastTtl / 0.6),
                },
              )
            } else if (actor.npc) {
              const npc = actor.npc
              const ns = isoToScreen(npc.col, npc.row)
              const isWalking = npc.path.length > 0
              const showBubble =
                !isWalking &&
                (npc.role === "chat" || npc.role === "tea" || npc.role === "admire") &&
                Math.sin(t * 0.45 + npc.phase * 1.9) > 0.72
              drawNpcSprite(
                ctx,
                npcRigsRef.current[npc.key],
                npcRigsRef.current[npc.backKey],
                ns.x,
                ns.y,
                npc.facing,
                isWalking,
                npc.dist * Math.PI * 3.0,
                t,
                npc.phase,
                showBubble,
              )
            }
          }
        }
      }
      if (!playerDrawn) {
        drawAvatarSprite(
          ctx,
          frontAvatarRef.current,
          backAvatarRef.current,
          frontShadowRef.current,
          backShadowRef.current,
          frontAvatarRigRef.current,
          backAvatarRigRef.current,
          pScreen.x,
          pScreen.y,
          p.facing,
          pose,
          walkPhase,
          t,
        )
      }

      // Draw active NPC small-talk bubble above Player or Faculty NPC (always above walls & sprites)
      if (npcChatRef.current.activeKey) {
        const activeKey = npcChatRef.current.activeKey
        const dialogues = NPC_DIALOGUES[activeKey]
        const st = npcChatRef.current.state[activeKey]
        const targetNpc = npcs.find((n) => n.key === activeKey)
        const conv = dialogues && st ? dialogues[st.convIdx % dialogues.length] : null
        const line = conv ? conv[npcChatRef.current.step] : null
        if (targetNpc && line) {
          if (line.speaker === "player") {
            drawChatBubble(ctx, pScreen.x, pScreen.y - 68, line.text, false, t)
          } else {
            const nScreen = isoToScreen(targetNpc.col, targetNpc.row)
            drawChatBubble(ctx, nScreen.x, nScreen.y - 68, line.text, true, t)
          }
        }
      }

      hitBoxesRef.current = hitBoxes
      ctx.restore()

      raf = requestAnimationFrame(render)
    }

    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [map, nearby?.index])

  function toWorld(ev: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const sx = ev.clientX - rect.left
    const sy = ev.clientY - rect.top
    const z = zoomRef.current
    return {
      wx: (sx - rect.width / 2) / z + cameraRef.current.x,
      wy: (sy - rect.height / 2) / z + cameraRef.current.y,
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

  function walkTo(
    goalCol: number,
    goalRow: number,
    slot: PanelSlot | null = null,
    toMailbox = false,
    toSamovar = false,
    toHermes = false,
    toLinkedin = false,
  ) {
    const p = playerRef.current
    const path = findPath(map.grid, p.col, p.row, goalCol, goalRow)
    if (path.length === 0) {
      if (slot) setSelected(slot)
      else if (toMailbox) openMailbox()
      else if (toSamovar) takeOrSipTea()
      else if (toHermes) setHermesOpen(true)
      else if (toLinkedin) setLinkedinOpen(true)
      return
    }
    p.path = path
    p.pendingSlot = slot
    p.pendingMailbox = toMailbox
    p.pendingSamovar = toSamovar
    p.pendingHermes = toHermes
    p.pendingLinkedin = toLinkedin
    const end = path[path.length - 1]
    p.targetMarker = { col: end.col, row: end.row, ttl: 1.1 }
  }

  function isHitMailbox(wx: number, wy: number) {
    const mb = mailboxHitRef.current
    return Boolean(mb && Math.abs(wx - mb.cx) <= mb.rx && Math.abs(wy - mb.cy) <= mb.ry)
  }

  function isHitSamovar(wx: number, wy: number) {
    const sm = samovarHitRef.current
    return Boolean(sm && Math.abs(wx - sm.cx) <= sm.rx && Math.abs(wy - sm.cy) <= sm.ry)
  }

  function isHitHermes(wx: number, wy: number) {
    const hm = hermesHitRef.current
    return Boolean(hm && Math.abs(wx - hm.cx) <= hm.rx && Math.abs(wy - hm.cy) <= hm.ry)
  }

  function isHitLinkedin(wx: number, wy: number) {
    const li = linkedinHitRef.current
    return Boolean(li && Math.abs(wx - li.cx) <= li.rx && Math.abs(wy - li.cy) <= li.ry)
  }

  function handleTapAt(wx: number, wy: number) {
    if (isHitMailbox(wx, wy)) {
      const p = playerRef.current
      const dist = Math.hypot(p.col - (MAILBOX.col + 0.5), p.row - (MAILBOX.row + 0.5))
      if (dist < 2.2) openMailbox()
      else walkTo(MAILBOX.viewCol, MAILBOX.viewRow, null, true, false, false, false)
      return
    }
    if (isHitSamovar(wx, wy)) {
      const p = playerRef.current
      const dist = Math.hypot(p.col - (SAMOVAR.col + 0.5), p.row - (SAMOVAR.row + 0.5))
      if (dist < 2.15) takeOrSipTea()
      else walkTo(SAMOVAR.viewCol, SAMOVAR.viewRow, null, false, true, false, false)
      return
    }
    if (isHitHermes(wx, wy)) {
      const p = playerRef.current
      const dist = Math.hypot(p.col - (HERMES.col + 0.5), p.row - (HERMES.row + 0.5))
      if (dist < 2.15) setHermesOpen(true)
      else walkTo(HERMES.viewCol, HERMES.viewRow, null, false, false, true, false)
      return
    }
    if (isHitLinkedin(wx, wy)) {
      const p = playerRef.current
      const dist = Math.hypot(p.col - (LINKEDIN_FRAME.viewCol + 0.5), p.row - (LINKEDIN_FRAME.viewRow + 0.5))
      if (dist < 2.1) window.open(LINKEDIN_FRAME.url, "_blank", "noopener,noreferrer")
      else walkTo(LINKEDIN_FRAME.viewCol, LINKEDIN_FRAME.viewRow, null, false, false, false, true)
      return
    }
    const hit = findHitSlot(wx, wy)
    if (hit) {
      const p = playerRef.current
      const dist = Math.hypot(p.col - (hit.viewCol + 0.5), p.row - (hit.viewRow + 0.5))
      if (dist < 1.35) setSelected(hit)
      else walkTo(hit.viewCol, hit.viewRow, hit)
      return
    }
    const tile = screenToIso(wx, wy)
    walkTo(tile.col, tile.row, null)
  }

  function handlePointerDown(ev: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const sx = ev.clientX - rect.left
    const sy = ev.clientY - rect.top
    pointersRef.current.set(ev.pointerId, { x: sx, y: sy })

    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      // ignore if capture is unavailable
    }

    // Two fingers down -> start smooth pinch-to-zoom & cancel joystick/tap
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      pinchRef.current = {
        active: true,
        startDist: Math.max(10, dist),
        startZoom: zoomRef.current,
      }
      const js = joystickRef.current
      js.pointerId = -1
      js.active = false
      js.vx = 0
      js.vy = 0
      js.strength = 0
      return
    }

    if (!ev.isPrimary || pinchRef.current.active) return
    const { wx, wy } = toWorld(ev)
    joystickRef.current = {
      pointerId: ev.pointerId,
      originX: sx,
      originY: sy,
      currX: sx,
      currY: sy,
      active: false,
      vx: 0,
      vy: 0,
      strength: 0,
      downWx: wx,
      downWy: wy,
    }
  }

  function handlePointerMove(ev: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const sx = ev.clientX - rect.left
    const sy = ev.clientY - rect.top

    if (pointersRef.current.has(ev.pointerId)) {
      pointersRef.current.set(ev.pointerId, { x: sx, y: sy })
    }

    if (pinchRef.current.active && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      const ratio = dist / pinchRef.current.startDist
      zoomRef.current = Math.max(0.6, Math.min(1.75, pinchRef.current.startZoom * ratio))
      return
    }

    const js = joystickRef.current
    if (js.pointerId === ev.pointerId) {
      js.currX = sx
      js.currY = sy
      const dx = sx - js.originX
      const dy = sy - js.originY
      const dist = Math.hypot(dx, dy)
      if (!js.active && dist > 12) {
        js.active = true
        const p = playerRef.current
        p.path = []
        p.pendingSlot = null
        p.pendingMailbox = false
        p.pendingSamovar = false
        p.pendingHermes = false
        p.pendingLinkedin = false
        p.targetMarker = null
      }
      if (js.active) {
        const maxR = 46
        js.strength = Math.min(1, Math.max(0, (dist - 6) / (maxR - 6)))
        if (dist > 4) {
          js.vx = dx / dist
          js.vy = dy / dist
        }
      }
      return
    }

    if (ev.pointerType !== "mouse") return
    const { wx, wy } = toWorld(ev)
    const mbHit = isHitMailbox(wx, wy)
    if (hoverMailboxRef.current !== mbHit) {
      hoverMailboxRef.current = mbHit
      setHoverMailbox(mbHit)
    }
    const smHit = mbHit ? false : isHitSamovar(wx, wy)
    if (hoverSamovarRef.current !== smHit) {
      hoverSamovarRef.current = smHit
      setHoverSamovar(smHit)
    }
    const hmHit = mbHit || smHit ? false : isHitHermes(wx, wy)
    if (hoverHermesRef.current !== hmHit) {
      hoverHermesRef.current = hmHit
      setHoverHermes(hmHit)
    }
    const liHit = mbHit || smHit || hmHit ? false : isHitLinkedin(wx, wy)
    if (hoverLinkedinRef.current !== liHit) {
      hoverLinkedinRef.current = liHit
    }
    const hit = mbHit || smHit || hmHit || liHit ? null : findHitSlot(wx, wy)
    const id = hit ? hit.index : null
    if (hoverIdRef.current !== id) {
      hoverIdRef.current = id
      setHoveredSlot(hit)
    }
  }

  function handlePointerUp(ev: ReactPointerEvent<HTMLCanvasElement>) {
    pointersRef.current.delete(ev.pointerId)
    try {
      if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
        ev.currentTarget.releasePointerCapture(ev.pointerId)
      }
    } catch {
      // ignore
    }

    if (pinchRef.current.active) {
      if (pointersRef.current.size === 0) {
        pinchRef.current.active = false
      }
      return
    }

    const js = joystickRef.current
    if (js.pointerId !== ev.pointerId) return
    const wasJoystick = js.active
    const { downWx, downWy } = js
    js.pointerId = -1
    js.active = false
    js.vx = 0
    js.vy = 0
    js.strength = 0
    if (!wasJoystick) {
      handleTapAt(downWx, downWy)
    }
  }

  function handlePointerCancel(ev: ReactPointerEvent<HTMLCanvasElement>) {
    pointersRef.current.delete(ev.pointerId)
    if (pointersRef.current.size === 0) {
      pinchRef.current.active = false
    }
    const js = joystickRef.current
    if (js.pointerId !== ev.pointerId) return
    js.pointerId = -1
    js.active = false
    js.vx = 0
    js.vy = 0
    js.strength = 0
  }

  function handleWheel(ev: ReactWheelEvent<HTMLCanvasElement>) {
    if (mailboxOpen || selected) return
    const factor = ev.deltaY < 0 ? 1.07 : 0.93
    zoomRef.current = Math.max(0.6, Math.min(1.75, zoomRef.current * factor))
  }

  const wingInfo = WINGS[activeWing]
  const todayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()),
    [],
  )
  const formatNoteDate = (ts: number) =>
    new Intl.DateTimeFormat("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts))

  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null }
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement))
    }
    document.addEventListener("fullscreenchange", syncFs)
    document.addEventListener("webkitfullscreenchange", syncFs)
    return () => {
      document.removeEventListener("fullscreenchange", syncFs)
      document.removeEventListener("webkitfullscreenchange", syncFs)
    }
  }, [])

  function toggleFullscreen() {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null
      webkitExitFullscreen?: () => Promise<void> | void
    }
    const el = (stageRef.current ?? document.documentElement) as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void
    }
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {})
      else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen()
    } else {
      if (el.requestFullscreen) void el.requestFullscreen().catch(() => {})
      else if (el.webkitRequestFullscreen) void el.webkitRequestFullscreen()
    }
  }

  useEffect(() => {
    if (!selected?.show || reelPaused) return
    let sentinel: WakeLockSentinel | null = null
    let active = true
    const acquire = async () => {
      try {
        if (active && "wakeLock" in navigator && document.visibilityState === "visible") {
          sentinel = await navigator.wakeLock.request("screen")
        }
      } catch {
        // ignore unsupported wake lock
      }
    }
    const onVis = () => {
      if (document.visibilityState === "visible") void acquire()
    }
    void acquire()
    document.addEventListener("visibilitychange", onVis)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", onVis)
      sentinel?.release().catch(() => {})
    }
  }, [selected?.show?.id, reelPaused])

  return (
    <div className="galleryStage" ref={stageRef}>
      <canvas
        ref={canvasRef}
        className="galleryCanvas"
        style={{ cursor: hoveredSlot || hoverMailbox || hoverSamovar || hoverHermes ? "pointer" : "crosshair" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onWheel={handleWheel}
      />

      <div className="galleryTop">
        <div className="galleryBrand">
          <span className="brand" aria-label="S916">
            <span>S</span>
            <b>916</b>
          </span>
          <span className="galleryWingTag" style={{ borderColor: wingInfo.accent }}>
            <TicaretEmblemIcon size={14} /> {wingInfo.label}
          </span>
        </div>
      </div>

      <div className="galleryControls">
        {(nearMailbox || nearHermes || nearLinkedin || nearSamovar || nearby) && (
          nearMailbox ? (
            <button type="button" className="primary galleryPrompt" onClick={openMailbox}>
              <Mail size={20} />
              <span className="galleryPromptTitle">Hatıra Defteri</span>
              <span className="galleryPromptAct">Not Bırak</span>
            </button>
          ) : nearHermes ? (
            <button type="button" className="primary galleryPrompt" onClick={() => setHermesOpen(true)}>
              <Info size={20} />
              <span className="galleryPromptTitle">Hermes</span>
              <span className="galleryPromptAct">Oku</span>
            </button>
          ) : nearLinkedin ? (
            <a
              className="primary galleryPrompt"
              href={LINKEDIN_FRAME.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: "none" }}
            >
              <ExternalLink size={20} />
              <span className="galleryPromptTitle">Ahmet Tarık Bilge</span>
              <span className="galleryPromptAct">LinkedIn</span>
            </a>
          ) : nearSamovar ? (
            <button type="button" className="primary galleryPrompt" onClick={takeOrSipTea}>
              <Coffee size={20} />
              <span className="galleryPromptTitle">Semaver</span>
              <span className="galleryPromptAct">{hasTea ? "Yudum Al" : "Çay Al"}</span>
            </button>
          ) : (
            nearby && (
              <button
                type="button"
                className="primary galleryPrompt"
                onClick={() => setSelected(nearby)}
              >
                <Film size={20} />
                <span className="galleryPromptTitle">
                  {nearby.show ? nearby.show.title : `Proje ${nearby.index + 1}`}
                </span>
                <span className="galleryPromptAct">{nearby.show ? "İzle" : "İncele"}</span>
              </button>
            )
          )
        )}
        <button type="button" className="primary galleryExitBtn" onClick={onExit}>
          <Home size={18} />
          <span>Ana Sayfa</span>
        </button>
      </div>

      {mailboxOpen && (
        <div
          className="guestbookOverlay"
          role="dialog"
          aria-modal="true"
          aria-label="Posta Kutusu 916"
          onPointerDown={(ev) => {
            if (!ev.isPrimary || (ev.target as Element).closest("input,textarea,button")) {
              gbSwipeRef.current = null
              return
            }
            gbSwipeRef.current = { x: ev.clientX, y: ev.clientY }
          }}
          onPointerUp={(ev) => {
            const start = gbSwipeRef.current
            gbSwipeRef.current = null
            if (!start || !ev.isPrimary) return
            const dx = ev.clientX - start.x
            const dy = ev.clientY - start.y
            if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.3) {
              setMailboxOpen(false)
            }
          }}
          onPointerCancel={() => {
            gbSwipeRef.current = null
          }}
        >
          <div className="guestbookModal">
            <div className="guestbookTop">
              <div className="guestbookStamp">
                <strong>POSTA KUTUSU 916</strong>
                <span>· {todayLabel}</span>
              </div>
              <button
                type="button"
                className="guestbookCloseBtn"
                aria-label="Kapat"
                onClick={() => setMailboxOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <form className="guestbookForm" onSubmit={submitGuestbookNote}>
              <input
                type="text"
                maxLength={48}
                placeholder="İsim"
                value={noteAuthor}
                onChange={(ev) => setNoteAuthor(ev.target.value)}
              />
              <textarea
                rows={3}
                maxLength={280}
                placeholder="Notunuzu buraya yazın"
                value={noteText}
                onChange={(ev) => setNoteText(ev.target.value)}
                required
              />
              <div className="guestbookFormFoot">
                <span className="guestbookCount">{noteText.length}/280</span>
                <button
                  type="submit"
                  className="primary guestbookSendBtn"
                  aria-label="Notu bırak"
                  disabled={noteBusy || noteText.trim().length < 2}
                >
                  <Send size={16} />
                </button>
              </div>
              {noteStatus && <div className="guestbookStatus">{noteStatus}</div>}
            </form>

            {(() => {
              const topNotes = notes
                .filter((n) => !n.parentId)
                .sort((a, b) => b.created - a.created)
              const repliesByParent = new Map<string, GuestbookNote[]>()
              for (const n of notes) {
                if (!n.parentId) continue
                const list = repliesByParent.get(n.parentId)
                if (list) list.push(n)
                else repliesByParent.set(n.parentId, [n])
              }
              for (const list of repliesByParent.values()) {
                list.sort((a, b) => a.created - b.created)
              }
              return (
                <div className="guestbookPool">
                  <div className="guestbookPoolTitle">MESAJ HAVUZU ({topNotes.length})</div>
                  {notesLoading && topNotes.length === 0 ? (
                    <p className="guestbookEmpty">Notlar yükleniyor...</p>
                  ) : topNotes.length === 0 ? (
                    <p className="guestbookEmpty">
                      Henüz not bırakılmadı. İlk satırı sen yaz!
                    </p>
                  ) : (
                    topNotes.map((n) => {
                      const replies = repliesByParent.get(n.id) ?? []
                      const isLiked = likedNotes.includes(n.id)
                      const isExpanded = activeNoteId === n.id || replyingTo === n.id
                      return (
                        <div key={n.id} className="guestbookThread">
                          <article
                            className={isExpanded ? "guestbookCard expanded" : "guestbookCard"}
                            onClick={() => {
                              setActiveNoteId((cur) => {
                                const next = cur === n.id ? null : n.id
                                if (next === null && replyingTo === n.id) setReplyingTo(null)
                                return next
                              })
                            }}
                          >
                            <div className="guestbookCardBody">
                              <div className="guestbookCardMeta">
                                <span>{n.author}</span>
                                <time>{formatNoteDate(n.created)}</time>
                              </div>
                              <p>{n.message}</p>
                              <div className="guestbookCardFoot">
                                {replies.length > 0 && (
                                  <span className="guestbookReplyHint">
                                    <MessageCircle size={12} /> {replies.length} yanıt
                                  </span>
                                )}
                                {isExpanded && (
                                  <button
                                    type="button"
                                    className="guestbookReplyBtn"
                                    onClick={(ev) => {
                                      ev.stopPropagation()
                                      setReplyingTo((cur) => (cur === n.id ? null : n.id))
                                    }}
                                  >
                                    <CornerDownRight size={13} /> Yanıtla
                                  </button>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              className={isLiked ? "guestbookLikeBtn liked" : "guestbookLikeBtn"}
                              aria-label="Beğen"
                              aria-pressed={isLiked}
                              onClick={(ev) => {
                                ev.stopPropagation()
                                void toggleNoteLike(n.id)
                              }}
                            >
                              <Heart size={15} fill={isLiked ? "currentColor" : "none"} />
                              {(n.likes ?? 0) > 0 && <span>{n.likes}</span>}
                            </button>
                          </article>

                          {replyingTo === n.id && (
                            <form
                              className="guestbookReplyForm"
                              onSubmit={(ev) => submitReply(ev, n.id)}
                              onClick={(ev) => ev.stopPropagation()}
                            >
                              <input
                                type="text"
                                maxLength={48}
                                placeholder="İsim"
                                value={replyAuthor}
                                onChange={(ev) => setReplyAuthor(ev.target.value)}
                              />
                              <div className="guestbookReplyRow">
                                <input
                                  type="text"
                                  maxLength={280}
                                  placeholder="Yanıtını yaz..."
                                  value={replyText}
                                  onChange={(ev) => setReplyText(ev.target.value)}
                                  autoFocus
                                  required
                                />
                                <button
                                  type="submit"
                                  className="primary"
                                  aria-label="Yanıtı gönder"
                                  disabled={replyBusy || replyText.trim().length < 2}
                                >
                                  <Send size={13} />
                                </button>
                              </div>
                            </form>
                          )}

                          {isExpanded && replies.length > 0 && (
                            <div className="guestbookReplies">
                              {replies.map((r) => {
                                const rLiked = likedNotes.includes(r.id)
                                return (
                                  <article key={r.id} className="guestbookReplyCard">
                                    <div className="guestbookCardBody">
                                      <div className="guestbookCardMeta">
                                        <span>{r.author}</span>
                                        <time>{formatNoteDate(r.created)}</time>
                                      </div>
                                      <p>{r.message}</p>
                                    </div>
                                    <button
                                      type="button"
                                      className={rLiked ? "guestbookLikeBtn liked" : "guestbookLikeBtn"}
                                      aria-label="Beğen"
                                      aria-pressed={rLiked}
                                      onClick={() => void toggleNoteLike(r.id)}
                                    >
                                      <Heart size={14} fill={rLiked ? "currentColor" : "none"} />
                                      {(r.likes ?? 0) > 0 && <span>{r.likes}</span>}
                                    </button>
                                  </article>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
              )
            })()}
          </div>
        </div>
      )}

      {linkedinOpen && (
        <div className="shade galleryShade" onClick={() => setLinkedinOpen(false)}>
          <div
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Ahmet Tarık Bilge LinkedIn"
            onClick={(ev) => ev.stopPropagation()}
            style={{ maxWidth: 400, padding: "20px 24px 26px" }}
          >
            <div className="drawerTop" style={{ marginBottom: 14 }}>
              <h2>Ahmet Tarık Bilge</h2>
              <button autoFocus type="button" aria-label="Kapat" onClick={() => setLinkedinOpen(false)}>
                <X />
              </button>
            </div>
            <p style={{ margin: "0 0 18px", lineHeight: 1.6, fontSize: 14.5, color: "#e5e0d8" }}>
              Studio 916 projesinin yaratıcısı Ahmet Tarık Bilge&apos;nin LinkedIn profiline aşağıdan doğrudan ulaşabilirsiniz.
            </p>
            <a
              className="primary wide"
              href={LINKEDIN_FRAME.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: "none" }}
              onClick={() => setLinkedinOpen(false)}
            >
              <ExternalLink size={17} /> LinkedIn Profiline Git
            </a>
          </div>
        </div>
      )}

      {hermesOpen && (
        <div className="shade galleryShade" onClick={() => setHermesOpen(false)}>
          <div
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Hermes Heykeli"
            style={{ maxWidth: 460, borderRadius: 22, padding: "20px 24px 26px" }}
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="drawerTop" style={{ padding: "0 0 12px", marginBottom: 14, borderBottom: "1px solid var(--line)" }}>
              <div>
                <h2>Hermes</h2>
                <small style={{ color: "var(--gold)", fontSize: 12, marginTop: 3 }}>
                  İletişimin, Ticaretin ve Geçişlerin Habercisi
                </small>
              </div>
              <button autoFocus type="button" aria-label="Kapat" onClick={() => setHermesOpen(false)}>
                <X />
              </button>
            </div>
            <p style={{ lineHeight: 1.72, fontSize: 14.5, color: "#e8e3d8", margin: 0 }}>
              Antik Yunan mitolojisinde Olympos&apos;un kanatlı sandaletli habercisi <b>Hermes</b>, yalnızca tanrılar
              ile insanlar arasında değil; fikirler, sınırlar ve <b>ticaret</b> yolları arasında da köprü kuran zekâ ve{" "}
              <b>iletişim</b> tanrısıdır. Hızı, çevikliği ve dilin inceliklerine olan hâkimiyetiyle bilginin dolaşımını
              simgeleyen Hermes&apos;in mirası, bugün de anlamı ve aklı (<i>nous</i>) taşıyan dijital habercilerde,{" "}
              <b>Nous</b>&apos;un <b>Hermes</b> ajanı gibi modern zekâlarda yaşamaya devam ediyor. Bu sergide duran
              mermer sureti, hem fakültemizin iletişim ve ticaret ruhuna hem de insan yaratıcılığıyla yapay zekânın
              ortak haberciliğine küçük bir selamdır.
            </p>
          </div>
        </div>
      )}

      {selected && (() => {
        const curSlotIdx = exhibitedSlots.findIndex((sl) => sl.index === selected.index)
        const peekSlot =
          reelDragY !== 0 && exhibitedSlots.length > 1 && curSlotIdx >= 0
            ? exhibitedSlots[(curSlotIdx + (reelDragY < 0 ? 1 : -1) + exhibitedSlots.length) % exhibitedSlots.length]
            : null
        const peekShow = peekSlot?.show ?? null
        const peekCreators = peekShow
          ? peekShow.members && peekShow.members.length
            ? peekShow.members.map((m) => (m.last && m.last !== "-" ? `${m.first} ${m.last}` : m.first)).join(" & ")
            : peekShow.crew.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join(" & ")
          : ""
        return (
        <div
          className="shade galleryShade reelFullShade"
          onClick={() => closeReel()}
        >
          <div
            className={"reelModal" + (reelDragX !== 0 || reelDismissX !== null ? " xDragging" : "")}
            role="dialog"
            aria-modal="true"
            aria-label={selected.show ? selected.show.title : `Proje ${selected.index + 1}`}
            style={
              reelDismissX !== null
                ? { transform: `translate3d(${reelDismissX}px, 0, 0)`, transition: "transform .2s cubic-bezier(.22,1,.36,1)" }
                : reelDragX !== 0
                  ? { transform: `translate3d(${reelDragX}px, 0, 0)`, transition: "none" }
                  : undefined
            }
            onClick={(ev) => ev.stopPropagation()}
            onContextMenu={(ev) => ev.preventDefault()}
            onWheel={(ev) => {
              if (!selected.show || Math.abs(ev.deltaY) < 6) return
              const now = performance.now()
              if (now < reelWheelRef.current) return
              reelWheelRef.current = now + 380
              stepReel(Math.sign(ev.deltaY), 0)
            }}
            onPointerDown={(ev) => {
              if (!ev.isPrimary || (ev.target as Element).closest("button,.scrubWrap,.speedBadge")) return
              reelSwipeRef.current = { active: true, x0: ev.clientX, y0: ev.clientY, t0: performance.now(), axis: "" }
              clearTimeout(reelHoldTimerRef.current)
              reelIs2xRef.current = false
              if (selected.show) {
                reelHoldTimerRef.current = window.setTimeout(() => {
                  const v = reelVideoRef.current
                  if (v && !v.paused) {
                    reelIs2xRef.current = true
                    v.playbackRate = 2
                    setReelSpeed2x(true)
                  }
                }, 260)
              }
            }}
            onPointerMove={(ev) => {
              const sw = reelSwipeRef.current
              if (!sw.active || !ev.isPrimary) return
              const dx = ev.clientX - sw.x0
              const dy = ev.clientY - sw.y0
              if (reelIs2xRef.current) {
                if (dy > 38 && dy > Math.abs(dx) * 1.1) {
                  const nextLock = !reelLocked2xRef.current
                  reelLocked2xRef.current = nextLock
                  setReelLocked2x(nextLock)
                  setReelSpeed2x(nextLock)
                  if (reelVideoRef.current) reelVideoRef.current.playbackRate = nextLock ? 2 : 1
                  reelIs2xRef.current = false
                  sw.active = false
                  reelSkipTapRef.current = performance.now() + 350
                  setReelDragX(0)
                  setReelDragY(0)
                }
                return
              }
              if (Math.hypot(dx, dy) > 10) clearTimeout(reelHoldTimerRef.current)
              if (!sw.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                sw.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y"
              }
              if (sw.axis === "x") {
                setReelDragX(dx)
              } else if (sw.axis === "y" && selected.show) {
                setReelDragY(dy)
              }
            }}
            onPointerUp={(ev) => {
              const was2x = stopReel2x()
              const sw = reelSwipeRef.current
              if (was2x) {
                sw.active = false
                reelSkipTapRef.current = performance.now() + 350
                setReelDragX(0)
                setReelDragY(0)
                return
              }
              if (!sw.active || !ev.isPrimary) return
              sw.active = false
              const dx = ev.clientX - sw.x0
              const dy = ev.clientY - sw.y0
              const dt = Math.max(1, performance.now() - sw.t0)
              const w = ev.currentTarget.clientWidth || window.innerWidth || 400
              const h = ev.currentTarget.clientHeight || window.innerHeight || 700
              if (
                sw.axis === "x" &&
                (Math.abs(dx) > w * 0.22 || (Math.abs(dx) > 28 && Math.abs(dx) / dt > 0.32))
              ) {
                reelSkipTapRef.current = performance.now() + 350
                closeReel(dx > 0 ? w + 40 : -(w + 40))
              } else if (
                sw.axis === "y" &&
                selected.show &&
                (Math.abs(dy) > h * 0.16 || (Math.abs(dy) > 24 && Math.abs(dy) / dt > 0.32))
              ) {
                reelSkipTapRef.current = performance.now() + 350
                stepReel(dy < 0 ? 1 : -1, dy)
              } else {
                setReelDragX(0)
                setReelDragY(0)
              }
            }}
            onPointerCancel={() => {
              stopReel2x()
              reelSwipeRef.current.active = false
              setReelDragX(0)
              setReelDragY(0)
            }}
          >
            {peekShow && (
              <div
                className="screen peek"
                style={{ transform: `translate3d(0, calc(${reelDragY < 0 ? "100%" : "-100%"} + ${reelDragY}px), 0)` }}
                aria-hidden="true"
              >
                <img className="reelVideo" src={urlFor(peekShow, 0)} alt="" />
                <div className="reelGradient" />
                <div className="reelOverlay">
                  <div className="reelTitle">{peekShow.title}</div>
                  {peekCreators &&
                    peekCreators.toLocaleLowerCase("tr-TR") !== peekShow.title.toLocaleLowerCase("tr-TR") && (
                      <div className="reelAuthor">{peekCreators}</div>
                    )}
                </div>
              </div>
            )}
            {reelLeaving && (
              <div
                key={reelLeaving.key}
                className={"screen leaving " + (reelLeaving.dir < 0 ? "down" : "up")}
                style={{ ["--start-y" as string]: `${reelLeaving.startY}px` }}
                aria-hidden="true"
              >
                <img className="reelVideo" src={reelLeaving.poster} alt="" />
                <div className="reelGradient" />
                <div className="reelOverlay">
                  <div className="reelTitle">{reelLeaving.title}</div>
                  {reelLeaving.creators && <div className="reelAuthor">{reelLeaving.creators}</div>}
                </div>
              </div>
            )}
            <div
              className={
                "screen " +
                (reelLeaving ? (reelDir < 0 ? "enterDown" : "enterUp") : "") +
                (reelDragY !== 0 ? " dragging" : "")
              }
              style={
                reelDragY !== 0
                  ? { transform: `translate3d(0, ${reelDragY}px, 0)` }
                  : reelEnterFrom != null
                    ? { ["--start-y" as string]: `${reelEnterFrom}px` }
                    : undefined
              }
            >
            {selected.show ? (
              (() => {
                const show = selected.show
                const isReelLiked = reelLikedIds.includes(show.id)
                const creatorsLabel =
                  show.members && show.members.length
                    ? show.members.map((m) => (m.last && m.last !== "-" ? `${m.first} ${m.last}` : m.first)).join(" & ")
                    : show.crew.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join(" & ")
                const toggleReelLike = async () => {
                  const has = reelLikedIds.includes(show.id)
                  const delta: 1 | -1 = has ? -1 : 1
                  const next = has ? reelLikedIds.filter((id) => id !== show.id) : [...reelLikedIds, show.id]
                  setReelLikedIds(next)
                  try {
                    localStorage.setItem("916-likes", JSON.stringify(next))
                  } catch {}
                  onLikeCountChange?.(show.id, Math.max(0, (likeCounts?.[show.id] ?? 0) + delta))
                  if (!has) {
                    setReelHeartBurst(Date.now())
                    clearTimeout(reelHeartTimerRef.current)
                    reelHeartTimerRef.current = window.setTimeout(() => setReelHeartBurst(0), 760)
                  }
                  fetch("/api/likes", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: show.id, delta }),
                  })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((j: { id?: string; count?: number } | null) => {
                      if (j?.id && typeof j.count === "number") onLikeCountChange?.(j.id, j.count)
                    })
                    .catch(() => {})
                }
                const shareReel = async () => {
                  const url = `${location.origin}/?dizi=${show.id}`
                  try {
                    if (navigator.share) await navigator.share({ title: show.title, url })
                    else await navigator.clipboard.writeText(url)
                  } catch {}
                }
                return (
                  <>
                    <video
                      ref={reelVideoRef}
                      className="reelVideo"
                      src={urlFor(show, 1)}
                      poster={urlFor(show, 0)}
                      autoPlay
                      playsInline
                      muted={reelMuted}
                      loop
                      onLoadedMetadata={(ev) => {
                        setReelDuration(ev.currentTarget.duration || 0)
                        setReelElapsed(0)
                        ev.currentTarget.playbackRate = reelLocked2xRef.current || reelIs2xRef.current ? 2 : 1
                      }}
                      onTimeUpdate={(ev) => {
                        setReelElapsed(ev.currentTarget.currentTime || 0)
                      }}
                      onPlay={() => {
                        setReelPaused(false)
                        if (reelVideoRef.current) {
                          reelVideoRef.current.playbackRate = reelLocked2xRef.current || reelIs2xRef.current ? 2 : 1
                        }
                        fetch("/api/views", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ id: show.id }),
                        }).catch(() => {})
                      }}
                      onPause={() => setReelPaused(true)}
                      onClick={() => {
                        if (performance.now() < reelSkipTapRef.current) return
                        const v = reelVideoRef.current
                        if (!v) return
                        if (v.paused) {
                          v.play().catch(() => {})
                          return
                        }
                        const nextMuted = !v.muted
                        v.muted = nextMuted
                        setReelMuted(nextMuted)
                        setReelAudioHud(nextMuted ? "off" : "on")
                        clearTimeout(reelAudioTimerRef.current)
                        reelAudioTimerRef.current = window.setTimeout(() => setReelAudioHud(null), 950)
                      }}
                    />
                    <div className="reelGradient" />
                    {reelPaused && (
                      <button
                        type="button"
                        className="reelPlayBadge"
                        aria-label="Oynat"
                        onClick={() => reelVideoRef.current?.play().catch(() => {})}
                      >
                        <Play size={26} fill="currentColor" />
                      </button>
                    )}
                    {reelAudioHud && (
                      <div className="audioHud" aria-hidden="true">
                        {reelAudioHud === "off" ? <VolumeX size={28} /> : <Volume2 size={28} />}
                      </div>
                    )}
                    {reelHeartBurst > 0 && (
                      <div key={reelHeartBurst} className="heartBurst" aria-hidden="true">
                        <Heart size={78} fill="currentColor" />
                      </div>
                    )}
                    {reelSpeed2x && (
                      <button
                        type="button"
                        className={"speedBadge" + (reelLocked2x ? " locked" : "")}
                        aria-live="polite"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          if (reelLocked2x) unlockReel2x()
                        }}
                      >
                        {reelLocked2x && <Lock size={11} />}2×
                      </button>
                    )}
                    <div className="reelTopActions">
                      <button
                        autoFocus
                        type="button"
                        aria-label="Kapat"
                        onClick={() => {
                          setReelCommentsOpen(false)
                          setReelInfoOpen(false)
                          setSelected(null)
                        }}
                      >
                        <X size={19} />
                      </button>
                    </div>
                    <div className="rail reelRail">
                      <button
                        type="button"
                        className="railCountBtn"
                        aria-label="Beğen"
                        aria-pressed={isReelLiked}
                        onClick={() => void toggleReelLike()}
                      >
                        <Heart fill={isReelLiked ? "currentColor" : "none"} />
                        {(likeCounts?.[show.id] ?? 0) > 0 && <span>{likeCounts?.[show.id]}</span>}
                      </button>
                      <button
                        type="button"
                        className="railCountBtn"
                        aria-label="Yorumlar"
                        onClick={() => {
                          reelVideoRef.current?.pause()
                          setReelCommentsOpen(true)
                        }}
                      >
                        <MessageCircle />
                        {(commentCounts?.[show.id] ?? 0) > 0 && <span>{commentCounts?.[show.id]}</span>}
                      </button>
                      <button type="button" aria-label="Paylaş" onClick={() => void shareReel()}>
                        <Send />
                      </button>
                      <button
                        type="button"
                        aria-label="Künye"
                        onClick={() => {
                          reelVideoRef.current?.pause()
                          setReelInfoOpen(true)
                        }}
                      >
                        <Info />
                      </button>
                    </div>
                    <div className="reelOverlay">
                      <div className="reelTitle">{show.title}</div>
                      {creatorsLabel &&
                        creatorsLabel.toLocaleLowerCase("tr-TR") !== show.title.toLocaleLowerCase("tr-TR") && (
                          <div className="reelAuthor">{creatorsLabel}</div>
                        )}
                    </div>
                    <div
                      className="scrubWrap reelScrub"
                      role="slider"
                      aria-label="Video ilerleme çubuğu"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(reelDuration)}
                      aria-valuenow={Math.round(reelElapsed)}
                      onPointerDown={(ev) => {
                        ev.stopPropagation()
                        try {
                          ev.currentTarget.setPointerCapture(ev.pointerId)
                        } catch {}
                        const v = reelVideoRef.current
                        if (!v || !reelDuration) return
                        const rect = ev.currentTarget.getBoundingClientRect()
                        const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)))
                        v.currentTime = ratio * reelDuration
                        setReelElapsed(ratio * reelDuration)
                      }}
                      onPointerMove={(ev) => {
                        if (!(ev.buttons || ev.pointerType === "touch")) return
                        ev.stopPropagation()
                        const v = reelVideoRef.current
                        if (!v || !reelDuration) return
                        const rect = ev.currentTarget.getBoundingClientRect()
                        const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)))
                        v.currentTime = ratio * reelDuration
                        setReelElapsed(ratio * reelDuration)
                      }}
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      <div className="scrubTrack">
                        <div
                          className="scrubFill"
                          style={{
                            width: `${reelDuration > 0 ? Math.min(100, (reelElapsed / reelDuration) * 100) : 0}%`,
                          }}
                        >
                          <span className="scrubThumb" />
                        </div>
                      </div>
                    </div>
                  </>
                )
              })()
            ) : (
              <div className="reelEmpty">
                <img className="reelPlaceholderImg" src="/buraya-bakarlar.jpg" alt="Buraya Bakarlar" />
                <div className="reelGradient" />
                <div className="reelTopActions">
                  <button autoFocus type="button" aria-label="Kapat" onClick={() => setSelected(null)}>
                    <X size={19} />
                  </button>
                </div>
                <div className="reelOverlay">
                  <div className="reelAuthor">Proje {selected.index + 1}</div>
                  <div className="reelDept">{WINGS[selected.wing].label}</div>
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
        )
      })()}

      {selected?.show && reelInfoOpen && (
        <div
          className="shade commentsShade"
          onClick={() => {
            setReelInfoOpen(false)
            reelVideoRef.current?.play().catch(() => {})
          }}
        >
          <div className="drawer" role="dialog" aria-modal="true" aria-label="Künye" onClick={(ev) => ev.stopPropagation()}>
            <div className="drawerTop">
              <h2>Künye</h2>
              <button
                autoFocus
                type="button"
                aria-label="Kapat"
                onClick={() => {
                  setReelInfoOpen(false)
                  reelVideoRef.current?.play().catch(() => {})
                }}
              >
                <X />
              </button>
            </div>
            <div className="creditCard">
              <div className="creditBlock">
                <span className="creditLabel">Film Adı</span>
                <h2>{selected.show.title}</h2>
              </div>
              <div className="creditBlock">
                <span className="creditLabel">Eser Sahipleri</span>
                <p className="creditStrong">
                  {selected.show.members && selected.show.members.length
                    ? selected.show.members.map((m) => (m.last && m.last !== "-" ? `${m.first} ${m.last}` : m.first)).join(" & ")
                    : selected.show.crew}
                </p>
              </div>
              <div className="creditGrid">
                <div className="creditBlock">
                  <span className="creditLabel">Bölüm</span>
                  <p className="creditStrong">{selected.show.dept}</p>
                </div>
                <div className="creditBlock">
                  <span className="creditLabel">Hazırlanma Yılı</span>
                  <p className="creditStrong">{selected.show.term || "2026"}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selected?.show && reelCommentsOpen && (
        <CommentsDrawer
          projectId={selected.show.id}
          title={selected.show.title}
          isAdmin={isAdmin}
          onCountChange={onCommentCountChange}
          onClose={() => {
            setReelCommentsOpen(false)
            reelVideoRef.current?.play().catch(() => {})
          }}
        />
      )}
    </div>
  )
}
