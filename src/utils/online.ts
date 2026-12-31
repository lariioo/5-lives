import type { GameAction, GameState, PlayerId } from '../engine/types.ts'
import { MqttWsClient } from './mqttWs.ts'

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
  | { type: 'LEAVE' }

export interface OnlineCallbacks {
  onPhaseChange: (phase: OnlinePhase, message?: string) => void
  onRoomCode: (code: string) => void
  onMessage: (msg: OnlineMessage) => void
}

interface WireEnvelope {
  sender: string
  msg: OnlineMessage
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const TOPIC_PREFIX = '5lives-game-v1/room/'
const NAME_STORAGE_KEY = '5-lives-online-name'

// Redundant public enterprise WSS MQTT brokers (works on 4G/5G & Wi-Fi without WebRTC NAT issues)
const BROKERS: { prefix: string; url: string }[] = [
  { prefix: 'H', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { prefix: 'E', url: 'wss://broker.emqx.io:8084/mqtt' },
]

function randomChars(length: number): string {
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return out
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

function brokerForRoomCode(code: string): string {
  const first = code[0]
  const found = BROKERS.find((b) => b.prefix === first)
  return found ? found.url : BROKERS[0].url
}

export class OnlineSession {
  private client: MqttWsClient | null = null
  private senderId = `5l-${randomChars(8)}`
  private peerSenderId: string | null = null
  private topic = ''
  private role: OnlineRole = 'host'
  private destroyed = false
  private peerConnected = false
  private connectTimer: number | null = null
  private helloRetryTimer: number | null = null
  private heartbeatTimer: number | null = null
  private lastPeerSeenAt = 0
  private callbacks: OnlineCallbacks

  constructor(callbacks: OnlineCallbacks) {
    this.callbacks = callbacks
  }

  getRole(): OnlineRole {
    return this.role
  }

  hostRoom(brokerIndex = 0): void {
    this.cleanup(false)
    this.destroyed = false
    this.role = 'host'
    this.peerConnected = false
    this.peerSenderId = null

    const broker = BROKERS[brokerIndex] ?? BROKERS[0]
    const code = `${broker.prefix}${randomChars(4)}`
    this.topic = `${TOPIC_PREFIX}${code}`
    this.callbacks.onRoomCode(code)
    this.callbacks.onPhaseChange('creating', 'Creando sala online…')

    let opened = false
    this.connectTimer = setTimeout(() => {
      if (this.destroyed || opened) return
      if (brokerIndex + 1 < BROKERS.length) {
        this.hostRoom(brokerIndex + 1)
      } else {
        this.callbacks.onPhaseChange(
          'error',
          'No se pudo conectar con el servidor de salas. Revisa tu conexión.',
        )
        this.cleanup(false)
      }
    }, 6000) as unknown as number

    this.client = new MqttWsClient({
      url: broker.url,
      clientId: this.senderId,
      will: {
        topic: this.topic,
        payload: JSON.stringify({ sender: this.senderId, msg: { type: 'LEAVE' } }),
      },
      onConnect: () => {
        if (this.destroyed) return
        opened = true
        this.clearConnectTimer()
        this.client?.subscribe(this.topic)
        this.callbacks.onPhaseChange('waiting', 'Esperando a que se una tu rival…')
      },
      onMessage: (_topic, raw) => this.handleIncoming(raw),
      onError: () => {
        if (this.destroyed) return
        if (!opened && brokerIndex + 1 < BROKERS.length) {
          this.hostRoom(brokerIndex + 1)
          return
        }
        this.handleTransportDrop()
      },
      onClose: () => {
        if (this.destroyed) return
        if (!opened && brokerIndex + 1 < BROKERS.length) {
          this.hostRoom(brokerIndex + 1)
          return
        }
        this.handleTransportDrop()
      },
    })
  }

  joinRoom(rawCode: string, guestName: string): void {
    this.cleanup(false)
    this.destroyed = false
    this.role = 'guest'
    this.peerConnected = false
    this.peerSenderId = null

    const code = sanitizeRoomCode(rawCode)
    if (code.length < 4) {
      this.callbacks.onPhaseChange('error', 'Introduce un código de sala válido.')
      return
    }

    this.topic = `${TOPIC_PREFIX}${code}`
    const brokerUrl = brokerForRoomCode(code)
    this.callbacks.onRoomCode(code)
    this.callbacks.onPhaseChange('joining', `Conectando con la sala ${code}…`)

    this.connectTimer = setTimeout(() => {
      if (this.destroyed || this.peerConnected) return
      this.callbacks.onPhaseChange(
        'error',
        'No se encontró ninguna sala activa con ese código. Comprueba las letras o crea una nueva.',
      )
      this.cleanup(false)
    }, 10000) as unknown as number

    this.client = new MqttWsClient({
      url: brokerUrl,
      clientId: this.senderId,
      will: {
        topic: this.topic,
        payload: JSON.stringify({ sender: this.senderId, msg: { type: 'LEAVE' } }),
      },
      onConnect: () => {
        if (this.destroyed) return
        this.client?.subscribe(this.topic)
      },
      onSubscribed: () => {
        if (this.destroyed || this.peerConnected) return
        const cleanName = guestName.trim() || 'Invitado'
        const sendHello = () => {
          if (this.destroyed || this.peerConnected) return
          this.send({ type: 'HELLO', name: cleanName })
        }
        sendHello()
        this.clearHelloRetry()
        this.helloRetryTimer = setInterval(sendHello, 1600) as unknown as number
      },
      onMessage: (_topic, raw) => this.handleIncoming(raw),
      onError: () => this.handleTransportDrop(),
      onClose: () => this.handleTransportDrop(),
    })
  }

  send(msg: OnlineMessage): void {
    if (!this.client || !this.topic) return
    const envelope: WireEnvelope = { sender: this.senderId, msg }
    this.client.publish(this.topic, JSON.stringify(envelope))
  }

  destroy(): void {
    if (this.peerConnected && this.client) {
      this.send({ type: 'LEAVE' })
    }
    this.cleanup(true)
  }

  private handleIncoming(raw: string): void {
    if (this.destroyed) return
    let envelope: WireEnvelope
    try {
      envelope = JSON.parse(raw) as WireEnvelope
    } catch {
      return
    }
    if (!envelope || envelope.sender === this.senderId || !envelope.msg) return
    if (this.peerSenderId && envelope.sender !== this.peerSenderId) return

    const msg = envelope.msg
    this.lastPeerSeenAt = Date.now()

    if (msg.type === 'LEAVE') {
      if (this.peerConnected) {
        this.peerConnected = false
        this.stopTimers()
        this.callbacks.onPhaseChange('disconnected', 'Tu rival ha salido de la sala.')
      }
      return
    }

    if (msg.type === 'PING') {
      if (this.peerConnected) this.send({ type: 'PONG' })
      return
    }
    if (msg.type === 'PONG') return

    // Mark connected once first valid game/hello message arrives
    if (!this.peerConnected) {
      this.peerSenderId = envelope.sender
      this.peerConnected = true
      this.clearConnectTimer()
      this.clearHelloRetry()
      this.startPeerHeartbeat()
      this.callbacks.onPhaseChange('connected')
    }

    this.callbacks.onMessage(msg)
  }

  private startPeerHeartbeat(): void {
    this.clearHeartbeat()
    this.lastPeerSeenAt = Date.now()
    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed || !this.peerConnected) return
      if (Date.now() - this.lastPeerSeenAt > 24000) {
        this.peerConnected = false
        this.stopTimers()
        this.callbacks.onPhaseChange('disconnected', 'Se perdió la conexión con tu rival.')
        return
      }
      this.send({ type: 'PING' })
    }, 7000) as unknown as number
  }

  private handleTransportDrop(): void {
    if (this.destroyed) return
    this.stopTimers()
    if (this.peerConnected) {
      this.peerConnected = false
      this.callbacks.onPhaseChange('disconnected', 'Se interrumpió la conexión de red.')
    } else {
      this.callbacks.onPhaseChange(
        'error',
        'No se pudo conectar con el servidor de salas. Reintenta en unos segundos.',
      )
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer)
      this.connectTimer = null
    }
  }

  private clearHelloRetry(): void {
    if (this.helloRetryTimer !== null) {
      clearInterval(this.helloRetryTimer)
      this.helloRetryTimer = null
    }
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private stopTimers(): void {
    this.clearConnectTimer()
    this.clearHelloRetry()
    this.clearHeartbeat()
  }

  private cleanup(markDestroyed: boolean): void {
    if (markDestroyed) this.destroyed = true
    this.stopTimers()
    if (this.client) {
      this.client.close()
      this.client = null
    }
  }
}
