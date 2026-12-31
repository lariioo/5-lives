import { useState } from 'react'
import { DEFAULT_EXPANSIONS } from '../engine/setup.ts'
import type { ExpansionFlags, GameMode } from '../engine/types.ts'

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

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center px-4 py-8">
      <div className="rounded-[2rem] border-4 border-[#e0a825] bg-[#fff6e8] p-6 text-[#2a1b12] shadow-2xl">
        <p className="font-display text-sm tracking-[0.3em] text-[#7a3db8]">JUEGO DE CARTAS</p>
        <h1 className="font-display text-5xl sm:text-6xl">5 LIVES</h1>
        <p className="mt-2 max-w-xl text-sm sm:text-base">
          Farol, ataque y defensa en asaltos rápidos. Elige modo y, si quieres, combina expansiones.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button
            className={`rounded-2xl border-2 p-4 text-left ${mode === 'bot' ? 'border-[#d6453d] bg-[#ffe1dc]' : 'border-[#e6d3b4] bg-white'}`}
            onClick={() => setMode('bot')}
          >
            <strong className="font-display text-xl">1 vs Bot</strong>
            <p className="text-sm">Juega solo contra una IA táctica.</p>
          </button>
          <button
            className={`rounded-2xl border-2 p-4 text-left ${mode === 'local' ? 'border-[#2f6fdb] bg-[#deebff]' : 'border-[#e6d3b4] bg-white'}`}
            onClick={() => setMode('local')}
          >
            <strong className="font-display text-xl">Local</strong>
            <p className="text-sm">Pasa el dispositivo entre turnos.</p>
          </button>
        </div>

        <div className="mt-5 space-y-2">
          {EXPANSIONS.map((item) => (
            <label key={item.key} className="flex items-start gap-3 rounded-2xl bg-white/80 p-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={expansions[item.key]}
                onChange={() =>
                  setExpansions((current) => ({ ...current, [item.key]: !current[item.key] }))
                }
              />
              <span>
                <strong>{item.label}</strong>
                <span className="block text-sm text-[#5b4638]">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            className="rounded-full bg-[#d6453d] px-6 py-3 font-display text-lg text-white shadow-lg transition hover:scale-105"
            onClick={() => onStart(mode, expansions)}
          >
            Empezar partida
          </button>
          <button
            className="rounded-full bg-[#f6c94c] px-5 py-3 font-display text-lg text-[#2a1b12] shadow transition hover:scale-105"
            onClick={onOpenArt}
          >
            🎨 Imágenes de cartas
          </button>
          <button
            className="rounded-full bg-[#2a1b12] px-6 py-3 font-display text-lg text-white transition hover:scale-105"
            onClick={onRules}
          >
            Reglas / Ayuda
          </button>
        </div>
      </div>
    </div>
  )
}
