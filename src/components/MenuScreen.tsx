import { useState } from 'react'
import { DEFAULT_CUSTOM_RULES, DEFAULT_EXPANSIONS } from '../engine/setup.ts'
import type { CustomRules, ExpansionFlags, GameMode } from '../engine/types.ts'
import {
  getRoomCodeFromUrl,
  loadSavedPlayerName,
  sanitizeRoomCode,
} from '../utils/online.ts'
import { playClick } from '../utils/sound.ts'

interface MenuScreenProps {
  onStart: (mode: GameMode, expansions: ExpansionFlags, custom: CustomRules) => void
  onHostOnline: (hostName: string, expansions: ExpansionFlags, custom: CustomRules) => void
  onJoinOnline: (roomCode: string, guestName: string) => void
  onRules: () => void
  onOpenArt: () => void
}

const EXPANSIONS: {
  key: keyof ExpansionFlags
  label: string
  hint: string
  overriddenByCustom?: boolean
}[] = [
  { key: 'allIn', label: 'All In', hint: 'Casi todas las cartas en mano y sin robar.', overriddenByCustom: true },
  { key: 'vidente', label: 'Vidente', hint: 'Las manos quedan visibles.' },
  { key: 'hardcore', label: 'Hardcore', hint: 'Empezáis con 1 vida.', overriddenByCustom: true },
  { key: 'pairedStrategies', label: 'Estrategias Emparejadas', hint: 'Máximo 2 cartas por asalto.', overriddenByCustom: true },
  { key: 'bestOf3', label: 'Mejor de 3', hint: 'Rondas cortas hasta 2 puntos.' },
]

function StepperRow({
  label,
  hint,
  value,
  min,
  max,
  suffix = '',
  onChange,
}: {
  label: string
  hint?: string
  value: number
  min: number
  max: number
  suffix?: string
  onChange: (next: number) => void
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#0d0b0e] bg-[#d5e0d9] px-3 py-2 text-[#0d0b0e]">
      <div className="min-w-0 leading-tight">
        <p className="font-display text-sm font-extrabold">{label}</p>
        {hint && <p className="text-[11px] font-bold text-[#3b323b]">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={value <= min}
          onClick={() => {
            playClick()
            onChange(Math.max(min, value - 1))
          }}
          className="comic-btn flex h-8 w-8 items-center justify-center rounded-lg bg-[#26202a] font-display text-base font-extrabold text-white disabled:opacity-35"
        >
          −
        </button>
        <span className="min-w-[3rem] text-center font-display text-sm font-extrabold">
          {value}
          {suffix}
        </span>
        <button
          type="button"
          disabled={value >= max}
          onClick={() => {
            playClick()
            onChange(Math.min(max, value + 1))
          }}
          className="comic-btn flex h-8 w-8 items-center justify-center rounded-lg bg-[#26202a] font-display text-base font-extrabold text-white disabled:opacity-35"
        >
          +
        </button>
      </div>
    </div>
  )
}

export function MenuScreen({
  onStart,
  onHostOnline,
  onJoinOnline,
  onRules,
  onOpenArt,
}: MenuScreenProps) {
  const initialInviteCode = getRoomCodeFromUrl()
  const [mode, setMode] = useState<GameMode>(initialInviteCode ? 'online' : 'bot')
  const [onlineTab, setOnlineTab] = useState<'host' | 'join'>(initialInviteCode ? 'join' : 'host')
  const [playerName, setPlayerName] = useState(() => loadSavedPlayerName())
  const [roomCode, setRoomCode] = useState(() => initialInviteCode ?? '')
  const [expansions, setExpansions] = useState<ExpansionFlags>(DEFAULT_EXPANSIONS)
  const [custom, setCustom] = useState<CustomRules>(DEFAULT_CUSTOM_RULES)
  const menuImgSrc = `${import.meta.env.BASE_URL}menu.png`

  const totalStartingHand = custom.startWithBasics
    ? 6 + custom.startingSpecials
    : custom.startingSpecials

  const showRulesConfig = mode !== 'online' || onlineTab === 'host'

  const toggleCustom = () => {
    playClick()
    setCustom((curr) => ({ ...curr, enabled: !curr.enabled }))
  }

  const handlePrimaryStart = () => {
    playClick()
    if (mode === 'online') {
      if (onlineTab === 'host') {
        onHostOnline(playerName, expansions, custom)
      } else {
        onJoinOnline(roomCode, playerName)
      }
      return
    }
    onStart(mode, expansions, custom)
  }

  const joinCodeValid = sanitizeRoomCode(roomCode).length >= 4

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col justify-center px-3 py-4 sm:px-6 sm:py-8">
      <div className="dungeon-mat rounded-[1.8rem] p-4 sm:p-6">
        {/* Hero Header with custom transparent menu.png */}
        <div className="stone-plaque flex flex-col items-center gap-3 rounded-2xl p-4 sm:flex-row sm:gap-5 sm:p-5">
          <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-2xl border-[3px] border-[#0d0b0e] bg-[#ff8c3a]/25 p-1.5 shadow-[4px_4px_0_#0d0b0e] sm:h-36 sm:w-36">
            <img
              src={menuImgSrc}
              alt="5 LIVES"
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
          </div>
          <div className="flex-1 text-center sm:text-left">
            <span className="comic-box-sm inline-block -rotate-1 rounded-lg bg-[#3f93d6] px-3 py-0.5 font-display text-xs font-extrabold tracking-widest text-white">
              JUEGO DE CARTAS
            </span>
            <h1 className="mt-2 font-display text-4xl font-extrabold leading-none tracking-tight text-[#0d0b0e] sm:text-6xl">
              5 LIVES
            </h1>
            <p className="mt-2 text-sm font-bold text-[#2f2833] sm:text-base">
              Farol, ataque, defensa y efectos especiales en asaltos rápidos.
            </p>
          </div>
        </div>

        {/* Mode selector (1 vs Bot, Local, Online) */}
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            className={`comic-btn rounded-2xl p-2.5 text-left sm:p-3.5 ${
              mode === 'bot'
                ? 'bg-[#ff8c3a] text-[#0d0b0e]'
                : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-90 hover:opacity-100'
            }`}
            onClick={() => {
              playClick()
              setMode('bot')
            }}
          >
            <strong className="block font-display text-sm font-extrabold sm:text-xl">
              🤖 1 vs Bot
            </strong>
            <p className="mt-0.5 hidden text-xs font-bold sm:block">Juega solo contra la IA.</p>
          </button>
          <button
            type="button"
            className={`comic-btn rounded-2xl p-2.5 text-left sm:p-3.5 ${
              mode === 'local'
                ? 'bg-[#3f93d6] text-white'
                : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-90 hover:opacity-100'
            }`}
            onClick={() => {
              playClick()
              setMode('local')
            }}
          >
            <strong className="block font-display text-sm font-extrabold sm:text-xl">
              👥 Local
            </strong>
            <p className="mt-0.5 hidden text-xs font-bold opacity-90 sm:block">
              Mismo dispositivo.
            </p>
          </button>
          <button
            type="button"
            className={`comic-btn rounded-2xl p-2.5 text-left sm:p-3.5 ${
              mode === 'online'
                ? 'bg-[#64c845] text-[#0d0b0e]'
                : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-90 hover:opacity-100'
            }`}
            onClick={() => {
              playClick()
              setMode('online')
            }}
          >
            <strong className="block font-display text-sm font-extrabold sm:text-xl">
              🌐 Online
            </strong>
            <p className="mt-0.5 hidden text-xs font-bold sm:block">Con código o enlace.</p>
          </button>
        </div>

        {/* Online Room Setup Panel */}
        {mode === 'online' && (
          <div className="mt-4 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#2a232d]/95 p-3.5 shadow-[4px_4px_0_#0d0b0e]">
            {initialInviteCode && onlineTab === 'join' && (
              <p className="comic-box-sm mb-3 rounded-xl bg-[#64c845] px-3 py-1.5 text-center font-display text-xs font-extrabold text-[#0d0b0e]">
                🔗 Invitación detectada para la sala {initialInviteCode} — escribe tu nombre y
                únete
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  playClick()
                  setOnlineTab('host')
                }}
                className={`comic-btn rounded-xl px-3 py-2 font-display text-xs font-extrabold sm:text-sm ${
                  onlineTab === 'host'
                    ? 'bg-[#ff8c3a] text-[#0d0b0e]'
                    : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-85'
                }`}
              >
                🏠 Crear sala
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick()
                  setOnlineTab('join')
                }}
                className={`comic-btn rounded-xl px-3 py-2 font-display text-xs font-extrabold sm:text-sm ${
                  onlineTab === 'join'
                    ? 'bg-[#3f93d6] text-white'
                    : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-85'
                }`}
              >
                🔑 Unirse con código
              </button>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="font-display text-xs font-extrabold text-[#d5e0d9]">
                  Tu nombre
                </span>
                <input
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder={onlineTab === 'host' ? 'Ej. Roger' : 'Ej. Marc'}
                  className="mt-1 w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-3 py-2 font-display text-sm font-extrabold text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#ff8c3a]"
                />
              </label>

              {onlineTab === 'join' ? (
                <label className="block">
                  <span className="font-display text-xs font-extrabold text-[#d5e0d9]">
                    Código de sala
                  </span>
                  <input
                    type="text"
                    maxLength={8}
                    value={roomCode}
                    onChange={(e) => setRoomCode(sanitizeRoomCode(e.target.value))}
                    placeholder="Ej. K7M4P"
                    className="mt-1 w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-3 py-2 font-display text-sm font-extrabold uppercase tracking-[0.2em] text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#3f93d6]"
                  />
                </label>
              ) : (
                <div className="flex items-end">
                  <p className="rounded-xl border-2 border-[#0d0b0e] bg-black/30 px-3 py-2 text-xs font-bold text-[#d5e0d9]/90">
                    Las expansiones y reglas personalizadas que elijas abajo se aplicarán para
                    ambos jugadores.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Custom Game Mode Panel (shown for Bot, Local, and Online Host) */}
        {showRulesConfig && (
          <>
            <div className="mt-4 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#2a232d]/90 p-3 shadow-[4px_4px_0_#0d0b0e]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-extrabold tracking-wide text-[#ff8c3a]">
                    ⚙️ PARTIDA PERSONALIZADA
                  </p>
                  <p className="text-xs font-bold text-[#d5e0d9]/80">
                    Configura vidas, cartas iniciales, robo por asalto y límite por turno.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleCustom}
                  className={`comic-btn rounded-xl px-4 py-1.5 font-display text-xs font-extrabold ${
                    custom.enabled
                      ? 'bg-[#64c845] text-[#0d0b0e]'
                      : 'bg-[#d5e0d9] text-[#0d0b0e]'
                  }`}
                >
                  {custom.enabled ? '✓ Activada' : 'Personalizar'}
                </button>
              </div>

              {custom.enabled && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-display font-extrabold text-[#d5e0d9]/80">
                      Preajustes:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        playClick()
                        setCustom({
                          enabled: true,
                          startingLives: 5,
                          startingSpecials: 2,
                          startWithBasics: true,
                          drawPerAssault: 2,
                          maxCardsPerAssault: 4,
                        })
                      }}
                      className="comic-btn rounded-lg bg-[#d5e0d9] px-2.5 py-0.5 font-display text-[11px] font-extrabold text-[#0d0b0e]"
                    >
                      Clásico
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playClick()
                        setCustom({
                          enabled: true,
                          startingLives: 3,
                          startingSpecials: 4,
                          startWithBasics: true,
                          drawPerAssault: 3,
                          maxCardsPerAssault: 4,
                        })
                      }}
                      className="comic-btn rounded-lg bg-[#ff8c3a] px-2.5 py-0.5 font-display text-[11px] font-extrabold text-[#0d0b0e]"
                    >
                      ⚡ Rápido
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playClick()
                        setCustom({
                          enabled: true,
                          startingLives: 8,
                          startingSpecials: 6,
                          startWithBasics: true,
                          drawPerAssault: 4,
                          maxCardsPerAssault: 6,
                        })
                      }}
                      className="comic-btn rounded-lg bg-[#8345bd] px-2.5 py-0.5 font-display text-[11px] font-extrabold text-white"
                    >
                      🔥 Caos
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <StepperRow
                      label="❤️ Vidas iniciales"
                      hint="Máximo de vidas en la partida"
                      value={custom.startingLives}
                      min={1}
                      max={10}
                      onChange={(startingLives) =>
                        setCustom((curr) => ({ ...curr, startingLives }))
                      }
                    />

                    <StepperRow
                      label="📥 Robar tras cada asalto"
                      hint="0 = sin robar entre asaltos"
                      value={custom.drawPerAssault}
                      min={0}
                      max={6}
                      onChange={(drawPerAssault) =>
                        setCustom((curr) => ({ ...curr, drawPerAssault }))
                      }
                    />

                    <StepperRow
                      label={
                        custom.startWithBasics
                          ? '✨ Especiales iniciales'
                          : '🃏 Cartas iniciales (azar)'
                      }
                      hint={`Mano inicial total: ${totalStartingHand} cartas (quedan ${24 - totalStartingHand} en mazo)`}
                      value={custom.startingSpecials}
                      min={custom.startWithBasics ? 0 : 1}
                      max={custom.startWithBasics ? 18 : 24}
                      onChange={(startingSpecials) =>
                        setCustom((curr) => ({ ...curr, startingSpecials }))
                      }
                    />

                    <StepperRow
                      label="⚡ Máx. cartas por asalto"
                      hint="Límite de cartas jugables por turno"
                      value={custom.maxCardsPerAssault}
                      min={1}
                      max={6}
                      onChange={(maxCardsPerAssault) =>
                        setCustom((curr) => ({ ...curr, maxCardsPerAssault }))
                      }
                    />
                  </div>

                  <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border-2 border-[#0d0b0e] bg-[#d5e0d9] px-3 py-2 text-xs font-extrabold text-[#0d0b0e]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#0d0b0e]"
                      checked={custom.startWithBasics}
                      onChange={() => {
                        playClick()
                        setCustom((curr) => {
                          const nextBasics = !curr.startWithBasics
                          return {
                            ...curr,
                            startWithBasics: nextBasics,
                            startingSpecials: nextBasics
                              ? Math.min(18, curr.startingSpecials)
                              : Math.max(4, Math.min(24, curr.startingSpecials + 6)),
                          }
                        })
                      }}
                    />
                    <span>
                      Empezar siempre con las <strong>6 cartas básicas</strong> en la mano
                      (Pájaro, Lobo, Dragón, Robot, Oso, Dinosaurio)
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Expansions */}
            <div className="mt-4 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#2a232d]/85 p-3 shadow-[4px_4px_0_#0d0b0e]">
              <p className="mb-2 px-1 font-display text-xs font-extrabold tracking-widest text-[#ff8c3a]">
                MODOS Y EXPANSIONES (OPCIONAL)
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {EXPANSIONS.map((item) => {
                  const disabled = custom.enabled && Boolean(item.overriddenByCustom)
                  const checked = !disabled && expansions[item.key]
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start gap-2.5 rounded-xl border-2 border-[#0d0b0e] p-2.5 transition ${
                        disabled
                          ? 'cursor-not-allowed bg-[#d5e0d9]/40 text-[#0d0b0e]/60'
                          : checked
                            ? 'cursor-pointer bg-[#64c845] text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]'
                            : 'cursor-pointer bg-[#d5e0d9] text-[#0d0b0e] hover:bg-[#e5eee8]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        className="mt-1 h-4 w-4 accent-[#0d0b0e]"
                        checked={checked}
                        onChange={() => {
                          playClick()
                          setExpansions((current) => ({
                            ...current,
                            [item.key]: !current[item.key],
                          }))
                        }}
                      />
                      <span className="leading-tight">
                        <strong className="font-display text-sm font-extrabold">
                          {item.label}
                        </strong>
                        <span className="mt-0.5 block text-xs font-bold opacity-85">
                          {disabled ? 'Controlado por Partida personalizada' : item.hint}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          </>
        )}

        {/* Primary CTA & secondary buttons */}
        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={mode === 'online' && onlineTab === 'join' && !joinCodeValid}
            className="comic-btn flex-1 rounded-2xl bg-[#dc382e] px-6 py-3.5 font-display text-xl font-extrabold text-white disabled:opacity-45"
            onClick={handlePrimaryStart}
          >
            {mode === 'online'
              ? onlineTab === 'host'
                ? '🌐 Crear sala online'
                : '🚀 Unirse a la sala'
              : '⚔️ Empezar partida'}
          </button>
          <div className="grid grid-cols-2 gap-2.5 sm:flex">
            <button
              type="button"
              className="comic-btn rounded-2xl bg-[#ff8c3a] px-4 py-3 font-display text-sm font-extrabold text-[#0d0b0e] sm:text-base"
              onClick={() => {
                playClick()
                onOpenArt()
              }}
            >
              🎨 Cartas
            </button>
            <button
              type="button"
              className="comic-btn rounded-2xl bg-[#d5e0d9] px-4 py-3 font-display text-sm font-extrabold text-[#0d0b0e] sm:text-base"
              onClick={() => {
                playClick()
                onRules()
              }}
            >
              📖 Reglas
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
