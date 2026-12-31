import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const repository = process.env.GITHUB_REPOSITORY?.split('/')[1]
const pagesBase =
  process.env.GITHUB_PAGES === 'true' && repository ? `/${repository}/` : './'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: pagesBase,
})
