import { applyAction, startGame } from '../game.ts'
import { createScenario } from '../setup.ts'
import type { CardId, GameAction, GameState, PlayerId, ScenarioOptions } from '../types.ts'

export function ready(options: ScenarioOptions): GameState {
  return startGame(createScenario(options))
}

export function act(state: GameState, action: GameAction): GameState {
  return applyAction(state, action)
}

export function uidOnTable(state: GameState, player: PlayerId, defId: CardId): string {
  const found = state.players[player].table.find((card) => card.card.defId === defId)
  if (!found) throw new Error(`No está ${defId} en la mesa de ${player}`)
  return found.card.uid
}

export function uidInDiscard(state: GameState, player: PlayerId, defId: CardId): string {
  const found = state.players[player].discard.find((card) => card.defId === defId)
  if (!found) throw new Error(`No está ${defId} en el descarte de ${player}`)
  return found.uid
}
