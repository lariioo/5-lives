import { playClick } from '../utils/sound.ts'

interface RulesModalProps {
  onClose: () => void
}

export function RulesModal({ onClose }: RulesModalProps) {
  return (
    <div
      className="safe-modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="stone-plaque max-h-full w-full max-w-2xl overflow-y-auto rounded-3xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-extrabold text-[#0d0b0e]">
            Reglas rápidas
          </h2>
          <button
            type="button"
            className="comic-btn rounded-xl bg-[#dc382e] px-3.5 py-1 font-display text-sm font-extrabold text-white"
            onClick={() => {
              playClick()
              onClose()
            }}
          >
            Cerrar
          </button>
        </div>
        <div className="space-y-3 text-sm font-bold leading-relaxed text-[#1d1923]">
          <p>
            <strong>Objetivo:</strong> deja al rival a <strong>0 vidas</strong>. Cada jugador empieza
            con 5 vidas y 8 cartas.
          </p>
          <p>
            <strong>1. Colocación:</strong> bajáis cartas boca abajo por turnos (máximo 4) u os
            plantáis. El <strong>★ Jugador Inicial</strong> empieza y decide primero cuando ambos
            tengáis efectos a la vez.
          </p>
          <p>
            <strong>2. Orden de resolución:</strong>{' '}
            <span className="rounded bg-[#0d0b0e]/10 px-1.5 py-0.5">
              Fuego → Calamar → Muerte/Araña → Ladrón → Mago → Conejo/Minotauro → Gusano →
              Esqueleto → Daño → Hada
            </span>
          </p>
          <p>
            <strong>3. Combate:</strong> Daño = ataque total − defensa rival (mínimo 0).{' '}
            <strong>Hada</strong> cura +1 vida <em>después</em> del daño y puede salvarte.
          </p>
          <p>
            <strong>Esqueleto vs Gusano:</strong> Esqueleto bloquea el 1 de ataque del Gusano, pero
            no el −1 de defensa que el Gusano ya ha roto.
          </p>
          <p>
            <strong>Final del asalto:</strong> las cartas jugadas van al descarte, cada jugador roba
            2 cartas y cambia la Iniciativa.
          </p>
          <div className="rounded-2xl border-2 border-[#0d0b0e] bg-[#26202a] p-3 text-xs font-bold leading-relaxed text-[#e8f0eb] sm:text-sm">
            <p className="font-display text-xs font-extrabold uppercase tracking-wider text-[#ffe066]">
              Ejemplo de un asalto
            </p>
            <p className="mt-1">
              Tú bajas <strong>Dragón (3 ATQ)</strong> y <strong>Gusano (1 ATQ, -1 DEF)</strong>. El
              rival baja <strong>Oso (2 DEF)</strong> y <strong>Hada (+1 vida)</strong>. Gusano reduce
              su defensa de 2 a 1; tus 4 de ataque contra 1 de defensa hacen <strong>3 de daño</strong>
              , y al final su Hada le cura <strong>+1 vida</strong> (pierde 2 vidas en total).
            </p>
            <p className="mt-1.5 text-[11px] text-[#d5e0d9]/85">
              Para ver ejemplos concretos de cada carta, abre <strong>Cartas</strong> y toca
              cualquiera.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
