import { useState } from 'react'
import { CardArtModal } from './components/CardArtModal.tsx'
import { GameScreen } from './components/GameScreen.tsx'
import { MenuScreen } from './components/MenuScreen.tsx'
import { RulesModal } from './components/RulesModal.tsx'
import { useGame } from './hooks/useGame.ts'

export default function App() {
  const game = useGame()
  const [rules, setRules] = useState(false)
  const [artOpen, setArtOpen] = useState(false)

  return (
    <>
      {!game.state ? (
        <MenuScreen
          onStart={(mode, expansions, custom) =>
            game.start(
              mode,
              expansions,
              mode === 'bot' ? ['Tú', 'Bot'] : ['Jugador 1', 'Jugador 2'],
              custom,
            )
          }
          onRules={() => setRules(true)}
          onOpenArt={() => setArtOpen(true)}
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
          onOpenArt={() => setArtOpen(true)}
          onBotPauseChange={game.setBotPaused}
          onExit={game.reset}
        />
      )}
      {rules && <RulesModal onClose={() => setRules(false)} />}
      {artOpen && <CardArtModal onClose={() => setArtOpen(false)} />}
    </>
  )
}
