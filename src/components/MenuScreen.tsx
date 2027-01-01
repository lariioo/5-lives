import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { DEFAULT_CUSTOM_RULES, DEFAULT_EXPANSIONS } from '../engine/setup.ts'
import type { CustomRules, ExpansionFlags, GameMode } from '../engine/types.ts'
import { useCardArt } from '../utils/cardArt.ts'
import {
  getRoomCodeFromUrl,
  loadSavedPlayerName,
  LobbyBrowser,
  sanitizeRoomCode,
  type LobbyBrowserStatus,
  type PublicRoomListing,
} from '../utils/online.ts'
import { playClick } from '../utils/sound.ts'
import {
  BookIcon,
  CardsIcon,
  DownloadIcon,
  LockIcon,
  SlidersIcon,
  SwordIcon,
} from './Icons.tsx'

interface MenuScreenProps {
  onStart: (mode: GameMode, expansions: ExpansionFlags, custom: CustomRules) => void
  onHostOnline: (
    hostName: string,
    expansions: ExpansionFlags,
    custom: CustomRules,
    password: string,
  ) => void
  onJoinOnline: (roomCode: string, guestName: string, password?: string) => void
  onRules: () => void
  onOpenArt: () => void
  showInstallButton?: boolean
  onOpenInstall?: () => void
}

const EXPANSIONS: {
  key: keyof ExpansionFlags
  label: string
  shortLabel: string
  hint: string
  overriddenByCustom?: boolean
}[] = [
  {
    key: 'allIn',
    label: 'All In',
    shortLabel: 'All In',
    hint: 'Casi todas las cartas en mano y sin robar.',
    overriddenByCustom: true,
  },
  {
    key: 'vidente',
    label: 'Vidente',
    shortLabel: 'Vidente',
    hint: 'Las manos quedan visibles para ambos.',
  },
  {
    key: 'hardcore',
    label: 'Hardcore',
    shortLabel: 'Hardcore',
    hint: 'Empezáis y jugáis con 1 sola vida.',
    overriddenByCustom: true,
  },
  {
    key: 'pairedStrategies',
    label: 'Estrategias Emparejadas',
    shortLabel: 'Máx. 2 cartas',
    hint: 'Límite de 2 cartas por asalto.',
    overriddenByCustom: true,
  },
  {
    key: 'bestOf3',
    label: 'Mejor de 3',
    shortLabel: 'Mejor de 3',
    hint: 'Rondas cortas hasta ganar 2 puntos.',
  },
]

function ExpansionGrid({
  expansions,
  customEnabled,
  onToggle,
}: {
  expansions: ExpansionFlags
  customEnabled: boolean
  onToggle: (key: keyof ExpansionFlags) => void
}) {
  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto pr-0.5">
      <div className="grid grid-cols-2 gap-1.5 pb-1 sm:gap-2">
        {EXPANSIONS.map((item) => {
          const disabled = customEnabled && Boolean(item.overriddenByCustom)
          const checked = !disabled && expansions[item.key]
          return (
            <motion.button
              key={item.key}
              layout
              type="button"
              disabled={disabled}
              onClick={() => {
                playClick()
                onToggle(item.key)
              }}
              transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              className={`flex items-center justify-between gap-2 rounded-xl border-2 border-[#0d0b0e] text-left transition-colors ${
                checked ? 'col-span-2 px-3 py-2.5 sm:px-3.5 sm:py-3' : 'px-2.5 py-2 sm:px-3 sm:py-2'
              } ${
                disabled
                  ? 'cursor-not-allowed bg-[#26202a]/50 text-[#d5e0d9]/35'
                  : checked
                    ? 'bg-[#64c845] text-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]'
                    : 'bg-[#dce6df] text-[#0d0b0e] hover:bg-[#ebf2ee]'
              }`}
            >
              <span className="min-w-0 leading-tight">
                <span
                  className={`block truncate font-display font-extrabold ${
                    checked ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
                  }`}
                >
                  {checked ? item.label : item.shortLabel}
                </span>
                <AnimatePresence initial={false}>
                  {checked && (
                    <motion.span
                      key="hint"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.16 }}
                      className="mt-0.5 block overflow-hidden text-[11px] font-bold leading-snug text-[#0d0b0e]/85 sm:text-xs"
                    >
                      {item.hint}
                    </motion.span>
                  )}
                </AnimatePresence>
                {disabled && (
                  <span className="mt-0.5 block truncate text-[10px] font-bold opacity-75">
                    Personalizada
                  </span>
                )}
              </span>
              <span
                className={`flex shrink-0 items-center justify-center rounded border-[1.5px] border-[#0d0b0e] font-extrabold leading-none transition-all ${
                  checked
                    ? 'h-5 w-5 bg-[#0d0b0e] text-xs text-[#64c845]'
                    : 'h-4 w-4 bg-white/60 text-[10px] text-transparent'
                }`}
              >
                ✓
              </span>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}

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
    <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#0d0b0e] bg-[#e5eee8] px-3 py-2 text-[#0d0b0e]">
      <div className="min-w-0 leading-tight">
        <p className="font-display text-xs font-extrabold sm:text-sm">{label}</p>
        {hint && <p className="text-[10.5px] font-bold text-[#3b323b]">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={value <= min}
          onClick={() => {
            playClick()
            onChange(Math.max(min, value - 1))
          }}
          className="comic-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#26202a] font-display text-sm font-extrabold text-white disabled:opacity-35 sm:h-8 sm:w-8"
        >
          −
        </button>
        <span className="min-w-[2.4rem] text-center font-display text-sm font-extrabold">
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
          className="comic-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#26202a] font-display text-sm font-extrabold text-white disabled:opacity-35 sm:h-8 sm:w-8"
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
  showInstallButton = false,
  onOpenInstall,
}: MenuScreenProps) {
  const initialInviteCode = getRoomCodeFromUrl()
  const [mode, setMode] = useState<GameMode>(initialInviteCode ? 'online' : 'bot')
  const [onlineTab, setOnlineTab] = useState<'host' | 'join'>('join')
  const [playerName, setPlayerName] = useState(() => loadSavedPlayerName())
  const [roomCode, setRoomCode] = useState(() => initialInviteCode ?? '')
  const [hostPassword, setHostPassword] = useState('')
  const [activeRooms, setActiveRooms] = useState<PublicRoomListing[]>([])
  const [lobbyStatus, setLobbyStatus] = useState<LobbyBrowserStatus>('connecting')
  const [unlockingRoom, setUnlockingRoom] = useState<string | null>(null)
  const [roomPasswordInput, setRoomPasswordInput] = useState('')
  const [expansions, setExpansions] = useState<ExpansionFlags>(DEFAULT_EXPANSIONS)
  const [custom, setCustom] = useState<CustomRules>(DEFAULT_CUSTOM_RULES)
  const [customModalOpen, setCustomModalOpen] = useState(false)

  const backArt = useCardArt('back')
  const dragonArt = useCardArt('dragon')
  const dinoArt = useCardArt('dinosaurio')
  const magoArt = useCardArt('mago')
  const logoImgSrc = `${import.meta.env.BASE_URL}logo.png`

  useEffect(() => {
    if (mode !== 'online') return
    const browser = new LobbyBrowser(setActiveRooms, setLobbyStatus)
    return () => {
      browser.close()
    }
  }, [mode])

  const totalStartingHand = custom.startWithBasics
    ? 6 + custom.startingSpecials
    : custom.startingSpecials

  const joinCodeValid = sanitizeRoomCode(roomCode).length >= 4

  const customSummary = `${custom.startingLives} ${custom.startingLives === 1 ? 'vida' : 'vidas'} · ${custom.maxCardsPerAssault}/asalto · robo +${custom.drawPerAssault}`

  const customBarButton = (
    <button
      type="button"
      onClick={() => {
        playClick()
        setCustomModalOpen(true)
      }}
      className={`comic-btn mt-auto flex w-full shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left sm:py-2.5 ${
        custom.enabled
          ? 'bg-[#64c845] text-[#0d0b0e]'
          : 'bg-[#26202a] text-[#e8f0eb] hover:bg-[#312937]'
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <SlidersIcon
          className={`h-4 w-4 shrink-0 ${custom.enabled ? 'text-[#0d0b0e]' : 'text-[#ff8c3a]'}`}
        />
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-display text-xs font-extrabold sm:text-sm">
            {custom.enabled ? 'Partida personalizada' : 'Personalizar reglas'}
          </span>
          <span
            className={`block truncate text-[10.5px] font-bold ${
              custom.enabled ? 'text-[#0d0b0e]/80' : 'text-[#d5e0d9]/70'
            }`}
          >
            {custom.enabled ? customSummary : 'Vidas, robo y cartas por asalto'}
          </span>
        </span>
      </span>
      <span
        className={`shrink-0 rounded-lg border border-[#0d0b0e] px-2 py-0.5 font-display text-[10px] font-extrabold ${
          custom.enabled ? 'bg-[#0d0b0e] text-[#64c845]' : 'bg-[#d5e0d9] text-[#0d0b0e]'
        }`}
      >
        {custom.enabled ? 'Activa' : 'Editar'}
      </span>
    </button>
  )

  const handlePrimaryStart = () => {
    playClick()
    if (mode === 'online') {
      if (onlineTab === 'host') {
        onHostOnline(playerName, expansions, custom, hostPassword)
      } else if (joinCodeValid) {
        onJoinOnline(roomCode, playerName)
      } else {
        setOnlineTab('host')
      }
      return
    }
    onStart(mode, expansions, custom)
  }

  const ctaButton = (
    <button
      type="button"
      className="comic-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#dc382e] px-6 py-3.5 font-display text-lg font-extrabold text-white sm:py-4 sm:text-xl"
      onClick={handlePrimaryStart}
    >
      {mode !== 'online' && <SwordIcon className="h-5 w-5" />}
      <span>
        {mode === 'online'
          ? onlineTab === 'host'
            ? 'Crear sala online'
            : joinCodeValid
              ? `Unirse a la sala ${sanitizeRoomCode(roomCode)}`
              : 'Crear una sala nueva'
          : 'Empezar partida'}
      </span>
    </button>
  )

  return (
    <div className="safe-menu-shell relative mx-auto flex h-dvh max-h-dvh w-full max-w-xl flex-col justify-between overflow-hidden lg:max-w-5xl lg:justify-center">
      {/* Subtle decorative card-back silhouettes behind mobile title */}
      {backArt && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-10 -z-10 flex -translate-x-1/2 items-center opacity-[0.07] lg:hidden"
        >
          <img
            src={backArt.src}
            alt=""
            className="w-24 -rotate-12 rounded-xl border border-black"
          />
          <img
            src={backArt.src}
            alt=""
            className="-ml-10 w-24 translate-y-2 rotate-12 rounded-xl border border-black"
          />
        </div>
      )}

      {/* Mobile Top Utility Strip (on PC these move cleanly under the left showcase hero) */}
      <nav className="flex shrink-0 items-center justify-between gap-2 lg:hidden">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              playClick()
              onOpenArt()
            }}
            className="comic-btn inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#26202a] px-3 font-display text-xs font-extrabold text-[#e8f0eb] hover:bg-[#322a38]"
          >
            <CardsIcon className="h-3.5 w-3.5 text-[#ff8c3a]" />
            <span>Cartas</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick()
              onRules()
            }}
            className="comic-btn inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#26202a] px-3 font-display text-xs font-extrabold text-[#e8f0eb] hover:bg-[#322a38]"
          >
            <BookIcon className="h-3.5 w-3.5 text-[#3f93d6]" />
            <span>Reglas</span>
          </button>
        </div>

        {showInstallButton && onOpenInstall && (
          <button
            type="button"
            onClick={() => {
              playClick()
              onOpenInstall()
            }}
            className="comic-btn inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#3f93d6] px-3 font-display text-xs font-extrabold text-white"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>Instalar</span>
          </button>
        )}
      </nav>

      {/* Responsive Content Frame: stacked zero-scroll on mobile, wide 2-column showcase on PC */}
      <div className="flex min-h-0 flex-1 flex-col justify-between lg:grid lg:max-h-[min(44rem,calc(100dvh-3rem))] lg:flex-initial lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.18fr)] lg:items-stretch lg:gap-8">
        {/* Left Column on PC / Compact Hero on Mobile */}
        <header className="my-1.5 flex shrink-0 items-center justify-center gap-3.5 sm:my-3 sm:gap-5 lg:my-0 lg:flex-col lg:items-start lg:justify-between lg:py-2">
          <div className="flex items-center gap-3.5 sm:gap-5 lg:flex-col lg:items-start lg:gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-[3px] border-[#0d0b0e] bg-[#dce6df] p-1 shadow-[4px_4px_0_#0d0b0e] sm:h-20 sm:w-20 lg:h-24 lg:w-24">
                <img
                  src={logoImgSrc}
                  alt="5 LIVES"
                  draggable={false}
                  className="h-full w-full select-none object-contain"
                />
              </div>
              <div className="min-w-0 text-left">
                <span className="hidden lg:inline-block lg:rounded-md lg:border-2 lg:border-[#0d0b0e] lg:bg-[#3f93d6] lg:px-2.5 lg:py-0.5 lg:font-display lg:text-[11px] lg:font-extrabold lg:tracking-widest lg:text-white lg:shadow-[2px_2px_0_#0d0b0e]">
                  JUEGO DE CARTAS
                </span>
                <h1 className="font-display text-4xl font-extrabold leading-none tracking-tight text-[#e8f0eb] drop-shadow-[3px_3px_0_#0d0b0e] sm:text-5xl lg:mt-2 lg:text-6xl">
                  5 LIVES
                </h1>
                <p className="mt-1 text-xs font-bold text-[#d5e0d9]/80 sm:text-sm lg:hidden">
                  Duelo táctico de cartas en asaltos rápidos.
                </p>
              </div>
            </div>

            <p className="hidden max-w-sm text-base font-bold leading-relaxed text-[#d5e0d9]/85 lg:block">
              Farol, ataque, defensa y efectos especiales en asaltos rápidos. Deja a tu rival sin
              vidas con 24 cartas idénticas.
            </p>
          </div>

          {/* Desktop Card Fan Showcase */}
          <div className="hidden w-full items-end justify-start py-4 pl-2 lg:flex">
            {[
              { art: dinoArt ?? backArt, rot: '-11deg', y: '8px', z: 1 },
              { art: dragonArt ?? backArt, rot: '-2deg', y: '-4px', z: 2 },
              { art: magoArt ?? backArt, rot: '10deg', y: '10px', z: 3 },
            ].map((item, idx) =>
              item.art ? (
                <div
                  key={idx}
                  style={{
                    transform: `translateY(${item.y}) rotate(${item.rot})`,
                    zIndex: item.z,
                  }}
                  className={`relative w-28 aspect-[709/1004] overflow-hidden rounded-xl border-[3px] border-[#0d0b0e] bg-[#0d0b0e] shadow-[5px_6px_0_#0d0b0e] ${
                    idx > 0 ? '-ml-8' : ''
                  }`}
                >
                  <img
                    src={item.art.src}
                    alt=""
                    draggable={false}
                    className="pointer-events-none h-full w-full select-none object-cover"
                  />
                </div>
              ) : null,
            )}
          </div>

          {/* Desktop Secondary Navigation */}
          <div className="hidden w-full flex-wrap items-center gap-2.5 lg:flex">
            <button
              type="button"
              onClick={() => {
                playClick()
                onOpenArt()
              }}
              className="comic-btn inline-flex items-center gap-2 rounded-xl bg-[#ff8c3a] px-4 py-2.5 font-display text-sm font-extrabold text-[#0d0b0e]"
            >
              <CardsIcon className="h-4 w-4" />
              <span>Galería de cartas</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playClick()
                onRules()
              }}
              className="comic-btn inline-flex items-center gap-2 rounded-xl bg-[#dce6df] px-4 py-2.5 font-display text-sm font-extrabold text-[#0d0b0e]"
            >
              <BookIcon className="h-4 w-4" />
              <span>Reglas rápidas</span>
            </button>
            {showInstallButton && onOpenInstall && (
              <button
                type="button"
                onClick={() => {
                  playClick()
                  onOpenInstall()
                }}
                className="comic-btn inline-flex items-center gap-2 rounded-xl bg-[#3f93d6] px-4 py-2.5 font-display text-sm font-extrabold text-white"
              >
                <DownloadIcon className="h-4 w-4" />
                <span>Instalar</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Unified Control Card (Right column on PC, middle card on Mobile) */}
        <main className="dungeon-mat flex min-h-0 flex-1 flex-col rounded-3xl p-3 sm:p-4 lg:p-5">
        {/* Sleek 3-Segment Mode Selector */}
        <div className="grid shrink-0 grid-cols-3 gap-1.5 rounded-2xl border-2 border-[#0d0b0e] bg-[#1d1923]/90 p-1">
          {(
            [
              { id: 'bot', label: '1 vs Bot', activeClass: 'bg-[#ff8c3a] text-[#0d0b0e]' },
              { id: 'local', label: 'Local', activeClass: 'bg-[#3f93d6] text-white' },
              { id: 'online', label: 'Online', activeClass: 'bg-[#64c845] text-[#0d0b0e]' },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playClick()
                  setMode(tab.id)
                }}
                className={`rounded-xl py-2 font-display text-xs font-extrabold transition sm:py-2.5 sm:text-sm ${
                  active
                    ? `${tab.activeClass} border-2 border-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]`
                    : 'border-2 border-transparent text-[#d5e0d9]/80 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Dynamic Body Area */}
        {mode !== 'online' ? (
          /* BOT & LOCAL: Compact Chips that expand with explanation when checked + Custom bar below */
          <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2">
            <span className="shrink-0 px-0.5 font-display text-[11px] font-extrabold uppercase tracking-wider text-[#d5e0d9]/85 sm:text-xs">
              Modos y expansiones
            </span>

            <ExpansionGrid
              expansions={expansions}
              customEnabled={custom.enabled}
              onToggle={(key) => {
                setExpansions((curr) => ({ ...curr, [key]: !curr[key] }))
              }}
            />

            {customBarButton}
          </div>
        ) : (
          /* ONLINE: Compact Tabs + Internally Scrollable Room List (zero page scroll!) */
          <div className="mt-2.5 flex min-h-0 flex-1 flex-col gap-2">
            {initialInviteCode && onlineTab === 'join' && (
              <p className="shrink-0 rounded-xl border-2 border-[#0d0b0e] bg-[#64c845] px-2.5 py-1 text-center font-display text-[11px] font-extrabold text-[#0d0b0e]">
                Invitación a la sala {initialInviteCode} — escribe tu nombre y únete
              </p>
            )}

            <div className="grid shrink-0 grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  playClick()
                  setOnlineTab('join')
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0d0b0e] py-1.5 font-display text-xs font-extrabold transition ${
                  onlineTab === 'join'
                    ? 'bg-[#3f93d6] text-white shadow-[2px_2px_0_#0d0b0e]'
                    : 'bg-[#26202a] text-[#d5e0d9]/85'
                }`}
              >
                <span>Salas activas</span>
                {activeRooms.length > 0 && (
                  <span className="rounded border border-[#0d0b0e] bg-[#64c845] px-1.5 text-[10px] font-extrabold text-[#0d0b0e]">
                    {activeRooms.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick()
                  setOnlineTab('host')
                }}
                className={`rounded-xl border-2 border-[#0d0b0e] py-1.5 font-display text-xs font-extrabold transition ${
                  onlineTab === 'host'
                    ? 'bg-[#ff8c3a] text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]'
                    : 'bg-[#26202a] text-[#d5e0d9]/85'
                }`}
              >
                Crear sala
              </button>
            </div>

            {onlineTab === 'join' ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                {/* Compact Name + Direct Code row */}
                <div className="grid shrink-0 grid-cols-[1fr_7.5rem] gap-1.5">
                  <label className="block min-w-0">
                    <span className="block px-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#d5e0d9]/80">
                      Tu nombre
                    </span>
                    <input
                      type="text"
                      maxLength={18}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Ej. Marc"
                      className="mt-0.5 w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-2.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#3f93d6] sm:text-sm"
                    />
                  </label>
                  <label className="block min-w-0">
                    <span className="block px-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#d5e0d9]/80">
                      Código
                    </span>
                    <input
                      type="text"
                      maxLength={8}
                      value={roomCode}
                      onChange={(e) => setRoomCode(sanitizeRoomCode(e.target.value))}
                      placeholder="H7M4P"
                      className="mt-0.5 w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-2.5 py-1.5 text-center font-display text-xs font-extrabold uppercase tracking-widest text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#3f93d6] sm:text-sm"
                    />
                  </label>
                </div>

                {/* Live Active Rooms (scrolls internally inside this box only!) */}
                <div className="flex min-h-0 flex-1 flex-col rounded-xl border-2 border-[#0d0b0e] bg-[#1d1923]/80 p-2">
                  <div className="mb-1.5 flex shrink-0 items-center justify-between gap-2 px-0.5">
                    <span className="font-display text-[10px] font-extrabold tracking-wider text-[#ff8c3a]">
                      SALAS EN DIRECTO
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#d5e0d9]/80">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          lobbyStatus === 'ready'
                            ? 'animate-pulse bg-[#64c845]'
                            : lobbyStatus === 'error'
                              ? 'bg-[#dc382e]'
                              : 'animate-pulse bg-[#ff8c3a]'
                        }`}
                      />
                      {lobbyStatus === 'ready'
                        ? 'Conectado'
                        : lobbyStatus === 'error'
                          ? 'Sin conexión'
                          : 'Buscando…'}
                    </span>
                  </div>

                  {activeRooms.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center px-2 text-center text-xs font-bold text-[#d5e0d9]/70">
                      {lobbyStatus === 'connecting'
                        ? 'Buscando salas abiertas…'
                        : lobbyStatus === 'error'
                          ? 'No se pudo cargar la lista. Usa un código arriba.'
                          : 'No hay salas abiertas. Crea una o escribe un código.'}
                    </div>
                  ) : (
                    <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                      {activeRooms.map((room) => {
                        const isUnlocking = unlockingRoom === room.code
                        return (
                          <div
                            key={room.code}
                            className="rounded-xl border-2 border-[#0d0b0e] bg-[#dce6df] p-2 text-[#0d0b0e]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1">
                                  <strong className="truncate font-display text-xs font-extrabold sm:text-sm">
                                    {room.hostName}
                                  </strong>
                                  <span className="rounded border border-[#0d0b0e] bg-[#26202a] px-1.5 font-display text-[9.5px] font-extrabold tracking-wider text-white">
                                    {room.code}
                                  </span>
                                  {room.hasPassword && (
                                    <span className="inline-flex items-center rounded border border-[#0d0b0e] bg-[#ff8c3a] px-1 py-0.5 text-[#0d0b0e]">
                                      <LockIcon locked className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[10.5px] font-bold text-[#3b323b]">
                                  {room.modeSummary}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  playClick()
                                  if (room.hasPassword) {
                                    setUnlockingRoom(isUnlocking ? null : room.code)
                                    setRoomPasswordInput('')
                                  } else {
                                    onJoinOnline(room.code, playerName)
                                  }
                                }}
                                className={`comic-btn inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 font-display text-[11px] font-extrabold ${
                                  room.hasPassword
                                    ? 'bg-[#ff8c3a] text-[#0d0b0e]'
                                    : 'bg-[#64c845] text-[#0d0b0e]'
                                }`}
                              >
                                {room.hasPassword && !isUnlocking && (
                                  <LockIcon locked className="h-3 w-3" />
                                )}
                                <span>{room.hasPassword && isUnlocking ? 'Cerrar' : 'Entrar'}</span>
                              </button>
                            </div>

                            {isUnlocking && (
                              <form
                                className="mt-1.5 flex gap-1.5"
                                onSubmit={(e) => {
                                  e.preventDefault()
                                  if (!roomPasswordInput.trim()) return
                                  playClick()
                                  onJoinOnline(room.code, playerName, roomPasswordInput)
                                }}
                              >
                                <input
                                  type="password"
                                  autoFocus
                                  maxLength={24}
                                  value={roomPasswordInput}
                                  onChange={(e) => setRoomPasswordInput(e.target.value)}
                                  placeholder="Contraseña…"
                                  className="min-w-0 flex-1 rounded-lg border-2 border-[#0d0b0e] bg-white px-2 py-1 font-display text-xs font-extrabold text-[#0d0b0e] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={!roomPasswordInput.trim()}
                                  className="comic-btn shrink-0 rounded-lg bg-[#3f93d6] px-2.5 py-1 font-display text-xs font-extrabold text-white disabled:opacity-45"
                                >
                                  Entrar
                                </button>
                              </form>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Online Host Setup (clean aligned grid + full mode/rule info, zero page scroll!) */
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="grid shrink-0 grid-cols-2 items-end gap-1.5">
                  <label className="block min-w-0">
                    <span className="flex h-4 items-center px-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#d5e0d9]/80">
                      <span className="truncate">Tu nombre</span>
                    </span>
                    <input
                      type="text"
                      maxLength={18}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Ej. Roger"
                      className="mt-0.5 w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-2.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#ff8c3a] sm:text-sm"
                    />
                  </label>
                  <label className="block min-w-0">
                    <span className="flex h-4 items-center gap-1 px-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#d5e0d9]/80">
                      <LockIcon locked={Boolean(hostPassword.trim())} className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">Contraseña</span>
                    </span>
                    <input
                      type="text"
                      maxLength={24}
                      value={hostPassword}
                      onChange={(e) => setHostPassword(e.target.value)}
                      placeholder="Opcional (pública)"
                      className="mt-0.5 w-full rounded-xl border-2 border-[#0d0b0e] bg-[#e8f0eb] px-2.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] focus:outline-none focus:ring-2 focus:ring-[#ff8c3a] sm:text-sm"
                    />
                  </label>
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                  <div className="flex shrink-0 items-center justify-between gap-2">
                    <span className="px-0.5 font-display text-[10.5px] font-extrabold uppercase tracking-wider text-[#d5e0d9]/85 sm:text-xs">
                      Modos y reglas de la sala
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-[#0d0b0e] px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none ${
                        hostPassword.trim()
                          ? 'bg-[#ff8c3a] text-[#0d0b0e]'
                          : 'bg-[#64c845] text-[#0d0b0e]'
                      }`}
                    >
                      <LockIcon locked={Boolean(hostPassword.trim())} className="h-2.5 w-2.5" />
                      <span>{hostPassword.trim() ? 'Privada' : 'Pública'}</span>
                    </span>
                  </div>

                  <ExpansionGrid
                    expansions={expansions}
                    customEnabled={custom.enabled}
                    onToggle={(key) => {
                      setExpansions((curr) => ({ ...curr, [key]: !curr[key] }))
                    }}
                  />
                </div>

                {customBarButton}
              </div>
            )}
          </div>
        )}
        {/* Desktop Primary CTA inside the right control panel */}
        <div className="mt-3 hidden shrink-0 lg:block">{ctaButton}</div>
        </main>
      </div>

      {/* Mobile Primary CTA anchored cleanly in thumb zone */}
      <footer className="mt-2.5 shrink-0 sm:mt-3.5 lg:hidden">{ctaButton}</footer>

      {/* Custom Rules Modal (keeps the home screen 100% clean & scroll-free!) */}
      <AnimatePresence>
        {customModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2.5 backdrop-blur-xs sm:items-center sm:p-5"
            onClick={() => setCustomModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="stone-plaque flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl"
            >
              <div className="flex items-center justify-between gap-2 border-b-2 border-[#0d0b0e]/15 bg-[#c9d7cf] px-4 py-3">
                <div className="flex items-center gap-2">
                  <SlidersIcon className="h-4 w-4 text-[#0d0b0e]" />
                  <h2 className="font-display text-lg font-extrabold text-[#0d0b0e]">
                    Partida personalizada
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playClick()
                    setCustomModalOpen(false)
                  }}
                  className="comic-btn rounded-xl bg-[#26202a] px-3 py-1 font-display text-xs font-extrabold text-white"
                >
                  Listo
                </button>
              </div>

              <div className="space-y-3 overflow-y-auto p-4">
                <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] px-3 py-2 text-[#e8f0eb]">
                  <span className="font-display text-xs font-extrabold">
                    Usar reglas personalizadas
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      playClick()
                      setCustom((curr) => ({ ...curr, enabled: !curr.enabled }))
                    }}
                    className={`comic-btn rounded-lg px-3 py-1 font-display text-xs font-extrabold ${
                      custom.enabled
                        ? 'bg-[#64c845] text-[#0d0b0e]'
                        : 'bg-[#d5e0d9] text-[#0d0b0e]'
                    }`}
                  >
                    {custom.enabled ? 'Activada' : 'Desactivada'}
                  </button>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-display font-extrabold text-[#2f2833]">Preajustes:</span>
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
                    className="comic-btn rounded-lg bg-[#e5eee8] px-2.5 py-1 font-display text-[11px] font-extrabold text-[#0d0b0e]"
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
                    className="comic-btn rounded-lg bg-[#ff8c3a] px-2.5 py-1 font-display text-[11px] font-extrabold text-[#0d0b0e]"
                  >
                    Rápido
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
                    className="comic-btn rounded-lg bg-[#8345bd] px-2.5 py-1 font-display text-[11px] font-extrabold text-white"
                  >
                    Caos
                  </button>
                </div>

                <div className="space-y-2">
                  <StepperRow
                    label="Vidas iniciales"
                    hint="Máximo de vidas en la partida"
                    value={custom.startingLives}
                    min={1}
                    max={10}
                    onChange={(startingLives) =>
                      setCustom((curr) => ({ ...curr, enabled: true, startingLives }))
                    }
                  />
                  <StepperRow
                    label="Robar tras cada asalto"
                    hint="0 = sin robar entre asaltos"
                    value={custom.drawPerAssault}
                    min={0}
                    max={6}
                    onChange={(drawPerAssault) =>
                      setCustom((curr) => ({ ...curr, enabled: true, drawPerAssault }))
                    }
                  />
                  <StepperRow
                    label={
                      custom.startWithBasics ? 'Especiales iniciales' : 'Cartas iniciales (azar)'
                    }
                    hint={`Mano inicial: ${totalStartingHand} (${24 - totalStartingHand} en mazo)`}
                    value={custom.startingSpecials}
                    min={custom.startWithBasics ? 0 : 1}
                    max={custom.startWithBasics ? 18 : 24}
                    onChange={(startingSpecials) =>
                      setCustom((curr) => ({ ...curr, enabled: true, startingSpecials }))
                    }
                  />
                  <StepperRow
                    label="Máx. cartas por asalto"
                    hint="Límite de cartas jugables por turno"
                    value={custom.maxCardsPerAssault}
                    min={1}
                    max={6}
                    onChange={(maxCardsPerAssault) =>
                      setCustom((curr) => ({ ...curr, enabled: true, maxCardsPerAssault }))
                    }
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border-2 border-[#0d0b0e] bg-[#e5eee8] px-3 py-2 text-xs font-extrabold text-[#0d0b0e]">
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
                          enabled: true,
                          startWithBasics: nextBasics,
                          startingSpecials: nextBasics
                            ? Math.min(18, curr.startingSpecials)
                            : Math.max(4, Math.min(24, curr.startingSpecials + 6)),
                        }
                      })
                    }}
                  />
                  <span>Empezar siempre con las 6 cartas básicas en la mano</span>
                </label>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
