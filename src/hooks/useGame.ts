import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  applyAction,
  chooseBotAction,
  createGame,
  getActingPlayer,
  type CustomRules,
  type ExpansionFlags,
  type GameAction,
  type GameMode,
  type GameState,
  type PlayerId,
} from '../engine/index.ts'

function needsPrivacy(state: GameState): boolean {
  return (
    state.mode === 'local' &&
    state.phase !== 'combat' &&
    state.phase !== 'game_over' &&
    state.phase !== 'round_over'
  )
}

export function useGame() {
  const [state, setState] = useState<GameState | null>(null)
  const [privacyFor, setPrivacyFor] = useState<PlayerId | null>(null)
  const [botPaused, setBotPaused] = useState(false)
  const stateRef = useRef<GameState | null>(null)
  stateRef.current = state

  const dispatch = useCallback((action: GameAction) => {
    const current = stateRef.current
    if (!current) return
    const next = applyAction(current, action)
    stateRef.current = next
    setState(next)
    if (needsPrivacy(next)) {
      const prevActor = getActingPlayer(current)
      const nextActor = getActingPlayer(next)
      if (nextActor !== null && nextActor !== prevActor) {
        setPrivacyFor(nextActor)
      }
    }
  }, [])

  const start = useCallback(
    (
      mode: GameMode,
      expansions: ExpansionFlags,
      names: [string, string],
      custom?: CustomRules,
    ) => {
      const game = createGame({ mode, expansions, names, custom, seed: Date.now() })
      stateRef.current = game
      setState(game)
      setPrivacyFor(mode === 'local' ? game.currentPlayer : null)
      setBotPaused(false)
    },
    [],
  )

  const reset = useCallback(() => {
    stateRef.current = null
    setState(null)
    setPrivacyFor(null)
    setBotPaused(false)
  }, [])

  const acting = state ? getActingPlayer(state) : null

  useEffect(() => {
    if (!state || state.mode !== 'bot') return
    if (acting !== 1 || botPaused) return
    const action = chooseBotAction(state, 1)
    if (!action) return
    const delay = state.phase === 'placement' ? 850 : 1050
    const timer = window.setTimeout(() => {
      dispatch(action)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [state, acting, botPaused, dispatch])

  const human = useMemo<PlayerId>(() => {
    if (!state) return 0
    if (state.mode === 'bot') return 0
    return privacyFor ?? acting ?? 0
  }, [state, privacyFor, acting])

  return {
    state,
    dispatch,
    start,
    reset,
    acting,
    privacyFor,
    confirmPrivacy: () => setPrivacyFor(null),
    human,
    setBotPaused,
  }
}
