import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
  // La CSP du serveur interdit les polices intégrées en data:.
  build: { assetsInlineLimit: 0 },
  test: { environment: 'jsdom' },
})
