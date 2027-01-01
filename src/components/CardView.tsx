import { AnimatePresence, motion } from 'framer-motion'
import { useState, type PointerEvent } from 'react'
import { CARD_DEFS } from '../engine/catalog.ts'
import type { CardId, DualMode } from '../engine/types.ts'
import { useCardArt } from '../utils/cardArt.ts'
import { playHover } from '../utils/sound.ts'
import { ShieldIcon, SwordIcon } from './Icons.tsx'

export type CardVfxKind =
  | 'trigger'
  | 'attack'
  | 'defense'
  | 'buff'
  | 'fire'
  | 'heal'
  | 'block'
  | 'summon'
  | 'bounce'

export type CalloutTone =
  | 'attack'
  | 'defense'
  | 'gold'
  | 'fire'
  | 'purple'
  | 'heal'
  | 'block'

export interface CardCallout {
  id: number
  text: string
  tone: CalloutTone
}

interface CardViewProps {
  defId?: CardId
  faceUp?: boolean
  selected?: boolean
  showTargetArrow?: boolean
  sourceActive?: boolean
  dimmed?: boolean
  compact?: boolean
  large?: boolean
  magoBonus?: number
  dualMode?: DualMode | null
  blocked?: boolean
  selectionOrder?: number | null
  warningBadge?: string | null
  vfx?: CardVfxKind | null
  callout?: CardCallout | null
  fanAngle?: number
  fanY?: number
  hoverOrigin?: 'bottom' | 'center' | 'top'
  disableHoverZoom?: boolean
  forceTooltip?: boolean
  tooltipAlign?: 'left' | 'center' | 'right'
  flat?: boolean
  baseZIndex?: number
  customScale?: number
  isDragGhost?: boolean
  initialPose?: {
    x?: number
    y?: number
    scale?: number
    rotate?: number
    opacity?: number
  }
  dataHandUid?: string
  scrubUid?: string
  touchScrubActive?: boolean
  layoutId?: string
  onPointerDown?: (e: PointerEvent<HTMLButtonElement>) => void
  onDoubleClick?: () => void
  onClick?: () => void
}

function fallbackSurface(defId: CardId): string {
  const role = CARD_DEFS[defId].role
  if (role === 'attack') return 'from-[#e5483c] to-[#9b201b]'
  if (role === 'defense') return 'from-[#38a651] to-[#1d632e]'
  return 'from-[#9152cc] to-[#51257c]'
}

function calloutClasses(tone: CalloutTone): string {
  switch (tone) {
    case 'attack':
      return 'bg-[#dc382e] text-white border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
    case 'defense':
      return 'bg-[#2b7fd4] text-white border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
    case 'gold':
      return 'bg-[#ff8c3a] text-[#0d0b0e] border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
    case 'fire':
      return 'bg-gradient-to-r from-[#ff4b2b] to-[#ff9a1f] text-white border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
    case 'purple':
      return 'bg-[#8345bd] text-white border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
    case 'heal':
      return 'bg-[#64c845] text-[#0d0b0e] border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
    case 'block':
      return 'bg-[#1f191d] text-[#ff8780] border-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
  }
}

function vfxGlowColor(vfx: CardVfxKind | null | undefined): string | null {
  switch (vfx) {
    case 'attack':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #ff5a4f, 0 0 28px 8px rgba(255, 75, 66, 0.85)'
    case 'defense':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #4da3ff, 0 0 28px 8px rgba(47, 123, 255, 0.85)'
    case 'buff':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #ffe066, 0 0 30px 10px rgba(255, 224, 102, 0.95)'
    case 'fire':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #ff8c3a, 0 0 32px 10px rgba(255, 92, 32, 0.95)'
    case 'heal':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #64c845, 0 0 28px 8px rgba(100, 200, 69, 0.9)'
    case 'block':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #f87171, 0 0 24px 6px rgba(239, 68, 68, 0.85)'
    case 'summon':
    case 'bounce':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #c084fc, 0 0 28px 8px rgba(168, 85, 247, 0.85)'
    case 'trigger':
      return '0 0 0 3px #0d0b0e, 0 0 0 6px #ff8c3a, 0 0 24px 6px rgba(255, 140, 58, 0.8)'
    default:
      return null
  }
}

const SPARK_OFFSETS = [
  { x: -34, y: -38 },
  { x: 36, y: -34 },
  { x: -42, y: 6 },
  { x: 44, y: 10 },
  { x: -24, y: 38 },
  { x: 28, y: 36 },
]

export function CardView({
  defId,
  faceUp = true,
  selected = false,
  showTargetArrow = false,
  sourceActive = false,
  dimmed = false,
  compact = false,
  large = false,
  magoBonus = 0,
  dualMode = null,
  blocked = false,
  selectionOrder = null,
  warningBadge = null,
  vfx = null,
  callout = null,
  fanAngle = 0,
  fanY = 0,
  hoverOrigin = 'center',
  disableHoverZoom = false,
  forceTooltip = false,
  tooltipAlign = 'center',
  flat = false,
  baseZIndex = 1,
  customScale = 1,
  isDragGhost = false,
  initialPose,
  dataHandUid,
  scrubUid,
  touchScrubActive = false,
  layoutId,
  onPointerDown,
  onDoubleClick,
  onClick,
}: CardViewProps) {
  const frontArt = useCardArt(defId ?? 'back')
  const backArt = useCardArt('back')
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false })
  const [mouseHoverZoom, setMouseHoverZoom] = useState(false)

  const def = defId ? CARD_DEFS[defId] : null
  const hasFrontArt = Boolean(def && frontArt)
  const canHoverZoom = !disableHoverZoom && !large && faceUp && Boolean(def)
  const isZoomed = canHoverZoom && mouseHoverZoom

  // Exact 709:1004 playing-card aspect ratio matching the hand-drawn PNGs!
  const size = large
    ? 'landscape-card-large w-44 sm:w-56 aspect-[709/1004]'
    : compact
      ? 'landscape-card-compact w-[3.8rem] min-[390px]:w-[4.2rem] sm:w-[5.25rem] lg:w-[5.8rem] aspect-[709/1004]'
      : 'landscape-card-hand w-[5.45rem] min-[390px]:w-[5.9rem] sm:w-[6.6rem] lg:w-[7.2rem] aspect-[709/1004]'

  const interactive = Boolean(onClick || onPointerDown)
  const vfxGlow = vfxGlowColor(vfx)

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return
    if (!interactive && !canHoverZoom) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 16,
      gx: px * 100,
      gy: py * 100,
      hovering: true,
    })
  }

  const handlePointerEnter = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return
    if (interactive || canHoverZoom) playHover()
    if (canHoverZoom) {
      setMouseHoverZoom(true)
    }
  }

  const handlePointerLeave = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return
    setMouseHoverZoom(false)
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false })
  }

  const zoomScale = compact ? 1.65 : 1.58
  const zoomY =
    hoverOrigin === 'bottom'
      ? fanY - 30
      : hoverOrigin === 'top'
        ? fanY + 10
        : fanY - 14

  const originY = hoverOrigin === 'bottom' ? 1 : hoverOrigin === 'top' ? 0 : 0.5

  const vfxAnimate =
    vfx === 'attack'
      ? { scale: [1, 1.18, 1.05], rotate: [fanAngle, fanAngle - 7, fanAngle + 5, fanAngle], y: [fanY, fanY - 16, fanY - 3] }
      : vfx === 'defense'
        ? { scale: [1, 1.16, 1.04], rotate: [fanAngle, fanAngle + 6, fanAngle - 4, fanAngle], y: [fanY, fanY - 13, fanY - 2] }
        : vfx === 'fire' || vfx === 'block'
          ? { scale: [1, 1.15, 0.96, 1.04], rotate: [fanAngle, fanAngle - 10, fanAngle + 9, fanAngle - 5, fanAngle], y: [fanY, fanY - 10, fanY] }
          : vfx === 'buff' || vfx === 'heal' || vfx === 'summon' || vfx === 'bounce' || vfx === 'trigger'
            ? { scale: [1, 1.18, 1.04], rotate: [fanAngle, fanAngle + 6, fanAngle - 5, fanAngle], y: [fanY, fanY - 15, fanY] }
            : isZoomed
              ? {
                  scale: zoomScale,
                  rotate: 0,
                  y: zoomY,
                }
              : touchScrubActive
                ? {
                    scale: 1.12,
                    rotate: 0,
                    y: fanY - 12,
                  }
                : isDragGhost
                  ? {
                      scale: 0.9,
                      rotate: 0,
                      y: fanY,
                    }
                  : {
                      scale: tilt.hovering
                        ? (disableHoverZoom ? 1.04 : 1.08) * customScale
                        : sourceActive
                          ? 1.06 * customScale
                          : customScale,
                      rotate: tilt.hovering ? 0 : fanAngle,
                      y: tilt.hovering
                        ? fanY - (disableHoverZoom ? 4 : 12)
                        : sourceActive
                          ? fanY - 7
                          : fanY,
                    }

  const useFlat = flat && faceUp
  const resolvedZIndex = isZoomed
    ? 60
    : touchScrubActive
      ? 45
      : tilt.hovering
        ? 38
        : vfx
          ? 32
          : sourceActive
            ? 28
            : selected
              ? Math.max(baseZIndex, 20)
              : baseZIndex

  const cardBoxShadow =
    vfxGlow ??
    (sourceActive || touchScrubActive
      ? '0 0 0 3px #0d0b0e, 0 0 0 6px #ff8c3a, 0 0 24px 6px rgba(255, 140, 58, 0.75)'
      : isZoomed
        ? '0 16px 32px rgba(0,0,0,0.68), 0 0 0 2.5px #ffe066'
        : tilt.hovering
          ? '6px 12px 0 rgba(13,11,14,0.85), 0 0 0 2px #dce6df'
          : '4px 5px 0 rgba(13,11,14,0.85)')

  const frontFaceContent = (
    <div
      className={`${useFlat ? '' : 'card-face '}absolute inset-0 overflow-hidden rounded-xl border-2 border-[#0d0b0e] bg-[#0d0b0e]`}
    >
      {def ? (
        hasFrontArt && frontArt ? (
          /* Pure, unobstructed hand-drawn card artwork! */
          <div className="relative h-full w-full overflow-hidden rounded-[0.65rem] bg-[#0d0b0e]">
            <img
              src={frontArt.src}
              alt={def.name}
              draggable={false}
              className="pointer-events-none h-full w-full select-none object-cover"
            />

            {/* Dynamic runtime stickers ONLY (never duplicate printed title/blurb!) */}
            {selectionOrder !== null && (
              <motion.span
                initial={{ scale: 0, rotate: -15 }}
                animate={{ scale: 1, rotate: -6 }}
                transition={{ type: 'spring', stiffness: 520, damping: 16 }}
                className="pointer-events-none absolute left-1 top-1 z-20 flex h-5 min-w-5 items-center justify-center rounded-lg border-2 border-[#0d0b0e] bg-[#64c845] px-1 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]"
              >
                #{selectionOrder}
              </motion.span>
            )}

            {magoBonus > 0 && (
              <motion.span
                initial={{ scale: 0, rotate: -15 }}
                animate={{ scale: 1, rotate: 6 }}
                transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                className="pointer-events-none absolute right-1 top-1 z-20 rounded-lg border-2 border-[#0d0b0e] bg-[#ffe066] px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]"
              >
                +{magoBonus}
              </motion.span>
            )}

            {warningBadge && !blocked && (
              <span className="pointer-events-none absolute inset-x-1 top-1 z-20 rounded-md border-2 border-[#0d0b0e] bg-[#ff8c3a] px-1 py-0.5 text-center font-display text-[8.5px] font-extrabold leading-none text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e] sm:text-[9.5px]">
                {warningBadge}
              </span>
            )}

            {dualMode && !blocked && (
              <motion.span
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`pointer-events-none absolute bottom-1.5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-lg border-2 border-[#0d0b0e] px-2 py-0.5 font-display text-[9px] font-extrabold leading-none text-white shadow-[2px_2px_0_#0d0b0e] sm:text-[10px] ${
                  dualMode === 'attack' ? 'bg-[#dc382e]' : 'bg-[#2b7fd4]'
                }`}
              >
                {dualMode === 'attack' ? (
                  <>
                    <SwordIcon className="h-2.5 w-2.5" />
                    <span>ATQ {def.attack}</span>
                  </>
                ) : (
                  <>
                    <ShieldIcon className="h-2.5 w-2.5" />
                    <span>DEF {def.defense}</span>
                  </>
                )}
              </motion.span>
            )}

            {/* Blocked overlay stamp */}
            <AnimatePresence>
              {blocked && (
                <motion.div
                  initial={{ opacity: 0, scale: 2.1, rotate: -22 }}
                  animate={{ opacity: 1, scale: 1, rotate: -10 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 20 }}
                  className="blocked-stripes pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                >
                  <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#dc382e] px-2 py-0.5 font-display text-[10px] font-extrabold tracking-wider text-white shadow-[2px_2px_0_#0d0b0e] sm:text-xs">
                    BLOQUEADA
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Subtle holographic foil glint on hover */}
            {tilt.hovering && (
              <div
                className="pointer-events-none absolute inset-0 z-20 mix-blend-overlay transition-opacity"
                style={{
                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.6), rgba(255,224,102,0.22) 38%, transparent 72%)`,
                }}
              />
            )}
          </div>
        ) : (
          /* Hand-inked comic parchment fallback when no PNG is present */
          <div
            className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[0.65rem] bg-gradient-to-b ${fallbackSurface(def.id)} p-1.5 text-white`}
          >
            <div className="card-pattern absolute inset-0" />
            <div className="relative z-10 rounded-md border-2 border-[#0d0b0e] bg-[#d5e0d9] px-1 py-0.5 text-center font-display text-[10px] font-extrabold leading-none text-[#0d0b0e]">
              {def.name}
            </div>
            <div className="relative z-10 flex flex-1 items-center justify-center">
              <span className={`font-display font-extrabold tracking-tight ${compact ? 'text-xl' : 'text-2xl'}`}>
                {def.role === 'attack'
                  ? `ATQ ${def.attack}`
                  : def.role === 'defense'
                    ? `DEF ${def.defense}`
                    : def.name.slice(0, 3).toUpperCase()}
              </span>
            </div>
            <div className="relative z-10 rounded-md border-2 border-[#0d0b0e] bg-[#d5e0d9] px-1 py-0.5 text-center text-[9px] font-extrabold leading-tight text-[#0d0b0e]">
              {def.blurb}
            </div>
            {magoBonus > 0 && (
              <span className="pointer-events-none absolute right-1 top-1 z-20 rounded-md border border-[#0d0b0e] bg-[#ffe066] px-1 text-[9px] font-extrabold text-[#0d0b0e]">
                +{magoBonus}
              </span>
            )}
          </div>
        )
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#72656a]">
          <span className="font-display text-2xl font-extrabold text-[#0d0b0e]">5</span>
        </div>
      )}
    </div>
  )

  return (
    <div
      data-hand-uid={dataHandUid}
      className={`no-callout pointer-events-none relative shrink-0 overflow-visible ${
        useFlat ? '' : 'card-perspective'
      }`}
      style={{
        zIndex: resolvedZIndex,
      }}
    >
      {/* Floating Balatro-style comic callout chip */}
      <AnimatePresence>
        {callout && (
          <motion.div
            key={callout.id}
            initial={{ opacity: 0, y: 6, scale: 0.55, rotate: -8 }}
            animate={{ opacity: 1, y: -8, scale: 1.02, rotate: -2 }}
            exit={{ opacity: 0, y: -18, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 460, damping: 18 }}
            className={`pointer-events-none absolute top-0 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-xl border-2 px-2 py-0.5 font-display text-[10.5px] font-extrabold tracking-wide sm:text-xs ${calloutClasses(callout.tone)}`}
          >
            {callout.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Targetable pulsing pointer arrow (table targets only) */}
      {selected && showTargetArrow && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: [0, -4, 0] }}
          transition={{ duration: 0.8, repeat: Infinity }}
          className="pointer-events-none absolute -top-4 left-1/2 z-30 -translate-x-1/2 font-display text-xs font-extrabold text-[#ffe066] drop-shadow-[0_2px_0_#0d0b0e] sm:text-sm"
        >
          ▼
        </motion.div>
      )}

      {/* Particle burst when VFX fires */}
      <AnimatePresence>
        {vfx && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            {SPARK_OFFSETS.map((spark, i) => (
              <motion.span
                key={`${vfx}-${i}`}
                initial={{ opacity: 1, x: 0, y: 0, scale: 0.5 }}
                animate={{ opacity: 0, x: spark.x, y: spark.y, scale: 1.25 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.48, ease: 'easeOut', delay: i * 0.015 }}
                className="absolute h-2.5 w-2.5 rounded-full border border-[#0d0b0e]"
                style={{
                  background:
                    vfx === 'attack' || vfx === 'fire'
                      ? '#ff8c3a'
                      : vfx === 'defense'
                        ? '#3f93d6'
                        : vfx === 'heal'
                          ? '#64c845'
                          : '#ffe066',
                }}
              />
            ))}
          </div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        layout={useFlat ? undefined : layoutId ? true : 'position'}
        layoutId={useFlat ? undefined : layoutId}
        initial={
          initialPose ?? {
            opacity: 0,
            scale: 0.82,
            x: 0,
            y: useFlat ? 16 : -18,
            rotate: useFlat ? 0 : -6,
          }
        }
        animate={{
          opacity: isDragGhost ? 0.16 : dimmed && !isZoomed ? 0.52 : 1,
          x: 0,
          ...vfxAnimate,
        }}
        exit={{ opacity: 0, scale: 0.72, y: useFlat ? -14 : -22, rotate: useFlat ? 0 : 10 }}
        whileTap={interactive && !onPointerDown ? { scale: isZoomed ? zoomScale * 0.96 : 0.96 } : undefined}
        transition={{
          type: 'spring',
          stiffness: 480,
          damping: 30,
          mass: 0.85,
        }}
        data-scrub-card={faceUp && def && scrubUid ? def.id : undefined}
        data-scrub-uid={faceUp && def && scrubUid ? scrubUid : undefined}
        data-scrub-mago={faceUp && def && scrubUid ? String(magoBonus) : undefined}
        data-scrub-dual={faceUp && def && scrubUid && dualMode ? dualMode : undefined}
        data-scrub-blocked={faceUp && def && scrubUid && blocked ? '1' : undefined}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerMove={handlePointerMove}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
        tabIndex={interactive ? 0 : -1}
        aria-disabled={!interactive || undefined}
        style={{
          originX: 0.5,
          originY,
        }}
        className={`no-callout pointer-events-auto relative ${size} select-none rounded-xl text-left focus:outline-none ${
          interactive ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        {/* Effect tooltip locked snugly to the scaled card edge */}
        <AnimatePresence>
          {(isZoomed || forceTooltip) && def && (() => {
            const activeScale = isZoomed ? zoomScale : customScale || 1
            const invScale = 1 / activeScale
            const originXStr =
              tooltipAlign === 'left' ? '0%' : tooltipAlign === 'right' ? '100%' : '50%'
            const alignClass =
              tooltipAlign === 'left'
                ? 'left-0'
                : tooltipAlign === 'right'
                  ? 'right-0'
                  : 'left-1/2 -translate-x-1/2'
            return (
              <motion.div
                initial={{ opacity: 0, scale: invScale * 0.9 }}
                animate={{ opacity: 1, scale: invScale }}
                exit={{ opacity: 0, scale: invScale * 0.92 }}
                transition={{ duration: 0.12 }}
                style={
                  hoverOrigin === 'top'
                    ? {
                        top: 'calc(100% + 5px)',
                        transformOrigin: `${originXStr} 0%`,
                      }
                    : {
                        bottom: 'calc(100% + 6px)',
                        transformOrigin: `${originXStr} 100%`,
                      }
                }
                className={`stone-plaque pointer-events-none absolute ${alignClass} z-50 w-44 rounded-xl px-2.5 py-1.5 text-center sm:w-48`}
              >
                <p className="font-display text-xs font-extrabold leading-tight text-[#0d0b0e]">
                  {def.name}
                </p>
                <p className="mt-0.5 text-[11px] font-bold leading-snug text-[#26202a]">
                  {dualMode
                    ? dualMode === 'attack'
                      ? `Actúa como ${def.attack} de ataque`
                      : `Actúa como ${def.defense} de defensa`
                    : def.blurb}
                </p>
                {magoBonus > 0 && (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#b45309]">
                    Potenciada +{magoBonus} por Mago
                  </p>
                )}
                {blocked && (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#dc382e]">
                    Ataque bloqueado por Esqueleto
                  </p>
                )}
              </motion.div>
            )
          })()}
        </AnimatePresence>

        {useFlat ? (
          /* Flat 2D wrapper for hand cards: zero 3D hit-test drift on mobile touchscreens! */
          <div
            style={{ boxShadow: cardBoxShadow }}
            className={`relative h-full w-full rounded-xl ${
              selected ? 'card-target-glow' : ''
            }`}
          >
            {frontFaceContent}
          </div>
        ) : (
          /* 3D Tilt + Flip inner wrapper for board cards */
          <motion.div
            initial={{ rotateY: faceUp ? 0 : 180, rotateX: 0 }}
            animate={{
              rotateY: (faceUp ? 0 : 180) + (tilt.hovering ? tilt.ry : 0),
              rotateX: tilt.hovering ? tilt.rx : 0,
            }}
            transition={{
              rotateY: { type: 'spring', stiffness: 260, damping: 22 },
              rotateX: { type: 'spring', stiffness: 320, damping: 26 },
            }}
            style={{ boxShadow: cardBoxShadow }}
            className={`card-3d-inner relative h-full w-full rounded-xl ${
              selected ? 'card-target-glow' : ''
            }`}
          >
            {/* FRONT FACE */}
            {frontFaceContent}

            {/* BACK FACE */}
            <div className="card-face card-face-back absolute inset-0 overflow-hidden rounded-xl border-2 border-[#0d0b0e] bg-[#0d0b0e]">
              {backArt ? (
                <img
                  src={backArt.src}
                  alt="Reverso 5 LIVES"
                  draggable={false}
                  className="pointer-events-none h-full w-full select-none object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#72656a] p-2">
                  <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#3f93d6] px-2 py-0.5 font-display text-xs font-extrabold text-[#0d0b0e]">
                    5 LIVES
                  </span>
                </div>
              )}
              {tilt.hovering && (
                <div
                  className="pointer-events-none absolute inset-0 mix-blend-overlay"
                  style={{
                    background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,235,165,0.5), transparent 65%)`,
                  }}
                />
              )}
            </div>
          </motion.div>
        )}
      </motion.button>
    </div>
  )
}
