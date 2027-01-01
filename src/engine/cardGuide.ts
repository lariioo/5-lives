import type { CardId } from './types.ts'

export interface CardGuideEntry {
  timing: string
  description: string
  example: string
  tip?: string
}

export const CARD_GUIDE: Record<CardId, CardGuideEntry> = {
  pajaro: {
    timing: 'Combate · Ataque básico',
    description:
      'Aporta 1 punto de ataque en combate. Al ser una carta básica, puede potenciarse con Mago (+1).',
    example:
      'Si bajas Pájaro (1) junto a Mago (+1), atacas con 2. Es perfecto para asaltos de tanteo o para acompañar a otro ataque.',
  },
  lobo: {
    timing: 'Combate · Ataque básico',
    description:
      'Aporta 2 puntos de ataque en combate. Al ser una carta básica, puede potenciarse con Mago (+1).',
    example:
      'Lobo (2) + Conejo en ataque (1) suman 3 de ataque, suficiente para atravesar a un Oso (2) y hacer 1 de daño.',
  },
  dragon: {
    timing: 'Combate · Ataque básico',
    description:
      'Tu ataque básico más fuerte: aporta 3 puntos de ataque en combate. Puede potenciarse con Mago hasta 4.',
    example:
      'Dragón (3) + Mago (+1) = 4 de ataque. Cuidado: si el rival juega Esqueleto y elige a tu Dragón, anula los 4 puntos completos.',
  },
  robot: {
    timing: 'Combate · Defensa básica',
    description:
      'Aporta 1 punto de defensa en combate. Al ser una carta básica, puede potenciarse con Mago (+1).',
    example:
      'Detiene por sí solo a un Pájaro (1) o amortigua el -1 de defensa de un Gusano rival.',
  },
  oso: {
    timing: 'Combate · Defensa básica',
    description:
      'Aporta 2 puntos de defensa en combate. Al ser una carta básica, puede potenciarse con Mago (+1).',
    example:
      'Si el rival ataca con Lobo (2), tu Oso (2) bloquea todo el golpe y no pierdes ninguna vida.',
  },
  dinosaurio: {
    timing: 'Combate · Defensa básica',
    description:
      'Tu defensa básica más alta: aporta 3 puntos de defensa en combate. Puede potenciarse con Mago hasta 4.',
    example:
      'Dinosaurio (3) frena por completo a un Dragón (3), pero recuerda que Gusano puede reducir tu defensa total en 1.',
  },
  conejo: {
    timing: 'Orden 6º · Carta dual',
    description:
      'Tras revelarse todas las cartas, eliges si actúa como 1 de ataque o 1 de defensa durante este asalto.',
    example:
      'Si ves que el rival va al ataque, úsalo como 1 de defensa para salvarte; si va corto de escudo, ponlo en ataque para arañar 1 vida.',
    tip: 'Si ambos tenéis cartas duales, el ★ Jugador Inicial elige primero.',
  },
  minotauro: {
    timing: 'Orden 6º · Carta dual',
    description:
      'Carta dual potente: tras revelarse todas las cartas, eliges si actúa como 2 de ataque o 2 de defensa en este asalto.',
    example:
      'El rival baja Robot (1) y Pájaro (1). Pones Minotauro en ataque (2) para superar su defensa y hacerle 1 de daño.',
    tip: 'No es una carta básica, así que Mago no puede potenciarlo.',
  },
  caballero: {
    timing: 'Combate · Mixta',
    description:
      'Aporta 1 punto de ataque y 1 punto de defensa al mismo tiempo, sin tener que elegir.',
    example:
      'Te cubre de un Pájaro mientras presiona con 1 de ataque. Si Esqueleto bloquea a Caballero, anula su ataque pero conserva su 1 de defensa.',
  },
  gusano: {
    timing: 'Orden 7º · Combate',
    description:
      'Rompe 1 punto de la defensa total rival (mínimo 0) y además aporta 1 punto de ataque.',
    example:
      'El rival tiene Oso (2). Tu Gusano baja su defensa a 1 y ataca con 1: si además bajaste Pájaro (1), le haces 1 de daño.',
    tip: 'Si Esqueleto bloquea a Gusano, anula su 1 de ataque, pero el -1 de defensa se mantiene.',
  },
  mago: {
    timing: 'Orden 5º · Especial',
    description:
      'Suma +1 al valor de 1 carta básica propia en mesa este asalto (ataque o defensa). Si no tienes ninguna básica en mesa al resolverse, no hace nada.',
    example:
      'Bajas Oso (2) y Mago: eliges Oso y pasa a defender 3, frenando a un Dragón rival. Si solo bajaste especiales, Mago se desperdicia.',
  },
  muerte: {
    timing: 'Orden 3º · Especial',
    description:
      'Te permite elegir cualquier carta de tu descarte y jugarla al instante en mesa. Si entra una carta con efecto de esta fase o anterior, se activa al momento.',
    example:
      'En el asalto anterior usaste Dragón o Fuego. Bajas Muerte, lo rescatas del descarte y vuelve a entrar en juego ahora mismo.',
    tip: 'Si el descarte está vacío o sacas Fantasma, no hace nada.',
  },
  arana: {
    timing: 'Orden 3º · Especial',
    description:
      'Roba la carta superior de tu mazo y la juega al instante en mesa. Si tu mazo está vacío, baraja antes el descarte.',
    example:
      'Juegas Araña y roba un Fuego de tu mazo: ese Fuego se activa inmediatamente y te deja anular una carta rival.',
    tip: 'Si roba un Fantasma en esta fase, entra en mesa pero no revela nada.',
  },
  rata: {
    timing: 'Sin efecto · Farol',
    description:
      'No tiene efecto en especiales ni en combate. Su valor es puramente táctico: farolear boca abajo y gastar recursos del rival.',
    example:
      'Bajas Rata primero para fingir una amenaza fuerte y hacer que el rival malgaste su Fantasma, su Fuego o su Dinosaurio.',
  },
  hada: {
    timing: 'Orden 9º · Tras el daño',
    description:
      'Cura +1 vida después de calcular el daño del combate y antes de comprobar la derrota (sin superar el máximo de vidas del modo).',
    example:
      'Tienes 1 vida y recibes 1 de daño (bajas a 0), pero jugaste Hada: te curas +1 antes de perder y sigues en pie con 1 vida.',
    tip: 'En modo Hardcore (máx. 1 vida), Hada no te sube a 2, pero sí te salva de recibir exactamente 1 de daño.',
  },
  calamar: {
    timing: 'Orden 2º · Revelación',
    description:
      'Devuelve 1 carta que esté en la mesa (propia o rival) a la mano de quien la jugó.',
    example:
      'Devuelves el Dinosaurio rival a su mano para dejarlo sin defensa, o recuperas una carta tuya valiosa para el próximo asalto.',
    tip: 'Fuego se resuelve antes que Calamar y puede anularlo antes de que actúe.',
  },
  fantasma: {
    timing: 'Fase 1 · Colocación',
    description:
      'Se juega boca arriba durante la colocación y revela al instante 1 carta boca abajo del rival. Si aún no hay ninguna, queda al acecho hasta que el rival baje una.',
    example:
      'El rival baja 1 carta oculta. Juegas Fantasma, descubres que es Dragón (3) y respondes con Dinosaurio o Esqueleto.',
  },
  esqueleto: {
    timing: 'Orden 8º · Combate',
    description:
      'Elige 1 carta de ataque rival en mesa (básica o especial que aporte ataque) y reduce todo su ataque a 0 este asalto, incluido el +1 de Mago.',
    example:
      'El rival combina Dragón (3) + Mago (+1) para atacar con 4. Tu Esqueleto apunta al Dragón y deja su ataque en 0.',
  },
  ladron: {
    timing: 'Orden 4º · Especial',
    description:
      'Roba 1 carta al azar de la mano del rival y la añade a tu mano para usarla en futuros asaltos.',
    example:
      'El rival se guarda cartas fuertes en mano para el siguiente asalto: Ladrón le quita una al azar y además debilita su mano.',
    tip: 'Cuando juegues una carta robada y vaya al descarte, siempre vuelve al descarte de su propietario original.',
  },
  fuego: {
    timing: 'Orden 1º · Revelación',
    description:
      'Es el primer efecto en resolverse: anula 1 carta rival en mesa (incluso Calamar) y envía tanto esa carta como a Fuego al descarte al instante.',
    example:
      'El rival baja Calamar y Dragón. Como Fuego actúa 1º, quemas su Calamar antes de que pueda devolverte cartas.',
    tip: 'Si el rival no tiene ninguna carta en mesa, Fuego no hace nada y se descarta.',
  },
}
