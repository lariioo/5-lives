export { CARD_DEFS, BASIC_IDS, SPECIAL_IDS, cardName } from './catalog.ts'
export { previewCombat, rawCombatPreview, cardAttack, cardDefense } from './combat.ts'
export {
  applyAction,
  getActingPlayer,
  getLegalTargets,
  revealForResolution,
  startGame,
} from './game.ts'
export { chooseBotAction } from './bot.ts'
export {
  createGame,
  createScenario,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_EXPANSIONS,
  otherPlayer,
} from './setup.ts'
export type {
  CardDef,
  CardId,
  CardInstance,
  CombatResult,
  CustomRules,
  DualMode,
  ExpansionFlags,
  GameAction,
  GameConfig,
  GameMode,
  GameState,
  Phase,
  PlayedCard,
  PlayerId,
  PlayerState,
} from './types.ts'
