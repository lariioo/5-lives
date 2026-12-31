import { useState } from 'react'
import { CardArtModal } from './components/CardArtModal.tsx'
import { GameScreen } from './components/GameScreen.tsx'
import { InstallAppModal } from './components/InstallAppModal.tsx'
import { MenuScreen } from './components/MenuScreen.tsx'
import { OnlineLobbyScreen } from './components/OnlineLobbyScreen.tsx'
import { RulesModal } from './components/RulesModal.tsx'
import { useGame } from './hooks/useGame.ts'
import { useInstallPrompt } from './hooks/useInstallPrompt.ts'

export default function App() {
  const game = useGame()
  const install = useInstallPrompt()
  const [rules, setRules] = useState(false)
  const [artOpen, setArtOpen] = useState(false)
  const [installOpen, setInstallOpen] = useState(false)

  const inOnlineLobby = !game.state && game.online.phase !== 'idle'

  return (
    <>
      {game.state ? (
        <GameScreen
          state={game.state}
          viewer={game.human}
          acting={game.acting}
          privacyFor={game.privacyFor}
          online={game.online}
          onAction={game.dispatch}
          onConfirmPrivacy={game.confirmPrivacy}
          onRematch={game.requestRematch}
          onRules={() => setRules(true)}
          onOpenArt={() => setArtOpen(true)}
          onBotPauseChange={game.setBotPaused}
          onExit={game.reset}
        />
      ) : inOnlineLobby ? (
        <OnlineLobbyScreen
          online={game.online}
          onSubmitPassword={game.submitOnlinePassword}
          onCancel={game.reset}
        />
      ) : (
        <MenuScreen
          onStart={(mode, expansions, custom) =>
            game.start(
              mode,
              expansions,
              mode === 'bot' ? ['Tú', 'Bot'] : ['Jugador 1', 'Jugador 2'],
              custom,
            )
          }
          onHostOnline={game.hostOnline}
          onJoinOnline={game.joinOnline}
          onRules={() => setRules(true)}
          onOpenArt={() => setArtOpen(true)}
          showInstallButton={!install.isInstalled}
          onOpenInstall={() => setInstallOpen(true)}
        />
      )}
      {rules && <RulesModal onClose={() => setRules(false)} />}
      {artOpen && <CardArtModal onClose={() => setArtOpen(false)} />}
      {installOpen && !install.isInstalled && (
        <InstallAppModal
          canNativeInstall={install.canNativeInstall}
          platform={install.platform}
          onInstall={install.triggerNativeInstall}
          onClose={() => setInstallOpen(false)}
        />
      )}
    </>
  )
}
