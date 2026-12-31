import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { CARD_DEFS } from '../engine/catalog.ts'
import type { CardId, DualMode } from '../engine/types.ts'

interface CardViewProps {
  defId?: CardId
  faceUp?: boolean
  selected?: boolean
  dimmed?: boolean
  compact?: boolean
  magoBonus?: number
  dualMode?: DualMode | null
  blocked?: boolean
  onClick?: () => void
}

function tone(defId: CardId): string {
  const role = CARD_DEFS[defId].role
  if (role === 'attack') return 'from-[#ff7a70] to-[#c4332c] border-[#7a1d18]'
  if (role === 'defense') return 'from-[#7eb0ff] to-[#2b62c7] border-[#173a78]'
  return 'from-[#d7b3ff] to-[#7a3db8] border-[#4a1d78]'
}

export function CardView({
  defId,
  faceUp = true,
  selected = false,
  dimmed = false,
  compact = false,
  magoBonus = 0,
  dualMode = null,
  blocked = false,
  onClick,
}: CardViewProps) {
  const [artReady, setArtReady] = useState(false)
  const def = defId ? CARD_DEFS[defId] : null
  const size = compact ? 'h-24 w-16 sm:h-28 sm:w-[4.6rem]' : 'h-32 w-[5.4rem] sm:h-40 sm:w-[6.6rem]'
  const artSrc = defId ? `${import.meta.env.BASE_URL}cards/${defId}.png` : ''

  useEffect(() => {
    let cancelled = false
    setArtReady(false)
    if (!defId) return
    fetch(artSrc)
      .then((response) => {
        const type = response.headers.get('content-type') ?? ''
        if (!cancelled && response.ok && type.startsWith('image/')) setArtReady(true)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [artSrc, defId])

  return (
    <motion.button
      type="button"
      layout
      whileHover={onClick ? { y: -6, scale: 1.03 } : undefined}
      whileTap={onClick ? { scale: 0.98 } : undefined}
      onClick={onClick}
      disabled={!onClick}
      className={`relative ${size} shrink-0 rounded-2xl border-2 text-left shadow-lg transition ${
        selected ? 'ring-4 ring-[#e0a825]' : ''
      } ${dimmed ? 'opacity-50' : ''} ${onClick ? 'cursor-pointer' : 'cursor-default'}`}
    >
      {!faceUp || !def ? (
        <div className="flex h-full w-full items-center justify-center rounded-[0.9rem] border-2 border-[#f0d48a] bg-[radial-gradient(circle_at_30%_20%,#8b1e3f,#3b1020)]">
          <span className="font-display text-lg text-[#f0d48a]">5</span>
        </div>
      ) : (
        <div className={`flex h-full w-full flex-col overflow-hidden rounded-[0.9rem] bg-gradient-to-b ${tone(def.id)} p-1.5 text-white`}>
          <div className="flex items-start justify-between gap-1">
            <span className="font-display text-[11px] leading-tight sm:text-xs">{def.name}</span>
            {magoBonus > 0 && (
              <span className="rounded-full bg-[#e0a825] px-1 text-[10px] font-extrabold text-[#2a1b12]">
                +{magoBonus}
              </span>
            )}
          </div>
          <div className="relative flex flex-1 items-center justify-center">
            <span className={`text-3xl sm:text-4xl ${artReady ? 'hidden' : ''}`}>{def.emoji}</span>
            {artReady && (
              <img src={artSrc} alt="" className="h-12 w-12 object-contain sm:h-16 sm:w-16" />
            )}
          </div>
          <p className="text-[10px] font-bold leading-tight sm:text-[11px]">
            {dualMode ? (dualMode === 'attack' ? 'Ataque' : 'Defensa') : def.blurb}
          </p>
          {blocked && (
            <span className="absolute inset-x-1 bottom-6 rounded bg-black/60 text-center text-[10px] font-extrabold">
              BLOQUEADA
            </span>
          )}
        </div>
      )}
    </motion.button>
  )
}
