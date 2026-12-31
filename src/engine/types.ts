export type PlayerId = 0 | 1

export type CardId =
  | 'pajaro'
  | 'lobo'
  | 'dragon'
  | 'robot'
  | 'oso'
  | 'dinosaurio'
  | 'conejo'
  | 'minotauro'
  | 'caballero'
  | 'gusano'
  | 'mago'
  | 'muerte'
  | 'arana'
  | 'rata'
  | 'hada'
  | 'calamar'
  | 'fantasma'
  | 'esqueleto'
  | 'ladron'
  | 'fuego'

export type CardRole = 'attack' | 'defense' | 'special'
export type DualMode = 'attack' | 'defense'
export type GameMode = 'bot' | 'local' | 'online'
export type Winner = PlayerId | 'draw' | null

export type Phase =
  | 'placement'
  | 'fantasma'
  | 'fuego'
  | 'calamar'
  | 'muerte'
  | 'arana'
  | 'ladron'
  | 'mago'
  | 'dual'
  | 'esqueleto'
  | 'combat'
  | 'maintenance'
  | 'round_over'
  | 'game_over'

export type DecisionType =
  | 'fantasma'
  | 'fuego'
  | 'calamar'
  | 'muerte'
  | 'mago'
  | 'dual'
  | 'esqueleto'

export interface CardDef {
  id: CardId
  name: string
  copies: number
  role: CardRole
  attack: number
  defense: number
  basic: boolean
  emoji: string
  blurb: string
}

export interface CardInstance {
  uid: string
  defId: CardId
  owner: PlayerId
}

export interface PlayedCard {
  card: CardInstance
  controller: PlayerId
  faceUp: boolean
  magoBonus: number
  dualMode: DualMode | null
  blocked: boolean
  resolved: boolean
}

export interface PlayerState {
  id: PlayerId
  name: string
  lives: number
  hand: CardInstance[]
  deck: CardInstance[]
  discard: CardInstance[]
  table: PlayedCard[]
  stood: boolean
}

export interface ExpansionFlags {
  allIn: boolean
  vidente: boolean
  hardcore: boolean
  pairedStrategies: boolean
  bestOf3: boolean
}

export interface CustomRules {
  enabled: boolean
  startingLives: number
  startingSpecials: number
  startWithBasics: boolean
  drawPerAssault: number
  maxCardsPerAssault: number
}

export interface PendingDecision {
  type: DecisionType
  player: PlayerId
  sourceUid: string
  nested: boolean
}

export interface CombatSide {
  attack: number
  defense: number
  defenseAfterGusano: number
  damageTaken: number
  livesBefore: number
  livesAfterDamage: number
  hadaHeals: number
  livesAfter: number
}

export interface CombatResult {
  sides: [CombatSide, CombatSide]
  winner: Winner
}

export interface LogEntry {
  id: number
  text: string
}

export interface GameConfig {
  mode: GameMode
  names: [string, string]
  expansions: ExpansionFlags
  custom?: Partial<CustomRules>
  seed?: number
}

export interface GameState {
  seed: number
  rng: number
  mode: GameMode
  expansions: ExpansionFlags
  custom: CustomRules
  players: [PlayerState, PlayerState]
  initiative: PlayerId
  currentPlayer: PlayerId
  phase: Phase
  assault: number
  round: number
  scores: [number, number]
  pending: PendingDecision | null
  log: LogEntry[]
  nextLogId: number
  winner: Winner
  roundWinner: Winner
  lastCombat: CombatResult | null
  maxCardsPerAssault: number
  drawAfterAssault: boolean
  drawCountPerAssault: number
  maxLives: number
}

export type GameAction =
  | { type: 'PLAY_CARD'; player: PlayerId; uid: string }
  | { type: 'PLAY_CARDS'; player: PlayerId; uids: string[] }
  | { type: 'STAND'; player: PlayerId }
  | { type: 'CHOOSE_TARGET'; player: PlayerId; uid: string }
  | { type: 'CHOOSE_DISCARD'; player: PlayerId; uid: string }
  | { type: 'CHOOSE_MODE'; player: PlayerId; uid: string; mode: DualMode }
  | { type: 'SKIP'; player: PlayerId }
  | { type: 'CONFIRM_COMBAT' }
  | { type: 'START_NEXT_ROUND' }

export interface ScenarioPlayer {
  lives?: number
  hand?: CardId[]
  deck?: CardId[]
  discard?: CardId[]
  table?: CardId[]
  stood?: boolean
}

export interface ScenarioOptions {
  seed?: number
  initiative?: PlayerId
  names?: [string, string]
  expansions?: Partial<ExpansionFlags>
  custom?: Partial<CustomRules>
  players: [ScenarioPlayer, ScenarioPlayer]
  start?: 'placement' | 'resolution'
}
