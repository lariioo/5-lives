import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { CARD_GUIDE } from '../engine/cardGuide.ts'
import { CARD_DEFS } from '../engine/catalog.ts'
import type { CardId } from '../engine/types.ts'
import { playClick } from '../utils/sound.ts'
import { CardView } from './CardView.tsx'
import { ShieldIcon, SwordIcon } from './Icons.tsx'

interface CardDetailModalProps {
  cardId: CardId
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  positionLabel?: string
}

function roleBadge(cardId: CardId): {
  kind: 'attack' | 'defense' | 'special'
  label: string
  className: string
} {
  const def = CARD_DEFS[cardId]
  if (def.basic && def.role === 'attack') {
    return {
      kind: 'attack',
      label: `Básica · ATQ ${def.attack}`,
      className: 'bg-[#dc382e] text-white',
    }
  }
  if (def.basic && def.role === 'defense') {
    return {
      kind: 'defense',
      label: `Básica · DEF ${def.defense}`,
      className: 'bg-[#2b7fd4] text-white',
    }
  }
  return { kind: 'special', label: 'Especial', className: 'bg-[#8345bd] text-white' }
}

export function CardDetailModal({
  cardId,
  onClose,
  onPrev,
  onNext,
  positionLabel,
}: CardDetailModalProps) {
  const def = CARD_DEFS[cardId]
  const guide = CARD_GUIDE[cardId]
  const badge = roleBadge(cardId)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowLeft' && onPrev) {
        e.preventDefault()
        playClick()
        onPrev()
      } else if (e.key === 'ArrowRight' && onNext) {
        e.preventDefault()
        playClick()
        onNext()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, onPrev, onNext])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.14 }}
      className="safe-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/82 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={{ type: 'spring', stiffness: 440, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className="stone-plaque flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-3xl"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 border-b-[2.5px] border-[#0d0b0e]/20 bg-[#c9d7cf] px-4 py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-lg border-2 border-[#0d0b0e] px-2 py-0.5 font-display text-[10px] font-extrabold leading-none sm:text-xs ${badge.className}`}
            >
              {badge.kind === 'attack' && <SwordIcon className="h-3 w-3" />}
              {badge.kind === 'defense' && <ShieldIcon className="h-3 w-3" />}
              <span>{badge.label}</span>
            </span>
            <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#26202a] px-2 py-0.5 font-display text-[10px] font-extrabold leading-none text-[#ffe066] sm:text-xs">
              ×{def.copies} {def.copies === 1 ? 'copia' : 'copias'}
            </span>
            {positionLabel && (
              <span className="font-display text-[11px] font-extrabold text-[#3b323b]">
                {positionLabel}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              playClick()
              onClose()
            }}
            className="comic-btn shrink-0 rounded-xl bg-[#dc382e] px-3 py-1 font-display text-xs font-extrabold text-white"
          >
            Cerrar
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-4 sm:p-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={cardId}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.14 }}
              className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-5"
            >
              {/* Large Card Preview */}
              <div className="flex shrink-0 flex-col items-center">
                <CardView defId={cardId} large disableHoverZoom flat />
              </div>

              {/* Card Guide Details */}
              <div className="min-w-0 flex-1 space-y-3 text-left">
                <div>
                  <h3 className="font-display text-2xl font-extrabold leading-tight text-[#0d0b0e] sm:text-3xl">
                    {def.name}
                  </h3>
                  <span className="mt-1 inline-block rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2.5 py-0.5 font-display text-[11px] font-extrabold text-[#0d0b0e]">
                    {guide.timing}
                  </span>
                </div>

                {/* What it does */}
                <div className="rounded-2xl border-2 border-[#0d0b0e] bg-[#edf3ef] p-3">
                  <p className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#3f93d6]">
                    Qué hace
                  </p>
                  <p className="mt-1 text-xs font-bold leading-relaxed text-[#1d1923] sm:text-sm">
                    {guide.description}
                  </p>
                </div>

                {/* Practical Example */}
                <div className="rounded-2xl border-2 border-[#0d0b0e] bg-[#26202a] p-3 text-[#e8f0eb]">
                  <p className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#ffe066]">
                    Ejemplo en partida
                  </p>
                  <p className="mt-1 text-xs font-bold leading-relaxed text-[#e8f0eb]/95 sm:text-sm">
                    {guide.example}
                  </p>
                </div>

                {/* Optional Rule Tip */}
                {guide.tip && (
                  <p className="rounded-xl border-2 border-[#0d0b0e]/25 bg-[#ff8c3a]/20 px-3 py-2 text-xs font-extrabold leading-snug text-[#26202a]">
                    <strong>Detalle clave:</strong> {guide.tip}
                  </p>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Prev / Next Bar (when browsing a list) */}
        {(onPrev || onNext) && (
          <div className="flex items-center justify-between gap-2 border-t-[2.5px] border-[#0d0b0e]/20 bg-[#c9d7cf] px-4 py-2.5">
            <button
              type="button"
              disabled={!onPrev}
              onClick={() => {
                if (!onPrev) return
                playClick()
                onPrev()
              }}
              className="comic-btn rounded-xl bg-[#e8f0eb] px-3.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] disabled:opacity-40"
            >
              ‹ Anterior
            </button>
            <span className="hidden text-[11px] font-bold text-[#3b323b] sm:inline">
              Usa ← y → para cambiar de carta
            </span>
            <button
              type="button"
              disabled={!onNext}
              onClick={() => {
                if (!onNext) return
                playClick()
                onNext()
              }}
              className="comic-btn rounded-xl bg-[#e8f0eb] px-3.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] disabled:opacity-40"
            >
              Siguiente ›
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
