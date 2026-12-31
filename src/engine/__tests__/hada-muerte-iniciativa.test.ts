import { describe, expect, it } from 'vitest'
import { act, ready, uidInDiscard, uidOnTable } from './helpers.ts'

describe('Hada', () => {
  it('salva a un jugador que baja a 1 vida y recibe 1 de daño letal', () => {
    const state = ready({
      initiative: 0,
      start: 'resolution',
      players: [
        { table: ['pajaro'], lives: 5 },
        { table: ['hada'], lives: 1 },
      ],
    })

    expect(state.phase).toBe('combat')
    expect(state.lastCombat?.sides[1].damageTaken).toBe(1)
    expect(state.lastCombat?.sides[1].livesAfterDamage).toBe(0)
    expect(state.players[1].lives).toBe(1)
    expect(state.winner).toBeNull()
  })
})

describe('Muerte', () => {
  it('permite elegir cualquier carta del descarte y jugarla al instante', () => {
    let state = ready({
      initiative: 0,
      start: 'resolution',
      players: [
        { table: ['muerte'], discard: ['dragon', 'rata'], lives: 5 },
        { table: ['robot'], lives: 5 },
      ],
    })

    expect(state.pending?.type).toBe('muerte')
    const dragon = uidInDiscard(state, 0, 'dragon')
    state = act(state, { type: 'CHOOSE_DISCARD', player: 0, uid: dragon })

    expect(state.players[0].table.some((card) => card.card.defId === 'dragon')).toBe(true)
    expect(state.players[0].discard.some((card) => card.defId === 'dragon')).toBe(false)
    expect(state.phase).toBe('combat')
    expect(state.lastCombat?.sides[0].attack).toBe(3)
    expect(state.lastCombat?.sides[1].damageTaken).toBe(2)
  })
})

describe('Iniciativa', () => {
  it('obliga a que el Jugador Inicial declare primero en decisiones simultáneas', () => {
    let state = ready({
      initiative: 1,
      start: 'resolution',
      players: [
        { table: ['fuego', 'lobo'], lives: 5 },
        { table: ['fuego', 'oso'], lives: 5 },
      ],
    })

    expect(state.pending?.type).toBe('fuego')
    expect(state.pending?.player).toBe(1)

    const lobo = uidOnTable(state, 0, 'lobo')
    state = act(state, { type: 'CHOOSE_TARGET', player: 1, uid: lobo })

    expect(state.pending?.type).toBe('fuego')
    expect(state.pending?.player).toBe(0)

    const oso = uidOnTable(state, 1, 'oso')
    state = act(state, { type: 'CHOOSE_TARGET', player: 0, uid: oso })

    expect(state.players[0].table.some((card) => card.card.defId === 'lobo')).toBe(false)
    expect(state.players[1].table.some((card) => card.card.defId === 'oso')).toBe(false)
    expect(state.phase).toBe('combat')
  })
})
