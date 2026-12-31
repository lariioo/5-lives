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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[2rem] border-4 border-[#e0a825] bg-[#163528] text-[#fff6e8] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-black/25 px-5 py-4">
          <div>
            <p className="font-display text-xs tracking-[0.26em] text-[#f6c94c]">
              ESTUDIO DE ILUSTRACIONES
            </p>
            <h2 className="font-display text-2xl sm:text-3xl">Imágenes de las cartas</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">
              Carpeta: {folderCount}/21 · Local: {localCount}
            </span>
            {localCount > 0 && (
              <button
                type="button"
                className="rounded-full bg-[#d6453d]/90 px-3 py-1.5 text-xs font-bold text-white hover:bg-[#d6453d]"
                onClick={() => {
                  playClick()
                  void clearAllLocalCardArt()
                  setStatusMessage('Imágenes locales borradas.')
                }}
              >
                Limpiar locales
              </button>
            )}
            <button
              type="button"
              className="rounded-full bg-[#fff6e8] px-4 py-1.5 font-display text-sm font-bold text-[#2a1b12] hover:scale-105"
              onClick={() => {
                playClick()
                onClose()
              }}
            >
              Cerrar
            </button>
          </div>
        </div>

        {/* Instructions + Bulk Drop Zone */}
        <div className="overflow-y-auto px-5 py-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-[#e0a825]/40 bg-black/25 p-4 text-sm">
              <p className="font-display text-base text-[#f6c94c]">
                📁 Carpeta del proyecto (para GitHub Pages)
              </p>
              <p className="mt-1 text-white/90">
                Guarda tus imágenes (<code>.png</code>, <code>.webp</code> o <code>.jpg</code>) en la carpeta{' '}
                <code className="rounded bg-black/40 px-1.5 py-0.5 text-[#ffe37a]">public/cards/</code>{' '}
                con el nombre exacto de cada carta (ej. <code>dragon.png</code>, <code>back.png</code>) y haz{' '}
                <code>git push</code>. Se cargarán automáticamente en la web.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDraggingBulk(true)
              }}
              onDragLeave={() => setDraggingBulk(false)}
              onDrop={handleDrop}
              className={`flex flex-col justify-between rounded-2xl border-2 border-dashed p-4 text-sm transition ${
                draggingBulk
                  ? 'border-[#ffe37a] bg-[#e0a825]/25'
                  : 'border-white/30 bg-black/20 hover:border-[#f6c94c]/70'
              }`}
            >
              <div>
                <p className="font-display text-base text-[#ffe37a]">
                  ⚡ Vista previa rápida aquí (arrastra varias imágenes)
                </p>
                <p className="mt-1 text-xs text-white/80">
                  Suelta aquí tus archivos (ej. <code>lobo.png</code>, <code>fuego.webp</code>,{' '}
                  <code>back.png</code>) para probarlos al momento en este navegador.
                </p>
              </div>
              <div className="mt-3 flex items-center gap-2">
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
                  className="rounded-full bg-[#f6c94c] px-4 py-1.5 font-display text-xs font-bold text-[#2a1b12] shadow hover:brightness-105"
                >
                  Seleccionar varias imágenes
                </button>
              </div>
            </div>
          </div>

          {statusMessage && (
            <p className="mt-3 rounded-xl bg-[#e0a825]/20 px-4 py-2 text-center text-sm font-bold text-[#ffe37a]">
              {statusMessage}
            </p>
          )}

          {/* Card Grid */}
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {ALL_KEYS.map((key) => {
              const isBack = key === 'back'
              const art = getCardArt(key)
              const label = isBack ? 'Reverso común' : CARD_DEFS[key].name
              return (
                <div
                  key={key}
                  className="flex flex-col items-center rounded-2xl border border-white/15 bg-black/25 p-3"
                >
                  <CardView
                    defId={isBack ? undefined : key}
                    faceUp={!isBack}
                    compact
                  />
                  <p className="mt-2 font-display text-sm">{label}</p>
                  <code className="mt-0.5 rounded bg-black/40 px-1.5 py-0.5 text-[11px] text-[#ffe37a]">
                    {key}.png
                  </code>
                  <div className="mt-2 flex items-center gap-1.5">
                    <label className="cursor-pointer rounded-full bg-[#fff6e8] px-2.5 py-1 text-[11px] font-extrabold text-[#2a1b12] hover:brightness-95">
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
                        className="rounded-full bg-white/15 px-2 py-1 text-[11px] font-bold hover:bg-[#d6453d]"
                        title="Quitar imagen local"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <span className="mt-1 text-[10px] text-white/60">
                    {art?.source === 'local'
                      ? 'Vista previa local'
                      : art?.source === 'folder'
                        ? `En public/cards/${art.filename}`
                        : 'Emoji provisional'}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
