import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const CARD_ART_VIRTUAL_ID = 'virtual:card-art'
const RESOLVED_CARD_ART_ID = '\0' + CARD_ART_VIRTUAL_ID
const IMAGE_EXTENSIONS = new Set(['.png', '.webp', '.jpg', '.jpeg', '.avif', '.svg'])

function normalizeCardKey(filename: string): string {
  const base = path.parse(filename).name
  const normalized = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
  if (normalized === 'reverso' || normalized === 'cardback' || normalized === 'dorso') {
    return 'back'
  }
  return normalized
}

function scanCardArtDir(cardsDir: string): Record<string, string> {
  const manifest: Record<string, string> = {}
  if (!fs.existsSync(cardsDir)) return manifest
  const priority = ['.webp', '.png', '.avif', '.jpg', '.jpeg', '.svg']
  const entries = fs
    .readdirSync(cardsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .sort((a, b) => {
      const extA = path.extname(a.name).toLowerCase()
      const extB = path.extname(b.name).toLowerCase()
      return priority.indexOf(extA) - priority.indexOf(extB)
    })

  for (const entry of entries) {
    const ext = path.extname(entry.name).toLowerCase()
    if (!IMAGE_EXTENSIONS.has(ext)) continue
    const key = normalizeCardKey(entry.name)
    if (key && !manifest[key]) {
      manifest[key] = entry.name
    }
  }
  return manifest
}

function cardArtManifestPlugin(): Plugin {
  const cardsDir = path.resolve(process.cwd(), 'public', 'cards')
  return {
    name: 'card-art-manifest',
    resolveId(id) {
      if (id === CARD_ART_VIRTUAL_ID) return RESOLVED_CARD_ART_ID
      return null
    },
    load(id) {
      if (id !== RESOLVED_CARD_ART_ID) return null
      const manifest = scanCardArtDir(cardsDir)
      return `export const BUNDLED_CARD_ART = ${JSON.stringify(manifest)};`
    },
    configureServer(server) {
      server.watcher.add(cardsDir)
      const invalidate = (file: string) => {
        if (!file.startsWith(cardsDir)) return
        const mod = server.moduleGraph.getModuleById(RESOLVED_CARD_ART_ID)
        if (mod) server.moduleGraph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', invalidate)
      server.watcher.on('unlink', invalidate)
      server.watcher.on('change', invalidate)
    },
  }
}

const repository = process.env.GITHUB_REPOSITORY?.split('/')[1]
const pagesBase =
  process.env.GITHUB_PAGES === 'true' && repository ? `/${repository}/` : './'

export default defineConfig({
  plugins: [react(), tailwindcss(), cardArtManifestPlugin()],
  base: pagesBase,
  server: {
    host: true,
  },
})
