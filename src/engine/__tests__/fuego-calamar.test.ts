import { describe, expect, it } from 'vitest'
import { act, ready, uidOnTable } from './helpers.ts'

describe('Fuego vs Calamar', () => {
  it('Fuego se resuelve antes y puede anular Calamar', () => {
    let state = ready({
      initiative: 0,
      start: 'resolution',
      players: [
        { table: ['fuego'], lives: 5 },
        { table: ['calamar', 'dragon'], lives: 5 },
      ],
    })

    expect(state.pending?.type).toBe('fuego')
    expect(state.pending?.player).toBe(0)

    const calamar = uidOnTable(state, 1, 'calamar')
    state = act(state, { type: 'CHOOSE_TARGET', player: 0, uid: calamar })

    expect(state.players[1].table.some((card) => card.card.defId === 'calamar')).toBe(false)
    expect(state.players[1].hand.some((card) => card.defId === 'dragon')).toBe(false)
    expect(state.players[1].discard.some((card) => card.defId === 'calamar')).toBe(true)
    expect(state.players[0].discard.some((card) => card.defId === 'fuego')).toBe(true)
    expect(state.players[1].table.some((card) => card.card.defId === 'dragon')).toBe(true)
    expect(state.phase).toBe('combat')
  })

  it('si Fuego no anula Calamar, Calamar puede devolver una carta a su mano', () => {
    let state = ready({
      initiative: 0,
      start: 'resolution',
      players: [
        { table: ['fuego', 'oso'], lives: 5 },
        { table: ['calamar', 'dragon'], lives: 5 },
      ],
    })

    const dragon = uidOnTable(state, 1, 'dragon')
    state = act(state, { type: 'CHOOSE_TARGET', player: 0, uid: dragon })
    expect(state.pending?.type).toBe('calamar')

    const oso = uidOnTable(state, 0, 'oso')
    state = act(state, { type: 'CHOOSE_TARGET', player: 1, uid: oso })

    expect(state.players[0].hand.some((card) => card.defId === 'oso')).toBe(true)
    expect(state.players[0].table.some((card) => card.card.defId === 'oso')).toBe(false)
  })
})
