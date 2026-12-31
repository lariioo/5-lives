import { useEffect, useState } from 'react'
import { BUNDLED_CARD_ART } from 'virtual:card-art'
import type { CardId } from '../engine/types.ts'

export type CardArtKey = CardId | 'back'

export interface CardArtEntry {
  src: string
  source: 'folder' | 'local'
  filename?: string
}

const DB_NAME = '5-lives-card-art-v1'
const STORE_NAME = 'images'

const localOverrides = new Map<CardArtKey, string>()
const listeners = new Set<() => void>()
let initialized = false

function notify() {
  for (const listener of listeners) listener()
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function loadLocalOverridesFromDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const cursorReq = store.openCursor()
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result
        if (!cursor) {
          resolve()
          return
        }
        const key = String(cursor.key) as CardArtKey
        const val = cursor.value
        if (typeof val === 'string') {
          localOverrides.set(key, val)
        }
        cursor.continue()
      }
      cursorReq.onerror = () => reject(cursorReq.error)
    })
    db.close()
    notify()
  } catch {
    // Ignore storage failures (e.g. private browsing)
  }
}

export function initCardArtStore(): void {
  if (initialized) return
  initialized = true
  void loadLocalOverridesFromDb()
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export async function saveLocalCardArt(key: CardArtKey, file: File): Promise<void> {
  const dataUrl = await fileToDataUrl(file)
  localOverrides.set(key, dataUrl)
  notify()
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(dataUrl, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // Keep in-memory override even if persistence fails
  }
}

export async function removeLocalCardArt(key: CardArtKey): Promise<void> {
  localOverrides.delete(key)
  notify()
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // Ignore
  }
}

export async function clearAllLocalCardArt(): Promise<void> {
  localOverrides.clear()
  notify()
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // Ignore
  }
}

export function getCardArt(key: CardArtKey): CardArtEntry | null {
  const local = localOverrides.get(key)
  if (local) {
    return { src: local, source: 'local' }
  }
  const bundled = BUNDLED_CARD_ART[key]
  if (bundled) {
    return {
      src: `${import.meta.env.BASE_URL}cards/${encodeURIComponent(bundled)}`,
      source: 'folder',
      filename: bundled,
    }
  }
  return null
}

export function normalizeFilenameToCardKey(
  filename: string,
  validKeys: CardArtKey[],
): CardArtKey | null {
  const base = filename.replace(/\.[^.]+$/, '')
  const normalized = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
  if (normalized === 'reverso' || normalized === 'cardback' || normalized === 'dorso') {
    return 'back'
  }
  return validKeys.find((k) => k === normalized) ?? null
}

export function useCardArt(key: CardArtKey): CardArtEntry | null {
  const [, setVersion] = useState(0)

  useEffect(() => {
    initCardArtStore()
    const onChange = () => setVersion((v) => v + 1)
    listeners.add(onChange)
    return () => {
      listeners.delete(onChange)
    }
  }, [])

  return getCardArt(key)
}

export function useCardArtRevision(): number {
  const [version, setVersion] = useState(0)

  useEffect(() => {
    initCardArtStore()
    const onChange = () => setVersion((v) => v + 1)
    listeners.add(onChange)
    return () => {
      listeners.delete(onChange)
    }
  }, [])

  return version
}
