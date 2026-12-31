import { useState } from 'react'
import { GameScreen } from './components/GameScreen.tsx'
import { MenuScreen } from './components/MenuScreen.tsx'
import { RulesModal } from './components/RulesModal.tsx'
import { useGame } from './hooks/useGame.ts'

export default function App() {
  const game = useGame()
  const [rules, setRules] = useState(false)

  return (
    <>
      {!game.state ? (
        <MenuScreen
          onStart={(mode, expansions) =>
            game.start(
              mode,
              expansions,
              mode === 'bot' ? ['Tú', 'Bot'] : ['Jugador 1', 'Jugador 2'],
            )
          }
          onRules={() => setRules(true)}
        />
      ) : (
        <GameScreen
          state={game.state}
          viewer={game.human}
          acting={game.acting}
          privacyFor={game.privacyFor}
          onAction={game.dispatch}
          onConfirmPrivacy={game.confirmPrivacy}
          onRules={() => setRules(true)}
          onExit={game.reset}
        />
      )}
      {rules && <RulesModal onClose={() => setRules(false)} />}
    </>
  )
}
