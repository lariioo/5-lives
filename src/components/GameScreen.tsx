import { useMemo, useState, type ReactNode } from 'react'
import { rawCombatPreview } from '../engine/combat.ts'
import { getLegalTargets } from '../engine/game.ts'
import type { GameAction, GameState, PlayerId } from '../engine/types.ts'
import { CardView } from './CardView.tsx'

interface GameScreenProps {
  state: GameState
  viewer: PlayerId
  acting: PlayerId | null
  privacyFor: PlayerId | null
  onAction: (action: GameAction) => void
  onConfirmPrivacy: () => void
  onRules: () => void
  onExit: () => void
}

function phaseLabel(state: GameState): string {
  if (state.pending?.type === 'fantasma') return 'Fantasma: revela una carta rival'
  if (state.pending?.type === 'fuego') return 'Fuego: elige una carta rival'
  if (state.pending?.type === 'calamar') return 'Calamar: devuelve una carta a su mano'
  if (state.pending?.type === 'muerte') return 'Muerte: elige una carta de tu descarte'
  if (state.pending?.type === 'mago') return 'Mago: potencia una carta básica propia'
  if (state.pending?.type === 'dual') return 'Elige ataque o defensa'
  if (state.pending?.type === 'esqueleto') return 'Esqueleto: bloquea un ataque rival'
  if (state.phase === 'placement' || state.phase === 'fantasma') return 'Fase 1 · Colocación'
  if (state.phase === 'combat') return 'Fase 2 · Combate'
  if (state.phase === 'maintenance') return 'Fase 3 · Mantenimiento'
  if (state.phase === 'round_over') return 'Fin de ronda'
  if (state.phase === 'game_over') return 'Fin de partida'
  return 'Fase 2 · Resolución'
}

function Lives({ value }: { value: number }) {
  return (
    <div className="flex gap-1 text-lg" aria-label={`${value} vidas`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span key={index} className={index < Math.max(0, value) ? '' : 'opacity-25'}>
          ❤️
        </span>
      ))}
    </div>
  )
}

export function GameScreen({
  state,
  viewer,
  acting,
  privacyFor,
  onAction,
  onConfirmPrivacy,
  onRules,
  onExit,
}: GameScreenProps) {
  const [discardOwner, setDiscardOwner] = useState<PlayerId | null>(null)
  const rival = (viewer === 0 ? 1 : 0) as PlayerId
  const me = state.players[viewer]
  const foe = state.players[rival]
  const legal = getLegalTargets(state)
  const preview = rawCombatPreview(state)
  const placing = state.phase === 'placement' || state.phase === 'fantasma'
  const showCombat = !placing && state.phase !== 'game_over'
  const myTurn = acting === viewer && privacyFor === null
  const hideHands = privacyFor !== null
  const vidente = state.expansions.vidente

  const pendingPrompt = useMemo(() => {
    if (!state.pending || state.pending.player !== viewer || hideHands) return null
    return phaseLabel(state)
  }, [state, viewer, hideHands])

  if (privacyFor !== null) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <div className="w-full max-w-md rounded-[2rem] border-4 border-[#e0a825] bg-[#fff6e8] p-8 text-center text-[#2a1b12]">
          <p className="font-display text-sm tracking-[0.25em]">PAUSA DE PRIVACIDAD</p>
          <h2 className="mt-2 font-display text-4xl">Turno de {state.players[privacyFor].name}</h2>
          <p className="mt-3">Pulsa para ver la mano. El otro jugador no debe mirar.</p>
          <button
            className="mt-6 rounded-full bg-[#d6453d] px-6 py-3 font-display text-lg text-white"
            onClick={onConfirmPrivacy}
          >
            Ver mi mano
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-3 px-3 py-3 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl">5 LIVES</h1>
          <p className="text-sm text-[#f0d48a]">{phaseLabel(state)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {state.expansions.bestOf3 && (
            <span className="rounded-full bg-black/30 px-3 py-1 text-sm">
              Puntos {state.scores[0]}-{state.scores[1]}
            </span>
          )}
          <button className="rounded-full bg-[#fff6e8] px-3 py-1 text-sm font-bold text-[#2a1b12]" onClick={onRules}>
            Reglas / Ayuda
          </button>
          <button className="rounded-full bg-black/40 px-3 py-1 text-sm" onClick={onExit}>
            Menú
          </button>
        </div>
      </header>

      <section className="table-felt rounded-[1.6rem] border-4 border-[#c9a15b] p-3 shadow-xl">
        <PlayerBar
          name={foe.name}
          lives={foe.lives}
          deck={foe.deck.length}
          discard={foe.discard.length}
          initiative={state.initiative === rival}
          handCount={foe.hand.length}
          onDiscard={() => setDiscardOwner(rival)}
        />
        {vidente && (
          <div className="mt-2 flex flex-wrap gap-2">
            {foe.hand.map((card) => (
              <CardView key={card.uid} defId={card.defId} compact />
            ))}
          </div>
        )}
        <div className="mt-3 flex min-h-28 flex-wrap justify-center gap-2">
          {foe.table.map((played) => (
            <CardView
              key={played.card.uid}
              defId={played.card.defId}
              faceUp={played.faceUp || vidente}
              compact
              magoBonus={played.magoBonus}
              dualMode={played.dualMode}
              blocked={played.blocked}
              selected={legal.includes(played.card.uid) && myTurn}
              onClick={
                myTurn && legal.includes(played.card.uid)
                  ? () => onAction({ type: 'CHOOSE_TARGET', player: viewer, uid: played.card.uid })
                  : undefined
              }
            />
          ))}
        </div>
      </section>

      {showCombat && (
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/30 p-3 text-center text-sm sm:text-base">
          <div>
            <p className="font-display">{foe.name}</p>
            <p>Ataque {preview.attack[rival]} · Defensa {preview.defense[rival]}</p>
          </div>
          <div>
            <p className="font-display">{me.name}</p>
            <p>Ataque {preview.attack[viewer]} · Defensa {preview.defense[viewer]}</p>
          </div>
        </div>
      )}

      <section className="table-felt rounded-[1.6rem] border-4 border-[#c9a15b] p-3 shadow-xl">
        <div className="flex min-h-28 flex-wrap justify-center gap-2">
          {me.table.map((played) => (
            <CardView
              key={played.card.uid}
              defId={played.card.defId}
              faceUp={played.faceUp || !placing || vidente}
              compact
              magoBonus={played.magoBonus}
              dualMode={played.dualMode}
              blocked={played.blocked}
              selected={legal.includes(played.card.uid) && myTurn}
              onClick={
                myTurn && legal.includes(played.card.uid)
                  ? () => onAction({ type: 'CHOOSE_TARGET', player: viewer, uid: played.card.uid })
                  : undefined
              }
            />
          ))}
        </div>
        <PlayerBar
          name={me.name}
          lives={me.lives}
          deck={me.deck.length}
          discard={me.discard.length}
          initiative={state.initiative === viewer}
          handCount={me.hand.length}
          onDiscard={() => setDiscardOwner(viewer)}
        />
      </section>

      {pendingPrompt && <p className="rounded-2xl bg-[#e0a825] px-4 py-2 text-center font-bold text-[#2a1b12]">{pendingPrompt}</p>}

      {myTurn && state.pending && legal.length === 0 && state.pending.type !== 'dual' && state.pending.type !== 'muerte' && (
        <div className="flex justify-center">
          <button
            className="rounded-full bg-[#fff6e8] px-5 py-2 font-bold text-[#2a1b12]"
            onClick={() => onAction({ type: 'SKIP', player: viewer })}
          >
            Continuar
          </button>
        </div>
      )}

      {state.pending?.type === 'dual' && myTurn && (
        <div className="flex justify-center gap-3">
          <button
            className="rounded-full bg-[#d6453d] px-5 py-2 font-bold"
            onClick={() =>
              onAction({
                type: 'CHOOSE_MODE',
                player: viewer,
                uid: state.pending!.sourceUid,
                mode: 'attack',
              })
            }
          >
            Usar como ataque
          </button>
          <button
            className="rounded-full bg-[#2f6fdb] px-5 py-2 font-bold"
            onClick={() =>
              onAction({
                type: 'CHOOSE_MODE',
                player: viewer,
                uid: state.pending!.sourceUid,
                mode: 'defense',
              })
            }
          >
            Usar como defensa
          </button>
        </div>
      )}

      {state.pending?.type === 'muerte' && myTurn && (
        <div className="flex flex-wrap justify-center gap-2 rounded-2xl bg-black/30 p-3">
          {me.discard.map((card) => (
            <CardView
              key={card.uid}
              defId={card.defId}
              compact
              onClick={() => onAction({ type: 'CHOOSE_DISCARD', player: viewer, uid: card.uid })}
            />
          ))}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-2">
        {me.hand.map((card) => {
          const canPlay =
            myTurn &&
            (state.phase === 'placement' || state.phase === 'fantasma') &&
            !state.pending &&
            !me.stood &&
            me.table.length < state.maxCardsPerAssault
          return (
            <CardView
              key={card.uid}
              defId={card.defId}
              dimmed={!canPlay}
              onClick={canPlay ? () => onAction({ type: 'PLAY_CARD', player: viewer, uid: card.uid }) : undefined}
            />
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
        <p className="text-sm">
          {state.mode === 'bot' && acting === 1
            ? 'El Bot está pensando…'
            : myTurn
              ? 'Te toca actuar.'
              : 'Espera la acción rival.'}
        </p>
        {myTurn && (state.phase === 'placement' || state.phase === 'fantasma') && !state.pending && !me.stood && (
          <button
            className="rounded-full bg-[#fff6e8] px-5 py-2 font-display text-[#2a1b12]"
            onClick={() => onAction({ type: 'STAND', player: viewer })}
          >
            Plantarse
          </button>
        )}
      </div>

      <aside className="mb-4 max-h-40 overflow-y-auto rounded-2xl bg-black/35 p-3 text-sm">
        <p className="mb-1 font-display">Registro de combate</p>
        {state.log.slice(-12).map((entry) => (
          <p key={entry.id}>{entry.text}</p>
        ))}
      </aside>

      {state.phase === 'combat' && state.lastCombat && (state.mode === 'local' || viewer === 0) && (
        <Modal>
          <h2 className="font-display text-3xl">Resultado del asalto</h2>
          <p className="mt-2">
            {foe.name}: {state.lastCombat.sides[rival].livesBefore} → {state.lastCombat.sides[rival].livesAfter} vidas
          </p>
          <p>
            {me.name}: {state.lastCombat.sides[viewer].livesBefore} → {state.lastCombat.sides[viewer].livesAfter} vidas
          </p>
          <button
            className="mt-4 rounded-full bg-[#d6453d] px-5 py-2 font-bold text-white"
            onClick={() => onAction({ type: 'CONFIRM_COMBAT' })}
          >
            Continuar
          </button>
        </Modal>
      )}

      {state.phase === 'round_over' && (
        <Modal>
          <h2 className="font-display text-3xl">Fin de ronda</h2>
          <p className="mt-2">
            Marcador {state.scores[0]} - {state.scores[1]}
          </p>
          <button
            className="mt-4 rounded-full bg-[#d6453d] px-5 py-2 font-bold text-white"
            onClick={() => onAction({ type: 'START_NEXT_ROUND' })}
          >
            Siguiente ronda
          </button>
        </Modal>
      )}

      {state.phase === 'game_over' && (
        <Modal>
          <h2 className="font-display text-3xl">
            {state.winner === 'draw'
              ? 'Empate'
              : state.winner === null
                ? 'Fin'
                : `Gana ${state.players[state.winner].name}`}
          </h2>
          <button className="mt-4 rounded-full bg-[#d6453d] px-5 py-2 font-bold text-white" onClick={onExit}>
            Volver al menú
          </button>
        </Modal>
      )}

      {discardOwner !== null && (
        <Modal>
          <h2 className="font-display text-2xl">Descarte de {state.players[discardOwner].name}</h2>
          <div className="mt-3 flex max-h-72 flex-wrap gap-2 overflow-y-auto">
            {state.players[discardOwner].discard.length === 0 && <p>El descarte está vacío.</p>}
            {state.players[discardOwner].discard.map((card) => (
              <CardView key={card.uid} defId={card.defId} compact />
            ))}
          </div>
          <button className="mt-4 rounded-full bg-[#2a1b12] px-4 py-2 text-white" onClick={() => setDiscardOwner(null)}>
            Cerrar
          </button>
        </Modal>
      )}
    </div>
  )
}

function PlayerBar({
  name,
  lives,
  deck,
  discard,
  initiative,
  handCount,
  onDiscard,
}: {
  name: string
  lives: number
  deck: number
  discard: number
  initiative: boolean
  handCount: number
  onDiscard: () => void
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/25 px-3 py-2">
      <div>
        <p className="font-display text-lg">
          {name} {initiative ? '· Inicial' : ''}
        </p>
        <Lives value={lives} />
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <span>Mazo {deck}</span>
        <span>Mano {handCount}</span>
        <button className="rounded-full bg-[#fff6e8] px-3 py-1 font-bold text-[#2a1b12]" onClick={onDiscard}>
          Descarte {discard}
        </button>
      </div>
    </div>
  )
}

function Modal({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#fff6e8] p-5 text-center text-[#2a1b12]">{children}</div>
    </div>
  )
}
