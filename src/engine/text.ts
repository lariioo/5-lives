export function isYou(name: string): boolean {
  return name === 'Tú'
}

export function isBot(name: string): boolean {
  return name === 'Bot'
}

export function capFirst(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/** "Tu Fuego", "Fuego del Bot", "Fuego de Jugador 1" */
export function ownedCard(ownerName: string, cardLabel: string): string {
  if (isYou(ownerName)) return `Tu ${cardLabel}`
  if (isBot(ownerName)) return `${cardLabel} del Bot`
  return `${cardLabel} de ${ownerName}`
}

/** Lowercase possessive: "tu Lobo", "Lobo del Bot", "Lobo de Jugador 1" */
export function ownedCardLower(ownerName: string, cardLabel: string): string {
  if (isYou(ownerName)) return `tu ${cardLabel}`
  if (isBot(ownerName)) return `${cardLabel} del Bot`
  return `${cardLabel} de ${ownerName}`
}

/** "Tu descarte", "Descarte del Bot", "Descarte de Jugador 1" */
export function ownedNounCap(ownerName: string, noun: string): string {
  if (isYou(ownerName)) return `Tu ${noun.toLowerCase()}`
  if (isBot(ownerName)) return `${capFirst(noun)} del Bot`
  return `${capFirst(noun)} de ${ownerName}`
}

/** "para ti", "para el Bot", "para Jugador 1" */
export function forPlayer(name: string): string {
  if (isYou(name)) return 'para ti'
  if (isBot(name)) return 'para el Bot'
  return `para ${name}`
}

/** "a tu mano", "a la mano del Bot", "a la mano de Jugador 1" */
export function toHandOf(name: string): string {
  if (isYou(name)) return 'a tu mano'
  if (isBot(name)) return 'a la mano del Bot'
  return `a la mano de ${name}`
}

/** "Barajas tu descarte...", "El Bot baraja su descarte...", "Jugador 1 baraja su descarte..." */
export function playerAction(
  name: string,
  secondPerson: string,
  thirdPerson: string,
): string {
  if (isYou(name)) return capFirst(secondPerson)
  if (isBot(name)) return `El Bot ${thirdPerson}`
  return `${name} ${thirdPerson}`
}

/** "Hada te cura", "Hada cura al Bot", "Hada cura a Jugador 1" */
export function healPlayerText(name: string, amount: number): string {
  if (isYou(name)) return `Hada te cura (+${amount}).`
  if (isBot(name)) return `Hada cura al Bot (+${amount}).`
  return `Hada cura a ${name} (+${amount}).`
}

/** "🏆 ¡Has ganado!", "🤖 Gana el Bot", "🏆 Gana Jugador 1" */
export function winnerHeadline(name: string): string {
  if (isYou(name)) return '🏆 ¡Has ganado!'
  if (isBot(name)) return '🤖 Gana el Bot'
  return `🏆 Gana ${name}`
}

/** "¡Has ganado la ronda!", "El Bot gana la ronda", "Jugador 1 gana la ronda" */
export function roundWinnerHeadline(name: string): string {
  if (isYou(name)) return '🎉 ¡Has ganado la ronda!'
  if (isBot(name)) return '🤖 El Bot gana la ronda'
  return `🎉 ${name} gana la ronda`
}
