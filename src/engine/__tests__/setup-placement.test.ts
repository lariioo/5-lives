import { describe, expect, it } from 'vitest'
import { applyAction, startGame } from '../game.ts'
import { createGame, createScenario } from '../setup.ts'

describe('Preparación', () => {
  it('reparte 6 básicas + 2 especiales y deja 16 en el mazo', () => {
    const state = createGame({
      mode: 'bot',
      names: ['Tú', 'Bot'],
      expansions: {
        allIn: false,
        vidente: false,
        hardcore: false,
        pairedStrategies: false,
        bestOf3: false,
      },
      seed: 42,
    })

    expect(state.players[0].hand).toHaveLength(8)
    expect(state.players[0].deck).toHaveLength(16)
    expect(state.players[0].lives).toBe(5)
    expect(state.players[0].hand.filter((card) => ['pajaro', 'lobo', 'dragon', 'robot', 'oso', 'dinosaurio'].includes(card.defId))).toHaveLength(6)
  })
})

describe('Colocación', () => {
  it('permite plantarse con 0 cartas y deja seguir al rival', () => {
    let state = startGame(
      createScenario({
        initiative: 0,
        start: 'placement',
        players: [
          { hand: ['pajaro', 'robot'], lives: 5 },
          { hand: ['lobo', 'oso'], lives: 5 },
        ],
      }),
    )

    state = applyAction(state, { type: 'STAND', player: 0 })
    expect(state.players[0].stood).toBe(true)
    expect(state.currentPlayer).toBe(1)
    expect(state.phase).toBe('placement')
  })

  it('al terminar el asalto cada jugador roba 2 cartas reales a su mano', () => {
    let state = startGame(
      createScenario({
        initiative: 0,
        start: 'resolution',
        players: [
          { hand: ['pajaro'], table: ['lobo'], deck: ['hada', 'fuego', 'mago'], lives: 5 },
          { hand: ['robot'], table: ['oso'], deck: ['calamar', 'rata', 'arana'], lives: 5 },
        ],
      }),
    )

    expect(state.phase).toBe('combat')
    state = applyAction(state, { type: 'CONFIRM_COMBAT' })

    expect(state.phase).toBe('placement')
    expect(state.assault).toBe(2)
    expect(state.players[0].hand).toHaveLength(3)
    expect(state.players[0].deck).toHaveLength(1)
    expect(state.players[0].hand.map((c) => c.defId)).toEqual(['pajaro', 'hada', 'fuego'])
    expect(state.players[1].hand).toHaveLength(3)
    expect(state.players[1].deck).toHaveLength(1)
    expect(state.players[1].hand.map((c) => c.defId)).toEqual(['robot', 'calamar', 'rata'])
  })

  it('permite jugar varias cartas marcadas de golpe hasta el límite de 4 y seguir añadiendo después', () => {
    let state = startGame(
      createScenario({
        initiative: 0,
        start: 'placement',
        players: [
          { hand: ['pajaro', 'lobo', 'oso', 'dragon', 'hada'], lives: 5 },
          { hand: ['robot', 'dinosaurio'], lives: 5 },
        ],
      }),
    )

    const firstBatch = state.players[0].hand.slice(0, 2).map((c) => c.uid)
    state = applyAction(state, { type: 'PLAY_CARDS', player: 0, uids: firstBatch })
    expect(state.players[0].table).toHaveLength(2)
    expect(state.players[0].stood).toBe(false)
    expect(state.currentPlayer).toBe(1)

    // Rival se planta y el jugador 0 puede añadir 2 cartas más hasta llegar al límite de 4
    state = applyAction(state, { type: 'STAND', player: 1 })
    expect(state.currentPlayer).toBe(0)

    const secondBatch = state.players[0].hand.slice(0, 2).map((c) => c.uid)
    state = applyAction(state, { type: 'PLAY_CARDS', player: 0, uids: secondBatch })
    expect(state.players[0].table).toHaveLength(4)
    expect(state.players[0].stood).toBe(true)
  })

  it('aplica correctamente los parámetros de partida personalizada', () => {
    const state = createGame({
      mode: 'bot',
      names: ['Tú', 'Bot'],
      expansions: {
        allIn: false,
        vidente: false,
        hardcore: false,
        pairedStrategies: false,
        bestOf3: false,
      },
      custom: {
        enabled: true,
        startingLives: 8,
        startingSpecials: 4,
        startWithBasics: true,
        drawPerAssault: 3,
        maxCardsPerAssault: 5,
      },
      seed: 99,
    })

    expect(state.players[0].lives).toBe(8)
    expect(state.maxLives).toBe(8)
    expect(state.players[0].hand).toHaveLength(10) // 6 básicas + 4 especiales
    expect(state.players[0].deck).toHaveLength(14)
    expect(state.drawCountPerAssault).toBe(3)
    expect(state.maxCardsPerAssault).toBe(5)
  })
})
