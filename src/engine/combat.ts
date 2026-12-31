import { CARD_DEFS, isAttackCard, isDual } from './catalog.ts'
import type {
  CombatResult,
  CombatSide,
  GameState,
  PlayedCard,
  PlayerId,
  Winner,
} from './types.ts'

export function cardAttack(played: PlayedCard): number {
  if (played.blocked) return 0
  const def = CARD_DEFS[played.card.defId]
  if (def.basic && def.role === 'attack') return def.attack + played.magoBonus
  if (played.card.defId === 'caballero') return 1
  if (played.card.defId === 'gusano') return 1
  if (isDual(played.card.defId) && played.dualMode === 'attack') return def.attack
  return 0
}

export function cardDefense(played: PlayedCard): number {
  const def = CARD_DEFS[played.card.defId]
  if (def.basic && def.role === 'defense') return def.defense + played.magoBonus
  if (played.card.defId === 'caballero') return 1
  if (isDual(played.card.defId) && played.dualMode === 'defense') return def.defense
  return 0
}

export function totalAttack(table: PlayedCard[]): number {
  return table.reduce((sum, card) => sum + cardAttack(card), 0)
}

export function totalDefense(table: PlayedCard[]): number {
  return table.reduce((sum, card) => sum + cardDefense(card), 0)
}

export function gusanoCount(table: PlayedCard[]): number {
  return table.filter((card) => card.card.defId === 'gusano').length
}

export function hadaCount(table: PlayedCard[]): number {
  return table.filter((card) => card.card.defId === 'hada').length
}

export function previewCombat(state: GameState): CombatResult {
  const sides = [0, 1].map((id) => buildSide(state, id as PlayerId)) as [
    CombatSide,
    CombatSide,
  ]
  return { sides, winner: winnerFromLives(sides[0].livesAfter, sides[1].livesAfter) }
}

export function rawCombatPreview(state: GameState): {
  attack: [number, number]
  defense: [number, number]
} {
  return {
    attack: [totalAttack(state.players[0].table), totalAttack(state.players[1].table)],
    defense: [
      Math.max(0, totalDefense(state.players[0].table) - gusanoCount(state.players[1].table)),
      Math.max(0, totalDefense(state.players[1].table) - gusanoCount(state.players[0].table)),
    ],
  }
}

function buildSide(state: GameState, id: PlayerId): CombatSide {
  const self = state.players[id]
  const rival = state.players[id === 0 ? 1 : 0]
  const attack = totalAttack(self.table)
  const defense = totalDefense(self.table)
  const defenseAfterGusano = Math.max(0, defense - gusanoCount(rival.table))
  const rivalAttack = totalAttack(rival.table)
  const damageTaken = Math.max(0, rivalAttack - defenseAfterGusano)
  const livesBefore = self.lives
  const livesAfterDamage = livesBefore - damageTaken
  const hadaHeals = hadaCount(self.table)
  const livesAfter = Math.min(state.maxLives, livesAfterDamage + hadaHeals)
  return {
    attack,
    defense,
    defenseAfterGusano,
    damageTaken,
    livesBefore,
    livesAfterDamage,
    hadaHeals,
    livesAfter,
  }
}

export function winnerFromLives(lives0: number, lives1: number): Winner {
  const dead0 = lives0 <= 0
  const dead1 = lives1 <= 0
  if (dead0 && dead1) return 'draw'
  if (dead0) return 1
  if (dead1) return 0
  return null
}

export function opponentAttackCards(state: GameState, player: PlayerId): PlayedCard[] {
  const rival = state.players[player === 0 ? 1 : 0]
  return rival.table.filter(
    (card) => !card.blocked && isAttackCard(card.card.defId, card.dualMode),
  )
}
