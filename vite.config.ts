import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const noticeFiles = ['LICENSE', 'THIRD_PARTY_NOTICES.md']

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'emit-license-notices',
      apply: 'build',
      generateBundle() {
        for (const fileName of noticeFiles) {
          this.emitFile({
            type: 'asset',
            fileName,
            source: readFileSync(fileURLToPath(new URL(fileName, import.meta.url))),
          })
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
})
