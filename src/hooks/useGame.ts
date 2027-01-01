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
import {
  buildModeSummary,
  clearRoomCodeFromUrl,
  OnlineSession,
  roleToPlayerId,
  savePlayerName,
  type OnlineMessage,
  type OnlinePhase,
  type OnlineRole,
} from '../utils/online.ts'

export interface OnlineUiState {
  phase: OnlinePhase
  role: OnlineRole | null
  roomCode: string
  roomPassword: string
  modeSummary: string
  statusMessage: string
  myRematchReady: boolean
  rivalRematchReady: boolean
}

const INITIAL_ONLINE: OnlineUiState = {
  phase: 'idle',
  role: null,
  roomCode: '',
  roomPassword: '',
  modeSummary: '',
  statusMessage: '',
  myRematchReady: false,
  rivalRematchReady: false,
}

function needsPrivacy(state: GameState): boolean {
  return (
    state.mode === 'local' &&
    state.phase !== 'combat' &&
    state.phase !== 'game_over' &&
    state.phase !== 'round_over'
  )
}

function isActionAllowedForGuest(action: GameAction): boolean {
  if (action.type === 'CONFIRM_COMBAT' || action.type === 'START_NEXT_ROUND') return true
  return action.player === 1
}

export function useGame() {
  const [state, setState] = useState<GameState | null>(null)
  const [privacyFor, setPrivacyFor] = useState<PlayerId | null>(null)
  const [botPaused, setBotPaused] = useState(false)
  const [online, setOnline] = useState<OnlineUiState>(INITIAL_ONLINE)

  const stateRef = useRef<GameState | null>(null)
  stateRef.current = state

  const sessionRef = useRef<OnlineSession | null>(null)
  const hostConfigRef = useRef<{
    hostName: string
    guestName: string
    expansions: ExpansionFlags
    custom?: CustomRules
  } | null>(null)

  const rematchRef = useRef<{ my: boolean; rival: boolean }>({ my: false, rival: false })

  const destroyOnline = useCallback(() => {
    if (sessionRef.current) {
      sessionRef.current.destroy()
      sessionRef.current = null
    }
    hostConfigRef.current = null
    rematchRef.current = { my: false, rival: false }
    setOnline(INITIAL_ONLINE)
  }, [])

  useEffect(() => destroyOnline, [destroyOnline])

  const startHostOnlineMatch = useCallback((guestName: string) => {
    const cfg = hostConfigRef.current
    const session = sessionRef.current
    if (!cfg || !session) return
    cfg.guestName = guestName
    const next = createGame({
      mode: 'online',
      names: [cfg.hostName, cfg.guestName],
      expansions: cfg.expansions,
      custom: cfg.custom,
      seed: Date.now(),
    })
    rematchRef.current = { my: false, rival: false }
    stateRef.current = next
    setState(next)
    setPrivacyFor(null)
    setOnline((prev) => ({
      ...prev,
      myRematchReady: false,
      rivalRematchReady: false,
    }))
    session.send({ type: 'STATE', state: next })
  }, [])

  const maybeTriggerRematch = useCallback(() => {
    const session = sessionRef.current
    if (!session || session.getRole() !== 'host') return
    if (rematchRef.current.my && rematchRef.current.rival && hostConfigRef.current) {
      startHostOnlineMatch(hostConfigRef.current.guestName)
    }
  }, [startHostOnlineMatch])

  const handleOnlineMessage = useCallback(
    (msg: OnlineMessage) => {
      const session = sessionRef.current
      if (!session) return

      if (msg.type === 'HELLO' && session.getRole() === 'host') {
        if (stateRef.current) {
          session.send({ type: 'STATE', state: stateRef.current })
          return
        }
        startHostOnlineMatch(msg.name.trim() || 'Invitado')
        return
      }

      if (msg.type === 'STATE' && session.getRole() === 'guest') {
        rematchRef.current = { my: false, rival: false }
        stateRef.current = msg.state
        setState(msg.state)
        setPrivacyFor(null)
        setOnline((prev) => ({
          ...prev,
          myRematchReady: false,
          rivalRematchReady: false,
        }))
        return
      }

      if (msg.type === 'ACTION' && session.getRole() === 'host') {
        const current = stateRef.current
        if (!current || current.mode !== 'online') return
        if (!isActionAllowedForGuest(msg.action)) return
        const next = applyAction(current, msg.action)
        stateRef.current = next
        setState(next)
        session.send({ type: 'STATE', state: next })
        return
      }

      if (msg.type === 'REMATCH_VOTE') {
        rematchRef.current.rival = msg.ready
        setOnline((prev) => ({ ...prev, rivalRematchReady: msg.ready }))
        maybeTriggerRematch()
      }
    },
    [startHostOnlineMatch, maybeTriggerRematch],
  )

  const createSession = useCallback(
    (role: OnlineRole) => {
      destroyOnline()
      setOnline({
        ...INITIAL_ONLINE,
        role,
        phase: role === 'host' ? 'creating' : 'joining',
      })
      const session = new OnlineSession({
        onRoomCode: (code) => {
          setOnline((prev) => ({ ...prev, roomCode: code }))
        },
        onPhaseChange: (phase, message) => {
          setOnline((prev) => ({
            ...prev,
            phase,
            statusMessage: message ?? '',
          }))
        },
        onMessage: handleOnlineMessage,
      })
      sessionRef.current = session
      return session
    },
    [destroyOnline, handleOnlineMessage],
  )

  const hostOnline = useCallback(
    (
      hostName: string,
      expansions: ExpansionFlags,
      custom?: CustomRules,
      password = '',
    ) => {
      const cleanName = hostName.trim() || 'Anfitrión'
      const cleanPassword = password.trim()
      savePlayerName(cleanName)
      clearRoomCodeFromUrl()
      stateRef.current = null
      setState(null)
      setPrivacyFor(null)
      setBotPaused(false)
      const session = createSession('host')
      const modeSummary = buildModeSummary(expansions, custom)
      setOnline((prev) => ({ ...prev, roomPassword: cleanPassword, modeSummary }))
      hostConfigRef.current = {
        hostName: cleanName,
        guestName: 'Invitado',
        expansions,
        custom,
      }
      session.hostRoom({
        hostName: cleanName,
        modeSummary,
        password: cleanPassword,
      })
    },
    [createSession],
  )

  const joinOnline = useCallback(
    (roomCode: string, guestName: string, password = '') => {
      const cleanName = guestName.trim() || 'Invitado'
      savePlayerName(cleanName)
      clearRoomCodeFromUrl()
      stateRef.current = null
      setState(null)
      setPrivacyFor(null)
      setBotPaused(false)
      const session = createSession('guest')
      session.joinRoom(roomCode, cleanName, password)
    },
    [createSession],
  )

  const submitOnlinePassword = useCallback((password: string) => {
    sessionRef.current?.submitPassword(password)
  }, [])

  const requestRematch = useCallback(() => {
    const session = sessionRef.current
    if (!session) return
    rematchRef.current.my = true
    setOnline((prev) => ({ ...prev, myRematchReady: true }))
    session.send({ type: 'REMATCH_VOTE', ready: true })
    maybeTriggerRematch()
  }, [maybeTriggerRematch])

  const dispatch = useCallback((action: GameAction) => {
    const current = stateRef.current
    if (!current) return

    if (current.mode === 'online') {
      const session = sessionRef.current
      if (!session) return
      if (session.getRole() === 'guest') {
        session.send({ type: 'ACTION', action })
        return
      }
      const next = applyAction(current, action)
      stateRef.current = next
      setState(next)
      session.send({ type: 'STATE', state: next })
      return
    }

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
      destroyOnline()
      const game = createGame({ mode, expansions, names, custom, seed: Date.now() })
      stateRef.current = game
      setState(game)
      setPrivacyFor(mode === 'local' ? game.currentPlayer : null)
      setBotPaused(false)
    },
    [destroyOnline],
  )

  const reset = useCallback(() => {
    destroyOnline()
    clearRoomCodeFromUrl()
    stateRef.current = null
    setState(null)
    setPrivacyFor(null)
    setBotPaused(false)
  }, [destroyOnline])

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
    if (state.mode === 'online') return online.role ? roleToPlayerId(online.role) : 0
    return privacyFor ?? acting ?? 0
  }, [state, online.role, privacyFor, acting])

  return {
    state,
    dispatch,
    start,
    hostOnline,
    joinOnline,
    submitOnlinePassword,
    requestRematch,
    online,
    reset,
    acting,
    privacyFor,
    confirmPrivacy: () => setPrivacyFor(null),
    human,
    setBotPaused,
  }
}
