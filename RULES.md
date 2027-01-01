# 5 LIVES — Referencia de reglas

Este documento es la fuente de verdad del proyecto. El motor en `/src/engine/` debe coincidir estrictamente con esta jerarquía.

Juego de 2 jugadores. Cada uno empieza con **5 vidas** (máximo 5; en Hardcore, inicio y máximo de 1) y un mazo idéntico de **24 cartas**.

## Preparación

1. Cada jugador se queda las **6 cartas básicas** en la mano: `Pájaro` (1), `Lobo` (2), `Dragón` (3), `Robot` (1), `Oso` (2), `Dinosaurio` (3).
2. Baraja las **18 especiales**, roba **2** a la mano y deja las **16** restantes como mazo personal.
3. La Iniciativa (Jugador Inicial) se asigna al azar y cambia de jugador al final de cada asalto.
4. No hay límite de cartas en la mano. Todas las cartas comparten el mismo reverso.
5. **Propiedad y control (`Ladrón`):** Las cartas robadas con `Ladrón` las controla el ladrón mientras estén en su mano o en mesa (si `Calamar` las devuelve, vuelven a la mano de quien las jugó). Al ir al descarte, siempre van al descarte de su propietario original.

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
| Caballero | 1 | 1 de ataque y 1 de defensa a la vez. |
| Gusano | 1 | Rompe 1 punto de defensa rival (mínimo 0) y aporta 1 de ataque. |
| Mago | 1 | +1 al valor de 1 carta básica propia de este asalto. Si no hay básicas propias, no hace nada. |
| Muerte | 1 | Juega al instante cualquier carta de tu descarte. Si el descarte está vacío, o entra `Fantasma`, no hace nada. |
| Araña | 1 | Roba la superior del mazo y la juega al instante. Si el mazo está vacío, se baraja el descarte primero. Si ambos están vacíos, o entra `Fantasma`, no hace nada. |
| Rata | 2 | No hace nada. |
| Hada | 2 | +1 vida después del daño y antes de comprobar la derrota (respetando el máximo de vidas del modo). |
| Calamar | 1 | Devuelve 1 carta de la mesa (propia o rival, **excepto a sí mismo**) a la mano de quien la jugó. |
| Fantasma | 1 | Se juega boca arriba en Fase 1 y revela 1 carta boca abajo rival. |
| Esqueleto | 1 | Anula todo el daño de 1 carta de ataque rival (básica o especial que aporte ataque), incluido el +1 de `Mago`. |
| Ladrón | 1 | Roba 1 carta al azar de la mano rival. |
| Fuego | 1 | Anula 1 carta rival en juego (incluido `Calamar`) y descarta ambas al instante. |

**Regla general de objetivos:** Si una carta que requiere objetivo o recurso (`Fantasma`, `Fuego`, `Calamar`, `Muerte`, `Araña`, `Ladrón`, `Mago`, `Esqueleto`) no tiene ningún objetivo válido disponible al resolverse, simplemente **no hace nada** y el flujo continúa sin bloquearse.

## Asalto

### Fase 1 — Colocación
- Empieza el Jugador Inicial. Por turnos alternos: bajar **1 carta boca abajo** (máximo 4, o 2 en *Estrategias Emparejadas*) o **plantarse**.
- Se puede plantar con 0 cartas. Tras plantarse, no se pueden bajar más cartas en ese asalto (el rival sí puede seguir bajando hasta el límite o plantarse).
- `Fantasma` se coloca boca arriba y resuelve su revelación al instante.

### Fase 2 — Revelación y resolución
Se giran todas las cartas. Si ambos jugadores deben decidir en la misma subfase, **el Jugador Inicial declara primero** y no puede cambiar su elección.

Orden estricto:

1. **Fuego**
2. **Calamar** (no puede elegirse a sí mismo).
3. **Efectos especiales**
   - `Muerte` y `Araña` juegan la carta al instante. Si entra un efecto de esta fase o de una anterior (`Fuego`, `Calamar`, `Ladrón`, `Mago`, `Conejo`, `Minotauro`, u otra `Muerte`/`Araña`), se resuelve inmediatamente. Si entra `Fantasma`, no hace nada.
   - `Ladrón`
   - `Mago`
   - `Conejo` y `Minotauro`
4. **Combate y curación**
   - `Gusano` resta 1 a la defensa total rival (mínimo 0).
   - `Esqueleto` elige 1 carta de ataque rival (básica o especial que aporte ataque) y reduce su daño a 0. Si bloquea `Gusano`, anula su punto de ataque pero **no** la ruptura de escudo.
   - Daño recibido: `daño = Math.max(0, ataqueTotalRival - defensaTotalPropia)`.
   - Actualización de vidas (sin redondear a 0 antes de curar):
     `vidas = Math.min(maxVidas, vidas - daño + cantidadDeHadas)`
     *(donde `maxVidas` es 5 en modo normal, o 1 en Hardcore)*.
   - Comprobación de derrota: si ambos quedan en `<= 0`, **empate**. Si solo uno queda en `<= 0`, **gana el otro**.

### Fase 3 — Mantenimiento
1. Todas las cartas jugadas van al descarte personal de su propietario original, boca arriba.
2. Cada jugador roba **2 cartas** (si el mazo se agota a mitad del robo, se baraja su descarte para continuar; si no quedan cartas ni en mazo ni en descarte, roba las que pueda).
3. La Iniciativa cambia de jugador.

## Expansiones

Las expansiones se pueden combinar si no se contradicen:

- **All In:** 6 básicas + 16 especiales. No se roba tras el asalto. Si ambos se quedan sin cartas, gana quien tenga más vidas; si tienen las mismas, **empate**.
- **Vidente:** Las manos son públicas para ambos jugadores.
- **Hardcore:** Ambos empiezan con 1 vida y el **máximo de vidas es 1** (`Hada` no puede subir a 2 vidas, pero sí salvar de exactamente 1 punto de daño: `1 - 1 + 1 = 1`).
- **Estrategias Emparejadas:** Máximo 2 cartas por asalto.
- **Mejor de 3:** 6 básicas + 2 especiales, sin robar. La ronda termina si alguien llega a `<= 0` vidas (gana 1 punto el rival; si ambos llegan a `<= 0`, empate = 0 puntos) o si un jugador se queda sin cartas (gana 1 punto quien tenga más vidas; empate = 0 puntos). Al iniciar una nueva ronda se reinician las vidas y los mazos. Gana la partida quien llegue a **2 puntos**.