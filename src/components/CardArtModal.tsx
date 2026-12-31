import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { BASIC_IDS, CARD_DEFS, SPECIAL_IDS } from '../engine/catalog.ts'
import type { CardId } from '../engine/types.ts'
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
import { CardView } from './CardView.tsx'

interface CardArtModalProps {
  onClose: () => void
}

const ALL_CARD_IDS: CardId[] = [...BASIC_IDS, ...SPECIAL_IDS]
const ALL_KEYS: CardArtKey[] = ['back', ...ALL_CARD_IDS]

export function CardArtModal({ onClose }: CardArtModalProps) {
  useCardArtRevision()
  const [draggingBulk, setDraggingBulk] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const bulkInputRef = useRef<HTMLInputElement | null>(null)

  const handleBulkFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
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
    void handleBulkFiles(e.dataTransfer.files)
  }

  const localCount = ALL_KEYS.filter((k) => getCardArt(k)?.source === 'local').length
  const folderCount = ALL_KEYS.filter((k) => getCardArt(k)?.source === 'folder').length

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 backdrop-blur-xs sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        className="dungeon-mat flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl text-[#e8f0eb]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#0d0b0e] bg-[#d5e0d9] px-4 py-3 text-[#0d0b0e]">
          <div>
            <span className="inline-block rounded-md border-2 border-[#0d0b0e] bg-[#3f93d6] px-2 py-0.5 font-display text-[10px] font-extrabold tracking-widest text-white">
              GALERÍA DE CARTAS
            </span>
            <h2 className="mt-0.5 font-display text-xl font-extrabold sm:text-2xl">
              Ilustraciones ({folderCount}/21)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {localCount > 0 && (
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

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="stone-plaque rounded-2xl p-3.5 text-xs font-bold sm:text-sm">
              <p className="font-display text-sm font-extrabold text-[#0d0b0e]">
                📁 Carpeta del proyecto (`public/cards/`)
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
                  ⚡ Probar imágenes aquí al instante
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

          {statusMessage && (
            <p className="comic-box-sm mt-3 rounded-xl bg-[#64c845] px-4 py-2 text-center text-xs font-extrabold text-[#0d0b0e] sm:text-sm">
              {statusMessage}
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {ALL_KEYS.map((key) => {
              const isBack = key === 'back'
              const art = getCardArt(key)
              const label = isBack ? 'Reverso' : CARD_DEFS[key].name
              return (
                <div
                  key={key}
                  className="flex flex-col items-center rounded-2xl border-[2.5px] border-[#0d0b0e] bg-[#26202a] p-2.5 shadow-[3px_3px_0_#0d0b0e]"
                >
                  <CardView defId={isBack ? undefined : key} faceUp={!isBack} compact />
                  <p className="mt-2 font-display text-sm font-extrabold">{label}</p>
                  <code className="mt-0.5 rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-[#ff8c3a]">
                    {key}.png
                  </code>
                  <div className="mt-2 flex items-center gap-1.5">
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
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
