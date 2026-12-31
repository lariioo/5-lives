import { useState } from 'react'
import type { OnlineUiState } from '../hooks/useGame.ts'
import { buildInviteUrl } from '../utils/online.ts'
import { playBuff, playClick } from '../utils/sound.ts'

interface OnlineLobbyScreenProps {
  online: OnlineUiState
  onCancel: () => void
}

export function OnlineLobbyScreen({ online, onCancel }: OnlineLobbyScreenProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const inviteUrl = online.roomCode ? buildInviteUrl(online.roomCode) : ''
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copyText = async (value: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value)
      playBuff()
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 1800)
    } catch {
      // Fallback if clipboard blocked
    }
  }

  const shareNative = async () => {
    if (!canNativeShare || !inviteUrl) return
    try {
      await navigator.share({
        title: '5 LIVES · Partida online',
        text: `Únete a mi partida de 5 LIVES (sala ${online.roomCode}):`,
        url: inviteUrl,
      })
    } catch {
      // User dismissed share sheet
    }
  }

  const isError = online.phase === 'error' || online.phase === 'disconnected'

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-3 py-6">
      <div className="dungeon-mat rounded-[1.8rem] p-4 sm:p-6">
        <div className="stone-plaque rounded-2xl p-5 text-center">
          <span
            className={`comic-box-sm inline-block rounded-lg px-3 py-0.5 font-display text-xs font-extrabold tracking-widest text-white ${
              isError ? 'bg-[#dc382e]' : 'bg-[#3f93d6]'
            }`}
          >
            {isError ? 'ERROR DE CONEXIÓN' : 'SALA ONLINE'}
          </span>

          {online.role === 'host' && online.roomCode && !isError && (
            <>
              <p className="mt-4 text-xs font-extrabold tracking-wider text-[#3b323b]">
                CÓDIGO DE SALA
              </p>
              <div className="mt-1 inline-flex items-center justify-center rounded-2xl border-[3px] border-[#0d0b0e] bg-[#ff8c3a] px-6 py-2 font-display text-4xl font-extrabold tracking-[0.22em] text-[#0d0b0e] shadow-[4px_4px_0_#0d0b0e]">
                {online.roomCode}
              </div>

              <div className="mt-4 flex flex-col gap-2">
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => void shareNative()}
                    className="comic-btn w-full rounded-xl bg-[#64c845] px-4 py-2.5 font-display text-sm font-extrabold text-[#0d0b0e]"
                  >
                    📤 Compartir invitación (WhatsApp…)
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(inviteUrl, 'link')}
                    className="comic-btn rounded-xl bg-[#3f93d6] px-3 py-2 font-display text-xs font-extrabold text-white sm:text-sm"
                  >
                    {copied === 'link' ? '✓ Enlace copiado' : '🔗 Copiar enlace'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(online.roomCode, 'code')}
                    className="comic-btn rounded-xl bg-[#d5e0d9] px-3 py-2 font-display text-xs font-extrabold text-[#0d0b0e] sm:text-sm"
                  >
                    {copied === 'code' ? '✓ Código copiado' : '📋 Copiar código'}
                  </button>
                </div>
              </div>
            </>
          )}

          <p className="mt-4 font-display text-sm font-extrabold text-[#1d1923] sm:text-base">
            {online.statusMessage || 'Conectando…'}
          </p>

          {online.phase === 'waiting' && (
            <p className="mt-1 text-xs font-bold text-[#3b323b]">
              En cuanto tu rival abra el enlace o introduzca el código, la partida empezará al
              instante.
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              playClick()
              onCancel()
            }}
            className="comic-btn mt-5 w-full rounded-2xl bg-[#26202a] px-5 py-2.5 font-display text-sm font-extrabold text-white"
          >
            {isError ? 'Volver al menú' : 'Cancelar sala'}
          </button>
        </div>
      </div>
    </div>
  )
}
