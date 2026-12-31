import { AnimatePresence, motion } from 'framer-motion'
import type { CardId, CardInstance } from '../engine/types.ts'
import { useCardArt } from '../utils/cardArt.ts'
import { playHover } from '../utils/sound.ts'

interface DrawDeckPileProps {
  count: number
  pulseDelta?: { id: number; text: string } | null
}

export function DrawDeckPile({ count, pulseDelta = null }: DrawDeckPileProps) {
  const backArt = useCardArt('back')

  return (
    <div className="relative flex shrink-0 flex-col items-center select-none">
      {/* Floating draw feedback chip (e.g. +2 🃏) */}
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
        className="landscape-pile relative w-9 aspect-[709/1004] sm:w-12 lg:w-14"
        title={`Mazo de robo (${count})`}
      >
        {/* Layered 3D card stack edges */}
        {count >= 4 && (
          <div className="absolute inset-0 translate-x-[4px] translate-y-[4px] rounded-lg border-2 border-[#0d0b0e] bg-[#2a232d]" />
        )}
        {count >= 2 && (
          <div className="absolute inset-0 translate-x-[2px] translate-y-[2px] rounded-lg border-2 border-[#0d0b0e] bg-[#443b42]" />
        )}

        {/* Top card of draw deck */}
        {count > 0 ? (
          <div className="relative h-full w-full overflow-hidden rounded-lg border-2 border-[#0d0b0e] bg-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]">
            {backArt ? (
              <img
                src={backArt.src}
                alt="Mazo"
                draggable={false}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#72656a] font-display text-xs font-extrabold text-[#0d0b0e]">
                5
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-lg border-2 border-dashed border-white/35 bg-black/25 text-xs font-extrabold text-white/45">
            ♻️
          </div>
        )}

        {/* Count badge */}
        <span className="absolute -bottom-1.5 -right-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-md border-2 border-[#0d0b0e] bg-[#3f93d6] px-1 font-display text-[10px] font-extrabold leading-none text-white shadow-[1.5px_1.5px_0_#0d0b0e]">
          {count}
        </span>
      </motion.div>

      <span className="mt-1.5 font-display text-[8.5px] font-extrabold tracking-wider text-[#d5e0d9]/85 sm:text-[10px]">
        MAZO
      </span>
    </div>
  )
}

interface DiscardPileProps {
  cards: CardInstance[]
  onClick: () => void
  onHoverTop?: (card: CardInstance | null, rect?: DOMRect) => void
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
      className="h-full w-full object-cover"
    />
  )
}

export function DiscardPile({ cards, onClick, onHoverTop }: DiscardPileProps) {
  const count = cards.length
  const topCard = count > 0 ? cards[count - 1] : null

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => {
        if (count > 0) playHover()
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse' && topCard) {
          onHoverTop?.(topCard, e.currentTarget.getBoundingClientRect())
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') onHoverTop?.(null)
      }}
      className="group relative flex shrink-0 cursor-pointer flex-col items-center select-none focus:outline-none"
      title={`Ver descarte (${count})`}
    >
      <motion.div
        key={`discard-${count}`}
        initial={{ scale: 1.12 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 480, damping: 20 }}
        className="landscape-pile relative w-9 aspect-[709/1004] transition-transform group-hover:-translate-y-1 sm:w-12 lg:w-14"
      >
        {count >= 3 && (
          <div className="absolute inset-0 -translate-x-[3px] translate-y-[3px] rotate-[-4deg] rounded-lg border-2 border-[#0d0b0e] bg-[#2a232d]" />
        )}
        {count >= 2 && (
          <div className="absolute inset-0 translate-x-[2px] translate-y-[2px] rotate-[3deg] rounded-lg border-2 border-[#0d0b0e] bg-[#443b42]" />
        )}

        {topCard ? (
          <div className="relative h-full w-full overflow-hidden rounded-lg border-2 border-[#0d0b0e] bg-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]">
            <TopDiscardArt defId={topCard.defId} />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-lg border-2 border-dashed border-white/35 bg-black/25 text-xs font-extrabold text-white/45">
            🗑️
          </div>
        )}

        {/* Count badge */}
        <span className="absolute -bottom-1.5 -right-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-md border-2 border-[#0d0b0e] bg-[#d5e0d9] px-1 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e] shadow-[1.5px_1.5px_0_#0d0b0e]">
          {count}
        </span>
      </motion.div>

      <span className="mt-1.5 font-display text-[8.5px] font-extrabold tracking-wider text-[#d5e0d9]/85 sm:text-[10px]">
        DESC.
      </span>
    </button>
  )
}
