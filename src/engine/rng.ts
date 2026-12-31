export function nextSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0
}

export function randomUnit(seed: number): { seed: number; value: number } {
  const next = nextSeed(seed)
  return { seed: next, value: next / 0x100000000 }
}

export function shuffleInPlace<T>(items: T[], seed: number): number {
  let current = seed
  for (let i = items.length - 1; i > 0; i -= 1) {
    const roll = randomUnit(current)
    current = roll.seed
    const j = Math.floor(roll.value * (i + 1))
    const tmp = items[i]
    items[i] = items[j]
    items[j] = tmp
  }
  return current
}

export function pickIndex(length: number, seed: number): { seed: number; index: number } {
  if (length <= 0) return { seed, index: -1 }
  const roll = randomUnit(seed)
  return { seed: roll.seed, index: Math.floor(roll.value * length) }
}
