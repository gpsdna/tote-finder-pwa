import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Writes sw.js, listing every file the app needs to open with no signal. */
function offlineCopy(): Plugin {
  const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
  return {
    name: 'offline-copy',
    apply: 'build',
    closeBundle() {
      // The photo helper is big and optional, so it's saved separately when asked for.
      const files = readdirSync('dist', { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, '/').replace(/^dist\//, ''))
        .filter((f) => f !== 'sw.js' && !f.startsWith('model/') && !f.startsWith('assets/ort-wasm'))
        .sort()
      const source = readFileSync('src/sw.js', 'utf8')
      const version = sha(source + files.map((f) => f + sha(readFileSync(`dist/${f}`))).join()).slice(0, 12)
      writeFileSync('dist/sw.js', source
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(files))
        .replace('__PAGE_HASH__', sha(readFileSync('dist/index.html'))))
    },
  }
}

export default defineConfig({
  // Relative paths, so the app works at any GitHub Pages address.
  base: './',
  plugins: [react(), offlineCopy()],
})
