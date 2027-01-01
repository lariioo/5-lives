import { AnimatePresence, motion } from 'framer-motion'
import type { CardId, CardInstance } from '../engine/types.ts'
import { useCardArt } from '../utils/cardArt.ts'
import { playHover } from '../utils/sound.ts'
import { RefreshIcon, TrashIcon } from './Icons.tsx'

interface DrawDeckPileProps {
  count: number
  pulseDelta?: { id: number; text: string } | null
  onClick?: () => void
}

export function DrawDeckPile({ count, pulseDelta = null, onClick }: DrawDeckPileProps) {
  const backArt = useCardArt('back')

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      onMouseEnter={() => {
        if (onClick && count > 0) playHover()
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`no-callout group relative flex shrink-0 flex-col items-center select-none focus:outline-none ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
      title={onClick ? `Ver cartas restantes del mazo (${count})` : `Mazo de robo (${count})`}
    >
      {/* Floating draw feedback chip (e.g. +2) */}
      <AnimatePresence>
        {pulseDelta && (
          <motion.span
            key={pulseDelta.id}
            initial={{ opacity: 0, y: 6, scale: 0.6 }}
            animate={{ opacity: 1, y: -14, scale: 1.05 }}
            exit={{ opacity: 0, y: -26, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 460, damping: 20 }}
            className="pointer-events-none absolute -top-2 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-1.5 py-0.5 font-display text-[10px] font-extrabold text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]"
          >
            {pulseDelta.text}
          </motion.span>
        )}
      </AnimatePresence>

      <motion.div
        key={`deck-${count}`}
        initial={{ scale: 1.12 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 480, damping: 20 }}
        className={`landscape-pile relative w-8 min-[390px]:w-9 aspect-[709/1004] transition-transform sm:w-12 lg:w-14 ${
          onClick ? 'group-hover:-translate-y-1' : ''
        }`}
      >
        {/* Layered 3D card stack edges */}
        {count >= 4 && (
          <div className="absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-lg border-2 border-[#0d0b0e] bg-[#2a232d]" />
        )}
        {count >= 2 && (
          <div className="absolute inset-0 translate-x-[1.5px] translate-y-[1.5px] rounded-lg border-2 border-[#0d0b0e] bg-[#443b42]" />
        )}

        {/* Top card of draw deck */}
        {count > 0 ? (
          <div className="relative h-full w-full overflow-hidden rounded-lg border-2 border-[#0d0b0e] bg-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]">
            {backArt ? (
              <img
                src={backArt.src}
                alt="Mazo"
                draggable={false}
                className="pointer-events-none h-full w-full select-none object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#72656a] font-display text-xs font-extrabold text-[#0d0b0e]">
                5
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-lg border-2 border-dashed border-white/35 bg-black/25 text-white/45">
            <RefreshIcon className="h-4 w-4" />
          </div>
        )}

        {/* Count badge tucked cleanly inside corner */}
        <span className="absolute -bottom-1 -right-1 z-10 flex h-4 min-w-4 items-center justify-center rounded-md border-[1.5px] border-[#0d0b0e] bg-[#3f93d6] px-1 font-display text-[9px] font-extrabold leading-none text-white shadow-[1px_1px_0_#0d0b0e] sm:h-5 sm:min-w-5 sm:text-[10px]">
          {count}
        </span>
      </motion.div>

      <span className="mt-0.5 font-display text-[7.5px] font-extrabold leading-none tracking-wider text-[#d5e0d9]/80 sm:mt-1 sm:text-[9.5px]">
        MAZO
      </span>
    </button>
  )
}

interface DiscardPileProps {
  cards: CardInstance[]
  onClick: () => void
}

function TopDiscardArt({ defId }: { defId: CardId }) {
  const art = useCardArt(defId)
  if (!art) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#d5e0d9] font-display text-[9px] font-extrabold text-[#0d0b0e]">
        {defId.slice(0, 3).toUpperCase()}
      </div>
    )
  }
  return (
    <img
      src={art.src}
      alt={defId}
      draggable={false}
      className="pointer-events-none h-full w-full select-none object-cover"
    />
  )
}

export function DiscardPile({ cards, onClick }: DiscardPileProps) {
  const count = cards.length
  const topCard = count > 0 ? cards[count - 1] : null

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => {
        if (count > 0) playHover()
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="no-callout group relative flex shrink-0 cursor-pointer flex-col items-center select-none focus:outline-none"
      title={`Ver descarte (${count})`}
    >
      <motion.div
        key={`discard-${count}`}
        initial={{ scale: 1.12 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 480, damping: 20 }}
        className="landscape-pile relative w-8 min-[390px]:w-9 aspect-[709/1004] transition-transform group-hover:-translate-y-1 sm:w-12 lg:w-14"
      >
        {count >= 3 && (
          <div className="absolute inset-0 -translate-x-[2px] translate-y-[2px] rotate-[-3deg] rounded-lg border-2 border-[#0d0b0e] bg-[#2a232d]" />
        )}
        {count >= 2 && (
          <div className="absolute inset-0 translate-x-[1.5px] translate-y-[1.5px] rotate-[2deg] rounded-lg border-2 border-[#0d0b0e] bg-[#443b42]" />
        )}

        {topCard ? (
          <div className="relative h-full w-full overflow-hidden rounded-lg border-2 border-[#0d0b0e] bg-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]">
            <TopDiscardArt defId={topCard.defId} />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-lg border-2 border-dashed border-white/35 bg-black/25 text-white/45">
            <TrashIcon className="h-4 w-4" />
          </div>
        )}

        {/* Count badge tucked cleanly inside corner */}
        <span className="absolute -bottom-1 -right-1 z-10 flex h-4 min-w-4 items-center justify-center rounded-md border-[1.5px] border-[#0d0b0e] bg-[#d5e0d9] px-1 font-display text-[9px] font-extrabold leading-none text-[#0d0b0e] shadow-[1px_1px_0_#0d0b0e] sm:h-5 sm:min-w-5 sm:text-[10px]">
          {count}
        </span>
      </motion.div>

      <span className="mt-0.5 font-display text-[7.5px] font-extrabold leading-none tracking-wider text-[#d5e0d9]/80 sm:mt-1 sm:text-[9.5px]">
        DESC.
      </span>
    </button>
  )
}
