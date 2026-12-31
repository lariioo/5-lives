import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
import {
  CardView,
  type CalloutTone,
  type CardCallout,
  type CardVfxKind,
} from './CardView.tsx'
import { DiscardPile, DrawDeckPile } from './DeckPiles.tsx'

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
  icon: string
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
  if (state.pending?.type === 'fantasma') return '👁️ Fantasma: toca una carta rival boca abajo'
  if (state.pending?.type === 'fuego') return '🔥 Fuego: toca una carta rival para anularla'
  if (state.pending?.type === 'calamar') return '🦑 Calamar: toca una carta para devolverla'
  if (state.pending?.type === 'muerte') return '💀 Muerte: elige una carta de tu descarte'
  if (state.pending?.type === 'mago') return '🧙 Mago: toca una carta básica propia (+1)'
  if (state.pending?.type === 'dual') return '⚡ Elige si actúa como Ataque o Defensa'
  if (state.pending?.type === 'esqueleto') return '☠️ Esqueleto: toca un ataque rival para bloquearlo'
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

function logBadge(text: string): { icon: string; color: string } {
  if (text.includes('Fuego')) return { icon: '🔥', color: 'text-[#ff9c54]' }
  if (text.includes('Calamar')) return { icon: '🦑', color: 'text-[#d8b4fe]' }
  if (text.includes('Araña')) return { icon: '🕷️', color: 'text-[#d8b4fe]' }
  if (text.includes('Ladrón')) return { icon: '🦹', color: 'text-[#f0abfc]' }
  if (text.includes('Mago')) return { icon: '🧙', color: 'text-[#ffe066]' }
  if (text.includes('Muerte')) return { icon: '💀', color: 'text-[#d8b4fe]' }
  if (text.includes('Fantasma')) return { icon: '👁️', color: 'text-[#93c5fd]' }
  if (text.includes('Esqueleto')) return { icon: '☠️', color: 'text-[#fca5a5]' }
  if (text.includes('Gusano')) return { icon: '🪱', color: 'text-[#fda4af]' }
  if (text.includes('Hada')) return { icon: '🧚', color: 'text-[#86efac]' }
  if (text.includes('Daño recibido') || text.includes('Vidas:')) {
    return { icon: '⚔️', color: 'text-[#fca5a5]' }
  }
  if (text.includes('Se revelan')) return { icon: '✨', color: 'text-[#ffe066]' }
  if (text.includes('planta')) return { icon: '✋', color: 'text-[#fde68a]' }
  return { icon: '•', color: 'text-[#d5e0d9]' }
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
          callout: '☠️ 0 ATQ',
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
          callout: '+1 ⚔️ · 🪱 -1 🛡️',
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
          callout: `+${atk} ⚔️ +${def} 🛡️`,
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
          callout: `+${def} 🛡️`,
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
          callout: `+${atk} ⚔️`,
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
      className="relative flex items-center gap-0.5 text-sm sm:gap-1 sm:text-base"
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
          ❤️ {clamped}/{totalSlots}
        </motion.span>
      ) : (
        Array.from({ length: totalSlots }, (_, index) => {
          const alive = index < clamped
          return (
            <motion.span
              key={index}
              animate={
                alive
                  ? { scale: [1, 1.25, 1], opacity: 1 }
                  : { scale: 0.78, opacity: 0.25 }
              }
              transition={{ type: 'spring', stiffness: 450, damping: 18 }}
              className="inline-block select-none"
            >
              {alive ? '❤️' : '🖤'}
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
            className={`pointer-events-none ml-1 rounded-lg border-2 border-[#0d0b0e] px-1.5 py-0.5 font-display text-[11px] font-extrabold shadow-[2px_2px_0_#0d0b0e] ${
              delta.amount < 0
                ? 'bg-[#dc382e] text-white'
                : 'bg-[#64c845] text-[#0d0b0e]'
            }`}
          >
            {delta.amount > 0 ? `+${delta.amount} ❤️` : `${delta.amount} ❤️`}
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
  const [inspectedCard, setInspectedCard] = useState<CardId | null>(null)
  const [selectedHandUids, setSelectedHandUids] = useState<string[]>([])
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

  const selectedHandCards = useMemo(
    () =>
      selectedHandUids
        .map((uid) => me.hand.find((c) => c.uid === uid))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [me.hand, selectedHandUids],
  )

  const placementStats = useMemo(() => {
    const projectedTable: PlayedCard[] = [
      ...me.table,
      ...selectedHandCards.map((card) => ({
        card,
        controller: viewer,
        faceUp: true,
        magoBonus: 0,
        dualMode: null,
        blocked: false,
        resolved: false,
      })),
    ]
    const selectedSet = new Set(selectedHandUids)
    const remainingHand = me.hand.filter((c) => !selectedSet.has(c.uid))
    return computePlacementStats(projectedTable, remainingHand, state.maxCardsPerAssault)
  }, [me.table, me.hand, selectedHandCards, selectedHandUids, viewer, state.maxCardsPerAssault])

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

  // Prune hand selection whenever game state updates
  useEffect(() => {
    const handUids = new Set(state.players[viewer].hand.map((c) => c.uid))
    const slots = Math.max(0, state.maxCardsPerAssault - state.players[viewer].table.length)
    setSelectedHandUids((current) =>
      current.filter((uid) => handUids.has(uid)).slice(0, slots),
    )
  }, [state, viewer])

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
      }, 240)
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
            waiting ? '👁️ AL ACECHO' : '👁️ ¡FANTASMA!',
            'purple',
            1200,
          )
          showToast(
            waiting
              ? '👁️ Fantasma queda al acecho: revelará cuando el rival baje una carta'
              : `👁️ ${playerAction(state.players[item.player].name, 'juegas Fantasma', 'juega Fantasma')}`,
            'purple',
            waiting ? 2200 : 1700,
          )
        } else if (item.player !== viewer) {
          triggerCardEffect(item.uid, 'trigger', '¡BAJADA!', 'gold', 850)
          showToast(
            `🃏 ${playerAction(state.players[item.player].name, 'bajas 1 carta', 'baja 1 carta')}`,
            'gold',
            1200,
          )
        } else {
          triggerCardEffect(item.uid, 'trigger', '¡JUGADA!', 'gold', 600)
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
            icon: '👁️',
            title: 'Fantasma revela una carta',
            detail: `${ownedCard(state.players[revealed.player].name, cardName(revealed.played.card.defId))} queda al descubierto.`,
            tone: 'purple',
            duration: 1250,
            cardPreviewId: revealed.played.card.defId,
            targetUid: uid,
            vfx: 'trigger',
            callout: '👁️ ¡REVELADA!',
            sound: () => playFlip(),
          })
        }
      } else if (newLogs.some((l) => l.text.includes('Se revelan todas las cartas'))) {
        queued.push({
          id: nextId(),
          icon: '✨',
          title: '¡Se revelan todas las cartas!',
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
            icon: '🔥',
            title: '¡Fuego anula una carta!',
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
            icon: '🔥',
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
            icon: '🦑',
            title: '¡Calamar devuelve a la mano!',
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
            icon: '💀',
            title: '¡Muerte rescata del descarte!',
            detail: logEntry.text,
            tone: 'purple',
            duration: 1400,
            cardPreviewId: res?.played.card.defId,
            targetUid: res?.uid,
            vfx: 'summon',
            callout: '💀 ¡RESUCITADA!',
            sound: () => playSummon(),
          })
        } else if (logEntry.text.includes('Muerte') && logEntry.text.includes('no hace nada')) {
          queued.push({
            id: nextId(),
            icon: '💀',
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
            icon: '🕷️',
            title: '¡Araña roba del mazo y juega!',
            detail: logEntry.text,
            tone: 'purple',
            duration: 1500,
            cardPreviewId: summoned?.played.card.defId,
            targetUid: summoned?.uid ?? aranaOnTable?.[0],
            vfx: 'summon',
            callout: '🕷️ ¡DEL MAZO!',
            sound: () => playSummon(),
          })
        } else if (logEntry.text.includes('Araña') && logEntry.text.includes('no encuentra')) {
          queued.push({
            id: nextId(),
            icon: '🕷️',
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
              ? '¡Tu Ladrón roba una carta!'
              : `¡${ownedCard(state.players[thiefId].name, 'Ladrón')} te roba!`
          const detail =
            canRevealStolen && stolenCard
              ? thiefId === viewer
                ? `Robaste ${cardName(stolenCard.defId)} de la mano rival y ya está en tu mano.`
                : `${playerAction(state.players[thiefId].name, 'te quitaste', `te quitó ${cardName(stolenCard.defId)} de la mano.`)}`
              : logEntry.text

          queued.push({
            id: nextId(),
            icon: '🦹',
            title,
            detail,
            tone: thiefId === viewer ? 'purple' : 'attack',
            duration: 1650,
            cardPreviewId: canRevealStolen ? stolenCard?.defId : undefined,
            cardPreviewBack: !canRevealStolen,
            targetUid:
              thiefId === viewer && stolenCard ? stolenCard.uid : ladronOnTable?.[0],
            vfx: 'trigger',
            callout: thiefId === viewer ? '🦹 ¡ROBADA!' : '🦹 ¡TE ROBÓ!',
            shake: thiefId !== viewer ? 'light' : undefined,
            sound: () => playSteal(),
          })
        } else if (logEntry.text.includes('Ladrón') && logEntry.text.includes('no encuentra')) {
          queued.push({
            id: nextId(),
            icon: '🦹',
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
            icon: '🧙',
            title: '¡Mago potencia +1!',
            detail: `${ownedCard(state.players[entry.player].name, cardName(entry.played.card.defId))} gana +1.`,
            tone: 'gold',
            duration: 1300,
            cardPreviewId: entry.played.card.defId,
            targetUid: uid,
            vfx: 'buff',
            callout: '✨ +1 MAGO!',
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
            icon: '⚠️',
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
            callout: '💨 SIN BÁSICA',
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
            icon: mode === 'attack' ? '⚔️' : '🛡️',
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
            callout: mode === 'attack' ? '⚔️ ¡ATAQUE!' : '🛡️ ¡DEFENSA!',
            sound: () => playScoreTick(2, mode),
          })
        }
      }

      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && !old.played.blocked && entry.played.blocked) {
          queued.push({
            id: nextId(),
            icon: '☠️',
            title: '¡Esqueleto bloquea un ataque!',
            detail: `${ownedCard(state.players[entry.player].name, cardName(entry.played.card.defId))} queda anulada en ataque.`,
            tone: 'block',
            duration: 1350,
            cardPreviewId: entry.played.card.defId,
            targetUid: uid,
            vfx: 'block',
            callout: '☠️ ¡BLOQUEADA!',
            shake: 'light',
            sound: () => playBlock(),
          })
        }
      }
      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Esqueleto') && logEntry.text.includes('no tiene ataques')) {
          queued.push({
            id: nextId(),
            icon: '☠️',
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
            `✋ ${playerAction(state.players[pid].name, 'te plantas', 'se planta')}`,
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
          popDeckPulse(pid, `+${drawnForPlayer.length} 🃏`)
        }
      }
      const prevHandUids = new Set(prev.players[viewer].hand.map((c) => c.uid))
      const drawnNow = state.players[viewer].hand.filter((c) => !prevHandUids.has(c.uid))
      if (drawnNow.length > 0) {
        drawnNow.forEach((card, idx) => {
          playFlip(idx * 0.08)
          triggerCardEffect(card.uid, 'summon', '✨ ¡NUEVA!', 'gold', 1450)
        })
        const names = drawnNow.map((c) => cardName(c.defId)).join(' y ')
        showToast(
          `🃏 Robas ${drawnNow.length} ${drawnNow.length === 1 ? 'carta' : 'cartas'}: ${names}`,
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
                ? `💥 ¡CHOQUE DOBLE! -${dmg0} ❤️ y -${dmg1} ❤️`
                : dmg0 > 0
                  ? `💥 ${playerAction(state.players[0].name, `recibes ${dmg0} de daño`, `recibe ${dmg0} de daño`)}`
                  : `💥 ${playerAction(state.players[1].name, `recibes ${dmg1} de daño`, `recibe ${dmg1} de daño`)}`,
              'attack',
              1900,
            )
          } else {
            playDeflect()
            triggerFlash('deflect')
            showToast('🛡️ ¡Todos los ataques fueron bloqueados!', 'defense', 1700)
          }
        }, elapsed)
        combatTimersRef.current.push(timer)
        elapsed += 680
      } else if (step.kind === 'heal') {
        const timer = window.setTimeout(() => {
          playHeal()
          triggerFlash('heal')
          triggerCardEffect(step.uid, 'heal', '🧚 +1 ❤️', 'heal', 1100)
          setCombatLives((prev) => {
            if (!prev) return [combat.sides[0].livesAfter, combat.sides[1].livesAfter]
            const next: [number, number] = [prev[0], prev[1]]
            next[step.owner] = Math.min(state.maxLives, next[step.owner] + 1)
            return next
          })
          popLifeDelta(step.owner, +1)
          showToast(`🧚 ${healPlayerText(state.players[step.owner].name, 1)}`, 'heal', 1500)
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

  const canPlayFromHand = canStandNow && remainingSlots > 0

  const toggleHandCard = useCallback(
    (uid: string) => {
      if (Date.now() < suppressClickUntilRef.current) return
      if (!canPlayFromHand) {
        const card = me.hand.find((c) => c.uid === uid)
        if (card) {
          playClick()
          setInspectedCard(card.defId)
        }
        return
      }
      if (selectedHandUids.includes(uid)) {
        playClick()
        setSelectedHandUids(selectedHandUids.filter((id) => id !== uid))
        return
      }
      if (selectedHandUids.length >= remainingSlots) {
        playClick()
        showToast(
          `Máximo ${state.maxCardsPerAssault} cartas por asalto (${me.table.length} en mesa + ${selectedHandUids.length} marcadas)`,
          'gold',
          1500,
        )
        return
      }
      playScoreTick(selectedHandUids.length, 'special')
      setSelectedHandUids([...selectedHandUids, uid])
    },
    [
      canPlayFromHand,
      me.hand,
      me.table.length,
      remainingSlots,
      selectedHandUids,
      showToast,
      state.maxCardsPerAssault,
    ],
  )

  const playSelectedHandCards = useCallback(() => {
    if (selectedHandUids.length === 0 || !canPlayFromHand) return
    onAction({ type: 'PLAY_CARDS', player: viewer, uids: selectedHandUids })
    setSelectedHandUids([])
  }, [selectedHandUids, canPlayFromHand, onAction, viewer])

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
    if (activeEvent) return `${activeEvent.icon} ${activeEvent.title}`
    if (state.phase === 'combat') {
      return combatRunning ? '⚔️ Resolviendo combate…' : '✅ Combate listo'
    }
    if (state.mode === 'bot' && acting === 1) {
      return state.pending ? `🤖 Bot: ${phaseLabel(state)}` : '🤖 Turno del Bot…'
    }
    if (state.mode === 'online' && acting !== null && acting !== viewer) {
      return state.pending ? `🌐 ${foe.name} está decidiendo…` : `🌐 Turno de ${foe.name}…`
    }
    if (myTurn) {
      if (state.pending) return phaseLabel(state)
      return `🟢 Tu turno (${me.table.length}/${state.maxCardsPerAssault})`
    }
    return '⏳ Esperando al rival…'
  })()

  const renderHandCard = (
    card: (typeof me.hand)[number],
    index: number,
    rowLength: number,
    useCompact: boolean,
  ) => {
    const selectionIndex = selectedHandUids.indexOf(card.uid)
    const isSelected = selectionIndex >= 0
    const mid = (rowLength - 1) / 2
    const offset = index - mid
    const fanAngle =
      rowLength >= 10 || isSelected ? 0 : Math.max(-4, Math.min(4, offset * 1.1))
    const fanY = isSelected ? -8 : rowLength >= 10 ? 0 : Math.min(5, Math.abs(offset) * 1)

    const hasBasicOnTable =
      placementStats.basicAttackCount + placementStats.basicDefenseCount > 0
    const hasBasicInHand = me.hand.some((c) => CARD_DEFS[c.defId].basic)
    const slotsLeftAfterMago =
      remainingSlots - selectedHandUids.length - (isSelected ? 0 : 1)
    const magoHandWarning =
      card.defId === 'mago' &&
      placing &&
      !hasBasicOnTable &&
      (slotsLeftAfterMago <= 0 || !hasBasicInHand)
        ? '⚠️ Sin básica'
        : null

    return (
      <CardView
        key={card.uid}
        defId={card.defId}
        compact={useCompact}
        selected={isSelected}
        selectionOrder={isSelected ? selectionIndex + 1 : null}
        dimmed={!canPlayFromHand && !isSelected}
        warningBadge={magoHandWarning}
        vfx={cardVfx[card.uid] ?? null}
        callout={cardCallouts[card.uid] ?? null}
        fanAngle={fanAngle}
        fanY={fanY}
        hoverOrigin="bottom"
        scrubUid={card.uid}
        touchScrubActive={touchScrub?.uid === card.uid}
        onClick={() => toggleHandCard(card.uid)}
      />
    )
  }

  const useTwoTierHand = me.hand.length >= 13
  const handSplit = Math.ceil(me.hand.length / 2)
  const topHandRow = useTwoTierHand ? me.hand.slice(0, handSplit) : me.hand
  const bottomHandRow = useTwoTierHand ? me.hand.slice(handSplit) : []

  return (
    <motion.div
      animate={shakeControls}
      className="landscape-root relative mx-auto flex h-dvh max-h-dvh w-full max-w-[1480px] flex-col gap-1.5 overflow-hidden overscroll-none px-2 pb-1.5 pt-1.5 sm:gap-2.5 sm:px-5 sm:py-2.5"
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

      {/* Compact Comic Top Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <span className="comic-box-sm flex -rotate-1 items-center gap-1 rounded-xl bg-[#3f93d6] px-2 py-0.5 font-display text-sm font-extrabold leading-none text-white sm:px-2.5 sm:py-1 sm:text-xl">
            <img
              src={`${import.meta.env.BASE_URL}logo.png`}
              alt=""
              draggable={false}
              className="pointer-events-none h-5 w-5 select-none object-contain sm:h-6 sm:w-6"
            />
            <span>5 LIVES</span>
          </span>
          <span className="comic-box-sm rounded-xl bg-[#d5e0d9] px-2 py-1 font-display text-[11px] font-extrabold leading-none text-[#0d0b0e] sm:text-xs">
            Asalto {state.assault}
          </span>
          {state.mode === 'online' && online?.roomCode && (
            <span
              className={`comic-box-sm rounded-xl px-2 py-1 font-display text-[10px] font-extrabold leading-none sm:text-xs ${
                online.phase === 'disconnected' || online.phase === 'error'
                  ? 'bg-[#dc382e] text-white'
                  : 'bg-[#64c845] text-[#0d0b0e]'
              }`}
            >
              {online.phase === 'disconnected' || online.phase === 'error'
                ? '🔴 Sin conexión'
                : `🟢 ${online.roomCode}`}
            </span>
          )}
          {state.expansions.bestOf3 && (
            <span className="comic-box-sm rounded-xl bg-[#ff8c3a] px-2 py-1 font-display text-[11px] font-extrabold leading-none text-[#0d0b0e] sm:text-xs">
              {state.scores[0]}-{state.scores[1]}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              playClick()
              setLogOpen(true)
            }}
            title="Historial del combate"
            className="comic-btn flex h-8 items-center justify-center rounded-xl bg-[#d5e0d9] px-2 text-xs font-extrabold text-[#0d0b0e] sm:h-9 sm:px-2.5 lg:hidden"
          >
            📜<span className="ml-1 hidden sm:inline font-display">Registro</span>
          </button>
          <button
            type="button"
            onClick={toggleSound}
            title={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className="comic-btn flex h-8 w-8 items-center justify-center rounded-xl bg-[#d5e0d9] text-sm text-[#0d0b0e] sm:h-9 sm:w-9"
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            title="Galería e imágenes de cartas"
            className="comic-btn flex h-8 items-center justify-center rounded-xl bg-[#ff8c3a] px-2 text-xs font-extrabold text-[#0d0b0e] sm:h-9 sm:px-2.5"
            onClick={() => {
              playClick()
              onOpenArt()
            }}
          >
            🎨<span className="ml-1 hidden sm:inline font-display">Cartas</span>
          </button>
          <button
            type="button"
            title="Reglas rápidas"
            className="comic-btn flex h-8 w-8 items-center justify-center rounded-xl bg-[#d5e0d9] font-display text-sm font-extrabold text-[#0d0b0e] sm:h-9 sm:w-auto sm:px-2.5"
            onClick={() => {
              playClick()
              onRules()
            }}
          >
            <span>?</span>
            <span className="ml-1 hidden sm:inline text-xs">Reglas</span>
          </button>
          <button
            type="button"
            title="Volver al menú"
            className="comic-btn flex h-8 items-center justify-center rounded-xl bg-[#2a232d] px-2 font-display text-xs font-extrabold text-[#d5e0d9] sm:h-9 sm:px-2.5"
            onClick={() => {
              playClick()
              onExit()
            }}
          >
            Menú
          </button>
        </div>
      </header>

      {/* Slim 3-Step Phase Progress & Turn Ribbon */}
      <div className="comic-box-sm landscape-hide flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-2xl bg-[#26202a] px-2.5 py-1">
        <div className="flex items-center gap-1 text-[10px] font-extrabold sm:text-xs">
          {[
            { idx: 0, label: '1. Coloc.' },
            { idx: 1, label: '2. Esp.' },
            { idx: 2, label: '3. Combate' },
          ].map((step) => (
            <span
              key={step.idx}
              className={`rounded-lg border-2 px-2 py-0.5 font-display transition ${
                stageIdx === step.idx
                  ? 'border-[#0d0b0e] bg-[#ff8c3a] text-[#0d0b0e] shadow-[1.5px_1.5px_0_#0d0b0e]'
                  : stageIdx > step.idx
                    ? 'border-[#0d0b0e]/60 bg-[#d5e0d9]/20 text-[#d5e0d9]'
                    : 'border-transparent bg-white/5 text-white/40'
              }`}
            >
              {step.label}
            </span>
          ))}
        </div>
        <span className="truncate font-display text-xs font-extrabold text-[#e8f0eb] sm:text-sm">
          {turnStatusText}
        </span>
      </div>

      {/* Floating Compact Toast */}
      <div className="pointer-events-none fixed inset-x-0 top-2.5 z-50 flex justify-center px-3">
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
            className="fixed inset-x-0 top-14 z-50 mx-auto flex max-w-lg justify-center px-3"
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
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-[#0d0b0e] bg-black/20 text-2xl">
                  {activeEvent.icon}
                </div>
              )}
              <div className="min-w-0 flex-1 text-left">
                <p className="font-display text-sm font-extrabold leading-snug sm:text-base">
                  {activeEvent.icon} {activeEvent.title}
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
                      Saltar todo ({eventQueue.length + 1}) ⏭
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Responsive Widescreen Grid: Full-width Arena + Desktop Live Sidebar */}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-stretch lg:gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Left/Center Column: Arena + Hand */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 sm:gap-2">
          {/* Main Arena (Rival Mat + Center Strip + My Mat; side-by-side in landscape mobile!) */}
          <main className="landscape-arena-grid flex min-h-0 flex-1 flex-col gap-1.5 sm:gap-2">
        {/* Rival Dungeon Mat */}
        <section className="dungeon-mat landscape-mat landscape-order-1 flex min-h-0 flex-1 flex-col justify-between rounded-2xl p-1.5 sm:rounded-3xl sm:p-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:z-40">
          <PlayerBar
            name={foe.name}
            lives={displayedLives(rival)}
            maxLives={state.maxLives}
            lifeDelta={lifeDeltas[rival]}
            initiative={state.initiative === rival}
            stood={foe.stood && placing}
            handCount={foe.hand.length}
          />
          {vidente && (
            <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {foe.hand.map((card) => (
                <CardView
                  key={card.uid}
                  defId={card.defId}
                  compact
                  hoverOrigin="top"
                  scrubUid={card.uid}
                  touchScrubActive={touchScrub?.uid === card.uid}
                  onClick={() => {
                    if (Date.now() < suppressClickUntilRef.current) return
                    setInspectedCard(card.defId)
                  }}
                />
              ))}
            </div>
          )}
          <div className="landscape-table-row mt-1 grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 py-0.5 sm:gap-3">
            <DrawDeckPile
              count={foe.deck.length}
              pulseDelta={deckPulses[rival]}
              onClick={() => {
                playClick()
                setModalHoveredId(null)
                setDeckOwner(rival)
              }}
            />
            <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2.5">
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
              {foe.table.length === 0 && (
                <p className="text-center font-display text-[11px] font-bold tracking-wider text-white/40 sm:text-xs">
                  MESA RIVAL VACÍA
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
        </section>

        {/* Center Arena Strip: Clash Scoreboard (Specials/Combat) OR Live Stats (Placement) */}
        {showCombatBar ? (
          <motion.div
            animate={clashPulse ? { scale: [1, 1.03, 1] } : undefined}
            transition={{ duration: 0.3 }}
            className="comic-box landscape-span-2 landscape-order-3 shrink-0 rounded-2xl bg-[#26202a] px-2.5 py-1.5 sm:p-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ScoreSide
                name={foe.name}
                attack={displayedAtk(rival)}
                defense={displayedDef(rival)}
              />
              <div className="flex items-center gap-2">
                <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2 py-0.5 font-display text-xs font-extrabold text-[#0d0b0e]">
                  VS
                </span>
                {state.phase === 'combat' && (combatRunning || spotlightBusy) && (
                  <button
                    type="button"
                    onClick={skipCombatAnimation}
                    className="comic-btn rounded-lg bg-[#d5e0d9] px-2.5 py-0.5 font-display text-xs font-extrabold text-[#0d0b0e]"
                  >
                    Saltar ⏭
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
          /* Live Placement ATK/DEF Counter Bar (single-row scrollable pills so it never bloats height!) */
          <div className="comic-box-sm landscape-span-2 landscape-order-3 flex shrink-0 items-center justify-between gap-2 rounded-2xl bg-[#26202a] px-2.5 py-1">
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="font-display text-[10px] font-extrabold tracking-wide text-[#d5e0d9] sm:text-xs">
                MESA ({me.table.length}
                {selectedHandUids.length > 0 ? `+${selectedHandUids.length}` : ''}/
                {state.maxCardsPerAssault})
              </span>
              <motion.span
                key={`my-atk-${placementStats.minAtk}-${placementStats.maxAtk}`}
                initial={{ scale: 1.25 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-lg border-2 border-[#0d0b0e] bg-[#dc382e] px-2 py-0.5 font-display text-xs font-extrabold text-white shadow-[2px_2px_0_#0d0b0e] sm:text-sm"
              >
                ⚔️ {formatStatRange(placementStats.minAtk, placementStats.maxAtk)}
              </motion.span>
              <motion.span
                key={`my-def-${placementStats.minDef}-${placementStats.maxDef}`}
                initial={{ scale: 1.25 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-lg border-2 border-[#0d0b0e] bg-[#2b7fd4] px-2 py-0.5 font-display text-xs font-extrabold text-white shadow-[2px_2px_0_#0d0b0e] sm:text-sm"
              >
                🛡️ {formatStatRange(placementStats.minDef, placementStats.maxDef)}
              </motion.span>
            </div>

            <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto text-[10px] font-extrabold sm:text-[11px]">
              {placementStats.magoWarning && (
                <span className="shrink-0 rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2 py-0.5 text-[#0d0b0e]">
                  ⚠️ Mago sin básica
                </span>
              )}
              {placementStats.dualPool > 0 && (
                <span className="shrink-0 rounded-lg border-2 border-[#0d0b0e] bg-[#8345bd] px-2 py-0.5 text-white">
                  ⚡ +{placementStats.dualPool}
                </span>
              )}
              {placementStats.magoCount > 0 && placementStats.magoHasTarget && (
                <span className="shrink-0 rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2 py-0.5 text-[#0d0b0e]">
                  🧙 +{placementStats.magoCount}
                </span>
              )}
              {placementStats.gusanoCount > 0 && (
                <span className="shrink-0 rounded-lg border-2 border-[#0d0b0e] bg-[#dc382e] px-2 py-0.5 text-white">
                  🪱 -{placementStats.gusanoCount} 🛡️
                </span>
              )}
              {placementStats.hadaCount > 0 && (
                <span className="shrink-0 rounded-lg border-2 border-[#0d0b0e] bg-[#64c845] px-2 py-0.5 text-[#0d0b0e]">
                  🧚 +{placementStats.hadaCount} ❤️
                </span>
              )}
            </div>
          </div>
        )}

        {/* Your Dungeon Mat */}
        <section className="dungeon-mat landscape-mat landscape-order-2 flex min-h-0 flex-1 flex-col justify-between rounded-2xl p-1.5 sm:rounded-3xl sm:p-2.5 [@media(hover:hover)_and_(pointer:fine)]:hover:z-40">
          <div className="landscape-table-row grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 py-0.5 sm:gap-3">
            <DrawDeckPile
              count={me.deck.length}
              pulseDelta={deckPulses[viewer]}
              onClick={() => {
                playClick()
                setModalHoveredId(null)
                setDeckOwner(viewer)
              }}
            />
            <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2.5">
              <AnimatePresence mode="popLayout">
                {me.table.map((played) => {
                  const isMagoWithoutBasic =
                    placing && played.card.defId === 'mago' && placementStats.magoWarning
                  const isTarget = myTurn && legal.includes(played.card.uid)
                  return (
                    <CardView
                      key={played.card.uid}
                      defId={played.card.defId}
                      faceUp
                      warningBadge={isMagoWithoutBasic ? '⚠️ Sin básica' : null}
                      compact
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
              {me.table.length === 0 && (
                <p className="text-center font-display text-[10px] font-bold tracking-wider text-white/45 sm:text-xs">
                  MARCA CARTAS Y PULSA JUGAR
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
            handCount={me.hand.length}
          />
        </section>

        {/* Compact Tappable Latest Action Ticker removed on short mobile screens — use 📜 button in header to save vertical height! */}
          </main>

          {/* Zero-Scroll Bottom Action Controls + Hand Dock */}
          <footer className="landscape-dock z-30 w-full shrink-0 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#1b1721]/95 px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-6px_20px_rgba(0,0,0,0.45)] backdrop-blur-sm sm:rounded-3xl sm:px-3.5 sm:pt-2">
        {/* Contextual Thumb Action Bar */}
        <div className="relative z-30 mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
          {pendingPrompt ? (
            <div className="comic-box-sm flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-[#ff8c3a] px-2.5 py-1.5 text-[#0d0b0e]">
              <span className="font-display text-xs font-extrabold sm:text-sm">
                {pendingPrompt}
              </span>
              {myTurn &&
                state.pending &&
                legal.length === 0 &&
                state.pending.type !== 'dual' &&
                state.pending.type !== 'muerte' && (
                  <button
                    type="button"
                    className="comic-btn rounded-xl bg-[#d5e0d9] px-3.5 py-1 font-display text-xs font-extrabold text-[#0d0b0e]"
                    onClick={() => {
                      playClick()
                      onAction({ type: 'SKIP', player: viewer })
                    }}
                  >
                    Continuar
                  </button>
                )}
            </div>
          ) : selectedHandUids.length > 0 ? (
            <div className="flex w-full items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    playClick()
                    setSelectedHandUids([])
                  }}
                  className="comic-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#d5e0d9] font-display text-xs font-extrabold text-[#0d0b0e]"
                  title="Desmarcar todas"
                >
                  ✕
                </button>
                <span className="truncate font-display text-xs font-extrabold text-[#ffe066] sm:text-sm">
                  {selectedHandUids.length}/{remainingSlots}{' '}
                  {selectedHandUids.length === 1 ? 'marcada' : 'marcadas'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {canPlayFromHand && (
                  <button
                    type="button"
                    onClick={playSelectedHandCards}
                    className="comic-btn rounded-xl bg-[#64c845] px-3.5 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] sm:px-5 sm:text-sm"
                  >
                    ▶ Jugar ({selectedHandUids.length})
                  </button>
                )}
                {canStandNow && (
                  <button
                    type="button"
                    className="comic-btn rounded-xl bg-[#ff8c3a] px-3 py-1.5 font-display text-xs font-extrabold text-[#0d0b0e] sm:px-4 sm:text-sm"
                    onClick={() => {
                      setSelectedHandUids([])
                      onAction({ type: 'STAND', player: viewer })
                    }}
                  >
                    ✋ Plantarse
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <span className="truncate font-display text-[11px] font-extrabold text-[#d5e0d9] sm:text-sm">
                {canPlayFromHand
                  ? `🖐️ Marca hasta ${remainingSlots} ${remainingSlots === 1 ? 'carta' : 'cartas'} (${me.table.length}/${state.maxCardsPerAssault})`
                  : turnStatusText}
              </span>
              {canStandNow && (
                <button
                  type="button"
                  className="comic-btn shrink-0 rounded-xl bg-[#ff8c3a] px-3.5 py-1 font-display text-xs font-extrabold text-[#0d0b0e] sm:px-5 sm:py-1.5 sm:text-sm"
                  onClick={() => onAction({ type: 'STAND', player: viewer })}
                >
                  ✋ Plantarse
                </button>
              )}
            </>
          )}
        </div>

        {/* Dual Choice Buttons right in thumb zone */}
        {state.pending?.type === 'dual' && myTurn && (
          <div className="relative z-30 mb-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="comic-btn rounded-xl bg-[#dc382e] py-2 font-display text-xs font-extrabold text-white sm:text-base"
              onClick={() =>
                onAction({
                  type: 'CHOOSE_MODE',
                  player: viewer,
                  uid: state.pending!.sourceUid,
                  mode: 'attack',
                })
              }
            >
              ⚔️ Usar como Ataque
            </button>
            <button
              type="button"
              className="comic-btn rounded-xl bg-[#2b7fd4] py-2 font-display text-xs font-extrabold text-white sm:text-base"
              onClick={() =>
                onAction({
                  type: 'CHOOSE_MODE',
                  player: viewer,
                  uid: state.pending!.sourceUid,
                  mode: 'defense',
                })
              }
            >
              🛡️ Usar como Defensa
            </button>
          </div>
        )}

        {/* Accordion Hand — zero scrollbars on mobile & PC, exact dynamic overlap to fit every card! */}
        {useTwoTierHand ? (
          <>
            {/* Portrait mobile & Desktop: 2 neat overlapping accordion rows (e.g. 22 cards in All In) */}
            <div className="hand-two-tier-only w-full flex-col items-center overflow-visible px-2 pb-1.5 pt-4 sm:pt-5">
              <AccordionHandRow className="relative z-10 [@media(hover:hover)_and_(pointer:fine)]:hover:z-40">
                <AnimatePresence mode="popLayout">
                  {topHandRow.map((card, index) =>
                    renderHandCard(card, index, topHandRow.length, true),
                  )}
                </AnimatePresence>
              </AccordionHandRow>
              <AccordionHandRow className="relative z-20 -mt-5 sm:-mt-8 [@media(hover:hover)_and_(pointer:fine)]:hover:z-40">
                <AnimatePresence mode="popLayout">
                  {bottomHandRow.map((card, index) =>
                    renderHandCard(card, index, bottomHandRow.length, true),
                  )}
                </AnimatePresence>
              </AccordionHandRow>
            </div>
            {/* Short Landscape Phone: single wide accordion row */}
            <div className="hand-landscape-single-only landscape-hand-scroll w-full overflow-visible px-2 pb-1 pt-3.5">
              <AccordionHandRow>
                <AnimatePresence mode="popLayout">
                  {me.hand.map((card, index) =>
                    renderHandCard(card, index, me.hand.length, true),
                  )}
                </AnimatePresence>
              </AccordionHandRow>
            </div>
          </>
        ) : (
          <div className="landscape-hand-scroll w-full overflow-visible px-2 pb-1.5 pt-4 sm:pt-5">
            <AccordionHandRow>
              <AnimatePresence mode="popLayout">
                {me.hand.map((card, index) =>
                  renderHandCard(card, index, me.hand.length, false),
                )}
              </AnimatePresence>
            </AccordionHandRow>
          </div>
        )}
          </footer>
        </div>

        {/* Desktop Widescreen Right Sidebar: Live Battle Log + Quick Order */}
        <aside className="hidden lg:sticky lg:top-3 lg:flex lg:flex-col lg:gap-3">
          <div className="comic-box rounded-3xl bg-[#26202a] p-3.5">
            <h2 className="font-display text-sm font-extrabold text-[#ff8c3a]">
              📜 Qué acaba de pasar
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
                      className={`flex items-start gap-1.5 rounded-xl px-2 py-1 ${
                        idx === 0
                          ? 'border border-[#0d0b0e] bg-white/12 font-extrabold'
                          : 'font-bold opacity-85'
                      } ${badge.color}`}
                    >
                      <span className="shrink-0">{badge.icon}</span>
                      <span>{entry.text}</span>
                    </p>
                  )
                })}
            </div>
          </div>

          <div className="stone-plaque rounded-3xl p-3.5 text-xs font-bold">
            <h3 className="font-display text-sm font-extrabold text-[#0d0b0e]">
              ⚡ Orden de resolución
            </h3>
            <ol className="mt-2 space-y-1 text-[#1d1923]">
              <li>1. 🔥 Fuego → 🦑 Calamar</li>
              <li>2. 💀 Muerte / 🕷️ Araña</li>
              <li>3. 🦹 Ladrón → 🧙 Mago</li>
              <li>4. ⚡ Conejo / Minotauro</li>
              <li>5. 🪱 Gusano → ☠️ Esqueleto</li>
              <li>6. ⚔️ Daño → 🧚 Hada (+1 ❤️)</li>
            </ol>
            <p className="mt-2 rounded-lg bg-[#0d0b0e]/10 px-2 py-1 text-[11px] font-extrabold text-[#0d0b0e]">
              💡 Pasa el ratón por cualquier carta para verla en grande.
            </p>
          </div>
        </aside>
      </div>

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
                    ✨ Potenciada +{touchScrub.magoBonus} por Mago
                  </p>
                )}
                {touchScrub.blocked && (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#dc382e]">
                    ☠️ Ataque bloqueado por Esqueleto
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
                    <strong>{state.lastCombat.sides[rival].livesAfter} ❤️</strong>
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
                    <strong>{state.lastCombat.sides[viewer].livesAfter} ❤️</strong>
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
                  💀 Muerte: elige una carta de tu descarte ({me.discard.length})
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

      {/* Card Zoom Lightbox (sits above modals at z-[60] and closes snappily!) */}
      <AnimatePresence>
        {inspectedCard && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
            onClick={() => setInspectedCard(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.14 }}
              className="landscape-lightbox flex flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <CardView defId={inspectedCard} large />
              <div className="stone-plaque max-w-xs rounded-2xl px-4 py-2.5 text-center">
                <p className="font-display text-base font-extrabold text-[#0d0b0e]">
                  {CARD_DEFS[inspectedCard].name}
                </p>
                <p className="mt-0.5 text-xs font-bold text-[#2f2833]">
                  {CARD_DEFS[inspectedCard].blurb}
                </p>
              </div>
              <button
                type="button"
                className="comic-btn rounded-xl bg-[#d5e0d9] px-5 py-1.5 font-display text-sm font-extrabold text-[#0d0b0e]"
                onClick={() => setInspectedCard(null)}
              >
                Cerrar
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Reverse-Chronological Log Modal */}
      {logOpen && (
        <Modal onClose={() => setLogOpen(false)}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-extrabold text-[#0d0b0e]">
              📜 Registro de combate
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
                    className={`flex items-start gap-1.5 rounded-lg px-2 py-1 ${
                      idx === 0 ? 'bg-white/10 font-extrabold' : 'font-bold opacity-85'
                    } ${badge.color}`}
                  >
                    <span className="shrink-0">{badge.icon}</span>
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
              ? '🤝 Ronda empatada'
              : state.roundWinner === null
                ? 'Fin de ronda'
                : state.mode === 'online' && state.roundWinner === viewer
                  ? '🎉 ¡Has ganado la ronda!'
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
              ? '🤝 Empate'
              : state.winner === null
                ? 'Fin de partida'
                : state.mode === 'online' && state.winner === viewer
                  ? '🏆 ¡Has ganado!'
                  : winnerHeadline(state.players[state.winner].name)}
          </h2>
          {state.mode === 'online' && online?.phase === 'connected' && onRematch && (
            <div className="mt-4">
              {online.rivalRematchReady && !online.myRematchReady && (
                <p className="mb-2 font-display text-xs font-extrabold text-[#8345bd]">
                  🔥 ¡{foe.name} quiere la revancha!
                </p>
              )}
              <button
                type="button"
                disabled={online.myRematchReady}
                className="comic-btn w-full rounded-2xl bg-[#64c845] px-6 py-3 font-display text-base font-extrabold text-[#0d0b0e] disabled:opacity-75"
                onClick={() => {
                  playClick()
                  onRematch()
                }}
              >
                {online.myRematchReady
                  ? `⏳ Esperando a ${foe.name}…`
                  : online.rivalRematchReady
                    ? '🔄 Aceptar revancha'
                    : '🔄 Pedir revancha'}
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
                  🃏 {ownedNounCap(state.players[deckOwner].name, 'mazo de robo')} ({deckCards.length})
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
              🗑️ {ownedNounCap(state.players[discardOwner].name, 'descarte')} (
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

function AccordionHandRow({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  const rowRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = rowRef.current
    if (!el) return

    const updateOverlap = () => {
      const items = Array.from(el.children).filter(
        (node): node is HTMLElement => node instanceof HTMLElement,
      )
      const count = items.length
      if (count <= 1) {
        if (items[0]) items[0].style.marginLeft = '0px'
        return
      }
      const boxW = el.clientWidth
      const cardW = items[0].offsetWidth || 76
      const maxGap = 8
      const rawMl = (boxW - cardW) / (count - 1) - cardW
      const minMl = -cardW * 0.78
      const ml = Math.max(minMl, Math.min(maxGap, rawMl))

      items.forEach((item, idx) => {
        item.style.marginLeft = idx === 0 ? '0px' : `${ml}px`
      })
    }

    updateOverlap()
    const resizeObserver = new ResizeObserver(updateOverlap)
    resizeObserver.observe(el)
    const mutationObserver = new MutationObserver(updateOverlap)
    mutationObserver.observe(el, { childList: true })

    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
    }
  }, [])

  return (
    <div
      ref={rowRef}
      className={`flex w-full items-end justify-center overflow-visible ${className}`}
    >
      {children}
    </div>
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
        <span>⚔️</span>
        <span>{attack}</span>
      </motion.div>
      <motion.div
        key={`def-${defense}`}
        initial={{ scale: 1.35 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className="flex items-center gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#2b7fd4] px-2 py-0.5 font-display text-sm font-extrabold text-white shadow-[2px_2px_0_#0d0b0e] sm:px-2.5 sm:text-base"
      >
        <span>🛡️</span>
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
  handCount,
}: {
  name: string
  lives: number
  maxLives: number
  lifeDelta: { id: number; amount: number } | null
  initiative: boolean
  stood: boolean
  handCount: number
}) {
  return (
    <div className="flex shrink-0 flex-nowrap items-center justify-between gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#d5e0d9] px-2 py-0.5 text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e] sm:rounded-2xl sm:px-2.5 sm:py-1">
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <span className="truncate font-display text-xs font-extrabold sm:text-base">{name}</span>
        {initiative && (
          <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#3f93d6] px-1 py-0.5 font-display text-[9px] font-extrabold leading-none text-white sm:px-1.5 sm:text-[10px]">
            ★<span className="hidden sm:inline"> Inicial</span>
          </span>
        )}
        {stood && (
          <span className="shrink-0 rounded-md border border-[#0d0b0e] bg-[#ff8c3a] px-1 py-0.5 font-display text-[9px] font-extrabold leading-none text-[#0d0b0e] sm:px-1.5 sm:text-[10px]">
            ✋<span className="hidden sm:inline"> Plantado</span>
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Lives value={lives} maxLives={maxLives} delta={lifeDelta} />
        <span className="rounded-md border border-[#0d0b0e]/40 bg-black/10 px-1.5 py-0.5 text-[10px] font-extrabold sm:text-xs">
          🖐️{handCount}
        </span>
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
