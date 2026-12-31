import { CARD_DEFS, isDual } from '../engine/catalog.ts'
import type { CardInstance, PlayedCard } from '../engine/types.ts'

export interface PlacementStats {
  minAtk: number
  maxAtk: number
  minDef: number
  maxDef: number
  dualPool: number
  magoCount: number
  basicAttackCount: number
  basicDefenseCount: number
  magoHasTarget: boolean
  magoWarning: boolean
  magoCanFixFromHand: boolean
  gusanoCount: number
  hadaCount: number
  hasFlexibleChoice: boolean
}

export function computePlacementStats(
  table: PlayedCard[],
  hand: CardInstance[],
  maxCardsPerAssault: number,
): PlacementStats {
  let minAtk = 0
  let minDef = 0
  let dualPool = 0
  let magoCount = 0
  let basicAttackCount = 0
  let basicDefenseCount = 0
  let gusanoCount = 0
  let hadaCount = 0

  for (const played of table) {
    if (played.blocked) continue
    const id = played.card.defId
    const def = CARD_DEFS[id]

    if (def.basic && def.role === 'attack') {
      minAtk += def.attack + played.magoBonus
      basicAttackCount += 1
    } else if (def.basic && def.role === 'defense') {
      minDef += def.defense + played.magoBonus
      basicDefenseCount += 1
    } else if (id === 'caballero') {
      minAtk += 1
      minDef += 1
    } else if (id === 'gusano') {
      minAtk += 1
      gusanoCount += 1
    } else if (isDual(id)) {
      if (played.dualMode === 'attack') {
        minAtk += def.attack
      } else if (played.dualMode === 'defense') {
        minDef += def.defense
      } else {
        dualPool += def.attack
      }
    } else if (id === 'mago') {
      magoCount += 1
    } else if (id === 'hada') {
      hadaCount += 1
    }
  }

  const magoHasTarget = basicAttackCount + basicDefenseCount > 0
  const magoBonusToAtk = basicAttackCount > 0 ? magoCount : 0
  const magoBonusToDef = basicDefenseCount > 0 ? magoCount : 0

  // If player has ONLY basic attack or ONLY basic defense, Mago bonus is guaranteed on that stat!
  const guaranteedAtkMago = basicAttackCount > 0 && basicDefenseCount === 0 ? magoCount : 0
  const guaranteedDefMago = basicDefenseCount > 0 && basicAttackCount === 0 ? magoCount : 0

  const finalMinAtk = minAtk + guaranteedAtkMago
  const finalMinDef = minDef + guaranteedDefMago
  const maxAtk = minAtk + dualPool + magoBonusToAtk
  const maxDef = minDef + dualPool + magoBonusToDef

  const hasBasicInHand = hand.some((c) => CARD_DEFS[c.defId].basic)
  const hasSlotLeft = table.length < maxCardsPerAssault
  const magoWarning = magoCount > 0 && !magoHasTarget

  return {
    minAtk: finalMinAtk,
    maxAtk,
    minDef: finalMinDef,
    maxDef,
    dualPool,
    magoCount,
    basicAttackCount,
    basicDefenseCount,
    magoHasTarget,
    magoWarning,
    magoCanFixFromHand: magoWarning && hasBasicInHand && hasSlotLeft,
    gusanoCount,
    hadaCount,
    hasFlexibleChoice: dualPool > 0 || (magoCount > 0 && basicAttackCount > 0 && basicDefenseCount > 0),
  }
}

export function formatStatRange(min: number, max: number): string {
  return min === max ? `${min}` : `${min}–${max}`
}
