import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CARD_DEFS, cardName } from '../engine/catalog.ts'
import { cardAttack, cardDefense, rawCombatPreview } from '../engine/combat.ts'
import { getLegalTargets } from '../engine/game.ts'
import type { CardId, GameAction, GameState, PlayedCard, PlayerId } from '../engine/types.ts'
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
  if (state.pending?.type === 'fantasma') return '👁️ Fantasma: revela una carta rival boca abajo'
  if (state.pending?.type === 'fuego') return '🔥 Fuego: elige una carta rival para anularla'
  if (state.pending?.type === 'calamar') return '🦑 Calamar: devuelve una carta de la mesa a su mano'
  if (state.pending?.type === 'muerte') return '💀 Muerte: elige una carta de tu descarte para jugarla'
  if (state.pending?.type === 'mago') return '🧙 Mago: elige una carta básica propia para darle +1'
  if (state.pending?.type === 'dual') return '⚡ Carta dual: elige si actúa como ataque o defensa'
  if (state.pending?.type === 'esqueleto') return '☠️ Esqueleto: elige un ataque rival para bloquearlo'
  if (state.phase === 'placement' || state.phase === 'fantasma') return `Asalto ${state.assault} · Colocación`
  if (state.phase === 'combat') return `Asalto ${state.assault} · Combate`
  if (state.phase === 'maintenance') return 'Mantenimiento'
  if (state.phase === 'round_over') return 'Fin de ronda'
  if (state.phase === 'game_over') return 'Fin de partida'
  return `Asalto ${state.assault} · Resolución de especiales`
}

function phaseStageIndex(state: GameState): 0 | 1 | 2 {
  if (state.phase === 'placement' || state.phase === 'fantasma') return 0
  if (state.phase === 'combat' || state.phase === 'maintenance' || state.phase === 'round_over' || state.phase === 'game_over') {
    return 2
  }
  return 1
}

function bannerClasses(tone: CalloutTone): string {
  switch (tone) {
    case 'attack':
      return 'border-[#ff9a94] bg-[#c9342c]/95 text-white'
    case 'defense':
      return 'border-[#9ec6ff] bg-[#2159bd]/95 text-white'
    case 'fire':
      return 'border-[#ffe29a] bg-gradient-to-r from-[#d9381e] to-[#eb7a1c] text-white'
    case 'purple':
      return 'border-[#dfc2ff] bg-[#6e2eb0]/95 text-white'
    case 'heal':
      return 'border-[#a7f3d0] bg-[#169c4c]/95 text-white'
    case 'block':
      return 'border-[#ff8780] bg-[#261818]/95 text-[#ffada8]'
    case 'gold':
    default:
      return 'border-[#fff2b8] bg-[#e0a825]/95 text-[#2a1b12]'
  }
}

function logBadge(text: string): { icon: string; color: string } {
  if (text.includes('Fuego')) return { icon: '🔥', color: 'text-[#ffb380]' }
  if (text.includes('Calamar')) return { icon: '🦑', color: 'text-[#d8b4fe]' }
  if (text.includes('Araña')) return { icon: '🕷️', color: 'text-[#d8b4fe]' }
  if (text.includes('Ladrón')) return { icon: '🦹', color: 'text-[#f0abfc]' }
  if (text.includes('Mago')) return { icon: '🧙', color: 'text-[#fde047]' }
  if (text.includes('Muerte')) return { icon: '💀', color: 'text-[#d8b4fe]' }
  if (text.includes('Fantasma')) return { icon: '👁️', color: 'text-[#c4b5fd]' }
  if (text.includes('Esqueleto')) return { icon: '☠️', color: 'text-[#fca5a5]' }
  if (text.includes('Gusano')) return { icon: '🪱', color: 'text-[#fda4af]' }
  if (text.includes('Hada')) return { icon: '🧚', color: 'text-[#86efac]' }
  if (text.includes('Daño recibido') || text.includes('Vidas:')) return { icon: '⚔️', color: 'text-[#fca5a5]' }
  if (text.includes('Se revelan')) return { icon: '✨', color: 'text-[#fde047]' }
  if (text.includes('plantado')) return { icon: '✋', color: 'text-[#fde68a]' }
  return { icon: '•', color: 'text-white/80' }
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
    <div className="relative flex items-center gap-1 text-lg" aria-label={`${value} vidas`}>
      {Array.from({ length: totalSlots }, (_, index) => {
        const alive = index < Math.max(0, value)
        return (
          <motion.span
            key={index}
            animate={
              alive
                ? { scale: [1, 1.25, 1], opacity: 1 }
                : { scale: 0.78, opacity: 0.22 }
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
            animate={{ opacity: 1, y: -14, scale: 1.15 }}
            exit={{ opacity: 0, y: -28, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 18 }}
            className={`pointer-events-none ml-1 rounded-full border px-2 py-0.5 font-display text-xs font-extrabold shadow-lg ${
              delta.amount < 0
                ? 'border-[#ffc9c5] bg-[#d63b33] text-white'
                : 'border-[#bbf7d0] bg-[#16a34a] text-white'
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

  const placementStats = useMemo(
    () => computePlacementStats(me.table, me.hand, state.maxCardsPerAssault),
    [me.table, me.hand, state.maxCardsPerAssault],
  )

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

  // Pause Bot while sequential resolution spotlight is playing so the player sees every step
  useEffect(() => {
    onBotPauseChange(spotlightBusy)
  }, [spotlightBusy, onBotPauseChange])

  useEffect(() => {
    return () => {
      onBotPauseChange(false)
      if (eventTimerRef.current !== null) window.clearTimeout(eventTimerRef.current)
    }
  }, [onBotPauseChange])

  // Drive the sequential event queue one spotlight beat at a time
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

  // Action diff -> sequential events & immediate placement feedback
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
      // 1. Placement plays (non-blocking crisp feedback!)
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
          showToast(`👁️ ${state.players[item.player].name} juega Fantasma boca arriba`, 'purple')
        } else if (item.player !== viewer) {
          triggerCardEffect(item.uid, 'trigger', '¡BAJADA!', 'gold', 850)
          showToast(`🃏 ${state.players[item.player].name} baja 1 carta boca abajo`, 'gold', 1300)
        } else {
          triggerCardEffect(item.uid, 'trigger', '¡JUGADA!', 'gold', 650)
        }
      }

      // 2. Cards flipped face-up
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
          detail: 'Empieza la fase de efectos especiales por orden de jerarquía.',
          tone: 'gold',
          duration: 1050,
          sound: () => {
            const count = Math.max(1, flippedUids.length)
            for (let i = 0; i < count; i += 1) playFlip(i * 0.065)
          },
        })
      }

      // 3. Fuego (burn or no target)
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
            duration: 1100,
            sound: () => playClick(),
          })
        }
      }

      // 4. Calamar (bounce)
      for (const logEntry of newLogs) {
        if (logEntry.text.includes('Calamar de') && logEntry.text.includes('devuelve')) {
          const bounced = removedFromTable.find(
            (r) => logEntry.text.includes(cardName(r.played.card.defId)),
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

      // 5. Muerte (resurrect or empty discard)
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
            duration: 1450,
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
            duration: 1150,
            sound: () => playClick(),
          })
        }
      }

      // 6. Araña (draw from deck & play onto table, or no cards)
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
            duration: 1550,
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
            duration: 1150,
            sound: () => playClick(),
          })
        }
      }

      // 7. Ladrón (steal from rival hand — show exact card in Bot mode!)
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
                ? `Robaste ${cardName(stolenCard.defId)} de la mano de ${state.players[victimId].name} y ya está en tu mano.`
                : `${state.players[thiefId].name} se llevó ${cardName(stolenCard.defId)} de tu mano.`
              : logEntry.text

          queued.push({
            id: nextId(),
            icon: '🦹',
            title,
            detail,
            tone: thiefId === viewer ? 'purple' : 'attack',
            duration: 1700,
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
            duration: 1150,
            sound: () => playClick(),
          })
        }
      }

      // 8. Mago (buff OR explicit no-basic warning!)
      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && entry.played.magoBonus > old.played.magoBonus) {
          queued.push({
            id: nextId(),
            icon: '🧙',
            title: '¡Mago potencia +1!',
            detail: `${cardName(entry.played.card.defId)} de ${state.players[entry.player].name} gana +1.`,
            tone: 'gold',
            duration: 1350,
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
            detail: `${state.players[magoOwner].name} no tenía ninguna carta básica propia en mesa para potenciar.`,
            tone: 'gold',
            duration: 1550,
            cardPreviewId: 'mago',
            targetUid: magoCard?.[0],
            vfx: 'trigger',
            callout: '💨 SIN BÁSICA',
            sound: () => playClick(),
          })
        }
      }

      // 9. Dual choice (Conejo / Minotauro)
      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && old.played.dualMode === null && entry.played.dualMode !== null) {
          const mode = entry.played.dualMode
          queued.push({
            id: nextId(),
            icon: mode === 'attack' ? '⚔️' : '🛡️',
            title: `${cardName(entry.played.card.defId)} elige ${mode === 'attack' ? 'Ataque' : 'Defensa'}`,
            detail: `${state.players[entry.player].name} usa ${cardName(entry.played.card.defId)} como ${mode === 'attack' ? 'ataque' : 'defensa'}.`,
            tone: mode,
            duration: 1050,
            cardPreviewId: entry.played.card.defId,
            targetUid: uid,
            vfx: mode,
            callout: mode === 'attack' ? '⚔️ ¡ATAQUE!' : '🛡️ ¡DEFENSA!',
            sound: () => playScoreTick(2, mode),
          })
        }
      }

      // 10. Esqueleto (block or no rival attacks)
      for (const [uid, entry] of nextTableMap) {
        const old = prevTableMap.get(uid)
        if (old && !old.played.blocked && entry.played.blocked) {
          queued.push({
            id: nextId(),
            icon: '☠️',
            title: '¡Esqueleto bloquea un ataque!',
            detail: `${cardName(entry.played.card.defId)} de ${state.players[entry.player].name} queda anulada en ataque.`,
            tone: 'block',
            duration: 1400,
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
            duration: 1100,
            sound: () => playClick(),
          })
        }
      }

      // 11. Player stood during placement
      for (const pid of [0, 1] as PlayerId[]) {
        if (!prev.players[pid].stood && state.players[pid].stood && state.phase === 'placement') {
          playClick()
          showToast(`✋ ${state.players[pid].name} se planta`, 'gold', 1400)
        }
      }
    }

    if (queued.length > 0) {
      setEventQueue((existing) => [...existing, ...queued])
    }

    // Game Over fanfare
    if (prev.phase !== 'game_over' && state.phase === 'game_over') {
      if (state.winner === viewer || (state.mode === 'local' && state.winner !== 'draw')) {
        playVictory()
      } else if (state.winner !== 'draw') {
        playDefeat()
      }
    }
  }, [state, viewer, showToast, triggerCardEffect])

  // Clear pending combat timers helper
  const clearCombatTimers = useCallback(() => {
    for (const t of combatTimersRef.current) window.clearTimeout(t)
    combatTimersRef.current = []
  }, [])

  // Skip combat cascade immediately to final state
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

  // Reset combat display immediately when entering/leaving combat
  useEffect(() => {
    if (state.phase !== 'combat' || !state.lastCombat) {
      clearCombatTimers()
      setCombatRunning(false)
      setCombatFinished(false)
      setCombatLives(null)
      setClashPulse(false)
      return
    }
    // Keep lives at livesBefore while any pre-combat spotlight (e.g. Araña/Ladrón/Mago) finishes
    setCombatAtk([0, 0])
    setCombatRawDef([0, 0])
    setCombatGusanoBreak([0, 0])
    setCombatLives([state.lastCombat.sides[0].livesBefore, state.lastCombat.sides[1].livesBefore])
    setCombatFinished(false)
  }, [state.phase, state.assault, state.round, state.lastCombat, clearCombatTimers])

  // Balatro-style Combat Resolution Cascade — waits cleanly until spotlight queue finishes!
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
          className="w-full max-w-md rounded-[2rem] border-4 border-[#e0a825] bg-[#fff6e8] p-8 text-center text-[#2a1b12] shadow-2xl"
        >
          <p className="font-display text-sm tracking-[0.25em] text-[#7a3db8]">PAUSA DE PRIVACIDAD</p>
          <h2 className="mt-2 font-display text-4xl">Turno de {state.players[privacyFor].name}</h2>
          <p className="mt-3">Pulsa para ver la mano. El otro jugador no debe mirar.</p>
          <button
            className="mt-6 rounded-full bg-[#d6453d] px-6 py-3 font-display text-lg text-white shadow-lg transition hover:scale-105"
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
      return combatRunning ? '⚔️ Resolviendo combate carta a carta…' : '✅ Combate resuelto · Pulsa Continuar'
    }
    if (state.mode === 'bot' && acting === 1) {
      if (state.pending) return `🤖 Bot resolviendo: ${phaseLabel(state)}`
      return '🤖 Turno del Bot · Está decidiendo qué jugar…'
    }
    if (myTurn) {
      if (state.pending) return `⚡ Tu decisión: ${phaseLabel(state)}`
      return `🟢 Tu turno · Baja una carta (${me.table.length}/${state.maxCardsPerAssault}) o plántate`
    }
    return '⏳ Esperando al rival…'
  })()

  return (
    <motion.div
      animate={shakeControls}
      className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-3 px-3 py-3 sm:px-5"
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
                  ? 'radial-gradient(circle, transparent 40%, rgba(220,38,38,0.55) 100%)'
                  : flashTone === 'fire'
                    ? 'radial-gradient(circle, transparent 35%, rgba(255,115,24,0.55) 100%)'
                    : flashTone === 'heal'
                      ? 'radial-gradient(circle, transparent 45%, rgba(34,197,94,0.4) 100%)'
                      : 'radial-gradient(circle, transparent 45%, rgba(59,130,246,0.4) 100%)',
            }}
          />
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-3xl tracking-tight drop-shadow">5 LIVES</h1>
          <span className="rounded-full border border-white/15 bg-black/35 px-2.5 py-0.5 text-xs font-extrabold text-[#f6c94c]">
            Asalto {state.assault}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {state.expansions.bestOf3 && (
            <span className="rounded-full border border-white/15 bg-black/35 px-3 py-1 text-sm font-bold">
              Puntos {state.scores[0]}-{state.scores[1]}
            </span>
          )}
          <button
            type="button"
            onClick={toggleSound}
            title={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className="rounded-full bg-black/40 px-3 py-1 text-sm font-bold hover:bg-black/60"
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            className="rounded-full border border-[#f6c94c]/50 bg-[#f6c94c]/20 px-3 py-1 text-sm font-bold text-[#ffe37a] hover:bg-[#f6c94c]/30"
            onClick={() => {
              playClick()
              onOpenArt()
            }}
          >
            🎨 Imágenes
          </button>
          <button
            type="button"
            className="rounded-full bg-[#fff6e8] px-3 py-1 text-sm font-bold text-[#2a1b12] hover:brightness-95"
            onClick={() => {
              playClick()
              onRules()
            }}
          >
            Reglas
          </button>
          <button
            type="button"
            className="rounded-full bg-black/40 px-3 py-1 text-sm hover:bg-black/60"
            onClick={() => {
              playClick()
              onExit()
            }}
          >
            Menú
          </button>
        </div>
      </header>

      {/* Clear 3-Step Phase Progress & Turn Spotlight Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-black/35 px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold">
          {[
            { idx: 0, label: '1. Colocación' },
            { idx: 1, label: '2. Especiales' },
            { idx: 2, label: '3. Combate' },
          ].map((step) => (
            <span
              key={step.idx}
              className={`rounded-full px-2.5 py-1 transition ${
                stageIdx === step.idx
                  ? 'bg-[#f6c94c] text-[#2a1b12] shadow'
                  : stageIdx > step.idx
                    ? 'bg-white/15 text-white/75'
                    : 'bg-white/5 text-white/40'
              }`}
            >
              {step.label}
            </span>
          ))}
        </div>
        <div className="text-xs font-extrabold text-[#fff6e8] sm:text-sm">
          {turnStatusText}
        </div>
      </div>

      {/* Floating Compact Toast (for quick non-blocking notices) */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-4">
        <AnimatePresence>
          {toast && !activeEvent && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -22, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 450, damping: 24 }}
              className={`rounded-2xl border-2 px-4 py-1.5 font-display text-xs font-bold shadow-2xl sm:text-sm ${bannerClasses(toast.tone)}`}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sequential Dramatic Spotlight Card (Araña, Ladrón, Fuego, Calamar, Mago, Esqueleto, Revelación) */}
      <AnimatePresence>
        {activeEvent && (
          <motion.div
            key={activeEvent.id}
            initial={{ opacity: 0, y: -18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="fixed inset-x-0 top-14 z-50 mx-auto flex max-w-xl justify-center px-4"
          >
            <div
              onClick={advanceSpotlight}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') advanceSpotlight()
              }}
              className={`flex w-full cursor-pointer items-center gap-4 rounded-3xl border-2 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-md ${bannerClasses(activeEvent.tone)}`}
            >
              {(activeEvent.cardPreviewId || activeEvent.cardPreviewBack) ? (
                <div className="shrink-0">
                  <CardView
                    defId={activeEvent.cardPreviewId}
                    faceUp={!activeEvent.cardPreviewBack}
                    compact
                  />
                </div>
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-black/25 text-3xl">
                  {activeEvent.icon}
                </div>
              )}
              <div className="min-w-0 flex-1 text-left">
                <p className="font-display text-base font-bold leading-snug sm:text-lg">
                  {activeEvent.icon} {activeEvent.title}
                </p>
                <p className="mt-0.5 text-xs font-bold opacity-95 sm:text-sm">
                  {activeEvent.detail}
                </p>
                <div className="mt-2 flex items-center gap-2 text-[11px] font-extrabold opacity-80">
                  <span>Toca para continuar</span>
                  {eventQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        skipAllSpotlights()
                      }}
                      className="rounded-full bg-black/30 px-2.5 py-0.5 hover:bg-black/50"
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

      {/* Rival Table */}
      <section className="table-felt rounded-[1.6rem] border-4 border-[#c9a15b] p-3">
        <PlayerBar
          name={foe.name}
          lives={displayedLives(rival)}
          maxLives={state.maxLives}
          lifeDelta={lifeDeltas[rival]}
          deck={foe.deck.length}
          discard={foe.discard.length}
          initiative={state.initiative === rival}
          stood={foe.stood && placing}
          handCount={foe.hand.length}
          onDiscard={() => {
            playClick()
            setDiscardOwner(rival)
          }}
        />
        {vidente && (
          <div className="mt-2 flex flex-wrap gap-2">
            {foe.hand.map((card) => (
              <CardView key={card.uid} defId={card.defId} compact />
            ))}
          </div>
        )}
        <div className="mt-4 flex min-h-32 flex-wrap items-center justify-center gap-3 pb-1 pt-2">
          <AnimatePresence mode="popLayout">
            {foe.table.map((played) => (
              <CardView
                key={played.card.uid}
                defId={played.card.defId}
                faceUp={played.faceUp || vidente}
                compact
                magoBonus={played.magoBonus}
                dualMode={played.dualMode}
                blocked={played.blocked}
                vfx={cardVfx[played.card.uid] ?? null}
                callout={cardCallouts[played.card.uid] ?? null}
                sourceActive={sourceUid === played.card.uid}
                selected={legal.includes(played.card.uid) && myTurn}
                onClick={
                  myTurn && legal.includes(played.card.uid)
                    ? () => onAction({ type: 'CHOOSE_TARGET', player: viewer, uid: played.card.uid })
                    : undefined
                }
              />
            ))}
          </AnimatePresence>
          {foe.table.length === 0 && (
            <p className="text-xs font-bold tracking-wider text-white/35">MESA RIVAL VACÍA</p>
          )}
        </div>
      </section>

      {/* Balatro-style Central Clash Scoreboard (Specials & Combat) */}
      {showCombatBar && (
        <motion.div
          animate={clashPulse ? { scale: [1, 1.04, 1] } : undefined}
          transition={{ duration: 0.3 }}
          className="rounded-2xl border-2 border-[#e0a825]/60 bg-black/45 p-3 shadow-xl backdrop-blur-sm"
        >
          <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <ScoreSide
              name={foe.name}
              attack={displayedAtk(rival)}
              defense={displayedDef(rival)}
              align="left"
            />
            <div className="flex flex-col items-center justify-center gap-1">
              <span className="font-display text-lg font-bold text-[#f6c94c]">VS</span>
              {state.phase === 'combat' && (combatRunning || spotlightBusy) && (
                <button
                  type="button"
                  onClick={skipCombatAnimation}
                  className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-bold text-white/90 hover:bg-white/25"
                >
                  Saltar ⏭
                </button>
              )}
            </div>
            <ScoreSide
              name={me.name}
              attack={displayedAtk(viewer)}
              defense={displayedDef(viewer)}
              align="right"
            />
          </div>

          {/* Inline Assault Summary & Continue CTA once cascade finishes */}
          <AnimatePresence>
            {state.phase === 'combat' &&
              state.lastCombat &&
              combatFinished &&
              (state.mode === 'local' || viewer === 0) && (
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                  className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f6c94c]/50 bg-[#fff6e8] px-4 py-3 text-[#2a1b12] shadow-lg"
                >
                  <div className="space-y-0.5 text-sm font-bold">
                    <p className="font-display text-base text-[#7a3db8]">Resultado del asalto</p>
                    <p>
                      {foe.name}: {state.lastCombat.sides[rival].livesBefore} →{' '}
                      <strong>{state.lastCombat.sides[rival].livesAfter} ❤️</strong>
                      {state.lastCombat.sides[rival].damageTaken > 0 && (
                        <span className="ml-1.5 text-[#c4332c]">
                          (-{state.lastCombat.sides[rival].damageTaken} daño)
                        </span>
                      )}
                      {state.lastCombat.sides[rival].hadaHeals > 0 && (
                        <span className="ml-1.5 text-[#15803d]">
                          (+{state.lastCombat.sides[rival].hadaHeals} Hada)
                        </span>
                      )}
                    </p>
                    <p>
                      {me.name}: {state.lastCombat.sides[viewer].livesBefore} →{' '}
                      <strong>{state.lastCombat.sides[viewer].livesAfter} ❤️</strong>
                      {state.lastCombat.sides[viewer].damageTaken > 0 && (
                        <span className="ml-1.5 text-[#c4332c]">
                          (-{state.lastCombat.sides[viewer].damageTaken} daño)
                        </span>
                      )}
                      {state.lastCombat.sides[viewer].hadaHeals > 0 && (
                        <span className="ml-1.5 text-[#15803d]">
                          (+{state.lastCombat.sides[viewer].hadaHeals} Hada)
                        </span>
                      )}
                    </p>
                  </div>
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.96 }}
                    className="rounded-full bg-[#d6453d] px-6 py-2.5 font-display text-base font-bold text-white shadow-lg"
                    onClick={() => {
                      playClick()
                      onAction({ type: 'CONFIRM_COMBAT' })
                    }}
                  >
                    Continuar →
                  </motion.button>
                </motion.div>
              )}
          </AnimatePresence>
        </motion.div>
      )}

      {/* My Table */}
      <section className="table-felt rounded-[1.6rem] border-4 border-[#c9a15b] p-3">
        {/* Live Placement ATK / DEF Preview Bar (visible while placing cards!) */}
        {placing && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-black/35 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-xs tracking-wider text-[#f6c94c]">
                TU MESA ({me.table.length}/{state.maxCardsPerAssault})
              </span>
              <motion.span
                key={`my-atk-${placementStats.minAtk}-${placementStats.maxAtk}`}
                initial={{ scale: 1.25 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#ffb3ad] bg-[#d63b33] px-2.5 py-0.5 font-display text-sm font-bold text-white shadow"
              >
                ⚔️ {formatStatRange(placementStats.minAtk, placementStats.maxAtk)}
              </motion.span>
              <motion.span
                key={`my-def-${placementStats.minDef}-${placementStats.maxDef}`}
                initial={{ scale: 1.25 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#a8ceff] bg-[#2563eb] px-2.5 py-0.5 font-display text-sm font-bold text-white shadow"
              >
                🛡️ {formatStatRange(placementStats.minDef, placementStats.maxDef)}
              </motion.span>
            </div>

            {/* Extra effect pills explaining choices/bonuses */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
              {placementStats.dualPool > 0 && (
                <span className="rounded-full border border-[#dfc2ff]/60 bg-[#6e2eb0]/70 px-2.5 py-0.5 text-[#f3e8ff]">
                  ⚡ +{placementStats.dualPool} a elegir (ATQ o DEF)
                </span>
              )}
              {placementStats.magoCount > 0 && placementStats.magoHasTarget && (
                <span className="rounded-full border border-[#fde047]/70 bg-[#ca8a04]/45 px-2.5 py-0.5 text-[#fef08a]">
                  🧙 +{placementStats.magoCount} Mago{' '}
                  {placementStats.basicAttackCount > 0 && placementStats.basicDefenseCount > 0
                    ? 'a elegir'
                    : 'incluido'}
                </span>
              )}
              {placementStats.gusanoCount > 0 && (
                <span className="rounded-full border border-[#fda4af]/60 bg-[#9f1239]/60 px-2.5 py-0.5 text-[#ffe4e6]">
                  🪱 -{placementStats.gusanoCount} 🛡️ rival
                </span>
              )}
              {placementStats.hadaCount > 0 && (
                <span className="rounded-full border border-[#86efac]/60 bg-[#15803d]/60 px-2.5 py-0.5 text-[#dcfce7]">
                  🧚 +{placementStats.hadaCount} ❤️ tras daño
                </span>
              )}
            </div>
          </div>
        )}

        {/* Proactive Warning when Mago is on table with NO basic card! */}
        <AnimatePresence>
          {placing && placementStats.magoWarning && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              className="mb-2 rounded-xl border-2 border-[#fde047] bg-[#78350f]/90 px-3 py-2 text-center text-xs font-extrabold text-[#fef08a] shadow-lg sm:text-sm"
            >
              ⚠️ Tienes un <strong>Mago</strong> en mesa pero ninguna carta básica propia (Ataque o Defensa).{' '}
              {placementStats.magoCanFixFromHand
                ? 'Juega una carta básica antes de plantarte o el Mago no potenciará nada.'
                : 'Sin carta básica en tu mesa, el Mago no tendrá efecto.'}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex min-h-32 flex-wrap items-center justify-center gap-3 pb-2 pt-2">
          <AnimatePresence mode="popLayout">
            {me.table.map((played) => {
              const isMagoWithoutBasic =
                placing && played.card.defId === 'mago' && placementStats.magoWarning
              return (
                <CardView
                  key={played.card.uid}
                  defId={played.card.defId}
                  faceUp
                  hiddenFromRival={placing && !played.faceUp && !vidente}
                  warningBadge={isMagoWithoutBasic ? '⚠️ Sin básica' : null}
                  compact
                  magoBonus={played.magoBonus}
                  dualMode={played.dualMode}
                  blocked={played.blocked}
                  vfx={cardVfx[played.card.uid] ?? null}
                  callout={cardCallouts[played.card.uid] ?? null}
                  sourceActive={sourceUid === played.card.uid}
                  selected={legal.includes(played.card.uid) && myTurn}
                  onClick={
                    myTurn && legal.includes(played.card.uid)
                      ? () => onAction({ type: 'CHOOSE_TARGET', player: viewer, uid: played.card.uid })
                      : undefined
                  }
                />
              )
            })}
          </AnimatePresence>
          {me.table.length === 0 && (
            <p className="text-xs font-bold tracking-wider text-white/35">
              JUEGA HASTA {state.maxCardsPerAssault} CARTAS DE TU MANO
            </p>
          )}
        </div>
        <PlayerBar
          name={me.name}
          lives={displayedLives(viewer)}
          maxLives={state.maxLives}
          lifeDelta={lifeDeltas[viewer]}
          deck={me.deck.length}
          discard={me.discard.length}
          initiative={state.initiative === viewer}
          stood={me.stood && placing}
          handCount={me.hand.length}
          onDiscard={() => {
            playClick()
            setDiscardOwner(viewer)
          }}
        />
      </section>

      {/* Pending Decision Prompt & Controls */}
      <AnimatePresence>
        {pendingPrompt && (
          <motion.p
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl border-2 border-[#fff3be] bg-[#e0a825] px-4 py-2 text-center font-display text-base font-bold text-[#2a1b12] shadow-lg"
          >
            {pendingPrompt}
          </motion.p>
        )}
      </AnimatePresence>

      {myTurn && state.pending && legal.length === 0 && state.pending.type !== 'dual' && state.pending.type !== 'muerte' && (
        <div className="flex justify-center">
          <button
            className="rounded-full bg-[#fff6e8] px-5 py-2 font-display font-bold text-[#2a1b12] shadow-lg hover:scale-105"
            onClick={() => {
              playClick()
              onAction({ type: 'SKIP', player: viewer })
            }}
          >
            Continuar
          </button>
        </div>
      )}

      {state.pending?.type === 'dual' && myTurn && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-wrap justify-center gap-3"
        >
          <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.95 }}
            className="rounded-full border-2 border-[#ffb3ad] bg-[#d6453d] px-6 py-2.5 font-display text-base font-bold text-white shadow-lg"
            onClick={() =>
              onAction({
                type: 'CHOOSE_MODE',
                player: viewer,
                uid: state.pending!.sourceUid,
                mode: 'attack',
              })
            }
          >
            ⚔️ Usar como ataque
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.95 }}
            className="rounded-full border-2 border-[#a8ceff] bg-[#2f6fdb] px-6 py-2.5 font-display text-base font-bold text-white shadow-lg"
            onClick={() =>
              onAction({
                type: 'CHOOSE_MODE',
                player: viewer,
                uid: state.pending!.sourceUid,
                mode: 'defense',
              })
            }
          >
            🛡️ Usar como defensa
          </motion.button>
        </motion.div>
      )}

      {state.pending?.type === 'muerte' && myTurn && (
        <div className="flex flex-wrap justify-center gap-3 rounded-2xl border-2 border-[#c084fc]/60 bg-black/40 p-4">
          {me.discard.map((card) => (
            <CardView
              key={card.uid}
              defId={card.defId}
              compact
              selected
              onClick={() => onAction({ type: 'CHOOSE_DISCARD', player: viewer, uid: card.uid })}
            />
          ))}
        </div>
      )}

      {/* Balatro-style Fanned Hand */}
      <div className="flex items-end justify-start gap-1.5 overflow-x-auto px-3 pb-3 pt-6 sm:justify-center sm:gap-2">
        <AnimatePresence mode="popLayout">
          {me.hand.map((card, index) => {
            const canPlay =
              myTurn &&
              (state.phase === 'placement' || state.phase === 'fantasma') &&
              !state.pending &&
              !me.stood &&
              me.table.length < state.maxCardsPerAssault
            const mid = (me.hand.length - 1) / 2
            const offset = index - mid
            const fanAngle = Math.max(-9, Math.min(9, offset * 2.2))
            const fanY = Math.min(14, Math.abs(offset) * 2.5)

            // Warn directly on Mago in hand if playing it now cannot possibly have a basic card on table
            const hasBasicOnTable =
              placementStats.basicAttackCount + placementStats.basicDefenseCount > 0
            const hasBasicInHand = me.hand.some((c) => CARD_DEFS[c.defId].basic)
            const slotsLeftAfterMago = state.maxCardsPerAssault - me.table.length - 1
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
                dimmed={!canPlay}
                warningBadge={magoHandWarning}
                vfx={cardVfx[card.uid] ?? null}
                callout={cardCallouts[card.uid] ?? null}
                fanAngle={fanAngle}
                fanY={fanY}
                onClick={
                  canPlay
                    ? () => onAction({ type: 'PLAY_CARD', player: viewer, uid: card.uid })
                    : undefined
                }
              />
            )
          })}
        </AnimatePresence>
      </div>

      {/* Turn status & Stand CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <p className="text-sm font-bold text-white/90">{turnStatusText}</p>
        {myTurn && (state.phase === 'placement' || state.phase === 'fantasma') && !state.pending && !me.stood && (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="rounded-full border-2 border-[#e0a825] bg-[#fff6e8] px-6 py-2 font-display text-base font-bold text-[#2a1b12] shadow-lg"
            onClick={() => onAction({ type: 'STAND', player: viewer })}
          >
            ✋ Plantarse
          </motion.button>
        )}
      </div>

      {/* Color-coded Reverse-Chronological Turn Timeline */}
      <aside className="mb-4 max-h-40 overflow-y-auto rounded-2xl border border-white/15 bg-black/40 p-3 text-xs sm:text-sm">
        <p className="mb-1.5 font-display text-[#f6c94c]">Qué acaba de pasar (más reciente arriba)</p>
        <div className="space-y-1">
          {[...state.log]
            .slice(-14)
            .reverse()
            .map((entry, idx) => {
              const badge = logBadge(entry.text)
              return (
                <p
                  key={entry.id}
                  className={`flex items-start gap-1.5 rounded-lg px-2 py-0.5 ${
                    idx === 0 ? 'bg-white/10 font-bold' : 'opacity-80'
                  } ${badge.color}`}
                >
                  <span className="shrink-0">{badge.icon}</span>
                  <span>{entry.text}</span>
                </p>
              )
            })}
        </div>
      </aside>

      {/* Round Over Modal */}
      {state.phase === 'round_over' && (
        <Modal>
          <p className="font-display text-xs tracking-[0.25em] text-[#7a3db8]">MEJOR DE 3</p>
          <h2 className="mt-1 font-display text-3xl">Fin de ronda</h2>
          <p className="mt-2 text-lg font-bold">
            Marcador {state.scores[0]} - {state.scores[1]}
          </p>
          <button
            className="mt-5 rounded-full bg-[#d6453d] px-6 py-2.5 font-display text-base font-bold text-white shadow-lg hover:scale-105"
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
          <p className="font-display text-xs tracking-[0.25em] text-[#7a3db8]">FIN DE PARTIDA</p>
          <h2 className="mt-1 font-display text-4xl">
            {state.winner === 'draw'
              ? '🤝 Empate'
              : state.winner === null
                ? 'Fin'
                : `🏆 Gana ${state.players[state.winner].name}`}
          </h2>
          <button
            className="mt-5 rounded-full bg-[#d6453d] px-6 py-2.5 font-display text-base font-bold text-white shadow-lg hover:scale-105"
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
        <Modal>
          <h2 className="font-display text-2xl">Descarte de {state.players[discardOwner].name}</h2>
          <div className="mt-3 flex max-h-72 flex-wrap justify-center gap-2 overflow-y-auto py-1">
            {state.players[discardOwner].discard.length === 0 && (
              <p className="text-sm text-[#5b4638]">El descarte está vacío.</p>
            )}
            {state.players[discardOwner].discard.map((card) => (
              <CardView key={card.uid} defId={card.defId} compact />
            ))}
          </div>
          <button
            className="mt-4 rounded-full bg-[#2a1b12] px-5 py-2 font-display text-sm text-white hover:scale-105"
            onClick={() => {
              playClick()
              setDiscardOwner(null)
            }}
          >
            Cerrar
          </button>
        </Modal>
      )}
    </motion.div>
  )
}

function ScoreSide({
  name,
  attack,
  defense,
  align,
}: {
  name: string
  attack: number
  defense: number
  align: 'left' | 'right'
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        align === 'right' ? 'justify-center sm:justify-end' : 'justify-center sm:justify-start'
      }`}
    >
      <span className="font-display text-base text-[#fff6e8]">{name}</span>
      <motion.div
        key={`atk-${attack}`}
        initial={{ scale: 1.35 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className={`flex items-center gap-1 rounded-xl border-2 border-[#ffb3ad] bg-[#d63b33] px-3 py-1 font-display text-base font-bold text-white shadow-md ${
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
        className="flex items-center gap-1 rounded-xl border-2 border-[#a8ceff] bg-[#2563eb] px-3 py-1 font-display text-base font-bold text-white shadow-md"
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
  deck,
  discard,
  initiative,
  stood,
  handCount,
  onDiscard,
}: {
  name: string
  lives: number
  maxLives: number
  lifeDelta: { id: number; amount: number } | null
  deck: number
  discard: number
  initiative: boolean
  stood: boolean
  handCount: number
  onDiscard: () => void
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/30 px-3 py-2">
      <div>
        <div className="flex items-center gap-2">
          <p className="font-display text-lg">{name}</p>
          {initiative && (
            <span className="rounded-full bg-[#f6c94c]/25 px-2 py-0.5 text-[11px] font-extrabold text-[#ffe37a]">
              ★ Inicial
            </span>
          )}
          {stood && (
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-extrabold text-white/90">
              ✋ Plantado
            </span>
          )}
        </div>
        <Lives value={lives} maxLives={maxLives} delta={lifeDelta} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold sm:text-sm">
        <span className="rounded-full bg-black/30 px-2.5 py-1">Mazo {deck}</span>
        <span className="rounded-full bg-black/30 px-2.5 py-1">Mano {handCount}</span>
        <button
          type="button"
          className="rounded-full bg-[#fff6e8] px-3 py-1 font-bold text-[#2a1b12] transition hover:scale-105"
          onClick={onDiscard}
        >
          Descarte {discard}
        </button>
      </div>
    </div>
  )
}

function Modal({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.88, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        className="w-full max-w-md rounded-3xl border-4 border-[#e0a825] bg-[#fff6e8] p-6 text-center text-[#2a1b12] shadow-2xl"
      >
        {children}
      </motion.div>
    </div>
  )
}
