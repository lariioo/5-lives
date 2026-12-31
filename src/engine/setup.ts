import { BASIC_IDS, CARD_DEFS, SPECIAL_IDS } from './catalog.ts'
import { shuffleInPlace } from './rng.ts'
import { forPlayer } from './text.ts'
import type {
  CardId,
  CardInstance,
  CustomRules,
  ExpansionFlags,
  GameConfig,
  GameState,
  PlayedCard,
  PlayerId,
  PlayerState,
  ScenarioOptions,
} from './types.ts'

export const DEFAULT_EXPANSIONS: ExpansionFlags = {
  allIn: false,
  vidente: false,
  hardcore: false,
  pairedStrategies: false,
  bestOf3: false,
}

export const DEFAULT_CUSTOM_RULES: CustomRules = {
  enabled: false,
  startingLives: 5,
  startingSpecials: 2,
  startWithBasics: true,
  drawPerAssault: 2,
  maxCardsPerAssault: 4,
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

function normalizeCustom(partial?: Partial<CustomRules>): CustomRules {
  const merged = { ...DEFAULT_CUSTOM_RULES, ...partial }
  return {
    enabled: Boolean(merged.enabled),
    startingLives: clamp(merged.startingLives, 1, 10),
    startingSpecials: clamp(merged.startingSpecials, merged.startWithBasics ? 0 : 1, merged.startWithBasics ? 18 : 24),
    startWithBasics: Boolean(merged.startWithBasics),
    drawPerAssault: clamp(merged.drawPerAssault, 0, 6),
    maxCardsPerAssault: clamp(merged.maxCardsPerAssault, 1, 6),
  }
}

function resolveParameters(expansions: ExpansionFlags, custom: CustomRules): {
  lives: number
  maxLives: number
  maxCardsPerAssault: number
  drawCountPerAssault: number
} {
  if (custom.enabled) {
    return {
      lives: custom.startingLives,
      maxLives: custom.startingLives,
      maxCardsPerAssault: custom.maxCardsPerAssault,
      drawCountPerAssault: custom.drawPerAssault,
    }
  }
  const lives = expansions.hardcore ? 1 : 5
  const drawCountPerAssault = expansions.allIn || expansions.bestOf3 ? 0 : 2
  return {
    lives,
    maxLives: 5,
    maxCardsPerAssault: expansions.pairedStrategies ? 2 : 4,
    drawCountPerAssault,
  }
}

export function otherPlayer(id: PlayerId): PlayerId {
  return id === 0 ? 1 : 0
}

export function createDeck(owner: PlayerId): CardInstance[] {
  const cards: CardInstance[] = []
  for (const id of [...BASIC_IDS, ...SPECIAL_IDS]) {
    const copies = CARD_DEFS[id].copies
    for (let i = 0; i < copies; i += 1) {
      cards.push({ uid: `${owner}-${id}-${i}`, defId: id, owner })
    }
  }
  return cards
}

export function takeCard(
  pool: CardInstance[],
  defId: CardId,
): CardInstance {
  const index = pool.findIndex((card) => card.defId === defId)
  if (index < 0) {
    throw new Error(`No queda ninguna carta ${defId} en el mazo`)
  }
  const [card] = pool.splice(index, 1)
  return card
}

export function playedFrom(
  card: CardInstance,
  controller: PlayerId,
  faceUp: boolean,
): PlayedCard {
  return {
    card,
    controller,
    faceUp,
    magoBonus: 0,
    dualMode: null,
    blocked: false,
    resolved: false,
  }
}

function emptyPlayer(id: PlayerId, name: string, lives: number): PlayerState {
  return {
    id,
    name,
    lives,
    hand: [],
    deck: [],
    discard: [],
    table: [],
    stood: false,
  }
}

function dealStandard(
  player: PlayerState,
  rng: number,
  expansions: ExpansionFlags,
  custom: CustomRules,
): number {
  const deck = createDeck(player.id)

  if (custom.enabled) {
    if (!custom.startWithBasics) {
      const all = [...deck]
      const seed = shuffleInPlace(all, rng)
      const count = clamp(custom.startingSpecials, 1, all.length)
      player.hand = all.slice(0, count)
      player.deck = all.slice(count)
      return seed
    }
    const basics = deck.filter((card) => CARD_DEFS[card.defId].basic)
    const specials = deck.filter((card) => !CARD_DEFS[card.defId].basic)
    const seed = shuffleInPlace(specials, rng)
    const count = clamp(custom.startingSpecials, 0, specials.length)
    player.hand = [...basics, ...specials.slice(0, count)]
    player.deck = specials.slice(count)
    return seed
  }

  const basics = deck.filter((card) => CARD_DEFS[card.defId].basic)
  const specials = deck.filter((card) => !CARD_DEFS[card.defId].basic)
  const seed = shuffleInPlace(specials, rng)

  player.hand = [...basics]
  if (expansions.allIn) {
    player.hand.push(...specials.slice(0, 16))
    player.deck = specials.slice(16)
  } else if (expansions.bestOf3) {
    player.hand.push(...specials.slice(0, 2))
    player.deck = specials.slice(2)
  } else {
    player.hand.push(...specials.slice(0, 2))
    player.deck = specials.slice(2)
  }
  return seed
}

export function createGame(config: GameConfig): GameState {
  const expansions = { ...DEFAULT_EXPANSIONS, ...config.expansions }
  const custom = normalizeCustom(config.custom)
  const params = resolveParameters(expansions, custom)
  const seed = (config.seed ?? Date.now()) >>> 0
  const players: [PlayerState, PlayerState] = [
    emptyPlayer(0, config.names[0], params.lives),
    emptyPlayer(1, config.names[1], params.lives),
  ]

  let rng = dealStandard(players[0], seed, expansions, custom)
  rng = dealStandard(players[1], rng, expansions, custom)
  const firstRoll = rng % 2
  const first = firstRoll as PlayerId
  rng = (rng + 1) >>> 0

  const state: GameState = {
    seed,
    rng,
    mode: config.mode,
    expansions,
    custom,
    players,
    initiative: first,
    currentPlayer: first,
    phase: 'placement',
    assault: 1,
    round: 1,
    scores: [0, 0],
    pending: null,
    log: [],
    nextLogId: 1,
    winner: null,
    roundWinner: null,
    lastCombat: null,
    maxCardsPerAssault: params.maxCardsPerAssault,
    drawAfterAssault: params.drawCountPerAssault > 0,
    drawCountPerAssault: params.drawCountPerAssault,
    maxLives: params.maxLives,
  }

  state.log.push({
    id: state.nextLogId,
    text: `Iniciativa ${forPlayer(state.players[first].name)}.`,
  })
  state.nextLogId += 1
  return state
}

export function createScenario(options: ScenarioOptions): GameState {
  const expansions = { ...DEFAULT_EXPANSIONS, ...options.expansions }
  const custom = normalizeCustom(options.custom)
  const params = resolveParameters(expansions, custom)
  const names = options.names ?? ['Jugador 1', 'Jugador 2']
  const pools: [CardInstance[], CardInstance[]] = [createDeck(0), createDeck(1)]
  const players: [PlayerState, PlayerState] = [
    emptyPlayer(0, names[0], options.players[0].lives ?? params.lives),
    emptyPlayer(1, names[1], options.players[1].lives ?? params.lives),
  ]

  for (const id of [0, 1] as PlayerId[]) {
    const spec = options.players[id]
    const pool = pools[id]
    const player = players[id]
    for (const defId of spec.hand ?? []) player.hand.push(takeCard(pool, defId))
    for (const defId of spec.deck ?? []) player.deck.push(takeCard(pool, defId))
    for (const defId of spec.discard ?? []) player.discard.push(takeCard(pool, defId))
    for (const defId of spec.table ?? []) {
      player.table.push(playedFrom(takeCard(pool, defId), id, options.start === 'resolution'))
    }
    player.stood = spec.stood ?? options.start === 'resolution'
    if (!spec.deck) player.deck = pool
  }

  const initiative = options.initiative ?? 0
  const start = options.start ?? 'resolution'
  return {
    seed: options.seed ?? 1,
    rng: options.seed ?? 1,
    mode: 'local',
    expansions,
    custom,
    players,
    initiative,
    currentPlayer: initiative,
    phase: start === 'resolution' ? 'fuego' : 'placement',
    assault: 1,
    round: 1,
    scores: [0, 0],
    pending: null,
    log: [],
    nextLogId: 1,
    winner: null,
    roundWinner: null,
    lastCombat: null,
    maxCardsPerAssault: params.maxCardsPerAssault,
    drawAfterAssault: params.drawCountPerAssault > 0,
    drawCountPerAssault: params.drawCountPerAssault,
    maxLives: params.maxLives,
  }
}

export function resetRound(state: GameState): void {
  const params = resolveParameters(state.expansions, state.custom)
  for (const player of state.players) {
    player.lives = params.lives
    player.hand = []
    player.deck = []
    player.discard = []
    player.table = []
    player.stood = false
  }
  let rng = dealStandard(state.players[0], state.rng, state.expansions, state.custom)
  rng = dealStandard(state.players[1], rng, state.expansions, state.custom)
  const roll = rng % 2
  state.rng = rng
  state.initiative = roll as PlayerId
  state.currentPlayer = state.initiative
  state.phase = 'placement'
  state.assault = 1
  state.round += 1
  state.pending = null
  state.roundWinner = null
  state.lastCombat = null
}
