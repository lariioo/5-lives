import { describe, expect, it } from 'vitest'
import { applyAction, startGame } from '../game.ts'
import { createScenario } from '../setup.ts'

describe('Fantasma', () => {
  it('vuelve a la fase de colocación después de revelar una carta rival', () => {
    let state = startGame(
      createScenario({
        initiative: 0,
        start: 'placement',
        players: [
          { hand: ['fantasma', 'pajaro'], lives: 5 },
          { hand: ['oso'], table: ['dragon'], lives: 5 },
        ],
      }),
    )

    const fantasma = state.players[0].hand.find((card) => card.defId === 'fantasma')
    expect(fantasma).toBeTruthy()
    state = applyAction(state, { type: 'PLAY_CARD', player: 0, uid: fantasma!.uid })
    expect(state.pending?.type).toBe('fantasma')

    const dragon = state.players[1].table.find((card) => card.card.defId === 'dragon')
    state = applyAction(state, { type: 'CHOOSE_TARGET', player: 0, uid: dragon!.card.uid })

    expect(state.players[1].table[0].faceUp).toBe(true)
    expect(state.phase).toBe('placement')
    expect(state.pending).toBeNull()
    expect(state.currentPlayer).toBe(1)
  })

  it('si se juega en el primer turno sin cartas rivales, espera y revela cuando el rival baja una carta', () => {
    let state = startGame(
      createScenario({
        initiative: 0,
        start: 'placement',
        players: [
          { hand: ['fantasma', 'lobo'], lives: 5 },
          { hand: ['dragon', 'oso'], lives: 5 },
        ],
      }),
    )

    const fantasma = state.players[0].hand.find((card) => card.defId === 'fantasma')!
    state = applyAction(state, { type: 'PLAY_CARDS', player: 0, uids: [fantasma.uid] })
    expect(state.pending).toBeNull()
    expect(state.currentPlayer).toBe(1)

    const dragon = state.players[1].hand.find((card) => card.defId === 'dragon')!
    state = applyAction(state, { type: 'PLAY_CARD', player: 1, uid: dragon.uid })

    expect(state.pending?.type).toBe('fantasma')
    expect(state.pending?.player).toBe(0)

    state = applyAction(state, { type: 'CHOOSE_TARGET', player: 0, uid: dragon.uid })
    expect(state.players[1].table[0].faceUp).toBe(true)
    expect(state.pending).toBeNull()
    expect(state.phase).toBe('placement')
    expect(state.currentPlayer).toBe(0)
  })
})
