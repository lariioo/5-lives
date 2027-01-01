import { AnimatePresence } from 'framer-motion'
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { BASIC_IDS, CARD_DEFS, SPECIAL_IDS } from '../engine/catalog.ts'
import type { CardId } from '../engine/types.ts'
import { isAdminMode } from '../utils/admin.ts'
import {
  clearAllLocalCardArt,
  getCardArt,
  normalizeFilenameToCardKey,
  removeLocalCardArt,
  saveLocalCardArt,
  useCardArtRevision,
  type CardArtKey,
} from '../utils/cardArt.ts'
import { playBuff, playClick } from '../utils/sound.ts'
import { CardDetailModal } from './CardDetailModal.tsx'
import { CardView } from './CardView.tsx'

interface CardArtModalProps {
  onClose: () => void
}

type GalleryFilter = 'all' | 'basic' | 'special'

const ALL_CARD_IDS: CardId[] = [...BASIC_IDS, ...SPECIAL_IDS]
const ALL_KEYS: CardArtKey[] = ['back', ...ALL_CARD_IDS]

export function CardArtModal({ onClose }: CardArtModalProps) {
  useCardArtRevision()
  const isAdmin = isAdminMode()
  const [filter, setFilter] = useState<GalleryFilter>('all')
  const [selectedCardId, setSelectedCardId] = useState<CardId | null>(null)
  const [draggingBulk, setDraggingBulk] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const bulkInputRef = useRef<HTMLInputElement | null>(null)

  const handleBulkFiles = async (files: FileList | null) => {
    if (!isAdmin || !files || files.length === 0) return
    let matched = 0
    const unmatched: string[] = []
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue
      const key = normalizeFilenameToCardKey(file.name, ALL_KEYS)
      if (key) {
        await saveLocalCardArt(key, file)
        matched += 1
      } else {
        unmatched.push(file.name)
      }
    }
    if (matched > 0) {
      playBuff()
      setStatusMessage(
        unmatched.length > 0
          ? `Cargadas ${matched} imágenes. Sin coincidencia: ${unmatched.join(', ')}`
          : `¡${matched} ${matched === 1 ? 'imagen cargada' : 'imágenes cargadas'} al instante!`,
      )
    } else if (unmatched.length > 0) {
      setStatusMessage(
        `No se reconoció el nombre (${unmatched.join(', ')}). Usa nombres como dragon.png, lobo.png o back.png.`,
      )
    }
  }

  const handleSingleFile = async (key: CardArtKey, e: ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await saveLocalCardArt(key, file)
    playBuff()
    setStatusMessage(`Imagen aplicada a "${key}".`)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDraggingBulk(false)
    if (!isAdmin) return
    void handleBulkFiles(e.dataTransfer.files)
  }

  const visibleKeys = useMemo<CardArtKey[]>(() => {
    if (filter === 'basic') return [...BASIC_IDS]
    if (filter === 'special') return [...SPECIAL_IDS]
    return isAdmin ? ALL_KEYS : ALL_CARD_IDS
  }, [filter, isAdmin])

  const visiblePlayableIds = useMemo<CardId[]>(
    () => visibleKeys.filter((k): k is CardId => k !== 'back'),
    [visibleKeys],
  )

  const selectedIndex =
    selectedCardId !== null ? visiblePlayableIds.indexOf(selectedCardId) : -1

  const localCount = ALL_KEYS.filter((k) => getCardArt(k)?.source === 'local').length
  const folderCount = ALL_KEYS.filter((k) => getCardArt(k)?.source === 'folder').length

  return (
    <div
      className="safe-modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="dungeon-mat flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-3xl text-[#e8f0eb]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#0d0b0e] bg-[#d5e0d9] px-4 py-3 text-[#0d0b0e]">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-block rounded-md border-2 border-[#0d0b0e] bg-[#3f93d6] px-2 py-0.5 font-display text-[10px] font-extrabold tracking-widest text-white">
                GUÍA Y GALERÍA DE CARTAS
              </span>
              {isAdmin && (
                <span className="inline-block rounded-md border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2 py-0.5 font-display text-[10px] font-extrabold tracking-widest text-[#0d0b0e]">
                  ADMIN
                </span>
              )}
            </div>
            <h2 className="mt-0.5 font-display text-xl font-extrabold sm:text-2xl">
              {isAdmin
                ? `Ilustraciones (${folderCount}/${ALL_KEYS.length})`
                : 'Cartas de 5 LIVES'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && localCount > 0 && (
              <button
                type="button"
                className="comic-btn rounded-xl bg-[#ff8c3a] px-3 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e]"
                onClick={() => {
                  playClick()
                  void clearAllLocalCardArt()
                  setStatusMessage('Imágenes locales borradas.')
                }}
              >
                Limpiar locales ({localCount})
              </button>
            )}
            <button
              type="button"
              className="comic-btn rounded-xl bg-[#dc382e] px-4 py-1.5 font-display text-sm font-extrabold text-white"
              onClick={() => {
                playClick()
                onClose()
              }}
            >
              Cerrar
            </button>
          </div>
        </div>

        {/* Filter Tabs + Quick Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0d0b0e]/60 bg-[#26202a] px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Todas (${ALL_CARD_IDS.length})` },
                { id: 'basic', label: `Básicas (${BASIC_IDS.length})` },
                { id: 'special', label: `Especiales (${SPECIAL_IDS.length})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    playClick()
                    setFilter(tab.id)
                  }}
                  className={`rounded-xl border-2 border-[#0d0b0e] px-3 py-1 font-display text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#ff8c3a] text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]'
                      : 'bg-[#362e3a] text-[#e8f0eb]/85 hover:bg-[#463c4b]'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
          <p className="text-[11px] font-bold text-[#d5e0d9]/80 sm:text-xs">
            Toca cualquier carta para verla en grande con su ejemplo
          </p>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4">
          {isAdmin && (
            <div className="mb-4 grid gap-3 md:grid-cols-2">
              <div className="stone-plaque rounded-2xl p-3.5 text-xs font-bold sm:text-sm">
                <p className="font-display text-sm font-extrabold text-[#0d0b0e]">
                  Carpeta del proyecto (public/cards/)
                </p>
                <p className="mt-1 text-[#26202b]">
                  Guarda tus imágenes (<code>.png</code>, <code>.webp</code>, <code>.jpg</code>) en{' '}
                  <code className="rounded bg-[#0d0b0e] px-1.5 py-0.5 text-[#ff8c3a]">public/cards/</code>{' '}
                  con el nombre de la carta y haz <code>git push</code>.
                </p>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDraggingBulk(true)
                }}
                onDragLeave={() => setDraggingBulk(false)}
                onDrop={handleDrop}
                className={`flex flex-col justify-between rounded-2xl border-[3px] border-dashed p-3.5 text-xs font-bold transition sm:text-sm ${
                  draggingBulk
                    ? 'border-[#ff8c3a] bg-[#ff8c3a]/25'
                    : 'border-[#d5e0d9]/50 bg-[#1d1923]/70 hover:border-[#ff8c3a]'
                }`}
              >
                <div>
                  <p className="font-display text-sm font-extrabold text-[#ff8c3a]">
                    Probar imágenes en este navegador
                  </p>
                  <p className="mt-0.5 text-xs opacity-90">
                    Arrastra varias imágenes a la vez o selecciónalas para previsualizarlas en este
                    navegador.
                  </p>
                </div>
                <div className="mt-2.5">
                  <input
                    ref={bulkInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleBulkFiles(e.target.files)
                      e.target.value = ''
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => bulkInputRef.current?.click()}
                    className="comic-btn rounded-xl bg-[#ff8c3a] px-3.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e]"
                  >
                    Seleccionar varias imágenes
                  </button>
                </div>
              </div>
            </div>
          )}

          {isAdmin && statusMessage && (
            <p className="comic-box-sm mb-4 rounded-xl bg-[#64c845] px-4 py-2 text-center text-xs font-extrabold text-[#0d0b0e] sm:text-sm">
              {statusMessage}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {visibleKeys.map((key) => {
              const isBack = key === 'back'
              const def = isBack ? null : CARD_DEFS[key]
              const art = getCardArt(key)
              const label = isBack ? 'Reverso' : def!.name
              return (
                <div
                  key={key}
                  onClick={() => {
                    if (isBack) return
                    playClick()
                    setSelectedCardId(key)
                  }}
                  role={isBack ? undefined : 'button'}
                  tabIndex={isBack ? undefined : 0}
                  onKeyDown={(e) => {
                    if (isBack) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      playClick()
                      setSelectedCardId(key)
                    }
                  }}
                  className={`group relative flex flex-col items-center rounded-2xl border-[2.5px] border-[#0d0b0e] bg-[#26202a] p-2.5 text-center shadow-[3px_3px_0_#0d0b0e] transition ${
                    isBack
                      ? ''
                      : 'cursor-pointer hover:-translate-y-0.5 hover:border-[#ff8c3a] hover:bg-[#312937]'
                  }`}
                >
                  {def && def.copies > 1 && (
                    <span className="absolute right-2 top-2 z-10 rounded-md border border-[#0d0b0e] bg-[#3f93d6] px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none text-white">
                      ×{def.copies}
                    </span>
                  )}

                  <CardView
                    defId={isBack ? undefined : key}
                    faceUp={!isBack}
                    flat={!isBack}
                    compact
                    disableHoverZoom
                  />

                  <p className="mt-2 font-display text-sm font-extrabold leading-tight text-[#e8f0eb]">
                    {label}
                  </p>

                  {def && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] font-bold leading-snug text-[#d5e0d9]/80">
                      {def.blurb}
                    </p>
                  )}

                  {!isBack && !isAdmin && (
                    <span className="mt-2 inline-block rounded-lg border border-white/15 bg-white/8 px-2 py-0.5 font-display text-[10px] font-extrabold text-[#ffe066] group-hover:bg-[#ff8c3a] group-hover:text-[#0d0b0e]">
                      Ver detalle
                    </span>
                  )}

                  {isAdmin && (
                    <div
                      className="mt-2 flex flex-col items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <code className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-[#ff8c3a]">
                        {key}.png
                      </code>
                      <div className="flex items-center gap-1.5">
                        <label className="comic-btn cursor-pointer rounded-lg bg-[#d5e0d9] px-2.5 py-1 font-display text-[11px] font-extrabold text-[#0d0b0e]">
                          {art ? 'Cambiar' : 'Adjuntar'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => void handleSingleFile(key, e)}
                          />
                        </label>
                        {art?.source === 'local' && (
                          <button
                            type="button"
                            onClick={() => {
                              playClick()
                              void removeLocalCardArt(key)
                            }}
                            className="comic-btn rounded-lg bg-[#dc382e] px-2 py-1 text-[11px] font-extrabold text-white"
                            title="Quitar imagen local"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Enlarged Card Detail & Example Modal */}
      <AnimatePresence>
        {selectedCardId && (
          <CardDetailModal
            cardId={selectedCardId}
            onClose={() => setSelectedCardId(null)}
            positionLabel={
              selectedIndex >= 0
                ? `${selectedIndex + 1}/${visiblePlayableIds.length}`
                : undefined
            }
            onPrev={
              visiblePlayableIds.length > 1
                ? () => {
                    const nextIdx =
                      selectedIndex <= 0 ? visiblePlayableIds.length - 1 : selectedIndex - 1
                    setSelectedCardId(visiblePlayableIds[nextIdx])
                  }
                : undefined
            }
            onNext={
              visiblePlayableIds.length > 1
                ? () => {
                    const nextIdx =
                      selectedIndex >= visiblePlayableIds.length - 1 ? 0 : selectedIndex + 1
                    setSelectedCardId(visiblePlayableIds[nextIdx])
                  }
                : undefined
            }
          />
        )}
      </AnimatePresence>
    </div>
  )
}
