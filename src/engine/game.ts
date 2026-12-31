import { CARD_DEFS, cardName, isDual } from './catalog.ts'
import { opponentAttackCards, previewCombat, winnerFromLives } from './combat.ts'
import { pickIndex, shuffleInPlace } from './rng.ts'
import { otherPlayer, playedFrom, resetRound } from './setup.ts'
import {
  forPlayer,
  healPlayerText,
  ownedCard,
  ownedCardLower,
  playerAction,
  toHandOf,
} from './text.ts'
import type {
  GameAction,
  GameState,
  PendingDecision,
  PlayedCard,
  PlayerId,
  Winner,
} from './types.ts'

function log(state: GameState, text: string): void {
  state.log.push({ id: state.nextLogId, text })
  state.nextLogId += 1
}

function pname(state: GameState, id: PlayerId): string {
  return state.players[id].name
}

function findOnTable(
  state: GameState,
  uid: string,
): { player: PlayerId; index: number; played: PlayedCard } | null {
  for (const id of [0, 1] as PlayerId[]) {
    const index = state.players[id].table.findIndex((card) => card.card.uid === uid)
    if (index >= 0) {
      return { player: id, index, played: state.players[id].table[index] }
    }
  }
  return null
}

function discardPlayed(state: GameState, played: PlayedCard): void {
  state.players[played.card.owner].discard.push(played.card)
}

function removeFromTable(state: GameState, uid: string): PlayedCard | null {
  const found = findOnTable(state, uid)
  if (!found) return null
  const [played] = state.players[found.player].table.splice(found.index, 1)
  return played
}

function drawCard(state: GameState, playerId: PlayerId): ReturnType<typeof playedFrom>['card'] | null {
  const player = state.players[playerId]
  if (player.deck.length === 0) {
    if (player.discard.length === 0) return null
    player.deck = player.discard
    player.discard = []
    state.rng = shuffleInPlace(player.deck, state.rng)
    log(
      state,
      playerAction(
        pname(state, playerId),
        'barajas tu descarte para formar un nuevo mazo.',
        'baraja su descarte para formar un nuevo mazo.',
      ),
    )
  }
  return player.deck.shift() ?? null
}

function revealAll(state: GameState): void {
  for (const player of state.players) {
    for (const card of player.table) card.faceUp = true
  }
  log(state, 'Se revelan todas las cartas.')
}

function canPlayMore(state: GameState, playerId: PlayerId): boolean {
  const player = state.players[playerId]
  return (
    !player.stood &&
    player.table.length < state.maxCardsPerAssault &&
    player.hand.length > 0
  )
}

function autoStandIfNeeded(state: GameState, playerId: PlayerId): void {
  const player = state.players[playerId]
  if (player.stood) return
  if (player.table.length >= state.maxCardsPerAssault || player.hand.length === 0) {
    player.stood = true
    log(state, playerAction(pname(state, playerId), 'te plantas.', 'se planta.'))
  }
}

function bothPlacementDone(state: GameState): boolean {
  autoStandIfNeeded(state, 0)
  autoStandIfNeeded(state, 1)
  return state.players[0].stood && state.players[1].stood
}

function nextPlacementPlayer(state: GameState): void {
  const current = state.currentPlayer
  const rival = otherPlayer(current)
  autoStandIfNeeded(state, current)
  autoStandIfNeeded(state, rival)
  if (canPlayMore(state, rival) && !state.players[rival].stood) {
    state.currentPlayer = rival
    return
  }
  if (canPlayMore(state, current) && !state.players[current].stood) {
    state.currentPlayer = current
    return
  }
  state.players[0].stood = true
  state.players[1].stood = true
}

function unresolved(
  state: GameState,
  defId: PlayedCard['card']['defId'],
): { player: PlayerId; played: PlayedCard }[] {
  const order: PlayerId[] = [state.initiative, otherPlayer(state.initiative)]
  const found: { player: PlayerId; played: PlayedCard }[] = []
  for (const player of order) {
    for (const played of state.players[player].table) {
      if (played.card.defId === defId && !played.resolved) {
        found.push({ player, played })
      }
    }
  }
  return found
}

function unresolvedDual(state: GameState): { player: PlayerId; played: PlayedCard }[] {
  const order: PlayerId[] = [state.initiative, otherPlayer(state.initiative)]
  const found: { player: PlayerId; played: PlayedCard }[] = []
  for (const player of order) {
    for (const played of state.players[player].table) {
      if (isDual(played.card.defId) && played.dualMode === null) {
        found.push({ player, played })
      }
    }
  }
  return found
}

export function getLegalTargets(state: GameState): string[] {
  const pending = state.pending
  if (!pending) return []
  const me = state.players[pending.player]
  const rival = state.players[otherPlayer(pending.player)]

  if (pending.type === 'fantasma') {
    return rival.table.filter((card) => !card.faceUp).map((card) => card.card.uid)
  }
  if (pending.type === 'fuego') {
    return rival.table.map((card) => card.card.uid)
  }
  if (pending.type === 'calamar') {
    return [...me.table, ...rival.table].map((card) => card.card.uid)
  }
  if (pending.type === 'mago') {
    return me.table
      .filter((card) => CARD_DEFS[card.card.defId].basic)
      .map((card) => card.card.uid)
  }
  if (pending.type === 'esqueleto') {
    return opponentAttackCards(state, pending.player).map((card) => card.card.uid)
  }
  if (pending.type === 'muerte') {
    return me.discard.map((card) => card.uid)
  }
  if (pending.type === 'dual') {
    return [pending.sourceUid]
  }
  return []
}

export function getActingPlayer(state: GameState): PlayerId | null {
  if (state.pending) return state.pending.player
  if (state.phase === 'placement' || state.phase === 'fantasma') return state.currentPlayer
  return null
}

function setPending(
  state: GameState,
  type: PendingDecision['type'],
  player: PlayerId,
  sourceUid: string,
  nested: boolean,
): void {
  state.pending = { type, player, sourceUid, nested }
  if (type === 'fantasma') state.phase = 'fantasma'
}

function markResolved(played: PlayedCard | null | undefined): void {
  if (played) played.resolved = true
}

function resolveIncoming(
  state: GameState,
  player: PlayerId,
  played: PlayedCard,
): void {
  const id = played.card.defId
  if (id === 'fantasma') {
    log(state, `${cardName(id)} entra en juego y no hace nada en esta fase.`)
    played.resolved = true
    return
  }
  if (id === 'fuego') {
    const targets = state.players[otherPlayer(player)].table
    if (targets.length === 0) {
      log(state, `${ownedCard(pname(state, player), 'Fuego')} no tiene objetivo.`)
      const removed = removeFromTable(state, played.card.uid)
      if (removed) discardPlayed(state, removed)
      return
    }
    setPending(state, 'fuego', player, played.card.uid, true)
    return
  }
  if (id === 'calamar') {
    const any = state.players[0].table.length + state.players[1].table.length > 0
    if (!any) {
      played.resolved = true
      return
    }
    setPending(state, 'calamar', player, played.card.uid, true)
    return
  }
  if (id === 'muerte' || id === 'arana' || id === 'ladron' || id === 'mago') {
    played.resolved = false
    resolveCardEffect(state, player, played)
    return
  }
  if (isDual(id)) {
    setPending(state, 'dual', player, played.card.uid, true)
    return
  }
  played.resolved = true
}

function resolveCardEffect(
  state: GameState,
  player: PlayerId,
  played: PlayedCard,
): void {
  const id = played.card.defId
  if (played.resolved) return

  if (id === 'muerte') {
    if (state.players[player].discard.length === 0) {
      log(state, `${ownedCard(pname(state, player), 'Muerte')} no hace nada: el descarte está vacío.`)
      played.resolved = true
      return
    }
    setPending(state, 'muerte', player, played.card.uid, false)
    return
  }

  if (id === 'arana') {
    const drawn = drawCard(state, player)
    played.resolved = true
    if (!drawn) {
      log(state, `${ownedCard(pname(state, player), 'Araña')} no encuentra cartas.`)
      return
    }
    const incoming = playedFrom(drawn, player, true)
    state.players[player].table.push(incoming)
    log(
      state,
      `${ownedCard(pname(state, player), 'Araña')} juega ${cardName(drawn.defId)}.`,
    )
    resolveIncoming(state, player, incoming)
    return
  }

  if (id === 'ladron') {
    played.resolved = true
    const rival = state.players[otherPlayer(player)]
    if (rival.hand.length === 0) {
      log(state, `${ownedCard(pname(state, player), 'Ladrón')} no encuentra cartas en la mano rival.`)
      return
    }
    const pick = pickIndex(rival.hand.length, state.rng)
    state.rng = pick.seed
    const [stolen] = rival.hand.splice(pick.index, 1)
    state.players[player].hand.push(stolen)
    log(state, `${ownedCard(pname(state, player), 'Ladrón')} roba 1 carta de la mano rival.`)
    return
  }

  if (id === 'mago') {
    const basics = state.players[player].table.filter((card) => CARD_DEFS[card.card.defId].basic)
    if (basics.length === 0) {
      log(state, `${ownedCard(pname(state, player), 'Mago')} no tiene cartas básicas propias.`)
      played.resolved = true
      return
    }
    setPending(state, 'mago', player, played.card.uid, false)
    return
  }

  played.resolved = true
}

function beginCombat(state: GameState): void {
  for (const player of state.players) {
    const worms = player.table.filter((card) => card.card.defId === 'gusano').length
    if (worms > 0) {
      log(
        state,
        `${ownedCard(player.name, 'Gusano')} rompe ${worms} de defensa rival.`,
      )
    }
  }
  state.phase = 'esqueleto'
}

function applyCombat(state: GameState): void {
  const result = previewCombat(state)
  state.lastCombat = result
  state.players[0].lives = result.sides[0].livesAfter
  state.players[1].lives = result.sides[1].livesAfter
  log(
    state,
    `${pname(state, 0)}: ataque ${result.sides[0].attack} vs defensa ${result.sides[1].defenseAfterGusano}. Daño recibido: ${result.sides[0].damageTaken}.`,
  )
  log(
    state,
    `${pname(state, 1)}: ataque ${result.sides[1].attack} vs defensa ${result.sides[0].defenseAfterGusano}. Daño recibido: ${result.sides[1].damageTaken}.`,
  )
  if (result.sides[0].hadaHeals > 0) {
    log(state, healPlayerText(pname(state, 0), result.sides[0].hadaHeals))
  }
  if (result.sides[1].hadaHeals > 0) {
    log(state, healPlayerText(pname(state, 1), result.sides[1].hadaHeals))
  }
  log(
    state,
    `Vidas: ${pname(state, 0)} ${state.players[0].lives} · ${pname(state, 1)} ${state.players[1].lives}.`,
  )
  state.phase = 'combat'
}

function finishIfNeeded(state: GameState): boolean {
  const livesWinner = winnerFromLives(state.players[0].lives, state.players[1].lives)
  if (livesWinner !== null) {
    if (state.expansions.bestOf3) {
      applyRoundScore(state, livesWinner)
      return true
    }
    state.winner = livesWinner
    state.phase = 'game_over'
    log(
      state,
      livesWinner === 'draw'
        ? 'Empate: ambos jugadores se quedan sin vidas.'
        : playerAction(pname(state, livesWinner), 'ganas la partida.', 'gana la partida.'),
    )
    return true
  }

  if (state.expansions.bestOf3) {
    const empty = state.players.some((player) => player.hand.length === 0)
    if (empty) {
      const roundWinner = compareLives(state)
      applyRoundScore(state, roundWinner)
      return true
    }
  }

  if (state.expansions.allIn || state.drawCountPerAssault === 0) {
    const emptyBoth = state.players.every((player) => player.hand.length === 0)
    if (emptyBoth) {
      const winner = compareLives(state)
      state.winner = winner
      state.phase = 'game_over'
      log(
        state,
        winner === 0 || winner === 1
          ? `Sin cartas: ${playerAction(pname(state, winner), 'ganas por tener más vidas.', 'gana por tener más vidas.')}`
          : 'Sin cartas: empate por vidas.',
      )
      return true
    }
  }

  return false
}

function compareLives(state: GameState): Winner {
  if (state.players[0].lives > state.players[1].lives) return 0
  if (state.players[1].lives > state.players[0].lives) return 1
  return 'draw'
}

function applyRoundScore(state: GameState, roundWinner: Winner): void {
  state.roundWinner = roundWinner
  if (roundWinner === 0 || roundWinner === 1) {
    state.scores[roundWinner] += 1
    log(state, playerAction(pname(state, roundWinner), 'ganas la ronda.', 'gana la ronda.'))
  } else {
    log(state, 'La ronda termina en empate. Nadie puntúa.')
  }
  if (state.scores[0] >= 2 || state.scores[1] >= 2) {
    state.winner = state.scores[0] >= 2 ? 0 : 1
    state.phase = 'game_over'
    log(
      state,
      playerAction(
        pname(state, state.winner),
        'ganas la partida al mejor de 3.',
        'gana la partida al mejor de 3.',
      ),
    )
    return
  }
  state.phase = 'round_over'
}

function doMaintenance(state: GameState): void {
  for (const player of state.players) {
    for (const played of player.table) discardPlayed(state, played)
    player.table = []
    player.stood = false
  }
  log(state, 'Las cartas jugadas van al descarte personal.')

  if (state.drawAfterAssault && state.drawCountPerAssault > 0) {
    for (const id of [0, 1] as PlayerId[]) {
      let drawnCount = 0
      for (let i = 0; i < state.drawCountPerAssault; i += 1) {
        const drawn = drawCard(state, id)
        if (!drawn) break
        state.players[id].hand.push(drawn)
        drawnCount += 1
      }
      if (drawnCount > 0) {
        const cardWord = drawnCount === 1 ? 'carta' : 'cartas'
        log(
          state,
          playerAction(
            pname(state, id),
            `robas ${drawnCount} ${cardWord}.`,
            `roba ${drawnCount} ${cardWord}.`,
          ),
        )
      }
    }
  }

  if (finishIfNeeded(state)) return

  state.initiative = otherPlayer(state.initiative)
  state.currentPlayer = state.initiative
  state.assault += 1
  state.phase = 'placement'
  state.lastCombat = state.lastCombat
  log(state, `Iniciativa ${forPlayer(pname(state, state.initiative))}.`)
}

function advance(state: GameState): GameState {
  let guard = 0
  while (guard < 200) {
    guard += 1
    if (state.pending) return state
    if (state.phase === 'game_over' || state.phase === 'round_over' || state.phase === 'combat') {
      return state
    }

    if (state.phase === 'placement' || state.phase === 'fantasma') {
      if (bothPlacementDone(state)) {
        revealAll(state)
        state.phase = 'fuego'
        continue
      }
      return state
    }

    if (state.phase === 'fuego') {
      const next = unresolved(state, 'fuego')[0]
      if (!next) {
        state.phase = 'calamar'
        continue
      }
      const targets = state.players[otherPlayer(next.player)].table
      if (targets.length === 0) {
        log(state, `${ownedCard(pname(state, next.player), 'Fuego')} no tiene objetivo.`)
        const removed = removeFromTable(state, next.played.card.uid)
        if (removed) discardPlayed(state, removed)
        continue
      }
      setPending(state, 'fuego', next.player, next.played.card.uid, false)
      return state
    }

    if (state.phase === 'calamar') {
      const next = unresolved(state, 'calamar')[0]
      if (!next) {
        state.phase = 'muerte'
        continue
      }
      setPending(state, 'calamar', next.player, next.played.card.uid, false)
      return state
    }

    if (state.phase === 'muerte') {
      const next = unresolved(state, 'muerte')[0]
      if (!next) {
        state.phase = 'arana'
        continue
      }
      resolveCardEffect(state, next.player, next.played)
      continue
    }

    if (state.phase === 'arana') {
      const next = unresolved(state, 'arana')[0]
      if (!next) {
        state.phase = 'ladron'
        continue
      }
      resolveCardEffect(state, next.player, next.played)
      continue
    }

    if (state.phase === 'ladron') {
      const next = unresolved(state, 'ladron')[0]
      if (!next) {
        state.phase = 'mago'
        continue
      }
      resolveCardEffect(state, next.player, next.played)
      continue
    }

    if (state.phase === 'mago') {
      const next = unresolved(state, 'mago')[0]
      if (!next) {
        state.phase = 'dual'
        continue
      }
      resolveCardEffect(state, next.player, next.played)
      continue
    }

    if (state.phase === 'dual') {
      const next = unresolvedDual(state)[0]
      if (!next) {
        beginCombat(state)
        continue
      }
      setPending(state, 'dual', next.player, next.played.card.uid, false)
      return state
    }

    if (state.phase === 'esqueleto') {
      const next = unresolved(state, 'esqueleto')[0]
      if (!next) {
        applyCombat(state)
        continue
      }
      const targets = opponentAttackCards(state, next.player)
      if (targets.length === 0) {
        log(
          state,
          `${ownedCard(pname(state, next.player), 'Esqueleto')} no tiene ataques que bloquear.`,
        )
        next.played.resolved = true
        continue
      }
      setPending(state, 'esqueleto', next.player, next.played.card.uid, false)
      return state
    }

    if (state.phase === 'maintenance') {
      doMaintenance(state)
      continue
    }

    return state
  }
  return state
}

function applyFuego(state: GameState, targetUid: string): void {
  const pending = state.pending
  if (!pending) return
  const source = removeFromTable(state, pending.sourceUid)
  const target = removeFromTable(state, targetUid)
  if (source) discardPlayed(state, source)
  if (target) {
    discardPlayed(state, target)
    log(
      state,
      `${ownedCard(pname(state, pending.player), 'Fuego')} anula ${cardName(target.card.defId)}.`,
    )
  }
  state.pending = null
}

function applyCalamar(state: GameState, targetUid: string): void {
  const pending = state.pending
  if (!pending) return
  const target = removeFromTable(state, targetUid)
  if (target) {
    state.players[target.card.owner].hand.push(target.card)
    log(
      state,
      `${ownedCard(pname(state, pending.player), 'Calamar')} devuelve ${cardName(target.card.defId)} ${toHandOf(pname(state, target.card.owner))}.`,
    )
  }
  const source = findOnTable(state, pending.sourceUid)
  markResolved(source?.played)
  if (pending.sourceUid === targetUid) {
    // Calamar se devolvió a sí mismo: ya no está en mesa.
  }
  state.pending = null
}

function triggerWaitingFantasma(state: GameState, justPlayedPlayer: PlayerId): void {
  const watcher = otherPlayer(justPlayedPlayer)
  // If both players already stood, all cards are about to reveal anyway.
  if (bothPlacementDone(state)) return
  const waitingFantasma = state.players[watcher].table.find(
    (card) => card.card.defId === 'fantasma' && !card.resolved,
  )
  if (!waitingFantasma) return
  const hidden = state.players[justPlayedPlayer].table.filter((c) => !c.faceUp)
  if (hidden.length === 0) return
  setPending(state, 'fantasma', watcher, waitingFantasma.card.uid, true)
}

function applyMutable(state: GameState, action: GameAction): void {
  if (action.type === 'PLAY_CARD') {
    if ((state.phase !== 'placement' && state.phase !== 'fantasma') || state.pending) return
    if (action.player !== state.currentPlayer) return
    const player = state.players[action.player]
    if (player.stood || player.table.length >= state.maxCardsPerAssault) return
    const index = player.hand.findIndex((card) => card.uid === action.uid)
    if (index < 0) return
    const [card] = player.hand.splice(index, 1)
    const faceUp = card.defId === 'fantasma'
    player.table.push(playedFrom(card, action.player, faceUp))
    log(
      state,
      faceUp
        ? playerAction(
            pname(state, action.player),
            'juegas Fantasma boca arriba.',
            'juega Fantasma boca arriba.',
          )
        : playerAction(
            pname(state, action.player),
            'bajas 1 carta boca abajo.',
            'baja 1 carta boca abajo.',
          ),
    )
    if (faceUp) {
      const hidden = state.players[otherPlayer(action.player)].table.filter((c) => !c.faceUp)
      if (hidden.length > 0) {
        setPending(state, 'fantasma', action.player, card.uid, false)
        return
      }
      log(state, 'Fantasma queda al acecho: revelará cuando el rival baje una carta.')
    }
    nextPlacementPlayer(state)
    if (!faceUp) {
      triggerWaitingFantasma(state, action.player)
    }
    return
  }

  if (action.type === 'PLAY_CARDS') {
    if ((state.phase !== 'placement' && state.phase !== 'fantasma') || state.pending) return
    if (action.player !== state.currentPlayer) return
    const player = state.players[action.player]
    const uniqueUids = Array.from(new Set(action.uids))
    if (
      player.stood ||
      uniqueUids.length === 0 ||
      player.table.length + uniqueUids.length > state.maxCardsPerAssault
    ) {
      return
    }
    if (!uniqueUids.every((uid) => player.hand.some((card) => card.uid === uid))) return

    let fantasmaUid: string | null = null
    let faceDownCount = 0

    for (const uid of uniqueUids) {
      const index = player.hand.findIndex((card) => card.uid === uid)
      if (index < 0) continue
      const [card] = player.hand.splice(index, 1)
      const faceUp = card.defId === 'fantasma'
      player.table.push(playedFrom(card, action.player, faceUp))
      if (faceUp) {
        fantasmaUid = card.uid
      } else {
        faceDownCount += 1
      }
    }

    if (faceDownCount > 0) {
      const cardWord = faceDownCount === 1 ? 'carta' : 'cartas'
      log(
        state,
        playerAction(
          pname(state, action.player),
          `bajas ${faceDownCount} ${cardWord} boca abajo.`,
          `baja ${faceDownCount} ${cardWord} boca abajo.`,
        ),
      )
    }
    if (fantasmaUid) {
      log(
        state,
        playerAction(
          pname(state, action.player),
          'juegas Fantasma boca arriba.',
          'juega Fantasma boca arriba.',
        ),
      )
      const hidden = state.players[otherPlayer(action.player)].table.filter((c) => !c.faceUp)
      if (hidden.length > 0) {
        setPending(state, 'fantasma', action.player, fantasmaUid, false)
        return
      }
      log(state, 'Fantasma queda al acecho: revelará cuando el rival baje una carta.')
    }

    nextPlacementPlayer(state)
    if (faceDownCount > 0) {
      triggerWaitingFantasma(state, action.player)
    }
    return
  }

  if (action.type === 'STAND') {
    if ((state.phase !== 'placement' && state.phase !== 'fantasma') || state.pending) return
    if (action.player !== state.currentPlayer) return
    state.players[action.player].stood = true
    log(state, playerAction(pname(state, action.player), 'te plantas.', 'se planta.'))
    nextPlacementPlayer(state)
    return
  }

  if (action.type === 'SKIP') {
    if (!state.pending || state.pending.player !== action.player) return
    if (getLegalTargets(state).length > 0) return
    const pending = state.pending
    const source = findOnTable(state, pending.sourceUid)
    if (pending.type === 'fuego') {
      const removed = removeFromTable(state, pending.sourceUid)
      if (removed) discardPlayed(state, removed)
    } else {
      markResolved(source?.played)
    }
    log(
      state,
      playerAction(
        pname(state, action.player),
        'no tienes objetivo válido.',
        'no tiene objetivo válido.',
      ),
    )
    state.pending = null
    if (pending.type === 'fantasma') {
      state.phase = 'placement'
      if (!pending.nested) nextPlacementPlayer(state)
    }
      return
    }

  if (action.type === 'CHOOSE_TARGET') {
    if (!state.pending || state.pending.player !== action.player) return
    if (!getLegalTargets(state).includes(action.uid)) return
    const pending = state.pending

    if (pending.type === 'fantasma') {
      const found = findOnTable(state, action.uid)
      if (found) {
        found.played.faceUp = true
        log(
          state,
          `Fantasma revela ${ownedCardLower(pname(state, found.player), cardName(found.played.card.defId))}.`,
        )
      }
      markResolved(findOnTable(state, pending.sourceUid)?.played)
      state.pending = null
      state.phase = 'placement'
      if (!pending.nested) {
        nextPlacementPlayer(state)
        triggerWaitingFantasma(state, pending.player)
      }
      return
    }

    if (pending.type === 'fuego') {
      applyFuego(state, action.uid)
      return
    }

    if (pending.type === 'calamar') {
      applyCalamar(state, action.uid)
      return
    }

    if (pending.type === 'mago') {
      const found = findOnTable(state, action.uid)
      if (found) {
        found.played.magoBonus += 1
        log(
          state,
          `${ownedCard(pname(state, pending.player), 'Mago')} potencia ${ownedCardLower(pname(state, pending.player), cardName(found.played.card.defId))}.`,
        )
      }
      markResolved(findOnTable(state, pending.sourceUid)?.played)
      state.pending = null
      return
    }

    if (pending.type === 'esqueleto') {
      const found = findOnTable(state, action.uid)
      if (found) {
        found.played.blocked = true
        log(
          state,
          `${ownedCard(pname(state, pending.player), 'Esqueleto')} bloquea ${cardName(found.played.card.defId)}.`,
        )
      }
      markResolved(findOnTable(state, pending.sourceUid)?.played)
      state.pending = null
    }
    return
  }

  if (action.type === 'CHOOSE_DISCARD') {
    if (!state.pending || state.pending.type !== 'muerte') return
    if (state.pending.player !== action.player) return
    const player = state.players[action.player]
    const index = player.discard.findIndex((card) => card.uid === action.uid)
    if (index < 0) return
    const [card] = player.discard.splice(index, 1)
    const incoming = playedFrom(card, action.player, true)
    player.table.push(incoming)
    log(state, `Muerte juega ${cardName(card.defId)} desde el descarte.`)
    markResolved(findOnTable(state, state.pending.sourceUid)?.played)
    state.pending = null
    resolveIncoming(state, action.player, incoming)
    return
  }

  if (action.type === 'CHOOSE_MODE') {
    if (!state.pending || state.pending.type !== 'dual') return
    if (state.pending.player !== action.player) return
    if (state.pending.sourceUid !== action.uid) return
    const found = findOnTable(state, action.uid)
    if (!found) return
    found.played.dualMode = action.mode
    found.played.resolved = true
    log(
      state,
      `${ownedCard(pname(state, action.player), cardName(found.played.card.defId))} actúa como ${action.mode === 'attack' ? 'ataque' : 'defensa'}.`,
    )
    state.pending = null
    return
  }

  if (action.type === 'CONFIRM_COMBAT') {
    if (state.phase !== 'combat') return
    const livesWinner = winnerFromLives(state.players[0].lives, state.players[1].lives)
    if (livesWinner !== null || state.expansions.bestOf3) {
      if (finishIfNeeded(state)) return
    }
    state.phase = 'maintenance'
    return
  }

  if (action.type === 'START_NEXT_ROUND') {
    if (state.phase !== 'round_over') return
    resetRound(state)
    log(state, `Comienza la ronda ${state.round}.`)
    log(state, `Iniciativa ${forPlayer(pname(state, state.initiative))}.`)
  }
}

export function startGame(state: GameState): GameState {
  return advance(structuredClone(state))
}

export function applyAction(state: GameState, action: GameAction): GameState {
  const next = structuredClone(state)
  applyMutable(next, action)
  return advance(next)
}

export function revealForResolution(state: GameState): GameState {
  const next = structuredClone(state)
  next.players[0].stood = true
  next.players[1].stood = true
  return advance(next)
}
