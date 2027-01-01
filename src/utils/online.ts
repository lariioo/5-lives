import type {
  CustomRules,
  ExpansionFlags,
  GameAction,
  GameState,
  PlayerId,
} from '../engine/types.ts'
import { MqttWsClient } from './mqttWs.ts'

export type OnlineRole = 'host' | 'guest'

export type OnlinePhase =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'auth_required'
  | 'connected'
  | 'disconnected'
  | 'error'

export type OnlineMessage =
  | { type: 'HELLO'; name: string; password?: string }
  | { type: 'AUTH_ERROR'; reason: string }
  | { type: 'STATE'; state: GameState }
  | { type: 'ACTION'; action: GameAction }
  | { type: 'REMATCH_VOTE'; ready: boolean }
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'LEAVE' }

export interface PublicRoomListing {
  code: string
  hostName: string
  modeSummary: string
  hasPassword: boolean
  updatedAt: number
}

export interface HostRoomMeta {
  hostName: string
  modeSummary: string
  password?: string
}

export interface OnlineCallbacks {
  onPhaseChange: (phase: OnlinePhase, message?: string) => void
  onRoomCode: (code: string) => void
  onMessage: (msg: OnlineMessage) => void
}

interface WireEnvelope {
  sender: string
  target?: string
  msg: OnlineMessage
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const TOPIC_PREFIX = '5lives-game-v1/room/'
const LOBBY_PREFIX = '5lives-game-v1/lobby/'
const LOBBY_QUERY_TOPIC = '5lives-game-v1/lobby-query'
const LOBBY_STALE_MS = 75_000
const LOBBY_REFRESH_MS = 25_000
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

export function buildModeSummary(expansions: ExpansionFlags, custom?: CustomRules): string {
  if (custom?.enabled) {
    const parts = [
      'Personalizada',
      `${custom.startingLives} ${custom.startingLives === 1 ? 'vida' : 'vidas'}`,
    ]
    if (expansions.vidente) parts.push('Vidente')
    if (expansions.bestOf3) parts.push('Al mejor de 3')
    return parts.join(' · ')
  }
  const tags: string[] = []
  if (expansions.allIn) tags.push('All In')
  if (expansions.hardcore) tags.push('Hardcore')
  if (expansions.vidente) tags.push('Vidente')
  if (expansions.pairedStrategies) tags.push('Emparejadas')
  if (expansions.bestOf3) tags.push('Al mejor de 3')
  const lives = expansions.hardcore ? 1 : 5
  const livesLabel = `${lives} ${lives === 1 ? 'vida' : 'vidas'}`
  return tags.length > 0 ? `${tags.join(' + ')} · ${livesLabel}` : `Clásico · ${livesLabel}`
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
  private lobbyTopic = ''
  private listedInLobby = false
  private role: OnlineRole = 'host'
  private hostMeta: HostRoomMeta | null = null
  private hostPassword = ''
  private guestName = 'Invitado'
  private guestPassword = ''
  private roomCode = ''
  private destroyed = false
  private peerConnected = false
  private connectTimer: number | null = null
  private helloRetryTimer: number | null = null
  private heartbeatTimer: number | null = null
  private lobbyRefreshTimer: number | null = null
  private lastPeerSeenAt = 0
  private unloadHandler: (() => void) | null = null
  private callbacks: OnlineCallbacks

  constructor(callbacks: OnlineCallbacks) {
    this.callbacks = callbacks
  }

  getRole(): OnlineRole {
    return this.role
  }

  hostRoom(meta: HostRoomMeta, brokerIndex = 0): void {
    this.cleanup(false)
    this.destroyed = false
    this.role = 'host'
    this.peerConnected = false
    this.peerSenderId = null
    this.hostMeta = meta
    this.hostPassword = (meta.password ?? '').trim()

    const broker = BROKERS[brokerIndex] ?? BROKERS[0]
    const code = `${broker.prefix}${randomChars(4)}`
    this.roomCode = code
    this.topic = `${TOPIC_PREFIX}${code}`
    this.lobbyTopic = `${LOBBY_PREFIX}${code}`
    this.callbacks.onRoomCode(code)
    this.callbacks.onPhaseChange('creating', 'Creando sala online…')

    this.attachUnloadCleanup()

    let opened = false
    this.connectTimer = setTimeout(() => {
      if (this.destroyed || opened) return
      if (brokerIndex + 1 < BROKERS.length) {
        this.hostRoom(meta, brokerIndex + 1)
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
      // If host closes tab abruptly while waiting, broker clears the retained lobby listing automatically
      will: {
        topic: this.lobbyTopic,
        payload: '',
        retain: true,
      },
      onConnect: () => {
        if (this.destroyed) return
        opened = true
        this.clearConnectTimer()
        this.client?.subscribe(this.topic)
        this.client?.subscribe(LOBBY_QUERY_TOPIC)
        this.publishLobbyListing()
        this.startLobbyRefresh()
        this.callbacks.onPhaseChange('waiting', 'Esperando a que se una tu rival…')
      },
      onMessage: (topic, raw) => {
        if (topic === LOBBY_QUERY_TOPIC) {
          if (!this.destroyed && !this.peerConnected) {
            this.publishLobbyListing()
          }
          return
        }
        this.handleIncoming(raw)
      },
      onError: () => {
        if (this.destroyed) return
        if (!opened && brokerIndex + 1 < BROKERS.length) {
          this.hostRoom(meta, brokerIndex + 1)
          return
        }
        this.handleTransportDrop()
      },
      onClose: () => {
        if (this.destroyed) return
        if (!opened && brokerIndex + 1 < BROKERS.length) {
          this.hostRoom(meta, brokerIndex + 1)
          return
        }
        this.handleTransportDrop()
      },
    })
  }

  joinRoom(rawCode: string, guestName: string, password = ''): void {
    this.cleanup(false)
    this.destroyed = false
    this.role = 'guest'
    this.peerConnected = false
    this.peerSenderId = null
    this.guestName = guestName.trim() || 'Invitado'
    this.guestPassword = password.trim()

    const code = sanitizeRoomCode(rawCode)
    if (code.length < 4) {
      this.callbacks.onPhaseChange('error', 'Introduce un código de sala válido.')
      return
    }

    this.roomCode = code
    this.topic = `${TOPIC_PREFIX}${code}`
    const brokerUrl = brokerForRoomCode(code)
    this.callbacks.onRoomCode(code)
    this.callbacks.onPhaseChange('joining', `Conectando con la sala ${code}…`)

    this.attachUnloadCleanup()
    this.startJoinTimeout()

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
        this.startHelloLoop()
      },
      onMessage: (_topic, raw) => this.handleIncoming(raw),
      onError: () => this.handleTransportDrop(),
      onClose: () => this.handleTransportDrop(),
    })
  }

  submitPassword(password: string): void {
    if (this.destroyed || this.role !== 'guest' || this.peerConnected || !this.client) return
    this.guestPassword = password.trim()
    this.callbacks.onPhaseChange('joining', `Comprobando contraseña de la sala ${this.roomCode}…`)
    this.startJoinTimeout()
    this.startHelloLoop()
  }

  send(msg: OnlineMessage, target?: string): void {
    if (!this.client || !this.topic) return
    const envelope: WireEnvelope = target
      ? { sender: this.senderId, target, msg }
      : { sender: this.senderId, msg }
    this.client.publish(this.topic, JSON.stringify(envelope))
  }

  destroy(): void {
    this.clearLobbyListing()
    if (this.peerConnected && this.client) {
      this.send({ type: 'LEAVE' })
    }
    this.cleanup(true)
  }

  private startJoinTimeout(): void {
    this.clearConnectTimer()
    this.connectTimer = setTimeout(() => {
      if (this.destroyed || this.peerConnected) return
      this.callbacks.onPhaseChange(
        'error',
        'No se encontró ninguna sala activa con ese código. Comprueba las letras o crea una nueva.',
      )
      this.cleanup(false)
    }, 10000) as unknown as number
  }

  private startHelloLoop(): void {
    this.clearHelloRetry()
    const sendHello = () => {
      if (this.destroyed || this.peerConnected) return
      this.send({
        type: 'HELLO',
        name: this.guestName,
        ...(this.guestPassword ? { password: this.guestPassword } : {}),
      })
    }
    sendHello()
    this.helloRetryTimer = setInterval(sendHello, 1600) as unknown as number
  }

  private publishLobbyListing(): void {
    if (!this.client || !this.lobbyTopic || !this.hostMeta || this.peerConnected) return
    const listing: PublicRoomListing = {
      code: this.roomCode,
      hostName: this.hostMeta.hostName,
      modeSummary: this.hostMeta.modeSummary,
      hasPassword: this.hostPassword.length > 0,
      updatedAt: Date.now(),
    }
    this.listedInLobby = true
    this.client.publish(this.lobbyTopic, JSON.stringify(listing), true)
  }

  private clearLobbyListing(): void {
    this.clearLobbyRefresh()
    if (this.listedInLobby && this.client && this.lobbyTopic) {
      this.client.publish(this.lobbyTopic, '', true)
      this.listedInLobby = false
    }
  }

  private startLobbyRefresh(): void {
    this.clearLobbyRefresh()
    this.lobbyRefreshTimer = setInterval(() => {
      if (this.destroyed || this.peerConnected) {
        this.clearLobbyRefresh()
        return
      }
      this.publishLobbyListing()
    }, LOBBY_REFRESH_MS) as unknown as number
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
    if (envelope.target && envelope.target !== this.senderId) return
    if (this.peerSenderId && envelope.sender !== this.peerSenderId) return

    const msg = envelope.msg
    this.lastPeerSeenAt = Date.now()

    if (msg.type === 'AUTH_ERROR' && this.role === 'guest' && !this.peerConnected) {
      this.clearConnectTimer()
      this.clearHelloRetry()
      this.callbacks.onPhaseChange('auth_required', msg.reason)
      return
    }

    if (msg.type === 'HELLO' && this.role === 'host' && !this.peerConnected) {
      const provided = (msg.password ?? '').trim()
      if (this.hostPassword && provided !== this.hostPassword) {
        this.send(
          {
            type: 'AUTH_ERROR',
            reason: provided
              ? 'Contraseña incorrecta. Inténtalo de nuevo.'
              : 'Esta sala está protegida con contraseña.',
          },
          envelope.sender,
        )
        return
      }
    }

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
      if (this.role === 'host') {
        this.clearLobbyListing()
      }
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
      if (Date.now() - this.lastPeerSeenAt > 16000) {
        this.peerConnected = false
        this.stopTimers()
        this.callbacks.onPhaseChange('disconnected', 'Se perdió la conexión con tu rival.')
        return
      }
      this.send({ type: 'PING' })
    }, 5000) as unknown as number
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

  private attachUnloadCleanup(): void {
    if (typeof window === 'undefined' || this.unloadHandler) return
    this.unloadHandler = () => {
      this.clearLobbyListing()
      if (this.peerConnected) {
        this.send({ type: 'LEAVE' })
      }
    }
    window.addEventListener('pagehide', this.unloadHandler)
    window.addEventListener('beforeunload', this.unloadHandler)
  }

  private detachUnloadCleanup(): void {
    if (typeof window === 'undefined' || !this.unloadHandler) return
    window.removeEventListener('pagehide', this.unloadHandler)
    window.removeEventListener('beforeunload', this.unloadHandler)
    this.unloadHandler = null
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

  private clearLobbyRefresh(): void {
    if (this.lobbyRefreshTimer !== null) {
      clearInterval(this.lobbyRefreshTimer)
      this.lobbyRefreshTimer = null
    }
  }

  private stopTimers(): void {
    this.clearConnectTimer()
    this.clearHelloRetry()
    this.clearHeartbeat()
    this.clearLobbyRefresh()
  }

  private cleanup(markDestroyed: boolean): void {
    if (markDestroyed) this.destroyed = true
    this.stopTimers()
    this.detachUnloadCleanup()
    if (this.client) {
      this.client.close()
      this.client = null
    }
  }
}

export type LobbyBrowserStatus = 'connecting' | 'ready' | 'error'

/**
 * Live subscriber to active public/password-protected waiting rooms across all relays.
 */
export class LobbyBrowser {
  private clients: MqttWsClient[] = []
  private rooms = new Map<string, PublicRoomListing>()
  private sweepTimer: number | null = null
  private readyCount = 0
  private failedCount = 0
  private closed = false
  private onRooms: (rooms: PublicRoomListing[]) => void
  private onStatus: (status: LobbyBrowserStatus) => void

  constructor(
    onRooms: (rooms: PublicRoomListing[]) => void,
    onStatus: (status: LobbyBrowserStatus) => void,
  ) {
    this.onRooms = onRooms
    this.onStatus = onStatus
    this.onStatus('connecting')

    for (const broker of BROKERS) {
      let subscribed = false
      let countedFailure = false
      const markFailed = () => {
        if (this.closed || subscribed || countedFailure) return
        countedFailure = true
        this.failedCount += 1
        if (this.readyCount === 0 && this.failedCount >= BROKERS.length) {
          this.onStatus('error')
        }
      }

      const client = new MqttWsClient({
        url: broker.url,
        clientId: `5lb-${randomChars(8)}`,
        onConnect: () => {
          if (this.closed) return
          client.subscribe(`${LOBBY_PREFIX}+`)
        },
        onSubscribed: () => {
          if (this.closed || subscribed) return
          subscribed = true
          this.readyCount += 1
          this.onStatus('ready')
          // Ask all currently-waiting hosts to announce themselves (works even if broker disables retained messages)
          client.publish(LOBBY_QUERY_TOPIC, '?')
        },
        onMessage: (topic, payload) => {
          if (this.closed) return
          const code = topic.startsWith(LOBBY_PREFIX)
            ? sanitizeRoomCode(topic.slice(LOBBY_PREFIX.length))
            : ''
          if (!code) return

          if (!payload.trim()) {
            if (this.rooms.delete(code)) this.emit()
            return
          }

          try {
            const parsed = JSON.parse(payload) as PublicRoomListing
            if (!parsed || typeof parsed.code !== 'string') return
            if (Date.now() - parsed.updatedAt > LOBBY_STALE_MS) {
              if (this.rooms.delete(code)) this.emit()
              return
            }
            this.rooms.set(code, parsed)
            this.emit()
          } catch {
            // Ignore malformed messages
          }
        },
        onError: markFailed,
        onClose: markFailed,
      })
      this.clients.push(client)
    }

    this.sweepTimer = setInterval(() => {
      if (this.closed) return
      const now = Date.now()
      let changed = false
      for (const [code, room] of this.rooms) {
        if (now - room.updatedAt > LOBBY_STALE_MS) {
          this.rooms.delete(code)
          changed = true
        }
      }
      if (changed) this.emit()
    }, 15_000) as unknown as number
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    if (this.sweepTimer !== null) {
      clearInterval(this.sweepTimer)
      this.sweepTimer = null
    }
    for (const client of this.clients) {
      client.close()
    }
    this.clients = []
  }

  private emit(): void {
    const list = [...this.rooms.values()].sort((a, b) => b.updatedAt - a.updatedAt)
    this.onRooms(list)
  }
}
