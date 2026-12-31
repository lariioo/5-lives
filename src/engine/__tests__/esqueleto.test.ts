import { describe, expect, it } from 'vitest'
import { act, ready, uidOnTable } from './helpers.ts'

describe('Esqueleto', () => {
  it('bloquea todo el daño de un Dragón potenciado por Mago', () => {
    let state = ready({
      initiative: 0,
      start: 'resolution',
      players: [
        { table: ['dragon', 'mago'], lives: 5 },
        { table: ['esqueleto', 'oso'], lives: 4 },
      ],
    })

    expect(state.pending?.type).toBe('mago')
    const dragon = uidOnTable(state, 0, 'dragon')
    state = act(state, { type: 'CHOOSE_TARGET', player: 0, uid: dragon })

    expect(state.pending?.type).toBe('esqueleto')
    state = act(state, { type: 'CHOOSE_TARGET', player: 1, uid: dragon })

    expect(state.phase).toBe('combat')
    expect(state.lastCombat?.sides[1].damageTaken).toBe(0)
    expect(state.players[1].lives).toBe(4)
    expect(state.players[0].table.find((card) => card.card.defId === 'dragon')?.magoBonus).toBe(1)
    expect(state.players[0].table.find((card) => card.card.defId === 'dragon')?.blocked).toBe(true)
  })

  it('si bloquea Gusano, anula el ataque pero no la ruptura de escudo', () => {
    let state = ready({
      initiative: 0,
      start: 'resolution',
      players: [
        { table: ['gusano'], lives: 5 },
        { table: ['esqueleto', 'oso'], lives: 5 },
      ],
    })

    expect(state.pending?.type).toBe('esqueleto')
    const gusano = uidOnTable(state, 0, 'gusano')
    state = act(state, { type: 'CHOOSE_TARGET', player: 1, uid: gusano })

    expect(state.phase).toBe('combat')
    expect(state.lastCombat?.sides[0].attack).toBe(0)
    expect(state.lastCombat?.sides[1].defense).toBe(2)
    expect(state.lastCombat?.sides[1].defenseAfterGusano).toBe(1)
    expect(state.lastCombat?.sides[1].damageTaken).toBe(0)
    expect(state.players[1].lives).toBe(5)
  })
})
