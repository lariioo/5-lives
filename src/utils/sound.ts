const MUTE_KEY = '5-lives-sound-muted'

let audioCtx: AudioContext | null = null
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true'
  } catch {
    return false
  }
})()

let lastHoverAt = 0

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined)
  }
  return audioCtx
}

export function isSoundMuted(): boolean {
  return muted
}

export function setSoundMuted(next: boolean): void {
  muted = next
  try {
    localStorage.setItem(MUTE_KEY, String(next))
  } catch {
    // Ignore storage failures
  }
}

function playTone(
  freq: number,
  duration: number,
  options: {
    type?: OscillatorType
    volume?: number
    endFreq?: number
    delay?: number
    attack?: number
  } = {},
): void {
  const ctx = getCtx()
  if (!ctx) return
  const now = ctx.currentTime + (options.delay ?? 0)
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = options.type ?? 'triangle'
  osc.frequency.setValueAtTime(freq, now)
  if (options.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFreq), now + duration)
  }
  const vol = options.volume ?? 0.14
  const attack = options.attack ?? 0.008
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(vol, now + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + duration + 0.02)
}

function playNoise(
  duration: number,
  options: {
    filterFreq?: number
    filterType?: BiquadFilterType
    volume?: number
    delay?: number
  } = {},
): void {
  const ctx = getCtx()
  if (!ctx) return
  const now = ctx.currentTime + (options.delay ?? 0)
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 1.5)
  }
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = options.filterType ?? 'bandpass'
  filter.frequency.setValueAtTime(options.filterFreq ?? 1400, now)
  const gain = ctx.createGain()
  const vol = options.volume ?? 0.12
  gain.gain.setValueAtTime(vol, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  src.start(now)
}

export function playHover(): void {
  const now = performance.now()
  if (now - lastHoverAt < 55) return
  lastHoverAt = now
  playTone(680 + Math.random() * 90, 0.035, { type: 'sine', volume: 0.035, endFreq: 900 })
}

export function playClick(): void {
  playTone(520, 0.055, { type: 'triangle', volume: 0.09, endFreq: 720 })
}

export function playCardPlace(): void {
  playNoise(0.08, { filterFreq: 1800, filterType: 'bandpass', volume: 0.13 })
  playTone(170, 0.11, { type: 'sine', volume: 0.18, endFreq: 68 })
  playTone(390, 0.06, { type: 'triangle', volume: 0.08, endFreq: 540, delay: 0.01 })
}

export function playFlip(delay = 0): void {
  playNoise(0.09, { filterFreq: 2400, filterType: 'highpass', volume: 0.09, delay })
  playTone(340, 0.075, { type: 'triangle', volume: 0.09, endFreq: 680, delay })
}

export function playScoreTick(
  comboIndex: number,
  kind: 'attack' | 'defense' | 'special' = 'attack',
): void {
  // Balatro-style escalating pitch ladder
  const semitones = Math.min(comboIndex, 14)
  const base = kind === 'attack' ? 330 : kind === 'defense' ? 392 : 440
  const freq = base * Math.pow(2, semitones / 12)
  playTone(freq, 0.16, { type: 'triangle', volume: 0.15, endFreq: freq * 1.04 })
  playTone(freq * 2, 0.12, { type: 'sine', volume: 0.07, delay: 0.02 })
}

export function playBuff(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5]
  notes.forEach((n, idx) => {
    playTone(n, 0.18, { type: 'triangle', volume: 0.11, delay: idx * 0.045 })
  })
}

export function playFire(): void {
  playNoise(0.32, { filterFreq: 520, filterType: 'lowpass', volume: 0.22 })
  playTone(150, 0.26, { type: 'sawtooth', volume: 0.13, endFreq: 48 })
  playNoise(0.18, { filterFreq: 2200, filterType: 'bandpass', volume: 0.1, delay: 0.05 })
}

export function playBounce(): void {
  playTone(260, 0.14, { type: 'sine', volume: 0.14, endFreq: 640 })
  playTone(620, 0.12, { type: 'triangle', volume: 0.09, endFreq: 420, delay: 0.09 })
}

export function playBlock(): void {
  playTone(240, 0.09, { type: 'square', volume: 0.1, endFreq: 130 })
  playTone(880, 0.14, { type: 'triangle', volume: 0.11, endFreq: 420, delay: 0.01 })
  playNoise(0.08, { filterFreq: 3000, filterType: 'bandpass', volume: 0.1 })
}

export function playCrack(): void {
  playNoise(0.11, { filterFreq: 2600, filterType: 'bandpass', volume: 0.14 })
  playTone(320, 0.13, { type: 'sawtooth', volume: 0.1, endFreq: 120 })
}

export function playDamage(amount: number): void {
  const intensity = Math.min(3, Math.max(1, amount))
  playTone(135, 0.28, { type: 'sawtooth', volume: 0.14 + intensity * 0.03, endFreq: 38 })
  playTone(85, 0.34, { type: 'sine', volume: 0.22, endFreq: 32 })
  playNoise(0.18, { filterFreq: 650, filterType: 'lowpass', volume: 0.18 })
}

export function playDeflect(): void {
  playTone(587.33, 0.14, { type: 'sine', volume: 0.12, endFreq: 880 })
  playTone(880, 0.18, { type: 'triangle', volume: 0.08, delay: 0.05 })
}

export function playHeal(): void {
  const notes = [587.33, 739.99, 880, 1174.66]
  notes.forEach((n, idx) => {
    playTone(n, 0.24, { type: 'sine', volume: 0.11, delay: idx * 0.055 })
  })
}

export function playSteal(): void {
  playTone(520, 0.08, { type: 'triangle', volume: 0.11, endFreq: 380 })
  playTone(720, 0.12, { type: 'triangle', volume: 0.11, endFreq: 980, delay: 0.07 })
}

export function playSummon(): void {
  playTone(220, 0.18, { type: 'triangle', volume: 0.14, endFreq: 440 })
  playTone(330, 0.22, { type: 'sine', volume: 0.1, endFreq: 660, delay: 0.05 })
}

export function playVictory(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5]
  notes.forEach((n, idx) => {
    playTone(n, 0.3, { type: 'triangle', volume: 0.13, delay: idx * 0.09 })
  })
}

export function playDefeat(): void {
  const notes = [392, 349.23, 311.13, 261.63]
  notes.forEach((n, idx) => {
    playTone(n, 0.28, { type: 'sawtooth', volume: 0.09, delay: idx * 0.11 })
  })
}
