/**
 * Lightweight, zero-dependency MQTT 3.1.1 over WebSocket client for browsers.
 * Supports multi-KB UTF-8 JSON payloads, QoS 0 pub/sub, and keep-alive pings.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encodeVarInt(value: number): number[] {
  const bytes: number[] = []
  let x = value
  do {
    let encoded = x % 128
    x = Math.floor(x / 128)
    if (x > 0) encoded |= 128
    bytes.push(encoded)
  } while (x > 0)
  return bytes
}

function decodeVarInt(buf: Uint8Array, offset: number): { value: number; length: number } | null {
  let multiplier = 1
  let value = 0
  let length = 0
  while (offset + length < buf.length && length < 4) {
    const encoded = buf[offset + length]
    value += (encoded & 127) * multiplier
    multiplier *= 128
    length += 1
    if ((encoded & 128) === 0) return { value, length }
  }
  return null
}

function encodeUtf8String(text: string): Uint8Array {
  const bytes = encoder.encode(text)
  const out = new Uint8Array(2 + bytes.length)
  out[0] = (bytes.length >> 8) & 0xff
  out[1] = bytes.length & 0xff
  out.set(bytes, 2)
  return out
}

function concatBytes(parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function buildPacket(headerByte: number, bodyParts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const body = concatBytes(bodyParts)
  const remLen = encodeVarInt(body.length)
  return concatBytes([[headerByte, ...remLen], body])
}

export interface MqttWsOptions {
  url: string
  clientId: string
  will?: { topic: string; payload: string; retain?: boolean }
  onConnect: () => void
  onSubscribed?: () => void
  onMessage: (topic: string, payload: string) => void
  onClose: () => void
  onError: () => void
}

export class MqttWsClient {
  private ws: WebSocket | null = null
  private buffer = new Uint8Array(0)
  private pingTimer: number | null = null
  private nextPacketId = 1
  private connected = false
  private closed = false
  private options: MqttWsOptions

  constructor(options: MqttWsOptions) {
    this.options = options
    this.open()
  }

  private open(): void {
    try {
      const ws = new WebSocket(this.options.url, ['mqtt'])
      ws.binaryType = 'arraybuffer'
      this.ws = ws

      ws.onopen = () => {
        if (this.closed) {
          ws.close()
          return
        }
        this.sendConnect()
      }

      ws.onmessage = (event) => {
        if (this.closed) return
        if (event.data instanceof ArrayBuffer) {
          this.handleBytes(new Uint8Array(event.data))
        }
      }

      ws.onerror = () => {
        if (this.closed) return
        this.stopPing()
        this.options.onError()
      }

      ws.onclose = () => {
        if (this.closed) return
        this.stopPing()
        this.connected = false
        this.options.onClose()
      }
    } catch {
      this.options.onError()
    }
  }

  private sendConnect(): void {
    const protoName = encodeUtf8String('MQTT')
    const protoLevel = [4] // MQTT 3.1.1
    let flags = 0x02 // CleanSession
    if (this.options.will) {
      flags |= 0x04 // WillFlag (QoS 0)
      if (this.options.will.retain) flags |= 0x20 // WillRetain
    }
    const connectFlags = [flags]
    const keepAlive = [0, 30] // 30 seconds
    const clientIdBytes = encodeUtf8String(this.options.clientId)

    const parts: (Uint8Array | number[])[] = [
      protoName,
      protoLevel,
      connectFlags,
      keepAlive,
      clientIdBytes,
    ]
    if (this.options.will) {
      parts.push(encodeUtf8String(this.options.will.topic))
      parts.push(encodeUtf8String(this.options.will.payload))
    }

    this.sendRaw(buildPacket(0x10, parts))
  }

  subscribe(topic: string): void {
    if (!this.connected) return
    const id = this.nextPacketId
    this.nextPacketId = (this.nextPacketId % 65535) + 1
    const packet = buildPacket(0x82, [
      [(id >> 8) & 0xff, id & 0xff],
      encodeUtf8String(topic),
      [0], // QoS 0
    ])
    this.sendRaw(packet)
  }

  publish(topic: string, payload: string, retain = false): void {
    if (!this.connected) return
    const header = retain ? 0x31 : 0x30
    const packet = buildPacket(header, [
      encodeUtf8String(topic),
      encoder.encode(payload),
    ])
    this.sendRaw(packet)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.stopPing()
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          // Graceful MQTT DISCONNECT
          this.ws.send(new Uint8Array([0xe0, 0x00]))
        }
        this.ws.close()
      } catch {
        // Ignore
      }
      this.ws = null
    }
  }

  private sendRaw(data: Uint8Array<ArrayBuffer>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
    try {
      this.ws.send(data)
    } catch {
      // Ignore send errors on closing socket
    }
  }

  private startPing(): void {
    this.stopPing()
    this.pingTimer = setInterval(() => {
      this.sendRaw(new Uint8Array([0xc0, 0x00]))
    }, 15000) as unknown as number
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  private handleBytes(chunk: Uint8Array): void {
    this.buffer = concatBytes([this.buffer, chunk])

    while (this.buffer.length >= 2) {
      const header = this.buffer[0]
      const decoded = decodeVarInt(this.buffer, 1)
      if (!decoded) return
      const packetStart = 1 + decoded.length
      const packetEnd = packetStart + decoded.value
      if (this.buffer.length < packetEnd) return

      const body = this.buffer.subarray(packetStart, packetEnd)
      this.buffer = this.buffer.slice(packetEnd)

      const packetType = header >> 4
      if (packetType === 2) {
        // CONNACK
        if (body.length >= 2 && body[1] === 0) {
          this.connected = true
          this.startPing()
          this.options.onConnect()
        } else {
          this.options.onError()
        }
      } else if (packetType === 9) {
        // SUBACK
        this.options.onSubscribed?.()
      } else if (packetType === 3) {
        // PUBLISH
        if (body.length < 2) continue
        const topicLen = (body[0] << 8) | body[1]
        const topicEnd = 2 + topicLen
        if (body.length < topicEnd) continue
        const topic = decoder.decode(body.subarray(2, topicEnd))
        const qos = (header >> 1) & 0x03
        const payloadStart = qos > 0 ? topicEnd + 2 : topicEnd
        const payload = decoder.decode(body.subarray(payloadStart))
        this.options.onMessage(topic, payload)
      }
    }
  }
}
