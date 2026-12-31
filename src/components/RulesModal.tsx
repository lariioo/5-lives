interface RulesModalProps {
  onClose: () => void
}

export function RulesModal({ onClose }: RulesModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center">
      <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-[#fff6e8] p-5 text-[#2a1b12] shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-2xl">Reglas rápidas</h2>
          <button className="rounded-full bg-[#2a1b12] px-3 py-1 text-sm text-white" onClick={onClose}>
            Cerrar
          </button>
        </div>
        <div className="space-y-3 text-sm leading-relaxed">
          <p>Gana quien deje al rival a 0 vidas. Cada jugador empieza con 5 vidas y 8 cartas.</p>
          <p>
            En cada asalto bajáis cartas por turnos (máximo 4) o os plantáis. El Jugador Inicial
            empieza y decide primero cuando ambos debéis elegir.
          </p>
          <p>
            Resolución: Fuego → Calamar → Muerte/Araña → Ladrón → Mago → Conejo/Minotauro →
            Gusano → Esqueleto → daño → Hada.
          </p>
          <p>Daño = ataque total − defensa rival, mínimo 0. Hada cura después del daño y puede salvarte.</p>
          <p>Esqueleto anula el ataque de Gusano, pero no la defensa que Gusano ya ha roto.</p>
          <p>Al final del asalto se descarta, se roba 1 carta y cambia la Iniciativa.</p>
        </div>
      </div>
    </div>
  )
}
