import { useState } from 'react'
import type { OnlineUiState } from '../hooks/useGame.ts'
import { buildInviteUrl } from '../utils/online.ts'
import { playBuff, playClick } from '../utils/sound.ts'
import { CopyIcon, LockIcon, ShareIcon } from './Icons.tsx'

interface OnlineLobbyScreenProps {
  online: OnlineUiState
  onSubmitPassword: (password: string) => void
  onCancel: () => void
}

export function OnlineLobbyScreen({
  online,
  onSubmitPassword,
  onCancel,
}: OnlineLobbyScreenProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const [passwordInput, setPasswordInput] = useState('')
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
  const isAuthPrompt = online.phase === 'auth_required'

  return (
    <div className="safe-menu-shell mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center">
      <div className="dungeon-mat rounded-[1.8rem] p-4 sm:p-6">
        <div className="stone-plaque rounded-2xl p-5 text-center">
          <span
            className={`comic-box-sm inline-block rounded-lg px-3 py-0.5 font-display text-xs font-extrabold tracking-widest ${
              isError
                ? 'bg-[#dc382e] text-white'
                : isAuthPrompt
                  ? 'bg-[#ff8c3a] text-[#0d0b0e]'
                  : 'bg-[#3f93d6] text-white'
            }`}
          >
            {isError
              ? 'ERROR DE CONEXIÓN'
              : isAuthPrompt
                ? 'SALA PROTEGIDA'
                : 'SALA ONLINE'}
          </span>

          {online.role === 'host' && online.roomCode && !isError && (
            <>
              <p className="mt-4 text-xs font-extrabold tracking-wider text-[#3b323b]">
                CÓDIGO DE SALA
              </p>
              <div className="mt-1 inline-flex items-center justify-center rounded-2xl border-[3px] border-[#0d0b0e] bg-[#ff8c3a] px-6 py-2 font-display text-4xl font-extrabold tracking-[0.22em] text-[#0d0b0e] shadow-[4px_4px_0_#0d0b0e]">
                {online.roomCode}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {online.modeSummary && (
                  <span className="inline-flex items-center rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-3 py-1 font-display text-xs font-extrabold text-[#0d0b0e]">
                    {online.modeSummary}
                  </span>
                )}
                {online.roomPassword ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] px-3 py-1 font-display text-xs font-extrabold text-[#ff8c3a]">
                    <LockIcon locked className="h-3.5 w-3.5" />
                    <span>
                      Con contraseña: <span className="text-white">{online.roomPassword}</span>
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0d0b0e] bg-[#64c845] px-3 py-1 font-display text-xs font-extrabold text-[#0d0b0e]">
                    <LockIcon locked={false} className="h-3.5 w-3.5" />
                    <span>Pública · Visible en «Salas activas»</span>
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-col gap-2">
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => void shareNative()}
                    className="comic-btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#64c845] px-4 py-2.5 font-display text-sm font-extrabold text-[#0d0b0e]"
                  >
                    <ShareIcon className="h-4 w-4" />
                    <span>Compartir invitación</span>
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(inviteUrl, 'link')}
                    className="comic-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3f93d6] px-3 py-2 font-display text-xs font-extrabold text-white sm:text-sm"
                  >
                    <CopyIcon className="h-3.5 w-3.5" />
                    <span>{copied === 'link' ? 'Enlace copiado' : 'Copiar enlace'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(online.roomCode, 'code')}
                    className="comic-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#d5e0d9] px-3 py-2 font-display text-xs font-extrabold text-[#0d0b0e] sm:text-sm"
                  >
                    <CopyIcon className="h-3.5 w-3.5" />
                    <span>{copied === 'code' ? 'Código copiado' : 'Copiar código'}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          <p className="mt-4 font-display text-sm font-extrabold text-[#1d1923] sm:text-base">
            {online.statusMessage || 'Conectando…'}
          </p>

          {isAuthPrompt && (
            <form
              className="mt-4 space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault()
                if (!passwordInput.trim()) return
                playClick()
                onSubmitPassword(passwordInput)
              }}
            >
              <input
                type="password"
                autoFocus
                maxLength={24}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Escribe la contraseña…"
                className="w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-3 py-2.5 text-center font-display text-sm font-extrabold text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#ff8c3a]"
              />
              <button
                type="submit"
                disabled={!passwordInput.trim()}
                className="comic-btn w-full rounded-xl bg-[#64c845] px-4 py-2.5 font-display text-sm font-extrabold text-[#0d0b0e] disabled:opacity-45"
              >
                Entrar en la sala {online.roomCode}
              </button>
            </form>
          )}

          {online.phase === 'waiting' && (
            <p className="mt-1 text-xs font-bold text-[#3b323b]">
              Tu rival puede entrar directamente desde «Salas activas», abriendo el enlace o
              introduciendo el código.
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
            {isError || isAuthPrompt ? 'Volver al menú' : 'Cancelar sala'}
          </button>
        </div>
      </div>
    </div>
  )
}
