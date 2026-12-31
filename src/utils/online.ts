import Peer, { type DataConnection } from 'peerjs'
import type { GameAction, GameState, PlayerId } from '../engine/types.ts'

export type OnlineRole = 'host' | 'guest'

export type OnlinePhase =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'connected'
  | 'disconnected'
  | 'error'

export type OnlineMessage =
  | { type: 'HELLO'; name: string }
  | { type: 'STATE'; state: GameState }
  | { type: 'ACTION'; action: GameAction }
  | { type: 'REMATCH_VOTE'; ready: boolean }
  | { type: 'PING' }
  | { type: 'PONG' }

export interface OnlineCallbacks {
  onPhaseChange: (phase: OnlinePhase, message?: string) => void
  onRoomCode: (code: string) => void
  onMessage: (msg: OnlineMessage) => void
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const PEER_PREFIX = '5lives-room-'
const NAME_STORAGE_KEY = '5-lives-online-name'

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

export function generateRoomCode(length = 5): string {
  let code = ''
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return code
}

export function sanitizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8)
}

export function getRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const raw = params.get('sala') ?? params.get('room')
  if (!raw) return null
  const clean = sanitizeRoomCode(raw)
  return clean.length >= 4 ? clean : null
}

export function buildInviteUrl(code: string): string {
  if (typeof window === 'undefined') return ''
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('sala', sanitizeRoomCode(code))
  return url.toString()
}

export function clearRoomCodeFromUrl(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (!url.searchParams.has('sala') && !url.searchParams.has('room')) return
  url.searchParams.delete('sala')
  url.searchParams.delete('room')
  window.history.replaceState({}, '', url.toString())
}

export function loadSavedPlayerName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function savePlayerName(name: string): void {
  try {
    const trimmed = name.trim()
    if (trimmed) localStorage.setItem(NAME_STORAGE_KEY, trimmed)
  } catch {
    // Ignore storage failures
  }
}

export function roleToPlayerId(role: OnlineRole): PlayerId {
  return role === 'host' ? 0 : 1
}

export class OnlineSession {
  private peer: Peer | null = null
  private conn: DataConnection | null = null
  private pingTimer: number | null = null
  private connectTimeout: number | null = null
  private destroyed = false
  private role: OnlineRole = 'host'
  private callbacks: OnlineCallbacks

  constructor(callbacks: OnlineCallbacks) {
    this.callbacks = callbacks
  }

  getRole(): OnlineRole {
    return this.role
  }

  hostRoom(attempt = 0): void {
    this.cleanup(false)
    this.destroyed = false
    this.role = 'host'
    const code = generateRoomCode(5)
    this.callbacks.onRoomCode(code)
    this.callbacks.onPhaseChange('creating', 'Creando sala online…')

    const peer = new Peer(`${PEER_PREFIX}${code}`, {
      config: { iceServers: ICE_SERVERS },
    })
    this.peer = peer

    peer.on('open', () => {
      if (this.destroyed) return
      this.callbacks.onPhaseChange('waiting', 'Esperando a que se una tu rival…')
    })

    peer.on('connection', (incoming) => {
      if (this.destroyed) {
        incoming.close()
        return
      }
      // Only allow 1 opponent per room
      if (this.conn && this.conn.open) {
        incoming.close()
        return
      }
      this.attachConnection(incoming)
    })

    peer.on('error', (err) => {
      if (this.destroyed) return
      const errType = (err as { type?: string }).type
      if (errType === 'unavailable-id' && attempt < 3) {
        this.hostRoom(attempt + 1)
        return
      }
      this.callbacks.onPhaseChange('error', friendlyPeerError(errType, err.message))
    })

    peer.on('disconnected', () => {
      if (this.destroyed || this.conn?.open) return
      this.callbacks.onPhaseChange('error', 'Se perdió la conexión con el servidor de salas.')
    })
  }

  joinRoom(rawCode: string, guestName: string): void {
    this.cleanup(false)
    this.destroyed = false
    this.role = 'guest'
    const code = sanitizeRoomCode(rawCode)
    if (code.length < 4) {
      this.callbacks.onPhaseChange('error', 'Introduce un código de sala válido.')
      return
    }

    this.callbacks.onRoomCode(code)
    this.callbacks.onPhaseChange('joining', `Conectando con la sala ${code}…`)

    const peer = new Peer({
      config: { iceServers: ICE_SERVERS },
    })
    this.peer = peer

    this.connectTimeout = window.setTimeout(() => {
      if (this.destroyed || this.conn?.open) return
      this.callbacks.onPhaseChange(
        'error',
        'No se pudo conectar con la sala. Comprueba el código o la conexión.',
      )
      this.cleanup(false)
    }, 15000)

    peer.on('open', () => {
      if (this.destroyed) return
      const connection = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true })
      this.attachConnection(connection, () => {
        this.send({ type: 'HELLO', name: guestName.trim() || 'Invitado' })
      })
    })

    peer.on('error', (err) => {
      if (this.destroyed) return
      const errType = (err as { type?: string }).type
      this.callbacks.onPhaseChange('error', friendlyPeerError(errType, err.message))
    })
  }

  send(msg: OnlineMessage): void {
    if (!this.conn || !this.conn.open) return
    try {
      this.conn.send(msg)
    } catch {
      // Ignore send errors if channel is closing
    }
  }

  destroy(): void {
    this.cleanup(true)
  }

  private attachConnection(connection: DataConnection, onOpenExtra?: () => void): void {
    this.conn = connection

    connection.on('open', () => {
      if (this.destroyed) return
      this.clearConnectTimeout()
      this.startHeartbeat()
      this.callbacks.onPhaseChange('connected')
      onOpenExtra?.()
    })

    connection.on('data', (raw) => {
      if (this.destroyed || !raw || typeof raw !== 'object') return
      const msg = raw as OnlineMessage
      if (msg.type === 'PING') {
        this.send({ type: 'PONG' })
        return
      }
      if (msg.type === 'PONG') return
      this.callbacks.onMessage(msg)
    })

    connection.on('close', () => {
      if (this.destroyed) return
      this.stopHeartbeat()
      this.callbacks.onPhaseChange('disconnected', 'Tu rival se ha desconectado de la sala.')
    })

    connection.on('error', () => {
      if (this.destroyed) return
      this.stopHeartbeat()
      this.callbacks.onPhaseChange('disconnected', 'Se interrumpió la conexión con tu rival.')
    })
  }

  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'PING' })
    }, 10000)
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeout !== null) {
      window.clearTimeout(this.connectTimeout)
      this.connectTimeout = null
    }
  }

  private cleanup(markDestroyed: boolean): void {
    if (markDestroyed) this.destroyed = true
    this.stopHeartbeat()
    this.clearConnectTimeout()
    if (this.conn) {
      try {
        this.conn.close()
      } catch {
        // Ignore
      }
      this.conn = null
    }
    if (this.peer) {
      try {
        this.peer.destroy()
      } catch {
        // Ignore
      }
      this.peer = null
    }
  }
}

function friendlyPeerError(type?: string, fallback?: string): string {
  if (type === 'peer-unavailable') {
    return 'No se encontró ninguna sala con ese código. Revisa las letras o crea una nueva.'
  }
  if (type === 'network' || type === 'server-error' || type === 'socket-error') {
    return 'No se pudo conectar con el servidor de emparejamiento. Reintenta en unos segundos.'
  }
  if (type === 'webrtc') {
    return 'Tu red o navegador ha bloqueado la conexión P2P (WebRTC).'
  }
  return fallback ? `Error de conexión: ${fallback}` : 'No se pudo establecer la conexión online.'
}
