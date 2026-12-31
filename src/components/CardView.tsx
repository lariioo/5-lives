import { AnimatePresence, motion } from 'framer-motion'
import { useState, type MouseEvent, type PointerEvent } from 'react'
import { CARD_DEFS } from '../engine/catalog.ts'
import type { CardId, DualMode } from '../engine/types.ts'
import { useCardArt } from '../utils/cardArt.ts'
import { playHover } from '../utils/sound.ts'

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
  layoutId?: string
  onHoverChange?: (hovering: boolean, rect?: DOMRect) => void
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
  layoutId,
  onHoverChange,
  onDoubleClick,
  onClick,
}: CardViewProps) {
  const frontArt = useCardArt(defId ?? 'back')
  const backArt = useCardArt('back')
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false })

  const def = defId ? CARD_DEFS[defId] : null
  const hasFrontArt = Boolean(def && frontArt)

  // Exact 709:1004 playing-card aspect ratio matching the hand-drawn PNGs!
  const size = large
    ? 'landscape-card-large w-44 sm:w-56 aspect-[709/1004]'
    : compact
      ? 'landscape-card-compact w-[3.7rem] sm:w-[5.15rem] lg:w-[5.8rem] aspect-[709/1004]'
      : 'landscape-card-hand w-[4.75rem] sm:w-[6.25rem] lg:w-[7rem] aspect-[709/1004]'

  const interactive = Boolean(onClick)
  const vfxGlow = vfxGlowColor(vfx)

  const handleMouseMove = (e: MouseEvent<HTMLButtonElement>) => {
    if (!interactive) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    setTilt({
      rx: (0.5 - py) * 16,
      ry: (px - 0.5) * 18,
      gx: px * 100,
      gy: py * 100,
      hovering: true,
    })
  }

  const handleMouseEnter = () => {
    if (interactive) playHover()
  }

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false })
  }

  const handlePointerEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && faceUp && def) {
      onHoverChange?.(true, e.currentTarget.getBoundingClientRect())
    }
  }

  const handlePointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      onHoverChange?.(false)
    }
  }

  const vfxAnimate =
    vfx === 'attack'
      ? { scale: [1, 1.18, 1.05], rotate: [fanAngle, fanAngle - 7, fanAngle + 5, fanAngle], y: [fanY, fanY - 16, fanY - 3] }
      : vfx === 'defense'
        ? { scale: [1, 1.16, 1.04], rotate: [fanAngle, fanAngle + 6, fanAngle - 4, fanAngle], y: [fanY, fanY - 13, fanY - 2] }
        : vfx === 'fire' || vfx === 'block'
          ? { scale: [1, 1.15, 0.96, 1.04], rotate: [fanAngle, fanAngle - 10, fanAngle + 9, fanAngle - 5, fanAngle], y: [fanY, fanY - 10, fanY] }
          : vfx === 'buff' || vfx === 'heal' || vfx === 'summon' || vfx === 'bounce' || vfx === 'trigger'
            ? { scale: [1, 1.18, 1.04], rotate: [fanAngle, fanAngle + 6, fanAngle - 5, fanAngle], y: [fanY, fanY - 15, fanY] }
            : {
                scale: tilt.hovering ? 1.08 : sourceActive ? 1.06 : 1,
                rotate: tilt.hovering ? 0 : fanAngle,
                y: tilt.hovering ? fanY - 14 : sourceActive ? fanY - 7 : fanY,
              }

  return (
    <div
      className="card-perspective relative shrink-0 overflow-visible"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      {/* Floating Balatro-style comic callout chip */}
      <AnimatePresence>
        {callout && (
          <motion.div
            key={callout.id}
            initial={{ opacity: 0, y: 8, scale: 0.5, rotate: -10 }}
            animate={{ opacity: 1, y: -12, scale: 1.04, rotate: -3 }}
            exit={{ opacity: 0, y: -24, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 460, damping: 18 }}
            className={`pointer-events-none absolute top-0 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-xl border-2 px-2 py-0.5 font-display text-[11px] font-extrabold tracking-wide sm:text-xs ${calloutClasses(callout.tone)}`}
          >
            {callout.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Targetable pulsing pointer arrow */}
      {selected && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: [0, -5, 0] }}
          transition={{ duration: 0.8, repeat: Infinity }}
          className="pointer-events-none absolute -top-5 left-1/2 z-30 -translate-x-1/2 font-display text-sm font-extrabold text-[#ffe066] drop-shadow-[0_2px_0_#0d0b0e]"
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
        layout={layoutId ? true : 'position'}
        layoutId={layoutId}
        initial={{ opacity: 0, scale: 0.72, y: -22, rotate: -6 }}
        animate={{
          opacity: dimmed ? 0.52 : 1,
          ...vfxAnimate,
        }}
        exit={{ opacity: 0, scale: 0.6, y: -24, rotate: 12 }}
        whileTap={interactive ? { scale: 0.94 } : undefined}
        transition={{
          type: 'spring',
          stiffness: 420,
          damping: 22,
        }}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        disabled={!interactive}
        style={{
          zIndex: tilt.hovering ? 30 : vfx ? 25 : sourceActive ? 20 : 1,
        }}
        className={`relative ${size} select-none rounded-xl text-left focus:outline-none ${
          interactive ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        {/* 3D Tilt + Flip inner wrapper */}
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
          style={{
            boxShadow:
              vfxGlow ??
              (sourceActive
                ? '0 0 0 3px #0d0b0e, 0 0 0 6px #ff8c3a, 0 0 24px 6px rgba(255, 140, 58, 0.75)'
                : tilt.hovering
                  ? '6px 12px 0 rgba(13,11,14,0.85), 0 0 0 2px #dce6df'
                  : '4px 5px 0 rgba(13,11,14,0.85)'),
          }}
          className={`card-3d-inner relative h-full w-full rounded-xl ${
            selected ? 'card-target-glow' : ''
          }`}
        >
          {/* FRONT FACE */}
          <div className="card-face absolute inset-0 overflow-hidden rounded-xl border-2 border-[#0d0b0e] bg-[#0d0b0e]">
            {def ? (
              hasFrontArt && frontArt ? (
                /* Pure, unobstructed hand-drawn card artwork! */
                <div className="relative h-full w-full overflow-hidden rounded-[0.65rem] bg-[#0d0b0e]">
                  <img
                    src={frontArt.src}
                    alt={def.name}
                    draggable={false}
                    className="h-full w-full object-cover"
                  />

                  {/* Dynamic runtime stickers ONLY (never duplicate printed title/blurb!) */}
                  {selectionOrder !== null && (
                    <motion.span
                      initial={{ scale: 0, rotate: -15 }}
                      animate={{ scale: 1, rotate: -6 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 16 }}
                      className="absolute left-1 top-1 z-20 flex h-5 min-w-5 items-center justify-center rounded-lg border-2 border-[#0d0b0e] bg-[#64c845] px-1 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]"
                    >
                      #{selectionOrder}
                    </motion.span>
                  )}

                  {magoBonus > 0 && (
                    <motion.span
                      initial={{ scale: 0, rotate: -15 }}
                      animate={{ scale: 1, rotate: 6 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                      className="absolute right-1 top-1 z-20 rounded-lg border-2 border-[#0d0b0e] bg-[#ffe066] px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]"
                    >
                      +{magoBonus} ✨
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
                      className={`pointer-events-none absolute bottom-1.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border-2 border-[#0d0b0e] px-2 py-0.5 font-display text-[9px] font-extrabold leading-none text-white shadow-[2px_2px_0_#0d0b0e] sm:text-[10px] ${
                        dualMode === 'attack' ? 'bg-[#dc382e]' : 'bg-[#2b7fd4]'
                      }`}
                    >
                      {dualMode === 'attack' ? `⚔️ ATQ ${def.attack}` : `🛡️ DEF ${def.defense}`}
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
                    <span className={compact ? 'text-3xl' : 'text-4xl'}>{def.emoji}</span>
                  </div>
                  <div className="relative z-10 rounded-md border-2 border-[#0d0b0e] bg-[#d5e0d9] px-1 py-0.5 text-center text-[9px] font-extrabold leading-tight text-[#0d0b0e]">
                    {def.blurb}
                  </div>
                  {magoBonus > 0 && (
                    <span className="absolute right-1 top-1 z-20 rounded-md border border-[#0d0b0e] bg-[#ffe066] px-1 text-[9px] font-extrabold text-[#0d0b0e]">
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

          {/* BACK FACE */}
          <div className="card-face card-face-back absolute inset-0 overflow-hidden rounded-xl border-2 border-[#0d0b0e] bg-[#0d0b0e]">
            {backArt ? (
              <img
                src={backArt.src}
                alt="Reverso 5 LIVES"
                draggable={false}
                className="h-full w-full object-cover"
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
      </motion.button>
    </div>
  )
}
