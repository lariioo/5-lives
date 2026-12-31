import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CARD_DEFS, cardName } from '../engine/catalog.ts'
import { cardAttack, cardDefense, rawCombatPreview } from '../engine/combat.ts'
import { getLegalTargets } from '../engine/game.ts'
import type { CardId, DualMode, GameAction, GameState, PlayedCard, PlayerId } from '../engine/types.ts'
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
  onAction: (action: GameAction) => void
  onConfirmPrivacy: () => void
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
  if (text.includes('plantado')) return { icon: '✋', color: 'text-[#fde68a]' }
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
  return (
    <div className="relative flex items-center gap-0.5 text-sm sm:gap-1 sm:text-base" aria-label={`${value} vidas`}>
      {Array.from({ length: totalSlots }, (_, index) => {
        const alive = index < Math.max(0, value)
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
      })}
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
  onAction,
  onConfirmPrivacy,
  onRules,
  onOpenArt,
  onBotPauseChange,
  onExit,
}: GameScreenProps) {
  const [discardOwner, setDiscardOwner] = useState<PlayerId | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [inspectedCard, setInspectedCard] = useState<CardId | null>(null)
  const [selectedHandUids, setSelectedHandUids] = useState<string[]>([])
  const [previewHandUid, setPreviewHandUid] = useState<string | null>(null)
  const [hoveredCard, setHoveredCard] = useState<{
    uid: string
    defId: CardId
    rect: { left: number; top: number; width: number; height: number }
    magoBonus?: number
    dualMode?: DualMode | null
    blocked?: boolean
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

  const previewHandCard = useMemo(
    () => (previewHandUid ? me.hand.find((c) => c.uid === previewHandUid) ?? null : null),
    [me.hand, previewHandUid],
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

  const clearCardHover = useCallback((uid: string) => {
    setHoveredCard((current) => (current?.uid === uid ? null : current))
  }, [])

  // Clear hover preview & prune hand selection whenever game state updates
  useEffect(() => {
    setHoveredCard(null)
    const handUids = new Set(state.players[viewer].hand.map((c) => c.uid))
    const slots = Math.max(0, state.maxCardsPerAssault - state.players[viewer].table.length)
    setSelectedHandUids((current) =>
      current.filter((uid) => handUids.has(uid)).slice(0, slots),
    )
    setPreviewHandUid((current) => (current && handUids.has(current) ? current : null))
  }, [state, viewer])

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
            (l) => l.text.includes('Araña de') || l.text.includes('Muerte juega'),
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
          triggerCardEffect(item.uid, 'trigger', '👁️ ¡FANTASMA!', 'purple', 1100)
          showToast(`👁️ ${state.players[item.player].name} juega Fantasma`, 'purple')
        } else if (item.player !== viewer) {
          triggerCardEffect(item.uid, 'trigger', '¡BAJADA!', 'gold', 850)
          showToast(`🃏 ${state.players[item.player].name} baja 1 carta`, 'gold', 1200)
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
            detail: `${cardName(revealed.played.card.defId)} de ${state.players[revealed.player].name} queda al descubierto.`,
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
        if (logEntry.text.includes('Calamar de') && logEntry.text.includes('devuelve')) {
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
        } else if (logEntry.text.includes('Muerte de') && logEntry.text.includes('no hace nada')) {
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
        if (logEntry.text.includes('Araña de') && logEntry.text.includes('juega')) {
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
        } else if (logEntry.text.includes('Araña de') && logEntry.text.includes('no encuentra')) {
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
        if (logEntry.text.includes('Ladrón de') && logEntry.text.includes('roba 1 carta')) {
          const thiefId: PlayerId = logEntry.text.includes(`Ladrón de ${state.players[0].name}`)
            ? 0
            : 1
          const victimId: PlayerId = thiefId === 0 ? 1 : 0
          const prevVictimUids = new Set(prev.players[victimId].hand.map((c) => c.uid))
          const stolenCard = state.players[thiefId].hand.find((c) => prevVictimUids.has(c.uid))
          const ladronOnTable = Array.from(nextTableMap.entries()).find(
            ([, e]) => e.played.card.defId === 'ladron' && e.player === thiefId,
          )

          const canRevealStolen = state.mode === 'bot' && Boolean(stolenCard)
          const title =
            thiefId === viewer
              ? '¡Tu Ladrón roba una carta!'
              : `¡Ladrón de ${state.players[thiefId].name} te roba!`
          const detail =
            canRevealStolen && stolenCard
              ? thiefId === viewer
                ? `Robaste ${cardName(stolenCard.defId)} de la mano rival y ya está en tu mano.`
                : `${state.players[thiefId].name} te quitó ${cardName(stolenCard.defId)} de la mano.`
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
        } else if (logEntry.text.includes('Ladrón de') && logEntry.text.includes('no encuentra')) {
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
            detail: `${cardName(entry.played.card.defId)} de ${state.players[entry.player].name} gana +1.`,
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
        if (logEntry.text.includes('Mago de') && logEntry.text.includes('no tiene cartas básicas')) {
          const magoOwner: PlayerId = logEntry.text.includes(`Mago de ${state.players[0].name}`)
            ? 0
            : 1
          const magoCard = Array.from(nextTableMap.entries()).find(
            ([, e]) => e.played.card.defId === 'mago' && e.player === magoOwner,
          )
          queued.push({
            id: nextId(),
            icon: '⚠️',
            title: 'Mago sin efecto',
            detail: `${state.players[magoOwner].name} no tenía ninguna carta básica propia en mesa.`,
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
            detail: `${state.players[entry.player].name} la juega como ${mode === 'attack' ? 'ataque' : 'defensa'}.`,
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
            detail: `${cardName(entry.played.card.defId)} de ${state.players[entry.player].name} queda anulada en ataque.`,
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
        if (logEntry.text.includes('Esqueleto de') && logEntry.text.includes('no tiene ataques')) {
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
          showToast(`✋ ${state.players[pid].name} se planta`, 'gold', 1300)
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
                  ? `💥 ${state.players[0].name} recibe ${dmg0} de daño`
                  : `💥 ${state.players[1].name} recibe ${dmg1} de daño`,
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
          showToast(`🧚 Hada cura +1 vida a ${state.players[step.owner].name}`, 'heal', 1500)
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
  const latestLog = state.log[state.log.length - 1]
  const latestBadge = latestLog ? logBadge(latestLog.text) : null

  const turnStatusText = (() => {
    if (activeEvent) return `${activeEvent.icon} ${activeEvent.title}`
    if (state.phase === 'combat') {
      return combatRunning ? '⚔️ Resolviendo combate…' : '✅ Combate listo'
    }
    if (state.mode === 'bot' && acting === 1) {
      return state.pending ? `🤖 Bot: ${phaseLabel(state)}` : '🤖 Turno del Bot…'
    }
    if (myTurn) {
      if (state.pending) return phaseLabel(state)
      return `🟢 Tu turno (${me.table.length}/${state.maxCardsPerAssault})`
    }
    return '⏳ Esperando al rival…'
  })()

  const canStandNow =
    myTurn &&
    (state.phase === 'placement' || state.phase === 'fantasma') &&
    !state.pending &&
    !me.stood

  const canPlayFromHand = canStandNow && remainingSlots > 0

  const toggleHandCard = useCallback(
    (uid: string) => {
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
        const next = selectedHandUids.filter((id) => id !== uid)
        setSelectedHandUids(next)
        setPreviewHandUid((curr) => (curr === uid ? (next[next.length - 1] ?? null) : curr))
        return
      }
      if (selectedHandUids.length >= remainingSlots) {
        playClick()
        setPreviewHandUid(uid)
        showToast(
          `Máximo ${state.maxCardsPerAssault} cartas por asalto (${me.table.length} en mesa + ${selectedHandUids.length} marcadas)`,
          'gold',
          1500,
        )
        return
      }
      playScoreTick(selectedHandUids.length, 'special')
      setSelectedHandUids([...selectedHandUids, uid])
      setPreviewHandUid(uid)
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
    setPreviewHandUid(null)
  }, [selectedHandUids, canPlayFromHand, onAction, viewer])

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
          <span className="comic-box-sm -rotate-1 rounded-xl bg-[#3f93d6] px-2.5 py-1 font-display text-sm font-extrabold leading-none text-white sm:text-xl">
            5 LIVES
          </span>
          <span className="comic-box-sm rounded-xl bg-[#d5e0d9] px-2 py-1 font-display text-[11px] font-extrabold leading-none text-[#0d0b0e] sm:text-xs">
            Asalto {state.assault}
          </span>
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
        <section className="dungeon-mat landscape-mat landscape-order-1 flex min-h-0 flex-1 flex-col justify-between rounded-2xl p-2 sm:rounded-3xl sm:p-2.5">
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
                  onHoverChange={(over, rect) =>
                    over && rect
                      ? setHoveredCard({ uid: card.uid, defId: card.defId, rect })
                      : clearCardHover(card.uid)
                  }
                  onClick={() => setInspectedCard(card.defId)}
                />
              ))}
            </div>
          )}
          <div className="landscape-table-row mt-1 grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 py-0.5 sm:gap-3">
            <DrawDeckPile count={foe.deck.length} pulseDelta={deckPulses[rival]} />
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5">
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
                      onHoverChange={(over, rect) =>
                        over && isVisible && rect
                          ? setHoveredCard({
                              uid: played.card.uid,
                              defId: played.card.defId,
                              rect,
                              magoBonus: played.magoBonus,
                              dualMode: played.dualMode,
                              blocked: played.blocked,
                            })
                          : clearCardHover(played.card.uid)
                      }
                      onClick={
                        isTarget
                          ? () =>
                              onAction({
                                type: 'CHOOSE_TARGET',
                                player: viewer,
                                uid: played.card.uid,
                              })
                          : isVisible
                            ? () => {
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
                setDiscardOwner(rival)
              }}
              onHoverTop={(top, rect) =>
                top && rect
                  ? setHoveredCard({ uid: `disc-${top.uid}`, defId: top.defId, rect })
                  : setHoveredCard((curr) => (curr?.uid.startsWith('disc-') ? null : curr))
              }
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
          /* Live Placement ATK/DEF Counter Bar */
          <div className="comic-box-sm landscape-span-2 landscape-order-3 flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-2xl bg-[#26202a] px-2.5 py-1.5">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="font-display text-[11px] font-extrabold tracking-wide text-[#d5e0d9] sm:text-xs">
                TU MESA ({me.table.length}
                {selectedHandUids.length > 0 ? `+${selectedHandUids.length}` : ''}/
                {state.maxCardsPerAssault})
              </span>
              <motion.span
                key={`my-atk-${placementStats.minAtk}-${placementStats.maxAtk}`}
                initial={{ scale: 1.25 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#dc382e] px-2.5 py-0.5 font-display text-sm font-extrabold text-white shadow-[2px_2px_0_#0d0b0e]"
              >
                ⚔️ {formatStatRange(placementStats.minAtk, placementStats.maxAtk)}
              </motion.span>
              <motion.span
                key={`my-def-${placementStats.minDef}-${placementStats.maxDef}`}
                initial={{ scale: 1.25 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-xl border-2 border-[#0d0b0e] bg-[#2b7fd4] px-2.5 py-0.5 font-display text-sm font-extrabold text-white shadow-[2px_2px_0_#0d0b0e]"
              >
                🛡️ {formatStatRange(placementStats.minDef, placementStats.maxDef)}
              </motion.span>
            </div>

            <div className="flex flex-wrap items-center gap-1 text-[10px] font-extrabold sm:text-[11px]">
              {placementStats.dualPool > 0 && (
                <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#8345bd] px-2 py-0.5 text-white">
                  ⚡ +{placementStats.dualPool} a elegir
                </span>
              )}
              {placementStats.magoCount > 0 && placementStats.magoHasTarget && (
                <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#ff8c3a] px-2 py-0.5 text-[#0d0b0e]">
                  🧙 +{placementStats.magoCount}{' '}
                  {placementStats.basicAttackCount > 0 && placementStats.basicDefenseCount > 0
                    ? 'a elegir'
                    : 'incluido'}
                </span>
              )}
              {placementStats.gusanoCount > 0 && (
                <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#dc382e] px-2 py-0.5 text-white">
                  🪱 -{placementStats.gusanoCount} 🛡️
                </span>
              )}
              {placementStats.hadaCount > 0 && (
                <span className="rounded-lg border-2 border-[#0d0b0e] bg-[#64c845] px-2 py-0.5 text-[#0d0b0e]">
                  🧚 +{placementStats.hadaCount} ❤️
                </span>
              )}
            </div>
          </div>
        )}

        {/* Proactive Mago without basic warning */}
        <AnimatePresence>
          {placing && placementStats.magoWarning && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="comic-box-sm landscape-span-2 landscape-order-4 rounded-xl bg-[#ff8c3a] px-3 py-1.5 text-center text-xs font-extrabold text-[#0d0b0e]"
            >
              ⚠️ Tienes un <strong>Mago</strong> sin carta básica propia en mesa.{' '}
              {placementStats.magoCanFixFromHand
                ? 'Baja una carta básica antes de plantarte o no potenciará nada.'
                : 'No tendrá efecto sin básica.'}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Your Dungeon Mat */}
        <section className="dungeon-mat landscape-mat landscape-order-2 flex min-h-0 flex-1 flex-col justify-between rounded-2xl p-2 sm:rounded-3xl sm:p-2.5">
          <div className="landscape-table-row grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 py-0.5 sm:gap-3">
            <DrawDeckPile count={me.deck.length} pulseDelta={deckPulses[viewer]} />
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5">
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
                      onHoverChange={(over, rect) =>
                        over && rect
                          ? setHoveredCard({
                              uid: played.card.uid,
                              defId: played.card.defId,
                              rect,
                              magoBonus: played.magoBonus,
                              dualMode: played.dualMode,
                              blocked: played.blocked,
                            })
                          : clearCardHover(played.card.uid)
                      }
                      onClick={
                        isTarget
                          ? () =>
                              onAction({
                                type: 'CHOOSE_TARGET',
                                player: viewer,
                                uid: played.card.uid,
                              })
                          : () => {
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
                setDiscardOwner(viewer)
              }}
              onHoverTop={(top, rect) =>
                top && rect
                  ? setHoveredCard({ uid: `disc-${top.uid}`, defId: top.defId, rect })
                  : setHoveredCard((curr) => (curr?.uid.startsWith('disc-') ? null : curr))
              }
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

        {/* Compact Tappable Latest Action Ticker (mobile/tablet only; desktop has sidebar!) */}
        {latestLog && latestBadge && (
          <button
            type="button"
            onClick={() => {
              playClick()
              setLogOpen(true)
            }}
            className="landscape-hide flex shrink-0 items-center justify-between gap-2 rounded-xl border-2 border-[#0d0b0e] bg-[#1e1924]/90 px-2.5 py-1 text-left text-[11px] font-bold hover:bg-[#2a2332] lg:hidden"
          >
            <span className={`truncate ${latestBadge.color}`}>
              {latestBadge.icon} {latestLog.text}
            </span>
            <span className="shrink-0 font-display text-[10px] font-extrabold text-[#d5e0d9]/75">
              Ver ▾
            </span>
          </button>
        )}
          </main>

          {/* Zero-Scroll Bottom Action Controls + Hand Dock */}
          <footer className="landscape-dock z-30 w-full shrink-0 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#1b1721]/95 px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-6px_20px_rgba(0,0,0,0.45)] backdrop-blur-sm sm:rounded-3xl sm:px-3.5 sm:pt-2">
        {/* Contextual Thumb Action Bar */}
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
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
                    setPreviewHandUid(null)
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
                      setPreviewHandUid(null)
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
          <div className="mb-1.5 grid grid-cols-2 gap-2">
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

        {/* Thumb-Friendly Scrollable / Fanned Hand (touch-pan-x prevents page scroll!) */}
        <div className="landscape-hand-scroll no-scrollbar w-full touch-pan-x overflow-x-auto px-2 pb-1 pt-5 sm:pt-6">
          <div
            className={`mx-auto flex w-max items-end ${
              me.hand.length >= 9
                ? 'gap-1.5 sm:gap-0 sm:-space-x-3 md:-space-x-2'
                : me.hand.length >= 7
                  ? 'gap-1.5 sm:gap-1'
                  : 'gap-2 sm:gap-2.5'
            }`}
          >
            <AnimatePresence mode="popLayout">
              {me.hand.map((card, index) => {
                const selectionIndex = selectedHandUids.indexOf(card.uid)
                const isSelected = selectionIndex >= 0
                const mid = (me.hand.length - 1) / 2
                const offset = index - mid
                const fanAngle = isSelected ? 0 : Math.max(-5, Math.min(5, offset * 1.3))
                const fanY = isSelected ? -16 : Math.min(6, Math.abs(offset) * 1.2)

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
                    selected={isSelected}
                    selectionOrder={isSelected ? selectionIndex + 1 : null}
                    dimmed={!canPlayFromHand && !isSelected}
                    warningBadge={magoHandWarning}
                    vfx={cardVfx[card.uid] ?? null}
                    callout={cardCallouts[card.uid] ?? null}
                    fanAngle={fanAngle}
                    fanY={fanY}
                    onHoverChange={(over, rect) =>
                      over && rect
                        ? setHoveredCard({ uid: card.uid, defId: card.defId, rect })
                        : clearCardHover(card.uid)
                    }
                    onClick={() => toggleHandCard(card.uid)}
                  />
                )
              })}
            </AnimatePresence>
          </div>
        </div>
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

      {/* Non-blocking Mobile Preview of last-tapped hand card (lets you keep marking more cards!) */}
      <AnimatePresence>
        {previewHandCard && !hoveredCard && !inspectedCard && !activeEvent && (
          <motion.div
            key={previewHandCard.uid}
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 6 }}
            transition={{ type: 'spring', stiffness: 460, damping: 26 }}
            className="pointer-events-none fixed inset-x-0 top-12 z-40 flex justify-center px-3 sm:hidden"
          >
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#1e1924]/95 p-2 shadow-[0_14px_32px_rgba(0,0,0,0.75)] backdrop-blur-sm">
              <div
                onClick={() => setInspectedCard(previewHandCard.defId)}
                className="cursor-pointer"
              >
                <CardView defId={previewHandCard.defId} compact />
              </div>
              <div className="min-w-0 max-w-[11rem] text-left">
                <p className="font-display text-xs font-extrabold text-[#ffe066]">
                  {CARD_DEFS[previewHandCard.defId].name}
                </p>
                <p className="mt-0.5 text-[11px] font-bold leading-snug text-[#e8f0eb]">
                  {CARD_DEFS[previewHandCard.defId].blurb}
                </p>
                <p className="mt-1 text-[10px] font-bold text-[#d5e0d9]/70">
                  Toca la carta para zoom
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewHandUid(null)}
                className="comic-btn self-start rounded-lg bg-[#d5e0d9] px-2 py-0.5 font-display text-[10px] font-extrabold text-[#0d0b0e]"
                title="Ocultar vista previa"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Assault Summary & Continue CTA (never overflows 100dvh!) */}
      <AnimatePresence>
        {state.phase === 'combat' &&
          state.lastCombat &&
          combatFinished &&
          (state.mode === 'local' || viewer === 0) && (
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

      {/* Floating Muerte Discard Picker (never overflows 100dvh!) */}
      <AnimatePresence>
        {state.pending?.type === 'muerte' && myTurn && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94 }}
            className="fixed inset-x-3 top-1/2 z-40 mx-auto max-w-lg -translate-y-1/2"
          >
            <div className="stone-plaque rounded-3xl p-4 shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
              <p className="font-display text-sm font-extrabold text-[#8345bd] sm:text-base">
                💀 Muerte: elige una carta de tu descarte para jugarla
              </p>
              <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto pb-1 pt-2">
                {me.discard.map((card) => (
                  <CardView
                    key={card.uid}
                    defId={card.defId}
                    compact
                    selected
                    onHoverChange={(over, rect) =>
                      over && rect
                        ? setHoveredCard({ uid: card.uid, defId: card.defId, rect })
                        : clearCardHover(card.uid)
                    }
                    onClick={() =>
                      onAction({ type: 'CHOOSE_DISCARD', player: viewer, uid: card.uid })
                    }
                  />
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Balatro-style Floating Hover Card Magnifier — anchored directly over the hovered card! */}
      <AnimatePresence>
        {hoveredCard && !inspectedCard && (() => {
          const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
          const vh = typeof window !== 'undefined' ? window.innerHeight : 800
          const previewW = 224
          const previewH = 360
          const centerX = hoveredCard.rect.left + hoveredCard.rect.width / 2
          const left = Math.max(12, Math.min(vw - previewW - 12, centerX - previewW / 2))
          const isLowerHalf = hoveredCard.rect.top + hoveredCard.rect.height / 2 > vh * 0.52
          const rawTop = isLowerHalf
            ? hoveredCard.rect.top + hoveredCard.rect.height - previewH + 6
            : hoveredCard.rect.top - 8
          const top = Math.max(12, Math.min(vh - previewH - 12, rawTop))

          return (
            <motion.div
              key={hoveredCard.uid}
              initial={{ opacity: 0, scale: 0.72 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: 'spring', stiffness: 520, damping: 28 }}
              style={{ left, top, width: previewW }}
              className="pointer-events-none fixed z-50 hidden flex-col items-center gap-1.5 sm:flex"
            >
              <CardView
                defId={hoveredCard.defId}
                large
                magoBonus={hoveredCard.magoBonus}
                dualMode={hoveredCard.dualMode}
                blocked={hoveredCard.blocked}
              />
              <div className="stone-plaque w-full rounded-2xl px-3 py-1.5 text-center">
                <p className="font-display text-xs font-extrabold text-[#0d0b0e] sm:text-sm">
                  {CARD_DEFS[hoveredCard.defId].name}
                </p>
                <p className="mt-0.5 text-[11px] font-bold leading-snug text-[#26202a]">
                  {CARD_DEFS[hoveredCard.defId].blurb}
                </p>
                {hoveredCard.magoBonus ? (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#b45309]">
                    ✨ Potenciada +{hoveredCard.magoBonus} por Mago
                  </p>
                ) : null}
                {hoveredCard.blocked ? (
                  <p className="mt-0.5 text-[10px] font-extrabold text-[#dc382e]">
                    ☠️ Ataque bloqueado por Esqueleto
                  </p>
                ) : null}
              </div>
            </motion.div>
          )
        })()}
      </AnimatePresence>

      {/* Card Zoom Lightbox (tap fallback on touch/mobile!) */}
      <AnimatePresence>
        {inspectedCard && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
            onClick={() => setInspectedCard(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.85, rotate: -3 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.88 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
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
          </div>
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
          <h2 className="mt-2 font-display text-3xl font-extrabold text-[#0d0b0e]">Fin de ronda</h2>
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
                ? 'Fin'
                : `🏆 Gana ${state.players[state.winner].name}`}
          </h2>
          <button
            type="button"
            className="comic-btn mt-5 w-full rounded-2xl bg-[#dc382e] px-6 py-3 font-display text-base font-extrabold text-white"
            onClick={() => {
              playClick()
              onExit()
            }}
          >
            Volver al menú
          </button>
        </Modal>
      )}

      {/* Discard Viewer Modal */}
      {discardOwner !== null && (
        <Modal onClose={() => setDiscardOwner(null)}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-extrabold text-[#0d0b0e]">
              🗑️ Descarte de {state.players[discardOwner].name}
            </h2>
            <button
              type="button"
              className="comic-btn rounded-xl bg-[#26202a] px-3 py-1 font-display text-xs font-extrabold text-white"
              onClick={() => {
                playClick()
                setDiscardOwner(null)
              }}
            >
              Cerrar
            </button>
          </div>
          <div className="flex max-h-72 flex-wrap justify-center gap-2.5 overflow-y-auto py-1">
            {state.players[discardOwner].discard.length === 0 && (
              <p className="py-4 text-sm font-bold text-[#3b323b]">El descarte está vacío.</p>
            )}
            {state.players[discardOwner].discard.map((card) => (
              <CardView
                key={card.uid}
                defId={card.defId}
                compact
                onClick={() => {
                  setDiscardOwner(null)
                  setInspectedCard(card.defId)
                }}
              />
            ))}
          </div>
        </Modal>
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
    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border-2 border-[#0d0b0e] bg-[#d5e0d9] px-2.5 py-1 text-[#0d0b0e] shadow-[3px_3px_0_#0d0b0e]">
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span className="font-display text-sm font-extrabold sm:text-base">{name}</span>
        {initiative && (
          <span className="rounded-md border border-[#0d0b0e] bg-[#3f93d6] px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none text-white">
            ★ Inicial
          </span>
        )}
        {stood && (
          <span className="rounded-md border border-[#0d0b0e] bg-[#ff8c3a] px-1.5 py-0.5 font-display text-[10px] font-extrabold leading-none text-[#0d0b0e]">
            ✋ Plantado
          </span>
        )}
        <Lives value={lives} maxLives={maxLives} delta={lifeDelta} />
      </div>
      <span className="rounded-lg border border-[#0d0b0e]/40 bg-black/10 px-2 py-0.5 text-[11px] font-extrabold sm:text-xs">
        🖐️ {handCount}
      </span>
    </div>
  )
}

function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        className="stone-plaque w-full max-w-md rounded-3xl p-5 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </div>
  )
}
