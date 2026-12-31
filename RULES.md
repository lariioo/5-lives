# 5 LIVES — Referencia de reglas

Este documento es la fuente de verdad del proyecto. El motor en `/src/engine/` debe coincidir con esta jerarquía.

Juego de 2 jugadores. Cada uno empieza con **5 vidas** (máximo 5) y un mazo idéntico de **24 cartas**.

## Preparación

1. Cada jugador se queda las **6 cartas básicas** en la mano: `Pájaro` (1), `Lobo` (2), `Dragón` (3), `Robot` (1), `Oso` (2), `Dinosaurio` (3).
2. Baraja las **18 especiales**, roba **2** a la mano y deja las **16** restantes como mazo personal.
3. La Iniciativa (Jugador Inicial) se asigna al azar y cambia de jugador al final de cada asalto.
4. No hay límite de cartas en la mano. Todas las cartas comparten el mismo reverso.
5. Las cartas robadas con `Ladrón` conservan a su propietario original: al volver a la mesa o al descarte, pertenecen a ese mazo.

## Catálogo

### Básicas
| Carta | Tipo | Valor |
| --- | --- | --- |
| Pájaro | Ataque | 1 |
| Lobo | Ataque | 2 |
| Dragón | Ataque | 3 |
| Robot | Defensa | 1 |
| Oso | Defensa | 2 |
| Dinosaurio | Defensa | 3 |

### Especiales
| Carta | Copias | Efecto |
| --- | --- | --- |
| Conejo | 2 | 1 de ataque o 1 de defensa, a elegir al revelarse. |
| Minotauro | 2 | 2 de ataque o 2 de defensa, a elegir al revelarse. |
| Caballero + | 1 | 1 de ataque y 1 de defensa a la vez. |
| Gusano | 1 | Rompe 1 punto de defensa rival (mínimo 0) y aporta 1 de ataque. |
| Mago | 1 | +1 al valor de 1 carta básica propia de este asalto. Si no hay básicas propias, no hace nada. |
| Muerte | 1 | Juega al instante cualquier carta de tu descarte. Si el descarte está vacío, o entra `Fantasma`, no hace nada. |
| Araña | 1 | Roba la superior del mazo y la juega al instante. Si el mazo está vacío, se baraja el descarte. Si entra `Fantasma`, no hace nada. |
| Rata | 2 | No hace nada. |
| Hada | 2 | +1 vida después del daño y antes de comprobar la derrota (máximo 5). |
| Calamar | 1 | Devuelve 1 carta de la mesa (propia o rival) a la mano de su propietario. |
| Fantasma | 1 | Se juega boca arriba en Fase 1 y revela 1 carta boca abajo rival. |
| Esqueleto | 1 | Anula todo el daño de 1 carta de ataque rival, incluido el +1 de `Mago`. |
| Ladrón | 1 | Roba 1 carta al azar de la mano rival. |
| Fuego | 1 | Anula 1 carta rival en juego (incluido `Calamar`) y descarta ambas. |

## Asalto

### Fase 1 — Colocación
- Empieza el Jugador Inicial. Por turnos: bajar **1 carta** (máximo 4, o 2 en Estrategias Emparejadas) o **plantarse**.
- Se puede plantar con 0 cartas. Tras plantarse no se bajan más cartas ese asalto.
- `Fantasma` se coloca boca arriba y resuelve su revelación al instante.

### Fase 2 — Revelación y resolución
Se giran todas las cartas. Si ambos deben decidir en la misma subfase, **el Jugador Inicial declara primero** y no puede cambiar su elección.

Orden estricto:

1. **Fuego**
2. **Calamar**
3. **Efectos especiales**
   - `Muerte` y `Araña` juegan la carta al instante. Si entra un efecto de esta fase o de una anterior (`Fuego`, `Calamar`, `Ladrón`, `Mago`, `Conejo`, `Minotauro`, u otra `Muerte`/`Araña`), se resuelve inmediatamente. `Fantasma` no hace nada.
   - `Ladrón`
   - `Mago`
   - `Conejo` y `Minotauro`
4. **Combate y curación**
   - `Gusano` resta 1 a la defensa total rival (mínimo 0).
   - `Esqueleto` elige 1 carta de ataque rival y reduce su daño a 0. Si bloquea `Gusano`, anula el ataque pero **no** la ruptura de escudo.
   - Daño = `max(0, ataque total − defensa total rival)`.
   - Se restan vidas.
   - `Hada` suma +1 vida por copia (máximo 5).
   - Si ambos quedan a 0 o menos: **empate**. Si solo uno: gana el otro.

### Fase 3 — Mantenimiento
1. Las cartas jugadas van al descarte personal del propietario, boca arriba.
2. Cada jugador roba 2 cartas. Si el mazo está vacío, se baraja el descarte.
3. La Iniciativa cambia de jugador.

## Expansiones

- **All In:** 6 básicas + 16 especiales. No se roba tras el asalto. Si ambos se quedan sin cartas, gana quien tenga más vidas.
- **Vidente:** las manos son públicas.
- **Hardcore:** ambos empiezan con 1 vida.
- **Estrategias Emparejadas:** máximo 2 cartas por asalto.
- **Mejor de 3:** 6 básicas + 2 especiales, sin robar. Si alguien se queda sin cartas, termina la ronda y puntúa quien tenga más vidas (empate = 0). Gana quien llegue a 2 puntos.

Las expansiones se pueden combinar si no se contradicen.
