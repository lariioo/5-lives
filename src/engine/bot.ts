import { CARD_DEFS } from './catalog.ts'
import { rawCombatPreview } from './combat.ts'
import { getActingPlayer, getLegalTargets } from './game.ts'
import { otherPlayer } from './setup.ts'
import type { CardId, GameAction, GameState, PlayedCard, PlayerId } from './types.ts'

function cardValue(id: CardId): number {
  const def = CARD_DEFS[id]
  if (def.basic) return def.attack + def.defense
  if (id === 'esqueleto' || id === 'hada' || id === 'fuego' || id === 'calamar') return 4
  if (id === 'dragon' || id === 'muerte' || id === 'arana' || id === 'ladron') return 3
  if (id === 'minotauro' || id === 'caballero' || id === 'gusano' || id === 'mago') return 3
  if (id === 'fantasma') return 2
  if (id === 'conejo') return 2
  return 0
}

function threatScore(played: PlayedCard): number {
  const id = played.card.defId
  if (id === 'calamar' || id === 'fuego') return 8
  if (id === 'esqueleto' || id === 'hada') return 7
  if (id === 'dragon') return 6 + played.magoBonus
  if (id === 'muerte' || id === 'arana' || id === 'ladron' || id === 'mago') return 5
  if (id === 'gusano' || id === 'minotauro' || id === 'caballero') return 4
  if (id === 'lobo' || id === 'dinosaurio' || id === 'oso') return 3
  return cardValue(id)
}

function pickBestTarget(state: GameState, uids: string[], preferRival: boolean): string {
  const bot = getActingPlayer(state)
  let best = uids[0]
  let bestScore = -Infinity
  for (const uid of uids) {
    for (const player of state.players) {
      const played = player.table.find((card) => card.card.uid === uid)
      if (!played) continue
      const rival = bot !== null && player.id !== bot
      let score = threatScore(played)
      if (preferRival && rival) score += 3
      if (!preferRival && !rival) score -= 4
      if (score > bestScore) {
        bestScore = score
        best = uid
      }
    }
  }
  return best
}

function visibleRivalPower(state: GameState, bot: PlayerId): number {
  return state.players[otherPlayer(bot)].table.reduce((sum, card) => {
    if (!card.faceUp) return sum + 1.5
    return sum + threatScore(card)
  }, 0)
}

function choosePlacement(state: GameState, bot: PlayerId): GameAction {
  const me = state.players[bot]
  const rival = state.players[otherPlayer(bot)]
  if (me.hand.length === 0) return { type: 'STAND', player: bot }

  const hiddenRival = rival.table.filter((card) => !card.faceUp).length
  const fantasma = me.hand.find((card) => card.defId === 'fantasma')
  if (fantasma && hiddenRival > 0 && me.table.length < state.maxCardsPerAssault) {
    return { type: 'PLAY_CARD', player: bot, uid: fantasma.uid }
  }

  const already = me.table.length
  const pressure = visibleRivalPower(state, bot)
  const lowLife = me.lives <= 2
  const canFinish = rival.lives <= 2
  const desired = Math.min(
    state.maxCardsPerAssault,
    lowLife || canFinish ? 3 : pressure >= 4 ? 3 : 2,
  )

  if (already >= desired && already > 0) return { type: 'STAND', player: bot }
  if (already >= 1 && me.hand.length <= 2 && !canFinish) {
    return { type: 'STAND', player: bot }
  }

  const ranked = [...me.hand].sort((a, b) => {
    const score = (id: CardId) => {
      if (lowLife && (id === 'hada' || id === 'esqueleto' || CARD_DEFS[id].role === 'defense')) {
        return cardValue(id) + 3
      }
      if (canFinish && (CARD_DEFS[id].role === 'attack' || id === 'gusano' || id === 'minotauro')) {
        return cardValue(id) + 3
      }
      if (id === 'rata' && already === 0) return 1
      return cardValue(id)
    }
    return score(b.defId) - score(a.defId)
  })

  return { type: 'PLAY_CARD', player: bot, uid: ranked[0].uid }
}

function chooseMode(state: GameState, bot: PlayerId): 'attack' | 'defense' {
  const preview = rawCombatPreview(state)
  const rival = otherPlayer(bot)
  if (state.players[bot].lives <= 2) return 'defense'
  if (state.players[rival].lives <= 2) return 'attack'
  if (preview.attack[rival] > preview.defense[bot]) return 'defense'
  return 'attack'
}

export function chooseBotAction(state: GameState, bot: PlayerId = 1): GameAction | null {
  if (state.phase === 'combat') return { type: 'CONFIRM_COMBAT' }
  if (state.phase === 'round_over') return { type: 'START_NEXT_ROUND' }
  if (state.phase === 'game_over') return null

  const actor = getActingPlayer(state)
  if (actor !== bot) return null

  if (state.pending) {
    const pending = state.pending
    if (pending.type === 'dual') {
      return {
        type: 'CHOOSE_MODE',
        player: bot,
        uid: pending.sourceUid,
        mode: chooseMode(state, bot),
      }
    }
    if (pending.type === 'muerte') {
      const discard = state.players[bot].discard
      if (discard.length === 0) return { type: 'SKIP', player: bot }
      const best = [...discard].sort((a, b) => cardValue(b.defId) - cardValue(a.defId))[0]
      return { type: 'CHOOSE_DISCARD', player: bot, uid: best.uid }
    }
    const targets = getLegalTargets(state)
    if (targets.length === 0) return { type: 'SKIP', player: bot }
    if (pending.type === 'fantasma') {
      return { type: 'CHOOSE_TARGET', player: bot, uid: targets[0] }
    }
    if (pending.type === 'mago') {
      const basics = state.players[bot].table.filter((card) => targets.includes(card.card.uid))
      const best = [...basics].sort(
        (a, b) =>
          CARD_DEFS[b.card.defId].attack +
          CARD_DEFS[b.card.defId].defense -
          (CARD_DEFS[a.card.defId].attack + CARD_DEFS[a.card.defId].defense),
      )[0]
      return { type: 'CHOOSE_TARGET', player: bot, uid: best.card.uid }
    }
    if (pending.type === 'esqueleto') {
      return {
        type: 'CHOOSE_TARGET',
        player: bot,
        uid: pickBestTarget(state, targets, true),
      }
    }
    if (pending.type === 'calamar') {
      const rivalTargets = targets.filter((uid) =>
        state.players[otherPlayer(bot)].table.some((card) => card.card.uid === uid),
      )
      const pool = rivalTargets.length > 0 ? rivalTargets : targets
      return { type: 'CHOOSE_TARGET', player: bot, uid: pickBestTarget(state, pool, true) }
    }
    return { type: 'CHOOSE_TARGET', player: bot, uid: pickBestTarget(state, targets, true) }
  }

  if (state.phase === 'placement') return choosePlacement(state, bot)
  return null
}
