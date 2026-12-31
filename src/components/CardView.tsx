import { AnimatePresence, motion } from 'framer-motion'
import { useState, type MouseEvent } from 'react'
import { CARD_DEFS, isDual } from '../engine/catalog.ts'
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
  hiddenFromRival?: boolean
  warningBadge?: string | null
  vfx?: CardVfxKind | null
  callout?: CardCallout | null
  fanAngle?: number
  fanY?: number
  layoutId?: string
  onClick?: () => void
}

function roleStyles(defId: CardId): {
  frame: string
  surface: string
  badgeBg: string
  glow: string
} {
  const role = CARD_DEFS[defId].role
  if (role === 'attack') {
    return {
      frame: 'border-[#ff9d94] bg-[#7a1d18]',
      surface: 'from-[#ff6b5e] via-[#d63b33] to-[#8f1f1b]',
      badgeBg: 'bg-[#ffe4df] text-[#8f1f1b]',
      glow: 'rgba(255, 92, 82, 0.72)',
    }
  }
  if (role === 'defense') {
    return {
      frame: 'border-[#9ec6ff] bg-[#163876]',
      surface: 'from-[#6ea8ff] via-[#2f6fdb] to-[#1a408a]',
      badgeBg: 'bg-[#e3efff] text-[#163876]',
      glow: 'rgba(72, 148, 255, 0.72)',
    }
  }
  return {
    frame: 'border-[#e0c3ff] bg-[#481b76]',
    surface: 'from-[#c792ff] via-[#813ec4] to-[#4a1c7a]',
    badgeBg: 'bg-[#f4e8ff] text-[#4a1c7a]',
    glow: 'rgba(186, 114, 255, 0.75)',
  }
}

function calloutClasses(tone: CalloutTone): string {
  switch (tone) {
    case 'attack':
      return 'bg-[#ff4b42] text-white border-[#ffd0cc] shadow-[0_6px_18px_rgba(255,75,66,0.65)]'
    case 'defense':
      return 'bg-[#2f7bff] text-white border-[#c8e1ff] shadow-[0_6px_18px_rgba(47,123,255,0.65)]'
    case 'gold':
      return 'bg-[#f6c94c] text-[#2a1b12] border-white shadow-[0_6px_18px_rgba(246,201,76,0.75)]'
    case 'fire':
      return 'bg-gradient-to-r from-[#ff512f] to-[#f09819] text-white border-[#ffe8a3] shadow-[0_6px_22px_rgba(255,95,40,0.85)]'
    case 'purple':
      return 'bg-[#9b4dff] text-white border-[#ebd6ff] shadow-[0_6px_18px_rgba(155,77,255,0.75)]'
    case 'heal':
      return 'bg-[#22c55e] text-white border-[#dcfce7] shadow-[0_6px_20px_rgba(34,197,94,0.8)]'
    case 'block':
      return 'bg-[#1f1917] text-[#ff8780] border-[#ff6b6b] shadow-[0_6px_18px_rgba(0,0,0,0.7)]'
  }
}

function vfxGlowColor(vfx: CardVfxKind | null | undefined): string | null {
  switch (vfx) {
    case 'attack':
      return '0 0 0 4px #ff7066, 0 0 30px 10px rgba(255, 75, 66, 0.85)'
    case 'defense':
      return '0 0 0 4px #7bb5ff, 0 0 30px 10px rgba(47, 123, 255, 0.85)'
    case 'buff':
      return '0 0 0 4px #ffe37a, 0 0 34px 12px rgba(246, 201, 76, 0.95)'
    case 'fire':
      return '0 0 0 4px #ff8c38, 0 0 36px 12px rgba(255, 92, 32, 0.95)'
    case 'heal':
      return '0 0 0 4px #86efac, 0 0 32px 10px rgba(34, 197, 94, 0.9)'
    case 'block':
      return '0 0 0 4px #f87171, 0 0 28px 8px rgba(239, 68, 68, 0.85)'
    case 'summon':
    case 'bounce':
      return '0 0 0 4px #d8b4fe, 0 0 30px 10px rgba(168, 85, 247, 0.85)'
    case 'trigger':
      return '0 0 0 4px #fde047, 0 0 28px 8px rgba(250, 204, 21, 0.85)'
    default:
      return null
  }
}

function statPill(
  defId: CardId,
  magoBonus: number,
  dualMode: DualMode | null,
): string | null {
  const def = CARD_DEFS[defId]
  if (def.basic && def.role === 'attack') return `⚔️${def.attack + magoBonus}`
  if (def.basic && def.role === 'defense') return `🛡️${def.defense + magoBonus}`
  if (defId === 'caballero') return '⚔️1 🛡️1'
  if (defId === 'gusano') return '⚔️1 🪱'
  if (isDual(defId)) {
    if (dualMode === 'attack') return `⚔️${def.attack}`
    if (dualMode === 'defense') return `🛡️${def.defense}`
    return `⚔️${def.attack}/🛡️${def.defense}`
  }
  return null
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
  hiddenFromRival = false,
  warningBadge = null,
  vfx = null,
  callout = null,
  fanAngle = 0,
  fanY = 0,
  layoutId,
  onClick,
}: CardViewProps) {
  const frontArt = useCardArt(defId ?? 'back')
  const backArt = useCardArt('back')
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false })

  const def = defId ? CARD_DEFS[defId] : null
  const styles = def ? roleStyles(def.id) : null
  const pill = def ? statPill(def.id, magoBonus, dualMode) : null
  const hasFrontArt = Boolean(def && frontArt)
  const size = large
    ? 'h-48 w-32'
    : compact
      ? 'h-[7.2rem] w-[5.1rem] sm:h-[8.4rem] sm:w-[5.9rem]'
      : 'h-[9.2rem] w-[6.4rem] sm:h-[11rem] sm:w-[7.6rem]'

  const interactive = Boolean(onClick)
  const vfxGlow = vfxGlowColor(vfx)

  const handleMouseMove = (e: MouseEvent<HTMLButtonElement>) => {
    if (!interactive) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    setTilt({
      rx: (0.5 - py) * 18,
      ry: (px - 0.5) * 20,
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

  // Balatro-style jump/wiggle motion when triggered
  const vfxAnimate =
    vfx === 'attack'
      ? { scale: [1, 1.2, 1.06], rotate: [fanAngle, fanAngle - 7, fanAngle + 5, fanAngle], y: [fanY, fanY - 18, fanY - 4] }
      : vfx === 'defense'
        ? { scale: [1, 1.17, 1.05], rotate: [fanAngle, fanAngle + 6, fanAngle - 4, fanAngle], y: [fanY, fanY - 14, fanY - 3] }
        : vfx === 'fire' || vfx === 'block'
          ? { scale: [1, 1.16, 0.96, 1.04], rotate: [fanAngle, fanAngle - 10, fanAngle + 9, fanAngle - 5, fanAngle], y: [fanY, fanY - 12, fanY] }
          : vfx === 'buff' || vfx === 'heal' || vfx === 'summon' || vfx === 'bounce' || vfx === 'trigger'
            ? { scale: [1, 1.2, 1.04], rotate: [fanAngle, fanAngle + 6, fanAngle - 5, fanAngle], y: [fanY, fanY - 16, fanY] }
            : {
                scale: tilt.hovering ? 1.09 : sourceActive ? 1.06 : 1,
                rotate: tilt.hovering ? 0 : fanAngle,
                y: tilt.hovering ? fanY - 16 : sourceActive ? fanY - 8 : fanY,
              }

  return (
    <div className="card-perspective relative shrink-0 overflow-visible">
      {/* Floating Balatro-style callout chip */}
      <AnimatePresence>
        {callout && (
          <motion.div
            key={callout.id}
            initial={{ opacity: 0, y: 12, scale: 0.45, rotate: -14 }}
            animate={{ opacity: 1, y: -22, scale: 1.08, rotate: -4 }}
            exit={{ opacity: 0, y: -44, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 460, damping: 18 }}
            className={`pointer-events-none absolute -top-3 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-xl border-2 px-2.5 py-0.5 font-display text-xs font-bold tracking-wide sm:text-sm ${calloutClasses(callout.tone)}`}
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
          className="pointer-events-none absolute -top-5 left-1/2 z-30 -translate-x-1/2 font-display text-sm font-bold text-[#ffe37a] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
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
                className="absolute h-2.5 w-2.5 rounded-full"
                style={{
                  background:
                    vfx === 'attack' || vfx === 'fire'
                      ? '#ff9b52'
                      : vfx === 'defense'
                        ? '#7bc4ff'
                        : vfx === 'heal'
                          ? '#4ade80'
                          : '#fde047',
                  boxShadow: '0 0 8px currentColor',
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
        initial={{ opacity: 0, scale: 0.72, y: -26, rotate: -6 }}
        animate={{
          opacity: dimmed ? 0.52 : 1,
          ...vfxAnimate,
        }}
        exit={{ opacity: 0, scale: 0.6, y: -28, rotate: 12 }}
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
        disabled={!interactive}
        style={{
          zIndex: tilt.hovering ? 30 : vfx ? 25 : sourceActive ? 20 : 1,
        }}
        className={`relative ${size} select-none rounded-2xl text-left focus:outline-none ${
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
                ? '0 0 0 3px #f6c94c, 0 0 24px 6px rgba(246, 201, 76, 0.7)'
                : tilt.hovering
                  ? '0 18px 28px rgba(0,0,0,0.55), 0 0 0 2px rgba(255,246,232,0.75)'
                  : '0 8px 16px rgba(0,0,0,0.42)'),
          }}
          className={`card-3d-inner relative h-full w-full rounded-2xl ${
            selected ? 'card-target-glow' : ''
          }`}
        >
          {/* FRONT FACE */}
          <div
            className={`card-face absolute inset-0 overflow-hidden rounded-2xl border-2 ${
              styles ? styles.frame : 'border-[#f0d48a] bg-[#3b1020]'
            }`}
          >
            {def && styles ? (
              <div
                className={`relative flex h-full w-full flex-col overflow-hidden rounded-[0.85rem] bg-gradient-to-b ${styles.surface} text-white`}
              >
                {/* Full-bleed custom illustration if present */}
                {hasFrontArt && frontArt ? (
                  <img
                    src={frontArt.src}
                    alt={def.name}
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="card-pattern absolute inset-0 opacity-90" />
                )}

                {/* Subtle legibility gradient over custom art */}
                {hasFrontArt && (
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/82" />
                )}

                {/* Top bar: Name + stat pill + Mago bonus */}
                <div className="relative z-10 flex items-start justify-between gap-1 px-1.5 pt-1.5">
                  <span className="font-display text-[11px] font-semibold leading-none tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] sm:text-xs">
                    {def.name}
                  </span>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    {pill && (
                      <span
                        className={`rounded-md px-1 py-0.5 font-display text-[9px] font-bold leading-none shadow sm:text-[10px] ${styles.badgeBg}`}
                      >
                        {pill}
                      </span>
                    )}
                    {magoBonus > 0 && (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                        className="rounded-full border border-white/80 bg-[#f6c94c] px-1.5 py-0.5 font-display text-[9px] font-extrabold leading-none text-[#2a1b12] shadow"
                      >
                        +{magoBonus} ✨
                      </motion.span>
                    )}
                  </div>
                </div>

                {/* Center artwork window (emoji emblem when no image uploaded yet) */}
                <div className="relative z-10 flex flex-1 items-center justify-center">
                  {!hasFrontArt && (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/22 shadow-inner ring-1 ring-white/25 sm:h-16 sm:w-16">
                      <span className={compact ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'}>
                        {def.emoji}
                      </span>
                    </div>
                  )}
                </div>

                {/* Bottom effect banner */}
                <div
                  className={`relative z-10 px-1.5 pb-1.5 pt-1 ${
                    hasFrontArt ? 'bg-black/55 backdrop-blur-[2px]' : 'bg-black/25'
                  }`}
                >
                  <p className="text-[9px] font-extrabold leading-tight text-white/95 drop-shadow sm:text-[10.5px]">
                    {dualMode
                      ? dualMode === 'attack'
                        ? `⚔️ Ataque (${def.attack})`
                        : `🛡️ Defensa (${def.defense})`
                      : def.blurb}
                  </p>
                </div>

                {/* Face-down to rival indicator (owner can still peek their own card!) */}
                {hiddenFromRival && !blocked && (
                  <span className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f0d48a]/70 bg-black/75 px-2 py-0.5 font-display text-[9px] font-bold tracking-wide text-[#f6d98c] shadow-md backdrop-blur-xs">
                    🙈 Oculta
                  </span>
                )}

                {/* Proactive warning badge (e.g. Mago sin básica) */}
                {warningBadge && !blocked && (
                  <span className="pointer-events-none absolute inset-x-1 bottom-7 z-20 rounded-md border border-[#fde047] bg-[#78350f]/95 px-1 py-0.5 text-center font-display text-[9px] font-bold leading-tight text-[#fef08a] shadow-md">
                    {warningBadge}
                  </span>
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
                      <span className="rounded-lg border-2 border-[#ff8780] bg-[#1c1010]/90 px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#ff8780] shadow-lg sm:text-xs">
                        BLOQUEADA
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Holographic foil sheen on hover */}
                {tilt.hovering && (
                  <div
                    className="pointer-events-none absolute inset-0 z-20 rounded-[0.85rem] mix-blend-overlay transition-opacity"
                    style={{
                      background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.68), rgba(255,230,150,0.22) 38%, transparent 72%)`,
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="card-back-pattern flex h-full w-full items-center justify-center rounded-[0.85rem]">
                <span className="font-display text-2xl text-[#f0d48a]">5</span>
              </div>
            )}
          </div>

          {/* BACK FACE */}
          <div className="card-face card-face-back absolute inset-0 overflow-hidden rounded-2xl border-2 border-[#f0d48a] bg-[#3b1020]">
            {backArt ? (
              <img
                src={backArt.src}
                alt="Reverso"
                draggable={false}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="card-back-pattern flex h-full w-full flex-col items-center justify-center p-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#f0d48a]/80 bg-black/30 shadow-inner">
                  <span className="font-display text-2xl font-bold text-[#f6d98c]">5</span>
                </div>
                <span className="mt-1 font-display text-[9px] tracking-[0.22em] text-[#f0d48a]/80">
                  LIVES
                </span>
              </div>
            )}
            {tilt.hovering && (
              <div
                className="pointer-events-none absolute inset-0 mix-blend-overlay"
                style={{
                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,235,165,0.55), transparent 65%)`,
                }}
              />
            )}
          </div>
        </motion.div>
      </motion.button>
    </div>
  )
}
