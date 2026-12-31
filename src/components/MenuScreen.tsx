import { useState } from 'react'
import { DEFAULT_EXPANSIONS } from '../engine/setup.ts'
import type { ExpansionFlags, GameMode } from '../engine/types.ts'
import { useCardArt } from '../utils/cardArt.ts'
import { playClick } from '../utils/sound.ts'

interface MenuScreenProps {
  onStart: (mode: GameMode, expansions: ExpansionFlags) => void
  onRules: () => void
  onOpenArt: () => void
}

const EXPANSIONS: { key: keyof ExpansionFlags; label: string; hint: string }[] = [
  { key: 'allIn', label: 'All In', hint: 'Casi todas las cartas en mano y sin robar.' },
  { key: 'vidente', label: 'Vidente', hint: 'Las manos quedan visibles.' },
  { key: 'hardcore', label: 'Hardcore', hint: 'Empezáis con 1 vida.' },
  { key: 'pairedStrategies', label: 'Estrategias Emparejadas', hint: 'Máximo 2 cartas por asalto.' },
  { key: 'bestOf3', label: 'Mejor de 3', hint: 'Rondas cortas hasta 2 puntos.' },
]

export function MenuScreen({ onStart, onRules, onOpenArt }: MenuScreenProps) {
  const [mode, setMode] = useState<GameMode>('bot')
  const [expansions, setExpansions] = useState<ExpansionFlags>(DEFAULT_EXPANSIONS)
  const backArt = useCardArt('back')

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center px-3 py-5 sm:px-5 sm:py-8">
      <div className="dungeon-mat rounded-[1.8rem] p-4 sm:p-6">
        {/* Hero Header inspired by back.PNG */}
        <div className="stone-plaque flex flex-col items-center gap-4 rounded-2xl p-4 sm:flex-row sm:p-5">
          {backArt && (
            <div className="w-24 shrink-0 -rotate-3 overflow-hidden rounded-xl border-[3px] border-[#0d0b0e] bg-[#0d0b0e] shadow-[4px_4px_0_#0d0b0e] sm:w-28">
              <img
                src={backArt.src}
                alt="5 LIVES"
                className="aspect-[709/1004] w-full object-cover"
              />
            </div>
          )}
          <div className="flex-1 text-center sm:text-left">
            <span className="comic-box-sm inline-block -rotate-1 rounded-lg bg-[#3f93d6] px-3 py-0.5 font-display text-xs font-extrabold tracking-widest text-white">
              JUEGO DE CARTAS
            </span>
            <h1 className="mt-2 font-display text-4xl font-extrabold leading-none tracking-tight text-[#0d0b0e] sm:text-6xl">
              5 LIVES
            </h1>
            <p className="mt-2 text-sm font-bold text-[#2f2833] sm:text-base">
              Farol, ataque, defensa y efectos especiales en asaltos rápidos.
            </p>
          </div>
        </div>

        {/* Mode selector */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            className={`comic-btn rounded-2xl p-3.5 text-left ${
              mode === 'bot'
                ? 'bg-[#ff8c3a] text-[#0d0b0e]'
                : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-90 hover:opacity-100'
            }`}
            onClick={() => {
              playClick()
              setMode('bot')
            }}
          >
            <strong className="block font-display text-lg font-extrabold sm:text-xl">
              🤖 1 vs Bot
            </strong>
            <p className="mt-0.5 text-xs font-bold sm:text-sm">
              Juega solo contra la IA.
            </p>
          </button>
          <button
            type="button"
            className={`comic-btn rounded-2xl p-3.5 text-left ${
              mode === 'local'
                ? 'bg-[#3f93d6] text-white'
                : 'bg-[#d5e0d9] text-[#0d0b0e] opacity-90 hover:opacity-100'
            }`}
            onClick={() => {
              playClick()
              setMode('local')
            }}
          >
            <strong className="block font-display text-lg font-extrabold sm:text-xl">
              👥 Local
            </strong>
            <p className="mt-0.5 text-xs font-bold opacity-90 sm:text-sm">
              Pasa el móvil o PC entre turnos.
            </p>
          </button>
        </div>

        {/* Expansions */}
        <div className="mt-4 rounded-2xl border-[3px] border-[#0d0b0e] bg-[#2a232d]/85 p-3 shadow-[4px_4px_0_#0d0b0e]">
          <p className="mb-2 px-1 font-display text-xs font-extrabold tracking-widest text-[#ff8c3a]">
            MODOS Y EXPANSIONES (OPCIONAL)
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXPANSIONS.map((item) => {
              const checked = expansions[item.key]
              return (
                <label
                  key={item.key}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-[#0d0b0e] p-2.5 transition ${
                    checked
                      ? 'bg-[#64c845] text-[#0d0b0e] shadow-[2px_2px_0_#0d0b0e]'
                      : 'bg-[#d5e0d9] text-[#0d0b0e] hover:bg-[#e5eee8]'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-[#0d0b0e]"
                    checked={checked}
                    onChange={() => {
                      playClick()
                      setExpansions((current) => ({
                        ...current,
                        [item.key]: !current[item.key],
                      }))
                    }}
                  />
                  <span className="leading-tight">
                    <strong className="font-display text-sm font-extrabold">{item.label}</strong>
                    <span className="mt-0.5 block text-xs font-bold opacity-85">{item.hint}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </div>

        {/* Primary CTA & secondary buttons */}
        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <button
            type="button"
            className="comic-btn flex-1 rounded-2xl bg-[#dc382e] px-6 py-3.5 font-display text-xl font-extrabold text-white"
            onClick={() => {
              playClick()
              onStart(mode, expansions)
            }}
          >
            ⚔️ Empezar partida
          </button>
          <div className="grid grid-cols-2 gap-2.5 sm:flex">
            <button
              type="button"
              className="comic-btn rounded-2xl bg-[#ff8c3a] px-4 py-3 font-display text-sm font-extrabold text-[#0d0b0e] sm:text-base"
              onClick={() => {
                playClick()
                onOpenArt()
              }}
            >
              🎨 Cartas
            </button>
            <button
              type="button"
              className="comic-btn rounded-2xl bg-[#d5e0d9] px-4 py-3 font-display text-sm font-extrabold text-[#0d0b0e] sm:text-base"
              onClick={() => {
                playClick()
                onRules()
              }}
            >
              📖 Reglas
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
