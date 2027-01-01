import { useEffect, useState } from 'react'
import type { InstallPlatform } from '../hooks/useInstallPrompt.ts'
import { playBuff, playClick } from '../utils/sound.ts'
import { DownloadIcon, ShareIcon } from './Icons.tsx'

interface InstallAppModalProps {
  canNativeInstall: boolean
  platform: InstallPlatform
  onInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
  onClose: () => void
}

export function InstallAppModal({
  canNativeInstall,
  platform,
  onInstall,
  onClose,
}: InstallAppModalProps) {
  const [installing, setInstalling] = useState(false)
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const logoSrc = `${import.meta.env.BASE_URL}logo.png`

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const handleNativeInstall = async () => {
    setInstalling(true)
    playClick()
    const result = await onInstall()
    setInstalling(false)
    if (result === 'accepted') {
      playBuff()
      onClose()
    } else if (result === 'dismissed') {
      setStatusNote('Instalación cancelada. Puedes volver a intentarlo cuando quieras.')
    }
  }

  const isIosNonSafari =
    platform === 'ios' &&
    typeof navigator !== 'undefined' &&
    /CriOS|FxiOS|EdgiOS/i.test(navigator.userAgent)

  return (
    <div
      className="safe-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="dungeon-mat w-full max-w-md rounded-[1.8rem] p-3.5 sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="stone-plaque rounded-2xl p-4 text-center sm:p-5">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border-[3px] border-[#0d0b0e] bg-[#ff8c3a]/25 p-1.5 shadow-[4px_4px_0_#0d0b0e]">
            <img
              src={logoSrc}
              alt="5 LIVES"
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
          </div>

          <span className="comic-box-sm mt-3 inline-block rounded-lg bg-[#64c845] px-3 py-0.5 font-display text-xs font-extrabold tracking-widest text-[#0d0b0e]">
            AÑADIR A PANTALLA DE INICIO
          </span>

          <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight text-[#0d0b0e]">
            Instala 5 LIVES como app
          </h2>
          <p className="mt-1.5 text-xs font-bold text-[#2f2833] sm:text-sm">
            Ábrelo en 1 toque desde tu pantalla de inicio y juega a pantalla completa, sin barras
            del navegador.
          </p>

          {canNativeInstall ? (
            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleNativeInstall()}
                className="comic-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#64c845] px-5 py-3 font-display text-base font-extrabold text-[#0d0b0e] disabled:opacity-50"
              >
                <DownloadIcon className="h-4 w-4" />
                <span>{installing ? 'Abriendo instalador…' : 'Instalar en pantalla de inicio'}</span>
              </button>
              {statusNote && (
                <p className="text-xs font-bold text-[#3b323b]">{statusNote}</p>
              )}
            </div>
          ) : platform === 'ios' ? (
            <div className="mt-4 space-y-2 rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] p-3 text-left text-xs font-bold text-[#e8f0eb]">
              <p className="font-display text-xs font-extrabold text-[#ff8c3a]">
                En iPhone / iPad (Safari):
              </p>
              <ol className="space-y-1.5">
                <li>
                  <strong>1.</strong> Pulsa el botón <strong>Compartir</strong>{' '}
                  <span className="inline-flex items-center rounded border border-white/30 bg-white/10 px-1.5 py-0.5 align-middle">
                    <ShareIcon className="h-3 w-3" />
                  </span>{' '}
                  en la barra del navegador.
                </li>
                <li>
                  <strong>2.</strong> Baja y elige{' '}
                  <strong className="text-[#64c845]">«Añadir a pantalla de inicio»</strong>.
                </li>
                <li>
                  <strong>3.</strong> Pulsa <strong>«Añadir»</strong> arriba a la derecha.
                </li>
              </ol>
              {isIosNonSafari && (
                <p className="mt-2 rounded-lg bg-[#ff8c3a]/20 px-2 py-1 text-[11px] text-[#ffe066]">
                  Si no te aparece la opción en este navegador, abre la web en{' '}
                  <strong>Safari</strong>.
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-2 rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] p-3 text-left text-xs font-bold text-[#e8f0eb]">
              <p className="font-display text-xs font-extrabold text-[#ff8c3a]">
                {platform === 'android'
                  ? 'En tu móvil (Chrome / Firefox / Samsung):'
                  : 'En tu navegador:'}
              </p>
              <ol className="space-y-1.5">
                <li>
                  <strong>1.</strong> Pulsa el menú del navegador{' '}
                  <span className="inline-block rounded border border-white/30 bg-white/10 px-1.5 py-0.5 font-display text-[11px]">
                    ⋮
                  </span>{' '}
                  (arriba a la derecha).
                </li>
                <li>
                  <strong>2.</strong> Toca{' '}
                  <strong className="text-[#64c845]">
                    «Añadir a pantalla de inicio»
                  </strong>{' '}
                  o <strong className="text-[#64c845]">«Instalar aplicación»</strong>.
                </li>
                <li>
                  <strong>3.</strong> Confirma en <strong>«Instalar»</strong> o{' '}
                  <strong>«Añadir»</strong>.
                </li>
              </ol>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              playClick()
              onClose()
            }}
            className="comic-btn mt-4 w-full rounded-2xl bg-[#26202a] px-5 py-2.5 font-display text-sm font-extrabold text-white"
          >
            {canNativeInstall ? 'Ahora no' : 'Entendido'}
          </button>
        </div>
      </div>
    </div>
  )
}
