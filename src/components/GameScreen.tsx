import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cardName } from '../engine/catalog.ts'
import { cardAttack, cardDefense, rawCombatPreview } from '../engine/combat.ts'
import { getLegalTargets } from '../engine/game.ts'
import type { GameAction, GameState, PlayedCard, PlayerId } from '../engine/types.ts'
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
  onExit: () => void
}

interface ActionBanner {
  id: number
  text: string
  tone: CalloutTone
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
  if (state.pending?.type === 'fantasma') return '👁️ Fantasma: revela una carta rival'
  if (state.pending?.type === 'fuego') return '🔥 Fuego: elige una carta rival para anular'
  if (state.pending?.type === 'calamar') return '🦑 Calamar: devuelve una carta a su mano'
  if (state.pending?.type === 'muerte') return '💀 Muerte: elige una carta de tu descarte'
  if (state.pending?.type === 'mago') return '🧙 Mago: potencia +1 una básica propia'
  if (state.pending?.type === 'dual') return '⚡ Carta dual: elige ataque o defensa'
  if (state.pending?.type === 'esqueleto') return '☠️ Esqueleto: bloquea un ataque rival'
  if (state.phase === 'placement' || state.phase === 'fantasma') return `Asalto ${state.assault} · Colocación`
  if (state.phase === 'combat') return `Asalto ${state.assault} · Combate`
  if (state.phase === 'maintenance') return 'Mantenimiento'
  if (state.phase === 'round_over') return 'Fin de ronda'
  if (state.phase === 'game_over') return 'Fin de partida'
  return `Asalto ${state.assault} · Resolución`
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
  onExit,
}: GameScreenProps) {
  const [discardOwner, setDiscardOwner] = useState<PlayerId | null>(null)
  const [muted, setMuted] = useState(() => isSoundMuted())
  const shakeControls = useAnimationControls()
  const [flashTone, setFlashTone] = useState<'damage' | 'fire' | 'heal' | 'deflect' | null>(null)
  const [banner, setBanner] = useState<ActionBanner | null>(null)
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

  const showBanner = useCallback((text: string, tone: CalloutTone, duration = 1900) => {
    const id = nextId()
    setBanner({ id, text, tone })
    window.setTimeout(() => {
      setBanner((current) => (current?.id === id ? null : current))
    }, duration)
  }, [])

  const triggerCardEffect = useCallback(
    (uid: string, vfx: CardVfxKind, text: string, tone: CalloutTone, duration = 950) => {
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
      }, Math.min(duration, 650))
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

  // Action diff VFX detector
  useEffect(() => {
    const prev = prevStateRef.current
    prevStateRef.current = state
    if (!prev) return

    const prevMap = new Map<string, { player: PlayerId; played: PlayedCard }>()
    for (const pid of [0, 1] as PlayerId[]) {
      for (const played of prev.players[pid].table) {
        prevMap.set(played.card.uid, { player: pid, played })
      }
    }

    const nextMap = new Map<string, { player: PlayerId; played: PlayedCard }>()
    for (const pid of [0, 1] as PlayerId[]) {
      for (const played of state.players[pid].table) {
        nextMap.set(played.card.uid, { player: pid, played })
      }
    }

    const newLogs = state.log.filter((entry) => entry.id >= prev.nextLogId)
    const isSameAssault = prev.assault === state.assault && prev.round === state.round

    // 1. Newly placed / summoned cards on table
    if (isSameAssault) {
      for (const [uid, entry] of nextMap) {
        if (!prevMap.has(uid)) {
          const defId = entry.played.card.defId
          const isResolutionSummon =
            prev.phase !== 'placement' && prev.phase !== 'fantasma'
          if (isResolutionSummon) {
            playSummon()
            const fromMuerte = newLogs.some((l) => l.text.includes('Muerte juega'))
            triggerCardEffect(
              uid,
              'summon',
              fromMuerte ? '💀 ¡RESUCITADA!' : '🕷️ ¡INVOCADA!',
              'purple',
              1250,
            )
            showBanner(
              fromMuerte
                ? `💀 Muerte rescata ${cardName(defId)} del descarte`
                : `🕷️ Araña invoca ${cardName(defId)}`,
              'purple',
            )
          } else {
            playCardPlace()
            if (defId === 'fantasma') {
              triggerCardEffect(uid, 'trigger', '👁️ ¡FANTASMA!', 'purple', 1100)
              showBanner(
                `👁️ ${state.players[entry.player].name} juega Fantasma`,
                'purple',
              )
            } else {
              triggerCardEffect(uid, 'trigger', '¡JUGADA!', 'gold', 700)
            }
          }
        }
      }

      // 2. Cards flipped face-up
      const flippedUids: string[] = []
      for (const [uid, entry] of nextMap) {
        const old = prevMap.get(uid)
        if (old && !old.played.faceUp && entry.played.faceUp) {
          flippedUids.push(uid)
        }
      }
      if (flippedUids.length === 1 && newLogs.some((l) => l.text.includes('Fantasma revela'))) {
        playFlip()
        const uid = flippedUids[0]
        const revealed = nextMap.get(uid)
        triggerCardEffect(uid, 'trigger', '👁️ ¡REVELADA!', 'purple', 1200)
        if (revealed) {
          showBanner(`👁️ Fantasma revela ${cardName(revealed.played.card.defId)}`, 'purple')
        }
      } else if (flippedUids.length > 0) {
        flippedUids.forEach((_, idx) => playFlip(idx * 0.065))
        showBanner('✨ ¡SE REVELAN TODAS LAS CARTAS!', 'gold', 1700)
      }

      // 3. Mago buffs, Esqueleto blocks, Dual choices
      for (const [uid, entry] of nextMap) {
        const old = prevMap.get(uid)
        if (!old) continue
        if (entry.played.magoBonus > old.played.magoBonus) {
          playBuff()
          triggerCardEffect(uid, 'buff', '✨ +1 MAGO!', 'gold', 1300)
          showBanner(
            `🧙 Mago potencia ${cardName(entry.played.card.defId)} (+1)`,
            'gold',
          )
        }
        if (!old.played.blocked && entry.played.blocked) {
          playBlock()
          triggerShake('light')
          triggerCardEffect(uid, 'block', '☠️ ¡BLOQUEADA!', 'block', 1350)
          showBanner(
            `☠️ Esqueleto bloquea ${cardName(entry.played.card.defId)}`,
            'block',
          )
        }
        if (old.played.dualMode === null && entry.played.dualMode !== null) {
          const mode = entry.played.dualMode
          playScoreTick(2, mode)
          triggerCardEffect(
            uid,
            mode,
            mode === 'attack' ? '⚔️ ¡ATAQUE!' : '🛡️ ¡DEFENSA!',
            mode,
            1000,
          )
        }
      }

      // 4. Fuego burn & Calamar bounce & Ladrón steal (via logs)
      const fireLog = newLogs.find((l) => l.text.includes('Fuego de') && l.text.includes('anula'))
      if (fireLog) {
        playFire()
        triggerShake('heavy')
        triggerFlash('fire')
        showBanner(`🔥 ${fireLog.text}`, 'fire', 2200)
      }

      const calamarLog = newLogs.find(
        (l) => l.text.includes('Calamar de') && l.text.includes('devuelve'),
      )
      if (calamarLog) {
        playBounce()
        showBanner(`🦑 ${calamarLog.text}`, 'purple', 2100)
      }

      const ladronLog = newLogs.find(
        (l) => l.text.includes('Ladrón de') && l.text.includes('roba 1 carta'),
      )
      if (ladronLog) {
        playSteal()
        showBanner(`🦹 ${ladronLog.text}`, 'purple', 2000)
        for (const [uid, entry] of nextMap) {
          if (entry.played.card.defId === 'ladron') {
            triggerCardEffect(uid, 'trigger', '🦹 ¡ROBADA!', 'purple', 1100)
          }
        }
      }

      // 5. Player stood
      for (const pid of [0, 1] as PlayerId[]) {
        if (!prev.players[pid].stood && state.players[pid].stood && state.phase === 'placement') {
          playClick()
          showBanner(`✋ ${state.players[pid].name} se planta`, 'gold', 1300)
        }
      }
    }

    // 6. Game Over fanfare
    if (prev.phase !== 'game_over' && state.phase === 'game_over') {
      if (state.winner === viewer || (state.mode === 'local' && state.winner !== 'draw')) {
        playVictory()
      } else if (state.winner !== 'draw') {
        playDefeat()
      }
    }
  }, [state, viewer, showBanner, triggerCardEffect, triggerFlash, triggerShake])

  // Clear pending combat timers helper
  const clearCombatTimers = useCallback(() => {
    for (const t of combatTimersRef.current) window.clearTimeout(t)
    combatTimersRef.current = []
  }, [])

  // Skip combat cascade immediately to final state
  const skipCombatAnimation = useCallback(() => {
    if (!state.lastCombat) return
    clearCombatTimers()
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
  }, [state.lastCombat, clearCombatTimers])

  // Balatro-style Combat Resolution Cascade!
  useEffect(() => {
    clearCombatTimers()
    if (state.phase !== 'combat' || !state.lastCombat) {
      setCombatRunning(false)
      setCombatFinished(false)
      setCombatLives(null)
      setClashPulse(false)
      return
    }

    const combat = state.lastCombat
    const steps = buildCombatSteps(state)

    setCombatRunning(true)
    setCombatFinished(false)
    setCombatAtk([0, 0])
    setCombatRawDef([0, 0])
    setCombatGusanoBreak([0, 0])
    setCombatLives([combat.sides[0].livesBefore, combat.sides[1].livesBefore])
    setClashPulse(false)

    let elapsed = 320
    let comboIndex = 0

    steps.forEach((step) => {
      if (step.kind === 'card') {
        const currentCombo = comboIndex
        comboIndex += 1
        const timer = window.setTimeout(() => {
          triggerCardEffect(step.uid, step.vfx, step.callout, step.tone, 900)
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
        // Slightly accelerating Balatro cadence
        elapsed += Math.max(210, 360 - currentCombo * 22)
      } else if (step.kind === 'clash') {
        elapsed += 120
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
            showBanner(
              dmg0 > 0 && dmg1 > 0
                ? `💥 ¡CHOQUE DOBLE! -${dmg0} ❤️ y -${dmg1} ❤️`
                : dmg0 > 0
                  ? `💥 ${state.players[0].name} recibe ${dmg0} de daño`
                  : `💥 ${state.players[1].name} recibe ${dmg1} de daño`,
              'attack',
              1800,
            )
          } else {
            playDeflect()
            triggerFlash('deflect')
            showBanner('🛡️ ¡Todos los ataques fueron bloqueados!', 'defense', 1600)
          }
        }, elapsed)
        combatTimersRef.current.push(timer)
        elapsed += 640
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
          showBanner(`🧚 Hada cura +1 vida a ${state.players[step.owner].name}`, 'heal', 1400)
        }, elapsed)
        combatTimersRef.current.push(timer)
        elapsed += 460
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
    state.phase,
    state.assault,
    state.round,
    state.lastCombat,
    clearCombatTimers,
    popLifeDelta,
    showBanner,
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
        <div>
          <h1 className="font-display text-3xl tracking-tight drop-shadow">5 LIVES</h1>
          <p className="text-sm font-bold text-[#f6c94c]">{phaseLabel(state)}</p>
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

      {/* Floating Balatro Action Toast Banner */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
        <AnimatePresence>
          {banner && (
            <motion.div
              key={banner.id}
              initial={{ opacity: 0, y: -24, scale: 0.85, rotate: -2 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, y: -18, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 450, damping: 22 }}
              className={`rounded-2xl border-2 px-5 py-2 font-display text-sm font-bold shadow-2xl sm:text-base ${bannerClasses(banner.tone)}`}
            >
              {banner.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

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

      {/* Balatro-style Central Clash Scoreboard */}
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
              {state.phase === 'combat' && combatRunning && (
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
        <div className="flex min-h-32 flex-wrap items-center justify-center gap-3 pb-2 pt-2">
          <AnimatePresence mode="popLayout">
            {me.table.map((played) => (
              <CardView
                key={played.card.uid}
                defId={played.card.defId}
                faceUp={played.faceUp || !placing || vidente}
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
            return (
              <CardView
                key={card.uid}
                defId={card.defId}
                dimmed={!canPlay}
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
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <p className="text-sm font-bold text-white/90">
          {state.mode === 'bot' && acting === 1
            ? '🤖 El Bot está pensando…'
            : myTurn
              ? '✨ Te toca actuar.'
              : '⏳ Espera la acción rival.'}
        </p>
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

      {/* Combat Log */}
      <aside className="mb-4 max-h-36 overflow-y-auto rounded-2xl border border-white/10 bg-black/35 p-3 text-xs sm:text-sm">
        <p className="mb-1 font-display text-[#f6c94c]">Registro de combate</p>
        {state.log.slice(-12).map((entry) => (
          <p key={entry.id} className="text-white/85">
            {entry.text}
          </p>
        ))}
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
          <p className="font-display text-lg">
            {name}
          </p>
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
