import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// 各アプリを別ディレクトリ (/<app>/) で配信し、Android で別 PWA として
// 同時インストールできるようにする。中身は同じ SPA なので index.html をコピーするだけ。
const APPS = ['home', 'msc', 'digest', 'thaw', 'freeze', 'pellet', 'facs', 'plan', 'ihc', 'dab', 'fluoro', 'ish', 'rnascope']
const BASE = process.env.VITE_BASE_PATH ?? '/'
const OUT_DIR = process.env.VITE_OUT_DIR ?? 'dist'

function perAppEntries(): Plugin {
  return {
    name: 'per-app-entries',
    apply: 'build',
    closeBundle() {
      const outDir = resolve(import.meta.dirname, OUT_DIR)
      for (const app of APPS) {
        mkdirSync(resolve(outDir, app), { recursive: true })
        copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, app, 'index.html'))
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), perAppEntries()],
  base: BASE,
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
  },
})
