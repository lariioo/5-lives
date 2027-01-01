import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { CARD_DEFS, cardName } from '../engine/catalog.ts'
import { cardAttack, cardDefense, rawCombatPreview } from '../engine/combat.ts'
import { getLegalTargets } from '../engine/game.ts'
import {
  healPlayerText,
  ownedCard,
  ownedCardLower,
  ownedNounCap,
  playerAction,
  roundWinnerHeadline,
  winnerHeadline,
} from '../engine/text.ts'
import type { CardId, DualMode, GameAction, GameState, PlayedCard, PlayerId } from '../engine/types.ts'
import type { OnlineUiState } from '../hooks/useGame.ts'
import { useCardArt } from '../utils/cardArt.ts'
import {
  isSoundMuted,
  playBlock,
  playBounce,
  playBuff,
  playCardPlace,
  playClick,
  playCrack,
  playDamage,
  playDefeat,
  playDeflect,
  playFire,
  playFlip,
  playHeal,
  playHover,
  playScoreTick,
  playSteal,
  playSummon,
  playVictory,
  setSoundMuted,
} from '../utils/sound.ts'
import { computePlacementStats, formatStatRange } from '../utils/tableStats.ts'
import { CardDetailModal } from './CardDetailModal.tsx'
import {
  CardView,
  type CalloutTone,
  type CardCallout,
  type CardVfxKind,
} from './CardView.tsx'
import { DiscardPile, DrawDeckPile } from './DeckPiles.tsx'
import {
  BookIcon,
  CardsIcon,
  DoorIcon,
  HeartIcon,
  MenuIcon,
  RefreshIcon,
  ScrollIcon,
  ShieldIcon,
  SoundIcon,
  StarIcon,
  SwordIcon,
} from './Icons.tsx'

interface GameScreenProps {
  state: GameState
  viewer: PlayerId
  acting: PlayerId | null
  privacyFor: PlayerId | null
  online?: OnlineUiState
  onAction: (action: GameAction) => void
  onConfirmPrivacy: () => void
  onRematch?: () => void
  onRules: () => void
  onOpenArt: () => void
  onBotPauseChange: (paused: boolean) => void
  onExit: () => void
}

interface ActionToast {
  id: number
  text: string
  tone: CalloutTone
}

interface QueuedEvent {
  id: number
  tag: string
  title: string
  detail: string
  tone: CalloutTone
  duration: number
  cardPreviewId?: CardId
  cardPreviewBack?: boolean
  targetUid?: string
  vfx?: CardVfxKind
  callout?: string
  shake?: 'light' | 'heavy'
  flash?: 'damage' | 'fire' | 'heal' | 'deflect'
  sound?: () => void
}

type CombatStep =
  | {
      kind: 'card'
      uid: string
      owner: PlayerId
      vfx: CardVfxKind
      callout: string
      tone: CalloutTone
      addAtk: number
      addDef: number
      crackRivalDef: number
      sound: 'attack' | 'defense' | 'crack' | 'block'
    }
  | {
      kind: 'clash'
    }
  | {
      kind: 'heal'
      uid: string
      owner: PlayerId
    }

function phaseLabel(state: GameState): string {
  if (state.pending?.type === 'fantasma') return 'Fantasma: toca una carta rival boca abajo'
  if (state.pending?.type === 'fuego') return 'Fuego: toca una carta rival para anularla'
  if (state.pending?.type === 'calamar') return 'Calamar: toca una carta para devolverla'
  if (state.pending?.type === 'muerte') return 'Muerte: elige una carta de tu descarte'
  if (state.pending?.type === 'mago') return 'Mago: toca una carta básica propia (+1)'
  if (state.pending?.type === 'dual') return 'Elige si actúa como Ataque o Defensa'
  if (state.pending?.type === 'esqueleto') return 'Esqueleto: toca un ataque rival para bloquearlo'
  if (state.phase === 'placement' || state.phase === 'fantasma') return `Asalto ${state.assault} · Colocación`
  if (state.phase === 'combat') return `Asalto ${state.assault} · Combate`
  if (state.phase === 'maintenance') return 'Mantenimiento'
  if (state.phase === 'round_over') return 'Fin de ronda'
  if (state.phase === 'game_over') return 'Fin de partida'
  return `Asalto ${state.assault} · Especiales`
}

function phaseStageIndex(state: GameState): 0 | 1 | 2 {
  if (state.phase === 'placement' || state.phase === 'fantasma') return 0
  if (
    state.phase === 'combat' ||
    state.phase === 'maintenance' ||
    state.phase === 'round_over' ||
    state.phase === 'game_over'
  ) {
    return 2
  }
  return 1
}

function bannerClasses(tone: CalloutTone): string {
  switch (tone) {
    case 'attack':
      return 'border-[#0d0b0e] bg-[#dc382e] text-white'
    case 'defense':
      return 'border-[#0d0b0e] bg-[#2b7fd4] text-white'
    case 'fire':
      return 'border-[#0d0b0e] bg-gradient-to-r from-[#dc382e] to-[#ff8c3a] text-white'
    case 'purple':
      return 'border-[#0d0b0e] bg-[#8345bd] text-white'
    case 'heal':
      return 'border-[#0d0b0e] bg-[#64c845] text-[#0d0b0e]'
    case 'block':
      return 'border-[#0d0b0e] bg-[#241c24] text-[#ff948d]'
    case 'gold':
    default:
      return 'border-[#0d0b0e] bg-[#ff8c3a] text-[#0d0b0e]'
  }
}

function logBadge(text: string): { dot: string; color: string } {
  if (text.includes('Fuego')) return { dot: 'bg-[#ff8c3a]', color: 'text-[#ff9c54]' }
  if (text.includes('Calamar')) return { dot: 'bg-[#c084fc]', color: 'text-[#d8b4fe]' }
  if (text.includes('Araña')) return { dot: 'bg-[#c084fc]', color: 'text-[#d8b4fe]' }
  if (text.includes('Ladrón')) return { dot: 'bg-[#e879f9]', color: 'text-[#f0abfc]' }
  if (text.includes('Mago')) return { dot: 'bg-[#ffe066]', color: 'text-[#ffe066]' }
  if (text.includes('Muerte')) return { dot: 'bg-[#c084fc]', color: 'text-[#d8b4fe]' }
  if (text.includes('Fantasma')) return { dot: 'bg-[#60a5fa]', color: 'text-[#93c5fd]' }
  if (text.includes('Esqueleto')) return { dot: 'bg-[#f87171]', color: 'text-[#fca5a5]' }
  if (text.includes('Gusano')) return { dot: 'bg-[#fb7185]', color: 'text-[#fda4af]' }
  if (text.includes('Hada')) return { dot: 'bg-[#64c845]', color: 'text-[#86efac]' }
  if (text.includes('Daño recibido') || text.includes('Vidas:')) {
    return { dot: 'bg-[#dc382e]', color: 'text-[#fca5a5]' }
  }
  if (text.includes('Se revelan')) return { dot: 'bg-[#ffe066]', color: 'text-[#ffe066]' }
  if (text.includes('planta')) return { dot: 'bg-[#f5b935]', color: 'text-[#fde68a]' }
  return { dot: 'bg-[#d5e0d9]/60', color: 'text-[#d5e0d9]' }
}

function buildCombatSteps(state: GameState): CombatStep[] {
  const order: PlayerId[] = [state.initiative, state.initiative === 0 ? 1 : 0]
  const defenseSteps: CombatStep[] = []
  const gusanoSteps: CombatStep[] = []
  const attackSteps: CombatStep[] = []
  const healSteps: CombatStep[] = []

  for (const owner of order) {
    for (const played of state.players[owner].table) {
      const defId = played.card.defId
      const atk = cardAttack(played)
      const def = cardDefense(played)

      if (defId === 'hada') {
        healSteps.push({ kind: 'heal', uid: played.card.uid, owner })
        continue
      }

      if (played.blocked) {
        attackSteps.push({
          kind: 'card',
          uid: played.card.uid,
          owner,
          vfx: 'block',
          callout: '0 ATQ',
          tone: 'block',
          addAtk: 0,
          addDef: def,
          crackRivalDef: 0,
          sound: 'block',
        })
        continue
      }

      if (defId === 'gusano') {
        gusanoSteps.push({
          kind: 'card',
          uid: played.card.uid,
          owner,
          vfx: 'attack',
          callout: '+1 ATQ · -1 DEF',
          tone: 'attack',
          addAtk: 1,
          addDef: 0,
          crackRivalDef: 1,
          sound: 'crack',
        })
        continue
      }

      if (atk > 0 && def > 0) {
        defenseSteps.push({
          kind: 'card',
          uid: played.card.uid,
          owner,
          vfx: 'attack',
          callout: `+${atk} ATQ · +${def} DEF`,
          tone: 'gold',
          addAtk: atk,
          addDef: def,
          crackRivalDef: 0,
          sound: 'attack',
        })
      } else if (def > 0) {
        defenseSteps.push({
          kind: 'card',
          uid: played.card.uid,
          owner,
          vfx: 'defense',
          callout: `+${def} DEF`,
          tone: 'defense',
          addAtk: 0,
          addDef: def,
          crackRivalDef: 0,
          sound: 'defense',
        })
      } else if (atk > 0) {
        attackSteps.push({
          kind: 'card',
          uid: played.card.uid,
          owner,
          vfx: 'attack',
          callout: `+${atk} ATQ`,
          tone: 'attack',
          addAtk: atk,
          addDef: 0,
          crackRivalDef: 0,
          sound: 'attack',
        })
      }
    }
  }

  return [...defenseSteps, ...gusanoSteps, ...attackSteps, { kind: 'clash' }, ...healSteps]
}

function Lives({
  value,
  maxLives,
  delta,
}: {
  value: number
  maxLives: number
  delta: { id: number; amount: number } | null
}) {
  const totalSlots = Math.max(1, maxLives)
  const clamped = Math.max(0, value)
  const compactNumeric = totalSlots > 5

  return (
    <div
      className="relative flex items-center gap-0.5 sm:gap-1"
      aria-label={`${clamped} de ${totalSlots} vidas`}
    >
      {compactNumeric ? (
        <motion.span
          key={`lives-num-${clamped}`}
          initial={{ scale: 1.25 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 450, damping: 18 }}
          className="inline-flex items-center gap-1 rounded-lg border border-[#0d0b0e] bg-[#dc382e] px-2 py-0.5 font-display text-xs font-extrabold leading-none text-white"
        >
          <HeartIcon filled className="h-3.5 w-3.5" />
          <span>
            {clamped}/{totalSlots}
          </span>
        </motion.span>
      ) : (
        Array.from({ length: totalSlots }, (_, index) => {
          const alive = index < clamped
          return (
            <motion.span
              key={index}
              animate={
                alive
                  ? { scale: [1, 1.22, 1], opacity: 1 }
                  : { scale: 0.84, opacity: 0.5 }
              }
              transition={{ type: 'spring', stiffness: 450, damping: 18 }}
              className="inline-flex select-none items-center"
            >
              <HeartIcon filled={alive} className="h-4 w-4 sm:h-[1.15rem] sm:w-[1.15rem]" />
            </motion.span>
          )
        })
      )}
      <AnimatePresence>
        {delta && (
          <motion.span
            key={delta.id}
            initial={{ opacity: 0, y: 6, scale: 0.5 }}
            animate={{ opacity: 1, y: -12, scale: 1.12 }}
            exit={{ opacity: 0, y: -26, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 18 }}
            className={`pointer-events-none ml-1 inline-flex items-center gap-0.5 rounded-lg border-2 border-[#0d0b0e] px-1.5 py-0.5 font-display text-[11px] font-extrabold shadow-[2px_2px_0_#0d0b0e] ${
              delta.amount < 0
                ? 'bg-[#dc382e] text-white'
                : 'bg-[#64c845] text-[#0d0b0e]'
            }`}
          >
            {delta.amount > 0 ? `+${delta.amount}` : `${delta.amount}`}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  )
}

export function GameScreen({
  state,
  viewer,
  acting,
  privacyFor,
  online,
  onAction,
  onConfirmPrivacy,
  onRematch,
  onRules,
  onOpenArt,
  onBotPauseChange,
  onExit,
}: GameScreenProps) {
  const [discardOwner, setDiscardOwner] = useState<PlayerId | null>(null)
  const [deckOwner, setDeckOwner] = useState<PlayerId | null>(null)
  const [modalHoveredId, setModalHoveredId] = useState<CardId | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [standConfirmOpen, setStandConfirmOpen] = useState(false)
  const [inspectedCard, setInspectedCard] = useState<CardId | null>(null)
  const [stagedHandUids, setStagedHandUids] = useState<string[]>([])
  const [activeHandUid, setActiveHandUid] = useState<string | null>(null)
  const [handPressing, setHandPressing] = useState(false)
  const [dragCard, setDragCard] = useState<{
    uid: string
    defId: CardId
    x: number
    y: number
    tilt: number
    isTouch: boolean
  } | null>(null)
  const [isOverDropZone, setIsOverDropZone] = useState(false)
  const [touchScrub, setTouchScrub] = useState<{
    uid: string
    defId: CardId
    magoBonus: number
    dualMode: DualMode | null
    blocked: boolean
  } | null>(null)
  const [muted, setMuted] = useState(() => isSoundMuted())
  const shakeControls = useAnimationControls()
  const [flashTone, setFlashTone] = useState<'damage' | 'fire' | 'heal' | 'deflect' | null>(null)
  const [toast, setToast] = useState<ActionToast | null>(null)
  const [eventQueue, setEventQueue] = useState<QueuedEvent[]>([])
  const [activeEvent, setActiveEvent] = useState<QueuedEvent | null>(null)
  const [cardVfx, setCardVfx] = useState<Record<string, CardVfxKind>>({})
  const [cardCallouts, setCardCallouts] = useState<Record<string, CardCallout>>({})
  const [lifeDeltas, setLifeDeltas] = useState<[
    { id: number; amount: number } | null,
    { id: number; amount: number } | null,
  ]>([null, null])
  const [deckPulses, setDeckPulses] = useState<[
    { id: number; text: string } | null,
    { id: number; text: string } | null,
  ]>([null, null])

  // Combat cascade state
  const [combatRunning, setCombatRunning] = useState(false)
  const [combatFinished, setCombatFinished] = useState(false)
  const [combatAtk, setCombatAtk] = useState<[number, number]>([0, 0])
  const [combatRawDef, setCombatRawDef] = useState<[number, number]>([0, 0])
  const [combatGusanoBreak, setCombatGusanoBreak] = useState<[number, number]>([0, 0])
  const [combatLives, setCombatLives] = useState<[number, number] | null>(null)
  const [clashPulse, setClashPulse] = useState(false)

  const seqRef = useRef(1)
  const prevStateRef = useRef<GameState | null>(null)
  const combatTimersRef = useRef<number[]>([])
  const eventTimerRef = useRef<number | null>(null)
  const scrubTimerRef = useRef<number | null>(null)
  const scrubOriginRef = useRef<{ x: number; y: number } | null>(null)
  const scrubActiveRef = useRef(false)
  const scrubLastUidRef = useRef<string | null>(null)
  const suppressClickUntilRef = useRef(0)
  const playZoneRef = useRef<HTMLDivElement | null>(null)
  const nextDropSlotRef = useRef<HTMLDivElement | null>(null)
  const handRowRef = useRef<HTMLDivElement | null>(null)
  const stagedEntryPoseRef = useRef<
    Map<string, { x: number; y: number; scale: number; rotate: number; opacity: number }>
  >(new Map())
  const justConfirmedUidsRef = useRef<Set<string>>(new Set())
  const handGestureRef = useRef<{
    pointerId: number
    pointerType: string
    startX: number
    startY: number
    lastX: number
    lastTilt: number
    dragCardWidth: number
    startedAt: number
    activeUid: string
    dragging: boolean
    overDrop: boolean
    movedMax: number
    scrollable: boolean
    slotCenters: { uid: string; cx: number }[]
    handTopY: number
    dropThresholdY: number
  } | null>(null)

  const rival = (viewer === 0 ? 1 : 0) as PlayerId
  const me = state.players[viewer]
  const foe = state.players[rival]
  const legal = getLegalTargets(state)
  const preview = rawCombatPreview(state)
  const placing = state.phase === 'placement' || state.phase === 'fantasma'
  const showCombatBar = !placing && state.phase !== 'game_over'
  const myTurn = acting === viewer && privacyFor === null
  const hideHands = privacyFor !== null
  const vidente = state.expansions.vidente
  const stageIdx = phaseStageIndex(state)
  const spotlightBusy = activeEvent !== null || eventQueue.length > 0

  const remainingSlots = Math.max(0, state.maxCardsPerAssault - me.table.length)

  const stagedSet = useMemo(() => new Set(stagedHandUids), [stagedHandUids])
  const stagedHandCards = useMemo(
    () =>
      stagedHandUids
        .map((uid) => me.hand.find((c) => c.uid === uid))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [me.hand, stagedHandUids],
  )
  const visibleHand = useMemo(
    () => me.hand.filter((c) => !stagedSet.has(c.uid)),
    [me.hand, stagedSet],
  )
  const remainingSlotsAfterStaged = Math.max(0, remainingSlots - stagedHandCards.length)

  const handZoomed = handPressing && !dragCard && visibleHand.length > 0

  const previewHandUid = dragCard?.uid ?? (handZoomed ? activeHandUid : null)
  const previewHandCard = useMemo(
    () => (previewHandUid ? visibleHand.find((c) => c.uid === previewHandUid) ?? null : null),
    [visibleHand, previewHandUid],
  )

  const placementStats = useMemo(() => {
    const canStageNow =
      myTurn &&
      (state.phase === 'placement' || state.phase === 'fantasma') &&
      !state.pending &&
      !me.stood
    const canProjectPreview =
      canStageNow && remainingSlotsAfterStaged > 0 && previewHandCard !== null
    const extraCards = canStageNow
      ? [
          ...stagedHandCards,
          ...(canProjectPreview && previewHandCard ? [previewHandCard] : []),
        ]
      : []
    const extraSet = new Set(extraCards.map((c) => c.uid))
    const projectedTable: PlayedCard[] = [
      ...me.table,
      ...extraCards.map((card) => ({
        card,
        controller: viewer,
        faceUp: true,
        magoBonus: 0,
        dualMode: null,
        blocked: false,
        resolved: false,
      })),
    ]
    const remainingHand = me.hand.filter((c) => !extraSet.has(c.uid))
    return computePlacementStats(projectedTable, remainingHand, state.maxCardsPerAssault)
  }, [
    me.table,
    me.hand,
    me.stood,
    myTurn,
    state.phase,
    state.pending,
    remainingSlotsAfterStaged,
    stagedHandCards,
    previewHandCard,
    viewer,
    state.maxCardsPerAssault,
  ])

  const nextId = () => {
    seqRef.current += 1
    return seqRef.current
  }

  const triggerShake = useCallback(
    (strength: 'light' | 'heavy' = 'light') => {
      void shakeControls.start(
        strength === 'heavy'
          ? {
              x: [0, -10, 10, -7, 7, -3, 0],
              y: [0, 5, -5, 3, -2, 0],
              transition: { duration: 0.42 },
            }
          : {
              x: [0, -5, 5, -3, 0],
              transition: { duration: 0.24 },
            },
      )
    },
    [shakeControls],
  )

  const triggerFlash = useCallback((tone: 'damage' | 'fire' | 'heal' | 'deflect') => {
    setFlashTone(tone)
    window.setTimeout(() => {
      setFlashTone((current) => (current === tone ? null : current))
    }, 360)
  }, [])

  const showToast = useCallback((text: string, tone: CalloutTone, duration = 1700) => {
    const id = nextId()
    setToast({ id, text, tone })
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current))
    }, duration)
  }, [])

  const triggerCardEffect = useCallback(
    (uid: string, vfx: CardVfxKind, text: string, tone: CalloutTone, duration = 1050) => {
      const id = nextId()
      setCardVfx((prev) => ({ ...prev, [uid]: vfx }))
      setCardCallouts((prev) => ({ ...prev, [uid]: { id, text, tone } }))
      window.setTimeout(() => {
        setCardVfx((prev) => {
          if (prev[uid] !== vfx) return prev
          const copy = { ...prev }
          delete copy[uid]
          return copy
        })
      }, Math.min(duration, 700))
      window.setTimeout(() => {
        setCardCallouts((prev) => {
          if (prev[uid]?.id !== id) return prev
          const copy = { ...prev }
          delete copy[uid]
          return copy
        })
      }, duration)
    },
    [],
  )

  const popLifeDelta = useCallback((playerId: PlayerId, amount: number) => {
    if (amount === 0) return
    const id = nextId()
    setLifeDeltas((prev) => {
      const next: [
        { id: number; amount: number } | null,
        { id: number; amount: number } | null,
      ] = [prev[0], prev[1]]
      next[playerId] = { id, amount }
      return next
    })
    window.setTimeout(() => {
      setLifeDeltas((prev) => {
        if (prev[playerId]?.id !== id) return prev
        const next: [
          { id: number; amount: number } | null,
          { id: number; amount: number } | null,
        ] = [prev[0], prev[1]]
        next[playerId] = null
        return next
      })
    }, 1500)
  }, [])

  const popDeckPulse = useCallback((playerId: PlayerId, text: string) => {
    const id = nextId()
    setDeckPulses((prev) => {
      const next: [
        { id: number; text: string } | null,
        { id: number; text: string } | null,
      ] = [prev[0], prev[1]]
      next[playerId] = { id, text }
      return next
    })
    window.setTimeout(() => {
      setDeckPulses((prev) => {
        if (prev[playerId]?.id !== id) return prev
        const next: [
          { id: number; text: string } | null,
          { id: number; text: string } | null,
        ] = [prev[0], prev[1]]
        next[playerId] = null
        return next
      })
    }, 1500)
  }, [])

  // Prune staged cards & hand zoom/drag state whenever game state updates
  useEffect(() => {
    const handUids = new Set(state.players[viewer].hand.map((c) => c.uid))
    const canStage =
      acting === viewer &&
      privacyFor === null &&
      (state.phase === 'placement' || state.phase === 'fantasma') &&
      !state.pending &&
      !state.players[viewer].stood
    const slots = Math.max(0, state.maxCardsPerAssault - state.players[viewer].table.length)

    setStagedHandUids((curr) =>
      canStage ? curr.filter((uid) => handUids.has(uid)).slice(0, slots) : [],
    )
    setActiveHandUid((curr) => (curr && handUids.has(curr) ? curr : null))
    setDragCard((curr) => (curr && handUids.has(curr.uid) ? curr : null))
    if (state.players[viewer].hand.length === 0 || !canStage) {
      setHandPressing(false)
      setIsOverDropZone(false)
      setStandConfirmOpen(false)
    }
  }, [state, viewer, acting, privacyFor])

  // Clear tracked flight/confirm poses on new assault or round
  useEffect(() => {
    stagedEntryPoseRef.current.clear()
    justConfirmedUidsRef.current.clear()
  }, [state.assault, state.round])

  // Mobile Touch-Scrub Hover: hold ~240ms on any card, then glide across cards to preview them live!
  useEffect(() => {
    const readScrubCard = (el: Element | null) => {
      const node = el?.closest<HTMLElement>('[data-scrub-card]')
      if (!node) return null
      const defId = node.dataset.scrubCard as CardId | undefined
      const uid = node.dataset.scrubUid
      if (!defId || !uid) return null
      const magoBonus = Number(node.dataset.scrubMago ?? '0') || 0
      const dualRaw = node.dataset.scrubDual
      const dualMode: DualMode | null =
        dualRaw === 'attack' || dualRaw === 'defense' ? dualRaw : null
      const blocked = node.dataset.scrubBlocked === '1'
      return { uid, defId, magoBonus, dualMode, blocked }
    }

    const cancelPendingTimer = () => {
      if (scrubTimerRef.current !== null) {
        window.clearTimeout(scrubTimerRef.current)
        scrubTimerRef.current = null
      }
      scrubOriginRef.current = null
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        cancelPendingTimer()
        return
      }
      const touch = e.touches[0]
      const initial = readScrubCard(e.target as Element | null)
      if (!initial) return
      cancelPendingTimer()
      scrubOriginRef.current = { x: touch.clientX, y: touch.clientY }
      scrubTimerRef.current = window.setTimeout(() => {
        scrubTimerRef.current = null
        scrubActiveRef.current = true
        scrubLastUidRef.current = initial.uid
        playHover()
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(12)
          } catch {
            // Ignore vibration permission errors
          }
        }
        setTouchScrub(initial)
      }, 280)
    }

    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!touch) return

      if (scrubActiveRef.current) {
        // Prevent scrolling while actively scrubbing cards!
        e.preventDefault()
        const hit = readScrubCard(document.elementFromPoint(touch.clientX, touch.clientY))
        if (hit && hit.uid !== scrubLastUidRef.current) {
          scrubLastUidRef.current = hit.uid
          playHover()
          setTouchScrub(hit)
        }
        return
      }

      const origin = scrubOriginRef.current
      if (!origin) return
      const dx = touch.clientX - origin.x
      const dy = touch.clientY - origin.y
      if (dx * dx + dy * dy > 100) {
        // User is swiping to scroll hand — cancel hold timer!
        cancelPendingTimer()
      }
    }

    const onTouchEnd = () => {
      cancelPendingTimer()
      if (scrubActiveRef.current) {
        scrubActiveRef.current = false
        scrubLastUidRef.current = null
        suppressClickUntilRef.current = Date.now() + 380
        setTouchScrub(null)
      }
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      cancelPendingTimer()
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [])

  // Pause Bot while sequential spotlight is playing
  useEffect(() => {
    onBotPauseChange(spotlightBusy)
  }, [spotlightBusy, onBotPauseChange])

  useEffect(() => {
    return () => {
      onBotPauseChange(false)
      if (eventTimerRef.current !== null) window.clearTimeout(eventTimerRef.current)
    }
  }, [onBotPauseChange])

  // Sequential event queue driver
  useEffect(() => {
    if (activeEvent !== null) return
    if (eventQueue.length === 0) return

    const [next, ...rest] = eventQueue
    setEventQueue(rest)
    setActiveEvent(next)

    next.sound?.()
    if (next.shake) triggerShake(next.shake)
    if (next.flash) triggerFlash(next.flash)
    if (next.targetUid && next.vfx && next.callout) {
      triggerCardEffect(next.targetUid, next.vfx, next.callout, next.tone, next.duration)
    }

    eventTimerRef.current = window.setTimeout(() => {
      eventTimerRef.current = null
      setActiveEvent(null)
    }, next.duration)
  }, [activeEvent, eventQueue, triggerCardEffect, triggerFlash, triggerShake])

  const advanceSpotlight = useCallback(() => {
    if (eventTimerRef.current !== null) {
      window.clearTimeout(eventTimerRef.current)
      eventTimerRef.current = null
    }
    setActiveEvent(null)
  }, [])

  const skipAllSpotlights = useCallback(() => {
    if (eventTimerRef.current !== null) {
      window.clearTimeout(eventTimerRef.current)
      eventTimerRef.current = null
    }
    setEventQueue([])
    setActiveEvent(null)
  }, [])

  // Action diff -> sequential spotlights & placement feedback
  useEffect(() => {
    const prev = prevStateRef.current
    prevStateRef.current = state
    if (!prev) return

    const prevTableMap = new Map<string, { player: PlayerId; played: PlayedCard }>()
    for (const pid of [0, 1] as PlayerId[]) {
      for (const played of prev.players[pid].table) {
        prevTableMap.set(played.card.uid, { player: pid, played })
      }
    }

    const nextTableMap = new Map<string, { player: PlayerId; played: PlayedCard }>()
    for (const pid of [0, 1] as PlayerId[]) {
      for (const played of state.players[pid].table) {
        nextTableMap.set(played.card.uid, { player: pid, played })
      }
    }

    const newLogs = state.log.filter((entry) => entry.id >= prev.nextLogId)
    const isSameAssault = prev.assault === state.assault && prev.round === state.round
    const queued: QueuedEvent[] = []

    if (isSameAssault) {
      const wasPlacing = prev.phase === 'placement' || prev.phase === 'fantasma'
      const placedNow: { uid: string; player: PlayerId; played: PlayedCard }[] = []
      const summonedNow: { uid: string; player: PlayerId; played: PlayedCard }[] = []

      for (const [uid, entry] of nextTableMap) {
        if (!prevTableMap.has(uid)) {
          const isAranaOrMuerteLog = newLogs.some(
            (l) =>
              (l.text.includes('Araña') && l.text.includes('juega')) ||
              l.text.includes('Muerte juega'),
          )
          if (!wasPlacing || isAranaOrMuerteLog) {
            summonedNow.push({ uid, ...entry })
          } else {
            placedNow.push({ uid, ...entry })
          }
        }
      }

      for (const item of placedNow) {
        playCardPlace()
        const defId = item.played.card.defId
        if (defId === 'fantasma') {
          const waiting = newLogs.some((l) => l.text.includes('queda al acecho'))
          triggerCardEffect(
            item.uid,
            'trigger',
            waiting ? 'AL ACECHO' : 'FANTASMA',
            'purple',
            1200,
          )
          showToast(
            waiting
              ? 'Fantasma queda al acecho: revelará cuando el rival baje una carta'
              : playerAction(state.players[item.player].name, 'juegas Fantasma', 'juega Fantasma'),
            'purple',
            waiting ? 2200 : 1700,
          )
        } else if (item.player !== viewer) {
          triggerCardEffect(item.uid, 'trigger', 'BAJADA', 'gold', 850)
          showToast(
            playerAction(state.players[item.player].name, 'bajas 1 carta', 'baja 1 carta'),
            'gold',
            1200,
          )
        } else {
          triggerCardEffect(item.uid, 'trigger', 'JUGADA', 'gold', 600)
        }
      }

      const flippedUids: string[] = []
      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && !old.played.faceUp && entry.played.faceUp) {
          flippedUids.push(uid)
        }
      }

      if (flippedUids.length === 1 && newLogs.some((l) => l.text.includes('Fantasma revela'))) {
        const uid = flippedUids[0]
        const revealed = nextTableMap.get(uid)
        if (revealed) {
          queued.push({
            id: nextId(),
            tag: 'FANTASMA',
            title: 'Fantasma revela una carta',
            detail: `${ownedCard(state.players[revealed.player].name, cardName(revealed.played.card.defId))} queda al descubierto.`,
            tone: 'purple',
            duration: 1250,
            cardPreviewId: revealed.played.card.defId,
            targetUid: uid,
            vfx: 'trigger',
            callout: 'REVELADA',
            sound: () => playFlip(),
          })
        }
      } else if (newLogs.some((l) => l.text.includes('Se revelan todas las cartas'))) {
        queued.push({
          id: nextId(),
          tag: 'FASE 2',
          title: 'Se revelan todas las cartas',
          detail: 'Empieza la fase de efectos especiales.',
          tone: 'gold',
          duration: 1000,
          sound: () => {
            const count = Math.max(1, flippedUids.length)
            for (let i = 0; i < count; i += 1) playFlip(i * 0.065)
          },
        })
      }

      const removedFromTable: { uid: string; player: PlayerId; played: PlayedCard }[] = []
      for (const [uid, entry] of prevTableMap) {
        if (!nextTableMap.has(uid)) {
          removedFromTable.push({ uid, ...entry })
        }
      }

      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Fuego') && logEntry.text.includes('anula')) {
          const burned = removedFromTable.find((r) => r.played.card.defId !== 'fuego')
          queued.push({
            id: nextId(),
            tag: 'FUEGO',
            title: 'Fuego anula una carta',
            detail: logEntry.text,
            tone: 'fire',
            duration: 1400,
            cardPreviewId: burned?.played.card.defId,
            shake: 'heavy',
            flash: 'fire',
            sound: () => playFire(),
          })
        } else if (logEntry.text.includes('Fuego') && logEntry.text.includes('no tiene objetivo')) {
          queued.push({
            id: nextId(),
            tag: 'FUEGO',
            title: 'Fuego sin objetivo',
            detail: logEntry.text,
            tone: 'block',
            duration: 1050,
            sound: () => playClick(),
          })
        }
      }

      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Calamar') && logEntry.text.includes('devuelve')) {
          const bounced =
            removedFromTable.find((r) =>
              logEntry.text.includes(cardName(r.played.card.defId)),
            ) ?? removedFromTable[0]
          queued.push({
            id: nextId(),
            tag: 'CALAMAR',
            title: 'Calamar devuelve a la mano',
            detail: logEntry.text,
            tone: 'purple',
            duration: 1350,
            cardPreviewId: bounced?.played.card.defId,
            sound: () => playBounce(),
          })
        }
      }

      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Muerte juega')) {
          const res = summonedNow.find((s) =>
            logEntry.text.includes(cardName(s.played.card.defId)),
          )
          queued.push({
            id: nextId(),
            tag: 'MUERTE',
            title: 'Muerte rescata del descarte',
            detail: logEntry.text,
            tone: 'purple',
            duration: 1400,
            cardPreviewId: res?.played.card.defId,
            targetUid: res?.uid,
            vfx: 'summon',
            callout: 'RESUCITADA',
            sound: () => playSummon(),
          })
        } else if (logEntry.text.includes('Muerte') && logEntry.text.includes('no hace nada')) {
          queued.push({
            id: nextId(),
            tag: 'MUERTE',
            title: 'Muerte sin efecto',
            detail: logEntry.text,
            tone: 'block',
            duration: 1100,
            sound: () => playClick(),
          })
        }
      }

      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Araña') && logEntry.text.includes('juega')) {
          const summoned = summonedNow.find((s) =>
            logEntry.text.includes(cardName(s.played.card.defId)),
          )
          const aranaOnTable = Array.from(nextTableMap.entries()).find(
            ([, e]) => e.played.card.defId === 'arana',
          )
          queued.push({
            id: nextId(),
            tag: 'ARAÑA',
            title: 'Araña roba del mazo y juega',
            detail: logEntry.text,
            tone: 'purple',
            duration: 1500,
            cardPreviewId: summoned?.played.card.defId,
            targetUid: summoned?.uid ?? aranaOnTable?.[0],
            vfx: 'summon',
            callout: 'DEL MAZO',
            sound: () => playSummon(),
          })
        } else if (logEntry.text.includes('Araña') && logEntry.text.includes('no encuentra')) {
          queued.push({
            id: nextId(),
            tag: 'ARAÑA',
            title: 'Araña sin cartas',
            detail: logEntry.text,
            tone: 'block',
            duration: 1100,
            sound: () => playClick(),
          })
        }
      }

      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Ladrón') && logEntry.text.includes('roba 1 carta')) {
          const thiefId: PlayerId = logEntry.text.startsWith(
            ownedCard(state.players[0].name, 'Ladrón'),
          )
            ? 0
            : 1
          const victimId: PlayerId = thiefId === 0 ? 1 : 0
          const prevVictimUids = new Set(prev.players[victimId].hand.map((c) => c.uid))
          const stolenCard = state.players[thiefId].hand.find((c) => prevVictimUids.has(c.uid))
          const ladronOnTable = Array.from(nextTableMap.entries()).find(
            ([, e]) => e.played.card.defId === 'ladron' && e.player === thiefId,
          )

          const canRevealStolen =
            (state.mode === 'bot' || state.mode === 'online') && Boolean(stolenCard)
          const title =
            thiefId === viewer
              ? 'Tu Ladrón roba una carta'
              : `${ownedCard(state.players[thiefId].name, 'Ladrón')} te roba`
          const detail =
            canRevealStolen && stolenCard
              ? thiefId === viewer
                ? `Robaste ${cardName(stolenCard.defId)} de la mano rival y ya está en tu mano.`
                : `${playerAction(state.players[thiefId].name, 'te quitaste', `te quitó ${cardName(stolenCard.defId)} de la mano.`)}`
              : logEntry.text

          queued.push({
            id: nextId(),
            tag: 'LADRÓN',
            title,
            detail,
            tone: thiefId === viewer ? 'purple' : 'attack',
            duration: 1650,
            cardPreviewId: canRevealStolen ? stolenCard?.defId : undefined,
            cardPreviewBack: !canRevealStolen,
            targetUid:
              thiefId === viewer && stolenCard ? stolenCard.uid : ladronOnTable?.[0],
            vfx: 'trigger',
            callout: thiefId === viewer ? 'ROBADA' : 'TE ROBÓ',
            shake: thiefId !== viewer ? 'light' : undefined,
            sound: () => playSteal(),
          })
        } else if (logEntry.text.includes('Ladrón') && logEntry.text.includes('no encuentra')) {
          queued.push({
            id: nextId(),
            tag: 'LADRÓN',
            title: 'Ladrón sin objetivo',
            detail: logEntry.text,
            tone: 'block',
            duration: 1100,
            sound: () => playClick(),
          })
        }
      }

      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && entry.played.magoBonus > old.played.magoBonus) {
          queued.push({
            id: nextId(),
            tag: 'MAGO',
            title: 'Mago potencia +1',
            detail: `${ownedCard(state.players[entry.player].name, cardName(entry.played.card.defId))} gana +1.`,
            tone: 'gold',
            duration: 1300,
            cardPreviewId: entry.played.card.defId,
            targetUid: uid,
            vfx: 'buff',
            callout: '+1 MAGO',
            sound: () => playBuff(),
          })
        }
      }
      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Mago') && logEntry.text.includes('no tiene cartas básicas')) {
          const magoOwner: PlayerId = logEntry.text.startsWith(
            ownedCard(state.players[0].name, 'Mago'),
          )
            ? 0
            : 1
          const magoCard = Array.from(nextTableMap.entries()).find(
            ([, e]) => e.played.card.defId === 'mago' && e.player === magoOwner,
          )
          queued.push({
            id: nextId(),
            tag: 'MAGO',
            title: 'Mago sin efecto',
            detail: playerAction(
              state.players[magoOwner].name,
              'no tenías ninguna carta básica propia en mesa.',
              'no tenía ninguna carta básica propia en mesa.',
            ),
            tone: 'gold',
            duration: 1500,
            cardPreviewId: 'mago',
            targetUid: magoCard?.[0],
            vfx: 'trigger',
            callout: 'SIN BÁSICA',
            sound: () => playClick(),
          })
        }
      }

      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && old.played.dualMode === null && entry.played.dualMode !== null) {
          const mode = entry.played.dualMode
          queued.push({
            id: nextId(),
            tag: mode === 'attack' ? 'ATAQUE' : 'DEFENSA',
            title: `${cardName(entry.played.card.defId)} elige ${mode === 'attack' ? 'Ataque' : 'Defensa'}`,
            detail: playerAction(
              state.players[entry.player].name,
              `juegas ${ownedCardLower(state.players[entry.player].name, cardName(entry.played.card.defId))} como ${mode === 'attack' ? 'ataque' : 'defensa'}.`,
              `la juega como ${mode === 'attack' ? 'ataque' : 'defensa'}.`,
            ),
            tone: mode,
            duration: 1000,
            cardPreviewId: entry.played.card.defId,
            targetUid: uid,
            vfx: mode,
            callout: mode === 'attack' ? 'ATAQUE' : 'DEFENSA',
            sound: () => playScoreTick(2, mode),
          })
        }
      }

      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && !old.played.blocked && entry.played.blocked) {
          queued.push({
            id: nextId(),
            tag: 'ESQUELETO',
            title: 'Esqueleto bloquea un ataque',
            detail: `${ownedCard(state.players[entry.player].name, cardName(entry.played.card.defId))} queda anulada en ataque.`,
            tone: 'block',
            duration: 1350,
            cardPreviewId: entry.played.card.defId,
            targetUid: uid,
            vfx: 'block',
            callout: 'BLOQUEADA',
            shake: 'light',
            sound: () => playBlock(),
          })
        }
      }
      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Esqueleto') && logEntry.text.includes('no tiene ataques')) {
          queued.push({
            id: nextId(),
            tag: 'ESQUELETO',
            title: 'Esqueleto sin objetivo',
            detail: logEntry.text,
            tone: 'block',
            duration: 1050,
            sound: () => playClick(),
          })
        }
      }

      for (const pid of [0, 1] as PlayerId[]) {
        if (!prev.players[pid].stood && state.players[pid].stood && state.phase === 'placement') {
          playClick()
          showToast(
            playerAction(state.players[pid].name, 'te plantas', 'se planta'),
            'gold',
            1300,
          )
        }
      }
    }

    if (queued.length > 0) {
      setEventQueue((existing) => [...existing, ...queued])
    }

    // Visual feedback when new cards are drawn between assaults!
    if (prev.round === state.round && state.assault > prev.assault) {
      for (const pid of [0, 1] as PlayerId[]) {
        const prevIds = new Set(prev.players[pid].hand.map((c) => c.uid))
        const drawnForPlayer = state.players[pid].hand.filter((c) => !prevIds.has(c.uid))
        if (drawnForPlayer.length > 0) {
          popDeckPulse(pid, `+${drawnForPlayer.length}`)
        }
      }
      const prevHandUids = new Set(prev.players[viewer].hand.map((c) => c.uid))
      const drawnNow = state.players[viewer].hand.filter((c) => !prevHandUids.has(c.uid))
      if (drawnNow.length > 0) {
        drawnNow.forEach((card, idx) => {
          playFlip(idx * 0.08)
          triggerCardEffect(card.uid, 'summon', 'NUEVA', 'gold', 1450)
        })
        const names = drawnNow.map((c) => cardName(c.defId)).join(' y ')
        showToast(
          `Robas ${drawnNow.length} ${drawnNow.length === 1 ? 'carta' : 'cartas'}: ${names}`,
          'gold',
          2400,
        )
      }
    }

    if (prev.phase !== 'game_over' && state.phase === 'game_over') {
      if (state.winner === viewer || (state.mode === 'local' && state.winner !== 'draw')) {
        playVictory()
      } else if (state.winner !== 'draw') {
        playDefeat()
      }
    }
  }, [state, viewer, popDeckPulse, showToast, triggerCardEffect])

  const clearCombatTimers = useCallback(() => {
    for (const t of combatTimersRef.current) window.clearTimeout(t)
    combatTimersRef.current = []
  }, [])

  const skipCombatAnimation = useCallback(() => {
    if (!state.lastCombat) return
    clearCombatTimers()
    skipAllSpotlights()
    const c = state.lastCombat
    setCombatAtk([c.sides[0].attack, c.sides[1].attack])
    setCombatRawDef([c.sides[0].defense, c.sides[1].defense])
    setCombatGusanoBreak([
      c.sides[0].defense - c.sides[0].defenseAfterGusano,
      c.sides[1].defense - c.sides[1].defenseAfterGusano,
    ])
    setCombatLives([c.sides[0].livesAfter, c.sides[1].livesAfter])
    setClashPulse(false)
    setCombatRunning(false)
    setCombatFinished(true)
  }, [state.lastCombat, clearCombatTimers, skipAllSpotlights])

  useEffect(() => {
    if (state.phase !== 'combat' || !state.lastCombat) {
      clearCombatTimers()
      setCombatRunning(false)
      setCombatFinished(false)
      setCombatLives(null)
      setClashPulse(false)
      return
    }
    setCombatAtk([0, 0])
    setCombatRawDef([0, 0])
    setCombatGusanoBreak([0, 0])
    setCombatLives([state.lastCombat.sides[0].livesBefore, state.lastCombat.sides[1].livesBefore])
    setCombatFinished(false)
  }, [state.phase, state.assault, state.round, state.lastCombat, clearCombatTimers])

  useEffect(() => {
    if (state.phase !== 'combat' || !state.lastCombat) return
    if (spotlightBusy || combatFinished) return

    clearCombatTimers()
    const combat = state.lastCombat
    const steps = buildCombatSteps(state)

    setCombatRunning(true)
    setClashPulse(false)

    let elapsed = 260
    let comboIndex = 0

    steps.forEach((step) => {
      if (step.kind === 'card') {
        const currentCombo = comboIndex
        comboIndex += 1
        const timer = window.setTimeout(() => {
          triggerCardEffect(step.uid, step.vfx, step.callout, step.tone, 950)
          if (step.sound === 'crack') {
            playCrack()
            triggerShake('light')
          } else if (step.sound === 'block') {
            playBlock()
          } else {
            playScoreTick(currentCombo, step.sound)
          }

          if (step.addAtk > 0) {
            setCombatAtk((prev) => {
              const next: [number, number] = [prev[0], prev[1]]
              next[step.owner] += step.addAtk
              return next
            })
          }
          if (step.addDef > 0) {
            setCombatRawDef((prev) => {
              const next: [number, number] = [prev[0], prev[1]]
              next[step.owner] += step.addDef
              return next
            })
          }
          if (step.crackRivalDef > 0) {
            const target: PlayerId = step.owner === 0 ? 1 : 0
            setCombatGusanoBreak((prev) => {
              const next: [number, number] = [prev[0], prev[1]]
              next[target] += step.crackRivalDef
              return next
            })
          }
        }, elapsed)
        combatTimersRef.current.push(timer)
        elapsed += Math.max(230, 380 - currentCombo * 22)
      } else if (step.kind === 'clash') {
        elapsed += 140
        const timer = window.setTimeout(() => {
          setClashPulse(true)
          const dmg0 = combat.sides[0].damageTaken
          const dmg1 = combat.sides[1].damageTaken
          const maxDmg = Math.max(dmg0, dmg1)

          setCombatLives([combat.sides[0].livesAfterDamage, combat.sides[1].livesAfterDamage])

          if (maxDmg > 0) {
            playDamage(maxDmg)
            triggerShake('heavy')
            triggerFlash('damage')
            if (dmg0 > 0) popLifeDelta(0, -dmg0)
            if (dmg1 > 0) popLifeDelta(1, -dmg1)
            showToast(
              dmg0 > 0 && dmg1 > 0
                ? `Choque doble: -${dmg0} y -${dmg1} vidas`
                : dmg0 > 0
                  ? playerAction(state.players[0].name, `recibes ${dmg0} de daño`, `recibe ${dmg0} de daño`)
                  : playerAction(state.players[1].name, `recibes ${dmg1} de daño`, `recibe ${dmg1} de daño`),
              'attack',
              1900,
            )
          } else {
            playDeflect()
            triggerFlash('deflect')
            showToast('Todos los ataques fueron bloqueados', 'defense', 1700)
          }
        }, elapsed)
        combatTimersRef.current.push(timer)
        elapsed += 680
      } else if (step.kind === 'heal') {
        const timer = window.setTimeout(() => {
          playHeal()
          triggerFlash('heal')
          triggerCardEffect(step.uid, 'heal', '+1 VIDA', 'heal', 1100)
          setCombatLives((prev) => {
            if (!prev) return [combat.sides[0].livesAfter, combat.sides[1].livesAfter]
            const next: [number, number] = [prev[0], prev[1]]
            next[step.owner] = Math.min(state.maxLives, next[step.owner] + 1)
            return next
          })
          popLifeDelta(step.owner, +1)
          showToast(healPlayerText(state.players[step.owner].name, 1), 'heal', 1500)
        }, elapsed)
        combatTimersRef.current.push(timer)
        elapsed += 480
      }
    })

    const finishTimer = window.setTimeout(() => {
      setCombatLives([combat.sides[0].livesAfter, combat.sides[1].livesAfter])
      setClashPulse(false)
      setCombatRunning(false)
      setCombatFinished(true)
    }, elapsed + 160)
    combatTimersRef.current.push(finishTimer)

    return clearCombatTimers
  }, [
    state,
    spotlightBusy,
    combatFinished,
    clearCombatTimers,
    popLifeDelta,
    showToast,
    triggerCardEffect,
    triggerFlash,
    triggerShake,
  ])

  const pendingPrompt = useMemo(() => {
    if (!state.pending || state.pending.player !== viewer || hideHands) return null
    return phaseLabel(state)
  }, [state, viewer, hideHands])

  const displayedLives = (pid: PlayerId) => {
    if (state.phase === 'combat' && combatLives) return combatLives[pid]
    return state.players[pid].lives
  }

  const displayedAtk = (pid: PlayerId) => {
    if (state.phase === 'combat') return combatAtk[pid]
    return preview.attack[pid]
  }

  const displayedDef = (pid: PlayerId) => {
    if (state.phase === 'combat') {
      return Math.max(0, combatRawDef[pid] - combatGusanoBreak[pid])
    }
    return preview.defense[pid]
  }

  const toggleSound = () => {
    const next = !muted
    setMuted(next)
    setSoundMuted(next)
    if (!next) playClick()
  }

  const canStandNow =
    myTurn &&
    (state.phase === 'placement' || state.phase === 'fantasma') &&
    !state.pending &&
    !me.stood

  const canPlayFromHand = canStandNow && remainingSlotsAfterStaged > 0

  const stageHandCard = useCallback(
    (
      uid: string,
      flightPose?: { x: number; y: number; scale: number; rotate: number; opacity: number },
    ) => {
      if (!canPlayFromHand) return
      if (flightPose) {
        stagedEntryPoseRef.current.set(uid, flightPose)
      }
      setStagedHandUids((curr) => {
        if (curr.includes(uid) || curr.length >= remainingSlots) return curr
        playCardPlace()
        return [...curr, uid]
      })
      setActiveHandUid(null)
      setHandPressing(false)
      setDragCard(null)
      setIsOverDropZone(false)
    },
    [canPlayFromHand, remainingSlots],
  )

  const unstageHandCard = useCallback((uid: string) => {
    playClick()
    stagedEntryPoseRef.current.delete(uid)
    setStagedHandUids((curr) => curr.filter((id) => id !== uid))
  }, [])

  const confirmStagedCards = useCallback(() => {
    if (!canStandNow || stagedHandCards.length === 0) return
    const uids = stagedHandCards.map((c) => c.uid)
    for (const uid of uids) {
      justConfirmedUidsRef.current.add(uid)
      stagedEntryPoseRef.current.delete(uid)
    }
    setStagedHandUids([])
    setActiveHandUid(null)
    setHandPressing(false)
    setDragCard(null)
    setIsOverDropZone(false)
    onAction({ type: 'PLAY_CARDS', player: viewer, uids })
  }, [canStandNow, stagedHandCards, onAction, viewer])

  // Fresh refs for global pointer drag/zoom listeners (no stale closures)
  const canPlayFromHandRef = useRef(canPlayFromHand)
  canPlayFromHandRef.current = canPlayFromHand
  const visibleHandRef = useRef(visibleHand)
  visibleHandRef.current = visibleHand
  const stageHandCardRef = useRef(stageHandCard)
  stageHandCardRef.current = stageHandCard

  const vibrateLight = (ms: number) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms)
      } catch {
        // Ignore vibration permission errors
      }
    }
  }

  // Global Pointer Move / Up / Cancel for Pokémon TCG Pocket hold-to-zoom + glide + drag-to-play
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const g = handGestureRef.current
      if (!g || g.pointerId !== e.pointerId) return

      const dx = e.clientX - g.startX
      const dy = e.clientY - g.startY
      g.movedMax = Math.max(g.movedMax, Math.hypot(dx, dy))

      if (g.dragging) {
        const vx = e.clientX - g.lastX
        g.lastX = e.clientX
        const tilt = Math.max(-14, Math.min(14, vx * 0.65))
        g.lastTilt = tilt
        const over = e.clientY <= g.dropThresholdY
        if (over !== g.overDrop) {
          g.overDrop = over
          setIsOverDropZone(over)
          if (over) {
            playHover()
            vibrateLight(8)
          }
        }
        setDragCard((prev) =>
          prev
            ? {
                ...prev,
                x: e.clientX,
                y: e.clientY,
                tilt,
              }
            : null,
        )
        return
      }

      // Check upward pull to detach & drag the currently focused card into the play zone!
      const pulledUp =
        e.clientY < g.handTopY - 8 || (dy < -32 && Math.abs(dy) > Math.abs(dx) * 0.78)
      if (pulledUp && canPlayFromHandRef.current) {
        const card = visibleHandRef.current.find((c) => c.uid === g.activeUid)
        if (card) {
          g.dragging = true
          g.lastX = e.clientX
          const over = e.clientY <= g.dropThresholdY
          g.overDrop = over
          setIsOverDropZone(over)
          setDragCard({
            uid: card.uid,
            defId: card.defId,
            x: e.clientX,
            y: e.clientY,
            tilt: 0,
            isTouch: g.pointerType !== 'mouse',
          })
          playScoreTick(0, 'special')
          vibrateLight(10)
          return
        }
      }

      // Glide horizontally across the zoomed hand to switch focused card smoothly!
      if (!g.scrollable && g.slotCenters.length > 1) {
        let best = g.slotCenters[0]
        let bestDist = Infinity
        for (const slot of g.slotCenters) {
          const dist = Math.abs(e.clientX - slot.cx)
          const effectiveDist = slot.uid === g.activeUid ? dist - 8 : dist
          if (effectiveDist < bestDist) {
            bestDist = effectiveDist
            best = slot
          }
        }
        if (best && best.uid !== g.activeUid) {
          g.activeUid = best.uid
          setActiveHandUid(best.uid)
          playHover()
          vibrateLight(5)
        }
      }
    }

    const finishGesture = (e: PointerEvent, cancelled: boolean) => {
      const g = handGestureRef.current
      if (!g || g.pointerId !== e.pointerId) return
      handGestureRef.current = null
      setHandPressing(false)
      setActiveHandUid(null)

      if (g.dragging) {
        const shouldStage = !cancelled && g.overDrop && canPlayFromHandRef.current
        setDragCard(null)
        setIsOverDropZone(false)
        if (shouldStage) {
          // Compute exact pixel offset from release point to the target board slot for a seamless flight!
          const slotRect = nextDropSlotRef.current?.getBoundingClientRect()
          let flightPose:
            | { x: number; y: number; scale: number; rotate: number; opacity: number }
            | undefined
          if (slotRect) {
            const isTouch = g.pointerType !== 'mouse'
            const visualX = e.clientX
            const visualY = e.clientY - (isTouch ? 52 : 8)
            const slotCx = slotRect.left + slotRect.width / 2
            const slotCy = slotRect.top + slotRect.height / 2
            const fromScale = Math.max(
              1,
              Math.min(1.65, (g.dragCardWidth * 1.1) / Math.max(40, slotRect.width)),
            )
            flightPose = {
              x: visualX - slotCx,
              y: visualY - slotCy,
              scale: fromScale,
              rotate: g.lastTilt,
              opacity: 1,
            }
          }
          stageHandCardRef.current(g.activeUid, flightPose)
        }
      }
    }

    const onPointerUp = (e: PointerEvent) => finishGesture(e, false)
    const onPointerCancel = (e: PointerEvent) => finishGesture(e, true)

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [])

  // Prevent accidental viewport scroll while actively dragging a card on touchscreens
  useEffect(() => {
    if (!dragCard) return
    const blockTouchMove = (e: TouchEvent) => {
      e.preventDefault()
    }
    window.addEventListener('touchmove', blockTouchMove, { passive: false })
    return () => {
      window.removeEventListener('touchmove', blockTouchMove)
    }
  }, [dragCard])

  const handleHandCardPointerDown = useCallback(
    (uid: string, e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const matRect = playZoneRef.current?.getBoundingClientRect()
      const dropThresholdY = matRect ? matRect.bottom + 24 : window.innerHeight * 0.62
      const rowEl = handRowRef.current
      const handTopY = rowEl?.getBoundingClientRect().top ?? window.innerHeight - 165
      const slotCenters: { uid: string; cx: number }[] = []
      if (rowEl) {
        const nodes = rowEl.querySelectorAll<HTMLElement>('[data-hand-uid]')
        nodes.forEach((node) => {
          const nodeUid = node.dataset.handUid
          if (!nodeUid) return
          const rect = node.getBoundingClientRect()
          slotCenters.push({ uid: nodeUid, cx: rect.left + rect.width / 2 })
        })
      }

      const dragCardWidth = e.currentTarget.getBoundingClientRect().width || 90

      handGestureRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTilt: 0,
        dragCardWidth,
        startedAt: Date.now(),
        activeUid: uid,
        dragging: false,
        overDrop: false,
        movedMax: 0,
        scrollable: visibleHand.length > 10,
        slotCenters,
        handTopY,
        dropThresholdY,
      }

      setHandPressing(true)
      setActiveHandUid(uid)
      if (e.pointerType !== 'mouse') {
        playHover()
      }
    },
    [visibleHand.length],
  )

  if (privacyFor !== null) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="stone-plaque w-full max-w-md rounded-3xl p-7 text-center"
        >
          <span className="comic-box-sm inline-block rounded-lg bg-[#3f93d6] px-3 py-0.5 font-display text-xs font-extrabold tracking-widest text-white">
            PAUSA DE PRIVACIDAD
          </span>
          <h2 className="mt-3 font-display text-3xl font-extrabold text-[#0d0b0e] sm:text-4xl">
            Turno de {state.players[privacyFor].name}
          </h2>
          <p className="mt-2 text-sm font-bold text-[#2f2833]">
            Pulsa para ver tu mano. El otro jugador no debe mirar.
          </p>
          <button
            type="button"
            className="comic-btn mt-6 w-full rounded-2xl bg-[#dc382e] px-6 py-3 font-display text-lg font-extrabold text-white"
            onClick={() => {
              playClick()
              onConfirmPrivacy()
            }}
          >
            Ver mi mano
          </button>
        </motion.div>
      </div>
    )
  }

  const sourceUid = state.pending?.sourceUid ?? null

  const turnStatusText = (() => {
    if (activeEvent) return activeEvent.title
    if (state.phase === 'combat') {
      return combatRunning ? 'Resolviendo combate…' : 'Combate resuelto'
    }
    if (state.mode === 'bot' && acting === 1) {
      return state.pending ? `Bot: ${phaseLabel(state)}` : 'Turno del Bot…'
    }
    if (state.mode === 'online' && acting !== null && acting !== viewer) {
      return state.pending ? `${foe.name} está decidiendo…` : `Turno de ${foe.name}…`
    }
    if (myTurn) {
      if (state.pending) return phaseLabel(state)
      return `Tu turno (${me.table.length}/${state.maxCardsPerAssault})`
    }
    return 'Esperando al rival…'
  })()

  const renderHandCard = (
    card: (typeof me.hand)[number],
    index: number,
    rowLength: number,
  ) => {
    const isFocused = handZoomed && activeHandUid === card.uid
    const isDraggingThis = dragCard?.uid === card.uid
    const mid = (rowLength - 1) / 2
    const offset = index - mid
    const fanAngle =
      rowLength >= 9 || isFocused || isDraggingThis
        ? 0
        : Math.max(-4, Math.min(4, offset * 1.15))
    const fanY = isFocused
      ? -24
      : handZoomed
        ? -4
        : rowLength >= 9
          ? 0
          : Math.min(7, Math.abs(offset) * 1.4)

    const hasBasicOnTable =
      placementStats.basicAttackCount + placementStats.basicDefenseCount > 0
    const hasBasicInHand = visibleHand.some((c) => CARD_DEFS[c.defId].basic)
    const slotsLeftAfterMago = remainingSlotsAfterStaged - 1
    const magoHandWarning =
      card.defId === 'mago' &&
      placing &&
      !hasBasicOnTable &&
      (slotsLeftAfterMago <= 0 || !hasBasicInHand)
        ? 'Sin básica'
        : null

    const tooltipAlign: 'left' | 'center' | 'right' =
      rowLength > 2 && index === 0
        ? 'left'
        : rowLength > 2 && index === rowLength - 1
          ? 'right'
          : 'center'

    return (
      <CardView
        key={card.uid}
        dataHandUid={card.uid}
        defId={card.defId}
        flat
        selected={isFocused}
        isDragGhost={isDraggingThis}
        customScale={isFocused ? 1.18 : 1}
        baseZIndex={isFocused ? 45 : 1 + index}
        dimmed={!canPlayFromHand && !isFocused}
        warningBadge={magoHandWarning}
        vfx={cardVfx[card.uid] ?? null}
        callout={cardCallouts[card.uid] ?? null}
        fanAngle={fanAngle}
        fanY={fanY}
        hoverOrigin="bottom"
        forceTooltip={isFocused && rowLength <= 10}
        tooltipAlign={tooltipAlign}
        disableHoverZoom={handZoomed || Boolean(dragCard)}
        onPointerDown={(e) => handleHandCardPointerDown(card.uid, e)}
      />
    )
  }

  const rivalEmptySlots = placing
    ? Math.max(0, state.maxCardsPerAssault - foe.table.length)
    : 0
  const myEmptySlots = placing
    ? Math.max(0, state.maxCardsPerAssault - me.table.length - stagedHandCards.length)
    : 0
  const phaseTitles = ['Colocación', 'Especiales', 'Combate'] as const

  return (
    <motion.div
      animate={shakeControls}
      className="landscape-root safe-game-shell relative mx-auto flex h-dvh max-h-dvh w-full max-w-[1480px] flex-col gap-1 overflow-hidden overscroll-none sm:gap-2"
    >
      {/* Screen-edge impact vignette flash */}
      <AnimatePresence>
        {flashTone && (
          <motion.div
            initial={{ opacity: 0.7 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.36 }}
            className="pointer-events-none fixed inset-0 z-40"
            style={{
              background:
                flashTone === 'damage'
                  ? 'radial-gradient(circle, transparent 40%, rgba(220,56,46,0.58) 100%)'
                  : flashTone === 'fire'
                    ? 'radial-gradient(circle, transparent 35%, rgba(255,140,58,0.58) 100%)'
                    : flashTone === 'heal'
                      ? 'radial-gradient(circle, transparent 45%, rgba(100,200,69,0.45) 100%)'
                      : 'radial-gradient(circle, transparent 45%, rgba(63,147,214,0.45) 100%)',
            }}
          />
        )}
      </AnimatePresence>

      {/* Floating Compact Toast */}
      <div className="safe-top-overlay pointer-events-none fixed inset-x-0 z-50 flex justify-center px-3">
        <AnimatePresence>
          {toast && !activeEvent && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -18, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 450, damping: 24 }}
              className={`comic-box-sm max-w-[92vw] rounded-2xl px-4 py-1.5 text-center font-display text-xs font-extrabold leading-snug sm:text-sm ${bannerClasses(toast.tone)}`}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sequential Dramatic Spotlight Card */}
      <AnimatePresence>
        {activeEvent && (
          <motion.div
            key={activeEvent.id}
            initial={{ opacity: 0, y: -16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="safe-top-overlay fixed inset-x-0 z-50 mx-auto flex max-w-lg justify-center px-3"
          >
            <div
              onClick={advanceSpotlight}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') advanceSpotlight()
              }}
              className={`comic-box flex w-full cursor-pointer items-center gap-3 rounded-3xl p-3 ${bannerClasses(activeEvent.tone)}`}
            >
              {activeEvent.cardPreviewId || activeEvent.cardPreviewBack ? (
                <div className="shrink-0">
                  <CardView
                    defId={activeEvent.cardPreviewId}
                    faceUp={!activeEvent.cardPreviewBack}
                    compact
                  />
                </div>
              ) : null}
              <div className="min-w-0 flex-1 text-left">
                <span className="inline-block rounded-md border border-[#0d0b0e]/50 bg-black/20 px-1.5 py-0.5 font-display text-[9px] font-extrabold tracking-widest">
                  {activeEvent.tag}
                </span>
                <p className="mt-0.5 font-display text-sm font-extrabold leading-snug sm:text-base">
                  {activeEvent.title}
                </p>
                <p className="mt-0.5 text-xs font-bold opacity-95 sm:text-sm">
                  {activeEvent.detail}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                  <span className="opacity-85">Toca para seguir</span>
                  {eventQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        skipAllSpotlights()
                      }}
                      className="rounded-lg border-2 border-[#0d0b0e] bg-black/30 px-2 py-0.5 text-white hover:bg-black/50"
                    >
                      Saltar ({eventQueue.length + 1})
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pocket-Style Floating Corner Menu Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]"
            onClick={() => setMenuOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: -6 }}
              transition={{ type: 'spring', stiffness: 460, damping: 26 }}
              onClick={(e) => e.stopPropagation()}
              className="stone-plaque safe-menu-popover absolute w-56 rounded-2xl p-2.5"
            >
              <div className="mb-2 flex items-center justify-between border-b-2 border-[#0d0b0e]/15 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <img
                    src={`${import.meta.env.BASE_URL}logo.png`}
                    alt=""
                    draggable={false}
                    className="h-5 w-5 object-contain"
                  />
                  <span className="font-display text-sm font-extrabold text-[#0d0b0e]">
                    5 LIVES
                  </span>
                </div>
                <span className="rounded-md border border-[#0d0b0e]/30 bg-black/10 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-[#0d0b0e]">
                  Asalto {state.assault}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    toggleSound()
                  }}
                  className="comic-btn flex w-full items-center justify-between rounded-xl bg-[#e8f0eb] px-3 py-2 font-display text-xs font-extrabold text-[#0d0b0e]"
                >
                  <span className="inline-flex items-center gap-2">
                    <SoundIcon muted={muted} className="h-4 w-4" />
                    <span>{muted ? 'Sonido silenciado' : 'Sonido activado'}</span>
                  </span>
                  <span className="text-[10px] opacity-70">{muted ? 'OFF' : 'ON'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick()
                    setMenuOpen(false)
                    onOpenArt()
                  }}
                  className="comic-btn flex w-full items-center gap-2 rounded-xl bg-[#ff8c3a] px-3 py-2 font-display text-xs font-extrabold text-[#0d0b0e]"
                >
                  <CardsIcon className="h-4 w-4" />
                  <span>Galería de cartas</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick()
                    setMenuOpen(false)
                    onRules()
                  }}
                  className="comic-btn flex w-full items-center gap-2 rounded-xl bg-[#d5e0d9] px-3 py-2 font-display text-xs font-extrabold text-[#0d0b0e]"
                >
                  <BookIcon className="h-4 w-4" />
                  <span>Reglas rápidas</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick()
                    setMenuOpen(false)
                    onExit()
                  }}
                  className="comic-btn flex w-full items-center gap-2 rounded-xl bg-[#dc382e] px-3 py-2 font-display text-xs font-extrabold text-white"
                >
                  <DoorIcon className="h-4 w-4" />
                  <span>Salir al menú</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Responsive Widescreen Grid: Full-Height Pocket Arena + Desktop Live Sidebar */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-stretch lg:gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Left/Center Column: Floating Top Edge (Rival Hand) + Compact Battle Mat + Big Hand */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-1 sm:gap-1.5">
          {/* Ultra-Slim Pocket Top Edge: Assault Pill (left) · Visual Rival Hand Fan (center) · Minimal Icon Controls (right) */}
          <div className="landscape-top-bar relative z-30 grid min-h-[2.45rem] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 sm:min-h-[3.1rem]">
            {/* Top-Left: Compact Assault + 3-Dot Phase Indicator */}
            <div className="flex min-w-0 items-center gap-1 justify-self-start">
              <div
                className="comic-box-sm flex items-center gap-1.5 rounded-xl bg-[#26202a]/95 px-2 py-1 text-[#e8f0eb]"
                title={`Asalto ${state.assault} · ${phaseTitles[stageIdx]}`}
              >
                <span className="font-display text-[10.5px] font-extrabold leading-none sm:text-xs">
                  A{state.assault}
                </span>
                <div className="flex items-center gap-1" aria-label={phaseTitles[stageIdx]}>
                  {[0, 1, 2].map((dot) => (
                    <span
                      key={dot}
                      className={`h-2 w-2 rounded-full border border-[#0d0b0e] transition-transform ${
                        stageIdx === dot
                          ? dot === 0
                            ? 'scale-115 bg-[#ff8c3a]'
                            : dot === 1
                              ? 'scale-115 bg-[#a855f7]'
                              : 'scale-115 bg-[#dc382e]'
                          : stageIdx > dot
                            ? 'bg-[#d5e0d9]/75'
                            : 'bg-white/20'
                      }`}
                    />
                  ))}
                </div>
              </div>
              {state.expansions.bestOf3 && (
                <span className="comic-box-sm rounded-xl bg-[#ff8c3a] px-1.5 py-1 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e] sm:px-2 sm:text-xs">
                  {state.scores[0]}-{state.scores[1]}
                </span>
              )}
              {state.mode === 'online' && online?.roomCode && (
                <span
                  className={`comic-box-sm inline-flex items-center gap-1 rounded-xl px-1.5 py-1 font-display text-[10px] font-extrabold leading-none sm:px-2 sm:text-xs ${
                    online.phase === 'disconnected' || online.phase === 'error'
                      ? 'bg-[#dc382e] text-white'
                      : 'bg-[#64c845] text-[#0d0b0e]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      online.phase === 'disconnected' || online.phase === 'error'
                        ? 'bg-white'
                        : 'bg-[#0d0b0e]'
                    }`}
                  />
                  <span>
                    {online.phase === 'disconnected' || online.phase === 'error'
                      ? 'Off'
                      : online.roomCode}
                  </span>
                </span>
              )}
            </div>

            {/* Top-Center: Visual Rival Hand Peeking from Top Edge (Pocket signature!) */}
            <div className="flex items-center justify-center justify-self-center">
              <RivalHandFan count={foe.hand.length} vidente={vidente} />
            </div>

            {/* Top-Right: Minimal Floating Log (mobile) + Menu Icon */}
            <div className="flex items-center gap-1 justify-self-end sm:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  playClick()
                  setLogOpen(true)
                }}
                title="Registro de combate"
                className="comic-btn flex h-8 w-8 items-center justify-center rounded-xl bg-[#d5e0d9] text-[#0d0b0e] sm:h-9 sm:w-9 lg:hidden"
              >
                <ScrollIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick()
                  setMenuOpen((v) => !v)
                }}
                title="Menú de partida"
                aria-expanded={menuOpen}
                className="comic-btn relative flex h-8 w-8 items-center justify-center rounded-xl bg-[#26202a] text-[#e8f0eb] sm:h-9 sm:w-9"
              >
                <MenuIcon open={menuOpen} className="h-4 w-4" />
                {muted && (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-[#0d0b0e] bg-[#dc382e]"
                    title="Sonido silenciado"
                  />
                )}
              </button>
            </div>
          </div>

          {/* Vidente Mode: Rival's Revealed Face-Up Hand (overflow-visible on PC so hover zoom never clips!) */}
          {vidente && foe.hand.length > 0 && (
            <VidenteRivalHandBar
              cards={foe.hand}
              touchScrubUid={touchScrub?.uid ?? null}
              onInspect={(defId) => {
                if (Date.now() < suppressClickUntilRef.current) return
                playClick()
                setInspectedCard(defId)
              }}
            />
          )}

          {/* Unified Clean Pocket-Style Battle Mat (compact & centered, glows as Drop Zone when dragging!) */}
          <main className="flex min-h-0 flex-1 items-center justify-center">
            <div
              ref={playZoneRef}
              className={`dungeon-mat landscape-arena-grid relative flex max-h-full w-full flex-col justify-between gap-1.5 rounded-2xl px-2 py-1.5 transition-shadow sm:gap-2.5 sm:rounded-3xl sm:px-3.5 sm:py-2.5 ${
                dragCard && isOverDropZone
                  ? 'ring-[3px] ring-[#64c845] shadow-[0_0_28px_rgba(100,200,69,0.5)]'
                  : dragCard
                    ? 'ring-2 ring-[#ffe066]/70 shadow-[0_0_18px_rgba(255,224,102,0.3)]'
                    : ''
              }`}
            >
              {/* RIVAL HALF */}
              <div className="landscape-order-1 flex min-h-0 flex-col gap-1 sm:gap-1.5">
                <PlayerBar
                  name={foe.name}
                  lives={displayedLives(rival)}
                  maxLives={state.maxLives}
                  lifeDelta={lifeDeltas[rival]}
                  initiative={state.initiative === rival}
                  stood={foe.stood && placing}
                  rightPill={`Mano ${foe.hand.length}`}
                />
                <div className="landscape-table-row grid min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 py-0.5 sm:gap-3">
                  <DrawDeckPile
                    count={foe.deck.length}
                    pulseDelta={deckPulses[rival]}
                    onClick={() => {
                      playClick()
                      setModalHoveredId(null)
                      setDeckOwner(rival)
                    }}
                  />
                  <div
                    className={`flex items-center justify-center gap-1 sm:gap-2.5 ${
                      state.maxCardsPerAssault > 4 ? 'flex-wrap' : 'flex-nowrap'
                    }`}
                  >
                    <AnimatePresence mode="popLayout">
                      {foe.table.map((played) => {
                        const isTarget = myTurn && legal.includes(played.card.uid)
                        const isVisible = played.faceUp || vidente
                        return (
                          <CardView
                            key={played.card.uid}
                            defId={played.card.defId}
                            faceUp={isVisible}
                            compact
                            magoBonus={played.magoBonus}
                            dualMode={played.dualMode}
                            blocked={played.blocked}
                            vfx={cardVfx[played.card.uid] ?? null}
                            callout={cardCallouts[played.card.uid] ?? null}
                            sourceActive={sourceUid === played.card.uid}
                            selected={isTarget}
                            showTargetArrow={isTarget}
                            hoverOrigin="top"
                            scrubUid={isVisible ? played.card.uid : undefined}
                            touchScrubActive={touchScrub?.uid === played.card.uid}
                            onClick={
                              isTarget
                                ? () => {
                                    if (Date.now() < suppressClickUntilRef.current) return
                                    onAction({
                                      type: 'CHOOSE_TARGET',
                                      player: viewer,
                                      uid: played.card.uid,
                                    })
                                  }
                                : isVisible
                                  ? () => {
                                      if (Date.now() < suppressClickUntilRef.current) return
                                      playClick()
                                      setInspectedCard(played.card.defId)
                                    }
                                  : undefined
                            }
                          />
                        )
                      })}
                    </AnimatePresence>
                    {rivalEmptySlots > 0 &&
                      Array.from({ length: rivalEmptySlots }, (_, idx) => (
                        <div
                          key={`foe-slot-${idx}`}
                          aria-hidden="true"
                          className="card-slot-ghost landscape-card-compact pointer-events-none w-[3.8rem] min-[390px]:w-[4.2rem] sm:w-[5.25rem] lg:w-[5.8rem] shrink-0 rounded-xl aspect-[709/1004]"
                        />
                      ))}
                    {!placing && foe.table.length === 0 && (
                      <p className="py-5 text-center font-display text-[11px] font-bold tracking-wider text-white/40 sm:text-xs">
                        SIN CARTAS
                      </p>
                    )}
                  </div>
                  <DiscardPile
                    cards={foe.discard}
                    onClick={() => {
                      playClick()
                      setModalHoveredId(null)
                      setDiscardOwner(rival)
                    }}
                  />
                </div>
              </div>

              {/* SLEEK CENTER BATTLE DIVIDER */}
              {showCombatBar ? (
                <motion.div
                  animate={clashPulse ? { scale: [1, 1.03, 1] } : undefined}
                  transition={{ duration: 0.3 }}
                  className="landscape-span-2 landscape-order-3 shrink-0 rounded-xl border-2 border-[#0d0b0e] bg-[#211c26]/95 px-2 py-1 shadow-[2px_2px_0_#0d0b0e] sm:rounded-2xl sm:px-3 sm:py-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <ScoreSide
                      name={foe.name}
                      attack={displayedAtk(rival)}
                      defense={displayedDef(rival)}
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2 py-0.5 font-display text-[11px] font-extrabold text-[#0d0b0e] sm:text-xs">
                        VS
                      </span>
                      {state.phase === 'combat' && (combatRunning || spotlightBusy) && (
                        <button
                          type="button"
                          onClick={skipCombatAnimation}
                          className="comic-btn rounded-lg bg-[#d5e0d9] px-2 py-0.5 font-display text-[11px] font-extrabold text-[#0d0b0e] sm:text-xs"
                        >
                          Saltar
                        </button>
                      )}
                    </div>
                    <ScoreSide
                      name={me.name}
                      attack={displayedAtk(viewer)}
                      defense={displayedDef(viewer)}
                    />
                  </div>
                </motion.div>
              ) : (
                <div className="landscape-span-2 landscape-order-3 flex shrink-0 items-center justify-between gap-1.5 rounded-xl border-2 border-[#0d0b0e] bg-[#211c26]/90 px-2 py-1 shadow-[2px_2px_0_#0d0b0e] sm:rounded-2xl sm:px-3">
                  <div className="flex shrink-0 items-center gap-1.5">
                    <motion.span
                      key={`my-atk-${placementStats.minAtk}-${placementStats.maxAtk}`}
                      initial={{ scale: 1.22 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-[#0d0b0e] bg-[#dc382e] px-1.5 py-0.5 font-display text-[11px] font-extrabold leading-none text-white sm:px-2 sm:text-xs"
                    >
                      <SwordIcon className="h-3 w-3" />
                      <span>{formatStatRange(placementStats.minAtk, placementStats.maxAtk)}</span>
                    </motion.span>
                    <motion.span
                      key={`my-def-${placementStats.minDef}-${placementStats.maxDef}`}
                      initial={{ scale: 1.22 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-[#0d0b0e] bg-[#2b7fd4] px-1.5 py-0.5 font-display text-[11px] font-extrabold leading-none text-white sm:px-2 sm:text-xs"
                    >
                      <ShieldIcon className="h-3 w-3" />
                      <span>{formatStatRange(placementStats.minDef, placementStats.maxDef)}</span>
                    </motion.span>
                  </div>

                  <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto text-[10px] font-extrabold sm:text-[11px]">
                    {placementStats.magoWarning && (
                      <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#ff8c3a] px-1.5 py-0.5 text-[#0d0b0e]">
                        Sin básica
                      </span>
                    )}
                    {placementStats.dualPool > 0 && (
                      <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#8345bd] px-1.5 py-0.5 text-white">
                        Dual +{placementStats.dualPool}
                      </span>
                    )}
                    {placementStats.magoCount > 0 && placementStats.magoHasTarget && (
                      <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#ff8c3a] px-1.5 py-0.5 text-[#0d0b0e]">
                        Mago +{placementStats.magoCount}
                      </span>
                    )}
                    {placementStats.gusanoCount > 0 && (
                      <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#dc382e] px-1.5 py-0.5 text-white">
                        -{placementStats.gusanoCount} DEF
                      </span>
                    )}
                    {placementStats.hadaCount > 0 && (
                      <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#64c845] px-1.5 py-0.5 text-[#0d0b0e]">
                        +{placementStats.hadaCount} vida
                      </span>
                    )}
                    <span className="truncate pl-0.5 font-display text-[10.5px] font-extrabold text-[#e8f0eb]/90 sm:text-xs">
                      {turnStatusText}
                    </span>
                  </div>
                </div>
              )}

              {/* YOUR HALF */}
              <div className="landscape-order-2 flex min-h-0 flex-col gap-1 sm:gap-1.5">
                <div className="landscape-table-row grid min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 py-0.5 sm:gap-3">
                  <DrawDeckPile
                    count={me.deck.length}
                    pulseDelta={deckPulses[viewer]}
                    onClick={() => {
                      playClick()
                      setModalHoveredId(null)
                      setDeckOwner(viewer)
                    }}
                  />
                  <div
                    className={`flex items-center justify-center gap-1 sm:gap-2.5 ${
                      state.maxCardsPerAssault > 4 ? 'flex-wrap' : 'flex-nowrap'
                    }`}
                  >
                    <AnimatePresence mode="popLayout">
                      {me.table.map((played) => {
                        const isMagoWithoutBasic =
                          placing && played.card.defId === 'mago' && placementStats.magoWarning
                        const isTarget = myTurn && legal.includes(played.card.uid)
                        const wasJustConfirmed = justConfirmedUidsRef.current.has(played.card.uid)
                        return (
                          <CardView
                            key={played.card.uid}
                            defId={played.card.defId}
                            faceUp
                            warningBadge={isMagoWithoutBasic ? 'Sin básica' : null}
                            compact
                            initialPose={
                              wasJustConfirmed
                                ? { opacity: 1, scale: 1.06, x: 0, y: 0, rotate: 0 }
                                : undefined
                            }
                            magoBonus={played.magoBonus}
                            dualMode={played.dualMode}
                            blocked={played.blocked}
                            vfx={cardVfx[played.card.uid] ?? null}
                            callout={cardCallouts[played.card.uid] ?? null}
                            sourceActive={sourceUid === played.card.uid}
                            selected={isTarget}
                            showTargetArrow={isTarget}
                            hoverOrigin="center"
                            scrubUid={played.card.uid}
                            touchScrubActive={touchScrub?.uid === played.card.uid}
                            onClick={
                              isTarget
                                ? () => {
                                    if (Date.now() < suppressClickUntilRef.current) return
                                    onAction({
                                      type: 'CHOOSE_TARGET',
                                      player: viewer,
                                      uid: played.card.uid,
                                    })
                                  }
                                : () => {
                                    if (Date.now() < suppressClickUntilRef.current) return
                                    playClick()
                                    setInspectedCard(played.card.defId)
                                  }
                            }
                          />
                        )
                      })}
                    </AnimatePresence>
                    {/* Staged cards dragged onto your board, flying smoothly from release point into the slot! */}
                    {placing &&
                      stagedHandCards.map((card) => {
                        const isMagoWithoutBasic =
                          card.defId === 'mago' && placementStats.magoWarning
                        const flightPose = stagedEntryPoseRef.current.get(card.uid)
                        return (
                          <div
                            key={`staged-${card.uid}`}
                            className="relative z-20 shrink-0 rounded-xl ring-2 ring-[#64c845] shadow-[0_0_14px_rgba(100,200,69,0.4)]"
                            title="Toca para devolver a tu mano"
                          >
                            <CardView
                              defId={card.defId}
                              faceUp
                              flat
                              compact
                              initialPose={flightPose}
                              warningBadge={isMagoWithoutBasic ? 'Sin básica' : null}
                              hoverOrigin="center"
                              onClick={() => unstageHandCard(card.uid)}
                            />
                            <motion.span
                              initial={{ opacity: 0, scale: 0.4 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ delay: 0.08, type: 'spring', stiffness: 520, damping: 22 }}
                              className="pointer-events-none absolute -right-1.5 -top-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#0d0b0e] bg-[#dc382e] font-display text-[10px] font-extrabold leading-none text-white shadow-[1.5px_1.5px_0_#0d0b0e]"
                            >
                              ×
                            </motion.span>
                          </div>
                        )
                      })}
                    {myEmptySlots > 0 &&
                      Array.from({ length: myEmptySlots }, (_, idx) => {
                        const isDropTargetSlot = idx === 0 && Boolean(dragCard) && isOverDropZone
                        const isDragHintSlot = idx === 0 && Boolean(dragCard) && !isOverDropZone
                        return (
                          <div
                            key={`my-slot-${idx}`}
                            ref={idx === 0 ? nextDropSlotRef : undefined}
                            aria-hidden="true"
                            className={`landscape-card-compact pointer-events-none flex w-[3.8rem] min-[390px]:w-[4.2rem] sm:w-[5.25rem] lg:w-[5.8rem] shrink-0 items-center justify-center rounded-xl aspect-[709/1004] transition-all ${
                              isDropTargetSlot
                                ? 'card-slot-ready scale-105'
                                : isDragHintSlot
                                  ? 'border-2 border-dashed border-[#ffe066]/70 bg-[#ffe066]/10'
                                  : 'card-slot-ghost'
                            }`}
                          >
                            {isDropTargetSlot && (
                              <span className="font-display text-xs font-extrabold text-[#64c845] sm:text-sm">
                                +
                              </span>
                            )}
                          </div>
                        )
                      })}
                    {!placing && me.table.length === 0 && (
                      <p className="py-5 text-center font-display text-[11px] font-bold tracking-wider text-white/40 sm:text-xs">
                        SIN CARTAS
                      </p>
                    )}
                  </div>
                  <DiscardPile
                    cards={me.discard}
                    onClick={() => {
                      playClick()
                      setModalHoveredId(null)
                      setDiscardOwner(viewer)
                    }}
                  />
                </div>
                <PlayerBar
                  name={me.name}
                  lives={displayedLives(viewer)}
                  maxLives={state.maxLives}
                  lifeDelta={lifeDeltas[viewer]}
                  initiative={state.initiative === viewer}
                  stood={me.stood && placing}
                  rightPill={
                    stagedHandCards.length > 0
                      ? `Mesa ${me.table.length}+${stagedHandCards.length}/${state.maxCardsPerAssault}`
                      : `Mesa ${me.table.length}/${state.maxCardsPerAssault}`
                  }
                />
              </div>
            </div>
          </main>

          {/* Bottom Player Zone: Fixed-Height Contextual Bar + Pokémon TCG Pocket Zoom & Drag Hand */}
          <footer className="landscape-dock relative z-20 flex w-full shrink-0 flex-col">
            {/* Fixed-Height Contextual Bar (stays calm & fades softly while card tooltip is shown above the card) */}
            <div
              className={`relative z-20 flex h-10 shrink-0 items-center justify-between gap-1.5 px-1 transition-opacity sm:h-11 sm:px-2 ${
                handZoomed ? 'pointer-events-none opacity-20' : ''
              }`}
            >
              {state.pending?.type === 'dual' && myTurn ? (
                <div className="grid w-full grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="comic-btn inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#dc382e] font-display text-xs font-extrabold text-white sm:h-10 sm:text-sm"
                    onClick={() =>
                      onAction({
                        type: 'CHOOSE_MODE',
                        player: viewer,
                        uid: state.pending!.sourceUid,
                        mode: 'attack',
                      })
                    }
                  >
                    <SwordIcon className="h-3.5 w-3.5" />
                    <span>Usar como Ataque</span>
                  </button>
                  <button
                    type="button"
                    className="comic-btn inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#2b7fd4] font-display text-xs font-extrabold text-white sm:h-10 sm:text-sm"
                    onClick={() =>
                      onAction({
                        type: 'CHOOSE_MODE',
                        player: viewer,
                        uid: state.pending!.sourceUid,
                        mode: 'defense',
                      })
                    }
                  >
                    <ShieldIcon className="h-3.5 w-3.5" />
                    <span>Usar como Defensa</span>
                  </button>
                </div>
              ) : pendingPrompt ? (
                <div className="comic-box-sm flex h-9 w-full items-center justify-between gap-2 rounded-xl bg-[#ff8c3a] px-2.5 text-[#0d0b0e] sm:h-10">
                  <span className="truncate font-display text-xs font-extrabold sm:text-sm">
                    {pendingPrompt}
                  </span>
                  {myTurn &&
                    state.pending &&
                    legal.length === 0 &&
                    state.pending.type !== 'muerte' && (
                      <button
                        type="button"
                        className="comic-btn shrink-0 rounded-lg bg-[#d5e0d9] px-3 py-1 font-display text-xs font-extrabold text-[#0d0b0e]"
                        onClick={() => {
                          playClick()
                          onAction({ type: 'SKIP', player: viewer })
                        }}
                      >
                        Continuar
                      </button>
                    )}
                </div>
              ) : dragCard ? (
                <div
                  className={`comic-box-sm flex h-9 w-full items-center justify-center gap-2 rounded-xl px-3 font-display text-xs font-extrabold transition-colors sm:h-10 sm:text-sm ${
                    isOverDropZone
                      ? 'bg-[#64c845] text-[#0d0b0e]'
                      : 'bg-[#26202a] text-[#ffe066]'
                  }`}
                >
                  <span>
                    {isOverDropZone
                      ? `Suelta para colocar ${CARD_DEFS[dragCard.defId].name}`
                      : `Arrastra ${CARD_DEFS[dragCard.defId].name} hasta el tablero`}
                  </span>
                </div>
              ) : stagedHandCards.length > 0 && canStandNow ? (
                <div className="flex w-full items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        playClick()
                        setStagedHandUids([])
                      }}
                      className="comic-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#d5e0d9] font-display text-xs font-extrabold text-[#0d0b0e]"
                      title="Devolver todas a la mano"
                    >
                      ×
                    </button>
                    <span className="truncate font-display text-xs font-extrabold text-[#ffe066] sm:text-sm">
                      {remainingSlotsAfterStaged > 0
                        ? `${stagedHandCards.length} ${stagedHandCards.length === 1 ? 'lista' : 'listas'} · puedes arrastrar más`
                        : `${stagedHandCards.length} ${stagedHandCards.length === 1 ? 'lista' : 'listas'} · toca una para quitar`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={confirmStagedCards}
                    className="comic-btn h-9 shrink-0 rounded-xl bg-[#64c845] px-4 font-display text-xs font-extrabold text-[#0d0b0e] sm:h-10 sm:px-5 sm:text-sm"
                  >
                    Confirmar ({stagedHandCards.length})
                  </button>
                </div>
              ) : (
                <>
                  <span className="truncate font-display text-xs font-extrabold text-[#d5e0d9]/90 sm:text-sm">
                    {canPlayFromHand
                      ? `Arrastra cartas al tablero (${me.table.length}/${state.maxCardsPerAssault})`
                      : turnStatusText}
                  </span>
                  {canStandNow && (
                    <button
                      type="button"
                      className="comic-btn h-9 shrink-0 rounded-xl bg-[#ff8c3a] px-3.5 font-display text-xs font-extrabold text-[#0d0b0e] sm:h-10 sm:px-5 sm:text-sm"
                      onClick={() => {
                        playClick()
                        const canStillPlace = remainingSlots > 0 && me.hand.length > 0
                        if (canStillPlace) {
                          setStandConfirmOpen(true)
                          return
                        }
                        setStagedHandUids([])
                        setActiveHandUid(null)
                        onAction({ type: 'STAND', player: viewer })
                      }}
                    >
                      Plantarse
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Compact floating tooltip for large scrollable hands (>10 cards, e.g. All In) */}
            <AnimatePresence>
              {handZoomed && visibleHand.length > 10 && previewHandCard && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.94 }}
                  transition={{ duration: 0.12 }}
                  className="pointer-events-none absolute -top-2 left-1/2 z-40 w-48 -translate-x-1/2"
                >
                  <div className="stone-plaque rounded-xl px-2.5 py-1.5 text-center">
                    <p className="font-display text-xs font-extrabold leading-tight text-[#0d0b0e]">
                      {CARD_DEFS[previewHandCard.defId].name}
                    </p>
                    <p className="mt-0.5 text-[11px] font-bold leading-snug text-[#26202a]">
                      {CARD_DEFS[previewHandCard.defId].blurb}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Pokémon TCG Pocket Zoomable & Draggable Hand Rail */}
            <SmartHandRail
              cardCount={visibleHand.length}
              zoomed={handZoomed}
              dragging={Boolean(dragCard)}
              rowRef={handRowRef}
            >
              {visibleHand.map((card, index) => renderHandCard(card, index, visibleHand.length))}
            </SmartHandRail>
          </footer>
        </div>

        {/* Desktop Widescreen Right Sidebar: Live Battle Log + Quick Order */}
        <aside className="hidden lg:sticky lg:top-3 lg:flex lg:flex-col lg:gap-3">
          <div className="comic-box rounded-3xl bg-[#26202a] p-3.5">
            <h2 className="font-display text-sm font-extrabold text-[#ff8c3a]">
              Registro de combate
            </h2>
            <div className="mt-2 max-h-[46dvh] space-y-1.5 overflow-y-auto pr-1 text-xs">
              {[...state.log]
                .slice(-18)
                .reverse()
                .map((entry, idx) => {
                  const badge = logBadge(entry.text)
                  return (
                    <p
                      key={entry.id}
                      className={`flex items-start gap-2 rounded-xl px-2 py-1 ${
                        idx === 0
                          ? 'border border-[#0d0b0e] bg-white/12 font-extrabold'
                          : 'font-bold opacity-85'
                      } ${badge.color}`}
                    >
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${badge.dot}`} />
                      <span>{entry.text}</span>
                    </p>
                  )
                })}
            </div>
          </div>

          <div className="stone-plaque rounded-3xl p-3.5 text-xs font-bold">
            <h3 className="font-display text-sm font-extrabold text-[#0d0b0e]">
              Orden de resolución
            </h3>
            <ol className="mt-2 space-y-1 text-[#1d1923]">
              <li>1. Fuego → Calamar</li>
              <li>2. Muerte / Araña</li>
              <li>3. Ladrón → Mago</li>
              <li>4. Conejo / Minotauro</li>
              <li>5. Gusano → Esqueleto</li>
              <li>6. Daño → Hada (+1 vida)</li>
            </ol>
            <p className="mt-2 rounded-lg bg-[#0d0b0e]/10 px-2 py-1 text-[11px] font-extrabold text-[#0d0b0e]">
              Pasa el ratón por cualquier carta para verla en grande.
            </p>
          </div>
        </aside>
      </div>

      {/* Floating Dragged Card Overlay (frame-exact handoff into target board slot on release!) */}
      {dragCard && (
        <motion.div
          key={`drag-${dragCard.uid}`}
          initial={{ opacity: 0.96, scale: 1.06 }}
          animate={{
            opacity: 1,
            scale: isOverDropZone ? 1.12 : 1.06,
            rotate: dragCard.tilt,
          }}
          transition={{ type: 'spring', stiffness: 540, damping: 30 }}
          style={{
            left: dragCard.x,
            top: dragCard.y - (dragCard.isTouch ? 52 : 8),
          }}
          className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2"
        >
          <div
            className={`rounded-2xl transition-shadow ${
              isOverDropZone
                ? 'shadow-[0_18px_36px_rgba(0,0,0,0.65),0_0_0_3px_#64c845,0_0_24px_rgba(100,200,69,0.85)]'
                : 'shadow-[0_18px_36px_rgba(0,0,0,0.65),0_0_0_3px_#ffe066]'
            }`}
          >
            <CardView defId={dragCard.defId} flat disableHoverZoom />
          </div>
        </motion.div>
      )}

      {/* Mobile Live Touch-Scrub Hover Preview — centered on screen! */}
      <AnimatePresence>
        {touchScrub && !inspectedCard && (
          <motion.div
            key={touchScrub.uid}
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.1 }}
            className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center px-3"
          >
            <div className="landscape-lightbox flex flex-col items-center gap-1.5 rounded-3xl border-[3px] border-[#0d0b0e] bg-[#1b1721]/95 p-2.5 shadow-[0_18px_40px_rgba(0,0,0,0.8)]">
              <CardView
                defId={touchScrub.defId}
                large
                disableHoverZoom
                magoBonus={touchScrub.magoBonus}
                dualMode={touchScrub.dualMode}
                blocked={touchScrub.blocked}
              />
              <div className="stone-plaque w-48 rounded-xl px-3 py-1.5 text-center">
                <p className="font-display text-xs font-extrabold text-[#0d0b0e]">
                  {CARD_DEFS[touchScrub.defId].name}
                </p>
                <p className="mt-0.5 text-[11px] font-bold leading-snug text-[#26202a]">
                  {touchScrub.dualMode
                    ? touchScrub.dualMode === 'attack'
                      ? `Actúa como ${CARD_DEFS[touchScrub.defId].attack} de ataque`
                      : `Actúa como ${CARD_DEFS[touchScrub.defId].defense} de defensa`
                    : CARD_DEFS[touchScrub.defId].blurb}
                </p>
                {touchScrub.magoBonus > 0 && (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#b45309]">
                    Potenciada +{touchScrub.magoBonus} por Mago
                  </p>
                )}
                {touchScrub.blocked && (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#dc382e]">
                    Ataque bloqueado por Esqueleto
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Assault Summary & Continue CTA (never overflows 100dvh!) */}
      <AnimatePresence>
        {state.phase === 'combat' &&
          state.lastCombat &&
          combatFinished &&
          (state.mode !== 'bot' || viewer === 0) && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 24 }}
              className="fixed inset-x-3 top-1/2 z-40 mx-auto max-w-md -translate-y-1/2"
            >
              <div className="stone-plaque flex flex-col gap-3 rounded-3xl p-4 shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
                <div className="space-y-1 text-xs font-extrabold sm:text-sm">
                  <p className="font-display text-base font-extrabold text-[#8345bd]">
                    Resultado del asalto
                  </p>
                  <p>
                    {foe.name}: {state.lastCombat.sides[rival].livesBefore} →{' '}
                    <strong>
                      {state.lastCombat.sides[rival].livesAfter}{' '}
                      {state.lastCombat.sides[rival].livesAfter === 1 ? 'vida' : 'vidas'}
                    </strong>
                    {state.lastCombat.sides[rival].damageTaken > 0 && (
                      <span className="ml-1.5 text-[#dc382e]">
                        (-{state.lastCombat.sides[rival].damageTaken} daño)
                      </span>
                    )}
                    {state.lastCombat.sides[rival].hadaHeals > 0 && (
                      <span className="ml-1.5 text-[#228c3a]">
                        (+{state.lastCombat.sides[rival].hadaHeals} Hada)
                      </span>
                    )}
                  </p>
                  <p>
                    {me.name}: {state.lastCombat.sides[viewer].livesBefore} →{' '}
                    <strong>
                      {state.lastCombat.sides[viewer].livesAfter}{' '}
                      {state.lastCombat.sides[viewer].livesAfter === 1 ? 'vida' : 'vidas'}
                    </strong>
                    {state.lastCombat.sides[viewer].damageTaken > 0 && (
                      <span className="ml-1.5 text-[#dc382e]">
                        (-{state.lastCombat.sides[viewer].damageTaken} daño)
                      </span>
                    )}
                    {state.lastCombat.sides[viewer].hadaHeals > 0 && (
                      <span className="ml-1.5 text-[#228c3a]">
                        (+{state.lastCombat.sides[viewer].hadaHeals} Hada)
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="comic-btn w-full rounded-2xl bg-[#dc382e] px-5 py-2.5 font-display text-base font-extrabold text-white"
                  onClick={() => {
                    playClick()
                    onAction({ type: 'CONFIRM_COMBAT' })
                  }}
                >
                  Continuar →
                </button>
              </div>
            </motion.div>
          )}
      </AnimatePresence>

      {/* Spacious Muerte Discard Picker Modal (shows all discard cards clearly, no hover scroll jump!) */}
      <AnimatePresence>
        {state.pending?.type === 'muerte' && myTurn && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-5">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="stone-plaque flex max-h-[88dvh] w-full max-w-4xl flex-col rounded-3xl p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-base font-extrabold text-[#8345bd] sm:text-xl">
                  Muerte: elige una carta de tu descarte ({me.discard.length})
                </p>
                <span className="rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] px-3 py-1 font-display text-xs font-extrabold text-[#ffe066]">
                  {modalHoveredId
                    ? `${CARD_DEFS[modalHoveredId].name} · ${CARD_DEFS[modalHoveredId].blurb}`
                    : 'Toca la carta que quieres jugar al instante'}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap justify-center gap-3 overflow-y-auto px-3 py-4">
                {me.discard.map((card) => (
                  <div
                    key={card.uid}
                    onMouseEnter={() => setModalHoveredId(card.defId)}
                    onMouseLeave={() =>
                      setModalHoveredId((curr) => (curr === card.defId ? null : curr))
                    }
                  >
                    <CardView
                      defId={card.defId}
                      selected
                      disableHoverZoom
                      scrubUid={`muerte-${card.uid}`}
                      touchScrubActive={touchScrub?.uid === `muerte-${card.uid}`}
                      onClick={() => {
                        if (Date.now() < suppressClickUntilRef.current) return
                        setModalHoveredId(null)
                        onAction({ type: 'CHOOSE_DISCARD', player: viewer, uid: card.uid })
                      }}
                    />
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Card Zoom & Guide Detail Modal (same rich tutorial & example as Gallery!) */}
      <AnimatePresence>
        {inspectedCard && (
          <CardDetailModal
            cardId={inspectedCard}
            onClose={() => setInspectedCard(null)}
          />
        )}
      </AnimatePresence>

      {/* Confirm Stand Modal (prevents accidental taps while cards can still be played) */}
      {standConfirmOpen && canStandNow && (() => {
        const canPlaceMore = Math.min(remainingSlots, me.hand.length)
        return (
          <Modal onClose={() => setStandConfirmOpen(false)}>
            <span className="comic-box-sm inline-block rounded-lg bg-[#ff8c3a] px-3 py-0.5 font-display text-xs font-extrabold tracking-widest text-[#0d0b0e]">
              CONFIRMAR
            </span>
            <h2 className="mt-2 font-display text-2xl font-extrabold text-[#0d0b0e]">
              {me.table.length === 0
                ? '¿Plantarte sin bajar cartas?'
                : `¿Plantarte con ${me.table.length}/${state.maxCardsPerAssault} cartas?`}
            </h2>
            <p className="mt-1.5 text-xs font-bold leading-relaxed text-[#2f2833] sm:text-sm">
              Todavía puedes colocar{' '}
              <strong>
                {canPlaceMore === 1 ? '1 carta más' : `hasta ${canPlaceMore} cartas más`}
              </strong>{' '}
              en este asalto. Si te plantas ahora, no podrás bajar más hasta el siguiente asalto.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="comic-btn rounded-xl bg-[#e8f0eb] px-4 py-2.5 font-display text-sm font-extrabold text-[#0d0b0e]"
                onClick={() => {
                  playClick()
                  setStandConfirmOpen(false)
                }}
              >
                Seguir
              </button>
              <button
                type="button"
                className="comic-btn rounded-xl bg-[#dc382e] px-4 py-2.5 font-display text-sm font-extrabold text-white"
                onClick={() => {
                  playClick()
                  setStandConfirmOpen(false)
                  setStagedHandUids([])
                  setActiveHandUid(null)
                  onAction({ type: 'STAND', player: viewer })
                }}
              >
                Sí, plantarme
              </button>
            </div>
          </Modal>
        )
      })()}

      {/* Full Reverse-Chronological Log Modal */}
      {logOpen && (
        <Modal onClose={() => setLogOpen(false)}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-extrabold text-[#0d0b0e]">
              Registro de combate
            </h2>
            <button
              type="button"
              className="comic-btn rounded-xl bg-[#dc382e] px-3 py-1 font-display text-xs font-extrabold text-white"
              onClick={() => setLogOpen(false)}
            >
              Cerrar
            </button>
          </div>
          <div className="max-h-[60dvh] space-y-1.5 overflow-y-auto rounded-2xl border-2 border-[#0d0b0e] bg-[#1e1924] p-3 text-left text-xs sm:text-sm">
            {[...state.log]
              .reverse()
              .map((entry, idx) => {
                const badge = logBadge(entry.text)
                return (
                  <p
                    key={entry.id}
                    className={`flex items-start gap-2 rounded-lg px-2 py-1 ${
                      idx === 0 ? 'bg-white/10 font-extrabold' : 'font-bold opacity-85'
                    } ${badge.color}`}
                  >
                    <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${badge.dot}`} />
                    <span>{entry.text}</span>
                  </p>
                )
              })}
          </div>
        </Modal>
      )}

      {/* Round Over Modal */}
      {state.phase === 'round_over' && (
        <Modal>
          <span className="comic-box-sm inline-block rounded-lg bg-[#8345bd] px-3 py-0.5 font-display text-xs font-extrabold text-white">
            MEJOR DE 3
          </span>
          <h2 className="mt-2 font-display text-2xl font-extrabold text-[#0d0b0e] sm:text-3xl">
            {state.roundWinner === 'draw'
              ? 'Ronda empatada'
              : state.roundWinner === null
                ? 'Fin de ronda'
                : state.mode === 'online' && state.roundWinner === viewer
                  ? '¡Has ganado la ronda!'
                  : roundWinnerHeadline(state.players[state.roundWinner].name)}
          </h2>
          <p className="mt-2 text-lg font-extrabold text-[#26202a]">
            Marcador {state.scores[0]} - {state.scores[1]}
          </p>
          <button
            type="button"
            className="comic-btn mt-5 w-full rounded-2xl bg-[#dc382e] px-6 py-3 font-display text-base font-extrabold text-white"
            onClick={() => {
              playClick()
              onAction({ type: 'START_NEXT_ROUND' })
            }}
          >
            Siguiente ronda →
          </button>
        </Modal>
      )}

      {/* Online Disconnect Overlay */}
      {state.mode === 'online' &&
        (online?.phase === 'disconnected' || online?.phase === 'error') &&
        state.phase !== 'game_over' && (
          <Modal>
            <span className="comic-box-sm inline-block rounded-lg bg-[#dc382e] px-3 py-0.5 font-display text-xs font-extrabold text-white">
              CONEXIÓN PERDIDA
            </span>
            <h2 className="mt-2 font-display text-2xl font-extrabold text-[#0d0b0e]">
              {online.statusMessage || 'Tu rival se ha desconectado.'}
            </h2>
            <button
              type="button"
              className="comic-btn mt-5 w-full rounded-2xl bg-[#26202a] px-6 py-3 font-display text-base font-extrabold text-white"
              onClick={() => {
                playClick()
                onExit()
              }}
            >
              Volver al menú
            </button>
          </Modal>
        )}

      {/* Game Over Modal */}
      {state.phase === 'game_over' && (
        <Modal>
          <span className="comic-box-sm inline-block rounded-lg bg-[#3f93d6] px-3 py-0.5 font-display text-xs font-extrabold text-white">
            FIN DE PARTIDA
          </span>
          <h2 className="mt-2 font-display text-3xl font-extrabold text-[#0d0b0e] sm:text-4xl">
            {state.winner === 'draw'
              ? 'Empate'
              : state.winner === null
                ? 'Fin de partida'
                : state.mode === 'online' && state.winner === viewer
                  ? '¡Has ganado!'
                  : winnerHeadline(state.players[state.winner].name)}
          </h2>
          {state.mode === 'online' && online?.phase === 'connected' && onRematch && (
            <div className="mt-4">
              {online.rivalRematchReady && !online.myRematchReady && (
                <p className="mb-2 font-display text-xs font-extrabold text-[#8345bd]">
                  ¡{foe.name} quiere la revancha!
                </p>
              )}
              <button
                type="button"
                disabled={online.myRematchReady}
                className="comic-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#64c845] px-6 py-3 font-display text-base font-extrabold text-[#0d0b0e] disabled:opacity-75"
                onClick={() => {
                  playClick()
                  onRematch()
                }}
              >
                {!online.myRematchReady && <RefreshIcon className="h-4 w-4" />}
                <span>
                  {online.myRematchReady
                    ? `Esperando a ${foe.name}…`
                    : online.rivalRematchReady
                      ? 'Aceptar revancha'
                      : 'Pedir revancha'}
                </span>
              </button>
            </div>
          )}
          <button
            type="button"
            className="comic-btn mt-3 w-full rounded-2xl bg-[#dc382e] px-6 py-3 font-display text-base font-extrabold text-white"
            onClick={() => {
              playClick()
              onExit()
            }}
          >
            Volver al menú
          </button>
        </Modal>
      )}

      {/* Draw Deck Viewer Modal (spacious, fixed-feel, sorted so draw order isn't spoiled!) */}
      {deckOwner !== null && (() => {
        const canSeeDeckCards = deckOwner === viewer || vidente
        const deckCards = [...state.players[deckOwner].deck].sort((a, b) =>
          CARD_DEFS[a.defId].name.localeCompare(CARD_DEFS[b.defId].name, 'es'),
        )
        return (
          <Modal
            wide
            onClose={() => {
              setDeckOwner(null)
              setModalHoveredId(null)
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-left">
                <h2 className="font-display text-xl font-extrabold text-[#0d0b0e] sm:text-2xl">
                  {ownedNounCap(state.players[deckOwner].name, 'mazo de robo')} ({deckCards.length})
                </h2>
                {canSeeDeckCards && deckCards.length > 0 && (
                  <p className="text-xs font-bold text-[#3b323b]">
                    Mostradas por orden alfabético (no revela el orden real de robo).
                  </p>
                )}
              </div>
              <button
                type="button"
                className="comic-btn rounded-xl bg-[#26202a] px-3.5 py-1.5 font-display text-xs font-extrabold text-white"
                onClick={() => {
                  playClick()
                  setDeckOwner(null)
                  setModalHoveredId(null)
                }}
              >
                Cerrar
              </button>
            </div>

            {canSeeDeckCards && deckCards.length > 0 && (
              <div className="mt-2.5 rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] px-3 py-1.5 text-center font-display text-xs font-extrabold text-[#ffe066]">
                {modalHoveredId
                  ? `${CARD_DEFS[modalHoveredId].name} · ${CARD_DEFS[modalHoveredId].blurb}`
                  : 'Pasa el ratón o toca una carta para ver su efecto'}
              </div>
            )}

            <div className="mt-3 flex max-h-[65dvh] flex-wrap justify-center gap-3 overflow-y-auto px-3 py-4">
              {!canSeeDeckCards ? (
                <p className="py-6 text-sm font-bold text-[#3b323b]">
                  El mazo rival está oculto. Quedan <strong>{deckCards.length}</strong>{' '}
                  {deckCards.length === 1 ? 'carta' : 'cartas'} por robar.
                </p>
              ) : deckCards.length === 0 ? (
                <p className="py-6 text-sm font-bold text-[#3b323b]">
                  El mazo está vacío. Al robar se barajará el descarte automáticamente.
                </p>
              ) : (
                deckCards.map((card) => (
                  <div
                    key={card.uid}
                    onMouseEnter={() => setModalHoveredId(card.defId)}
                    onMouseLeave={() =>
                      setModalHoveredId((curr) => (curr === card.defId ? null : curr))
                    }
                  >
                    <CardView
                      defId={card.defId}
                      disableHoverZoom
                      scrubUid={`deck-${card.uid}`}
                      touchScrubActive={touchScrub?.uid === `deck-${card.uid}`}
                      onClick={() => {
                        if (Date.now() < suppressClickUntilRef.current) return
                        playClick()
                        setInspectedCard(card.defId)
                      }}
                    />
                  </div>
                ))
              )}
            </div>
          </Modal>
        )
      })()}

      {/* Discard Viewer Modal (spacious, no hover scroll jump!) */}
      {discardOwner !== null && (
        <Modal
          wide
          onClose={() => {
            setDiscardOwner(null)
            setModalHoveredId(null)
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-extrabold text-[#0d0b0e] sm:text-2xl">
              {ownedNounCap(state.players[discardOwner].name, 'descarte')} (
              {state.players[discardOwner].discard.length})
            </h2>
            <button
              type="button"
              className="comic-btn rounded-xl bg-[#26202a] px-3.5 py-1.5 font-display text-xs font-extrabold text-white"
              onClick={() => {
                playClick()
                setDiscardOwner(null)
                setModalHoveredId(null)
              }}
            >
              Cerrar
            </button>
          </div>

          {state.players[discardOwner].discard.length > 0 && (
            <div className="mt-2.5 rounded-xl border-2 border-[#0d0b0e] bg-[#26202a] px-3 py-1.5 text-center font-display text-xs font-extrabold text-[#ffe066]">
              {modalHoveredId
                ? `${CARD_DEFS[modalHoveredId].name} · ${CARD_DEFS[modalHoveredId].blurb}`
                : 'Pasa el ratón o toca una carta para ver su efecto'}
            </div>
          )}

          <div className="mt-3 flex max-h-[62dvh] flex-wrap justify-center gap-3 overflow-y-auto px-1 py-2">
            {state.players[discardOwner].discard.length === 0 && (
              <p className="py-6 text-sm font-bold text-[#3b323b]">El descarte está vacío.</p>
            )}
            {state.players[discardOwner].discard.map((card) => (
              <div
                key={card.uid}
                onMouseEnter={() => setModalHoveredId(card.defId)}
                onMouseLeave={() =>
                  setModalHoveredId((curr) => (curr === card.defId ? null : curr))
                }
              >
                <CardView
                  defId={card.defId}
                  disableHoverZoom
                  scrubUid={`disc-${card.uid}`}
                  touchScrubActive={touchScrub?.uid === `disc-${card.uid}`}
                  onClick={() => {
                    if (Date.now() < suppressClickUntilRef.current) return
                    playClick()
                    setInspectedCard(card.defId)
                  }}
                />
              </div>
            ))}
          </div>
        </Modal>
      )}
    </motion.div>
  )
}

function VidenteRivalHandBar({
  cards,
  touchScrubUid,
  onInspect,
}: {
  cards: { uid: string; defId: CardId }[]
  touchScrubUid: string | null
  onInspect: (defId: CardId) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const rowRef = useRef<HTMLDivElement | null>(null)
  const [mobileScroll, setMobileScroll] = useState(false)

  useEffect(() => {
    const containerEl = containerRef.current
    const rowEl = rowRef.current
    if (!containerEl || !rowEl) return

    const updateLayout = () => {
      const items = Array.from(rowEl.children).filter(
        (node): node is HTMLElement => node instanceof HTMLElement,
      )
      const count = items.length
      if (count <= 1) {
        if (items[0]) items[0].style.marginLeft = '0px'
        setMobileScroll(false)
        return
      }

      const boxW = Math.max(0, containerEl.clientWidth - 16)
      const cardW = items[0].offsetWidth || 68
      const maxGap = 6
      const isFinePointer =
        typeof window !== 'undefined' &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches

      if (isFinePointer) {
        // On PC: always fit cleanly inside the bar with dynamic overlap + overflow-visible
        // so hover-zoomed cards and tooltips expand freely over the playmat without clipping!
        const neededStep = (boxW - cardW) / (count - 1)
        const step = Math.max(cardW * 0.28, Math.min(cardW + maxGap, neededStep))
        const ml = step - cardW
        items.forEach((item, idx) => {
          item.style.marginLeft = idx === 0 ? '0px' : `${ml}px`
        })
        setMobileScroll(false)
      } else {
        // On touchscreens: keep generous spacing and allow horizontal swipe when many cards
        const totalW = count * cardW + (count - 1) * maxGap
        const needsScroll = totalW > boxW
        items.forEach((item, idx) => {
          item.style.marginLeft = idx === 0 ? '0px' : `${maxGap}px`
        })
        setMobileScroll(needsScroll)
      }
    }

    updateLayout()
    const ro = new ResizeObserver(updateLayout)
    ro.observe(containerEl)
    const mo = new MutationObserver(updateLayout)
    mo.observe(rowEl, { childList: true })

    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [cards.length])

  return (
    <div
      ref={containerRef}
      className={`no-scrollbar relative z-20 flex shrink-0 items-center rounded-2xl border-2 border-[#0d0b0e] bg-[#1e1924]/80 px-2 py-1 [@media(hover:hover)_and_(pointer:fine)]:hover:z-40 ${
        mobileScroll
          ? 'justify-start overflow-x-auto overscroll-x-contain'
          : 'justify-center overflow-visible'
      }`}
    >
      <div
        ref={rowRef}
        className={`flex items-center overflow-visible ${
          mobileScroll ? 'w-max justify-start' : 'w-full justify-center'
        }`}
      >
        {cards.map((card, index) => (
          <CardView
            key={card.uid}
            defId={card.defId}
            compact
            flat
            baseZIndex={1 + index}
            hoverOrigin="top"
            scrubUid={card.uid}
            touchScrubActive={touchScrubUid === card.uid}
            onClick={() => onInspect(card.defId)}
          />
        ))}
      </div>
    </div>
  )
}

function RivalHandFan({ count, vidente }: { count: number; vidente: boolean }) {
  const backArt = useCardArt('back')

  if (vidente) {
    return (
      <span className="comic-box-sm inline-flex items-center gap-1 rounded-xl bg-[#8345bd] px-2.5 py-1 font-display text-[11px] font-extrabold leading-none text-white sm:text-xs">
        Mano rival ({count})
      </span>
    )
  }

  if (count === 0) {
    return (
      <span className="rounded-xl border-2 border-white/15 bg-black/25 px-2.5 py-1 font-display text-[10px] font-extrabold leading-none text-white/50 sm:text-xs">
        Mano vacía
      </span>
    )
  }

  const shown = Math.min(count, 8)
  const overlapPx = shown <= 4 ? -4 : shown <= 6 ? -10 : -13
  const mid = (shown - 1) / 2

  return (
    <div
      className="relative flex items-start justify-center px-1 pt-0.5"
      title={`El rival tiene ${count} ${count === 1 ? 'carta' : 'cartas'} en la mano`}
      aria-label={`Mano rival: ${count} ${count === 1 ? 'carta' : 'cartas'}`}
    >
      <div className="flex items-start justify-center">
        {Array.from({ length: shown }, (_, i) => {
          const offset = i - mid
          const rot = Math.max(-12, Math.min(12, -offset * 2.6))
          const dropY = Math.min(5, Math.abs(offset) * 1.1)
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: -10, scale: 0.8 }}
              animate={{ opacity: 1, y: dropY, scale: 1, rotate: rot }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              style={{
                marginLeft: i === 0 ? 0 : overlapPx,
                zIndex: i + 1,
              }}
              className="relative w-[1.45rem] min-[390px]:w-[1.7rem] sm:w-[2.2rem] aspect-[709/1004] overflow-hidden rounded-[0.35rem] border-[1.5px] border-[#0d0b0e] bg-[#0d0b0e] shadow-[1.5px_2px_0_rgba(13,11,14,0.9)]"
            >
              {backArt ? (
                <img
                  src={backArt.src}
                  alt=""
                  draggable={false}
                  className="pointer-events-none h-full w-full select-none object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#72656a] font-display text-[8px] font-extrabold text-[#0d0b0e]">
                  5
                </div>
              )}
            </motion.div>
          )
        })}
      </div>
      <span className="absolute -bottom-1 -right-1.5 z-30 flex h-5 min-w-5 items-center justify-center rounded-lg border-2 border-[#0d0b0e] bg-[#3f93d6] px-1 font-display text-[10px] font-extrabold leading-none text-white shadow-[1.5px_1.5px_0_#0d0b0e]">
        {count}
      </span>
    </div>
  )
}

function SmartHandRail({
  children,
  cardCount,
  zoomed,
  dragging,
  rowRef,
}: {
  children: ReactNode
  cardCount: number
  zoomed: boolean
  dragging: boolean
  rowRef: React.RefObject<HTMLDivElement | null>
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const scrollable = cardCount > 10

  useEffect(() => {
    const scrollEl = scrollRef.current
    const rowEl = rowRef.current
    if (!scrollEl || !rowEl) return

    const updateLayout = () => {
      const items = Array.from(rowEl.children).filter(
        (node): node is HTMLElement => node instanceof HTMLElement,
      )
      const count = items.length
      if (count <= 1) {
        if (items[0]) items[0].style.marginLeft = '0px'
        return
      }

      const boxW = Math.max(0, scrollEl.clientWidth - 16)
      const cardW = items[0].offsetWidth || 88
      const maxGap = 8

      if (scrollable) {
        // Large hands (>10 cards, e.g. All In): smooth horizontal scroll with comfortable card spacing
        const minStep = boxW >= 600 ? Math.min(cardW * 0.65, 68) : Math.max(48, cardW * 0.56)
        const step = Math.min(cardW + maxGap, minStep)
        const ml = step - cardW
        items.forEach((item, idx) => {
          item.style.marginLeft = idx === 0 ? '0px' : `${ml}px`
        })
      } else {
        // Normal hands (1–10 cards): fit cleanly in ONE Pocket fan so hold-and-glide browses every card!
        const neededStep = (boxW - cardW) / (count - 1)
        const step = Math.max(cardW * 0.28, Math.min(cardW + maxGap, neededStep))
        const ml = step - cardW
        items.forEach((item, idx) => {
          item.style.marginLeft = idx === 0 ? '0px' : `${ml}px`
        })
      }
    }

    updateLayout()
    const ro = new ResizeObserver(updateLayout)
    ro.observe(scrollEl)
    const mo = new MutationObserver(updateLayout)
    mo.observe(rowEl, { childList: true })

    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [cardCount, scrollable, rowRef])

  return (
    <motion.div
      animate={{
        scale: zoomed ? 1.07 : 1,
        y: zoomed ? -10 : 0,
      }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      style={{
        originX: 0.5,
        originY: 1,
        touchAction: dragging || !scrollable ? 'none' : 'pan-x',
      }}
      className={`relative w-full overflow-visible ${zoomed ? 'z-30' : 'z-10'}`}
    >
      <div
        ref={scrollRef}
        style={{
          touchAction: dragging || !scrollable ? 'none' : 'pan-x',
        }}
        className={`landscape-hand-rail no-scrollbar w-full px-2 pb-1.5 pt-8 sm:pt-9 ${
          scrollable ? 'overflow-x-auto overscroll-x-contain' : 'overflow-visible'
        }`}
      >
        <div
          ref={rowRef}
          className={`hand-rail-smooth flex items-end overflow-visible ${
            scrollable ? 'w-max min-w-full justify-start px-2' : 'w-full justify-center'
          }`}
        >
          {children}
        </div>
      </div>
      {scrollable && !dragging && (
        <div className="pointer-events-none absolute right-2 top-1.5 z-30 rounded-md border border-[#0d0b0e] bg-[#26202a]/90 px-1.5 py-0.5 font-display text-[9px] font-extrabold text-[#ffe066]">
          ⇄ desliza ({cardCount})
        </div>
      )}
    </motion.div>
  )
}

function ScoreSide({
  name,
  attack,
  defense,
}: {
  name: string
  attack: number
  defense: number
}) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <span className="font-display text-xs font-extrabold text-[#e8f0eb] sm:text-sm">
        {name}
      </span>
      <motion.div
        key={`atk-${attack}`}
        initial={{ scale: 1.35 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className={`flex items-center gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#dc382e] px-2 py-0.5 font-display text-sm font-extrabold text-white shadow-[2px_2px_0_#0d0b0e] sm:px-2.5 sm:text-base ${
          attack >= 4 ? 'score-hot' : ''
        }`}
      >
        <SwordIcon className="h-3.5 w-3.5" />
        <span>{attack}</span>
      </motion.div>
      <motion.div
        key={`def-${defense}`}
        initial={{ scale: 1.35 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className="flex items-center gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#2b7fd4] px-2 py-0.5 font-display text-sm font-extrabold text-white shadow-[2px_2px_0_#0d0b0e] sm:px-2.5 sm:text-base"
      >
        <ShieldIcon className="h-3.5 w-3.5" />
        <span>{defense}</span>
      </motion.div>
    </div>
  )
}

function PlayerBar({
  name,
  lives,
  maxLives,
  lifeDelta,
  initiative,
  stood,
  rightPill,
}: {
  name: string
  lives: number
  maxLives: number
  lifeDelta: { id: number; amount: number } | null
  initiative: boolean
  stood: boolean
  rightPill?: string
}) {
  return (
    <div className="flex shrink-0 flex-nowrap items-center justify-between gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#d5e0d9] px-2 py-0.5 text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e] sm:rounded-2xl sm:px-2.5 sm:py-1">
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <span className="truncate font-display text-xs font-extrabold sm:text-base">{name}</span>
        {initiative && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[#0d0b0e] bg-[#3f93d6] px-1 py-0.5 font-display text-[9px] font-extrabold leading-none text-white sm:px-1.5 sm:text-[10px]">
            <StarIcon className="h-2.5 w-2.5" />
            <span className="hidden sm:inline">Inicial</span>
          </span>
        )}
        {stood && (
          <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#ff8c3a] px-1.5 py-0.5 font-display text-[9px] font-extrabold leading-none text-[#0d0b0e] sm:text-[10px]">
            Plantado
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Lives value={lives} maxLives={maxLives} delta={lifeDelta} />
        {rightPill && (
          <span className="rounded-md border border-[#0d0b0e]/35 bg-black/10 px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none sm:text-xs">
            {rightPill}
          </span>
        )}
      </div>
    </div>
  )
}

function Modal({
  children,
  onClose,
  wide = false,
}: {
  children: ReactNode
  onClose?: () => void
  wide?: boolean
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-5"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        className={`stone-plaque flex max-h-[90dvh] w-full flex-col rounded-3xl p-4 text-center sm:p-5 ${
          wide ? 'max-w-4xl' : 'max-w-md'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </div>
  )
}
