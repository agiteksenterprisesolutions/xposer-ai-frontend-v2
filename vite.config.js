import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig(({ command }) => ({
  base: '/',   // THIS IS CRITICAL
  plugins: [react(), tailwindcss()],
  // Production builds drop console.log and console.debug, so no case content
  // can reach the browser console through them (XPAI-204). console.error and
  // console.warn stay; src/lib/safeConsole.js redacts request errors there.
  esbuild: command === 'build' ? { pure: ['console.log', 'console.debug'] } : undefined,
  build: {
    rollupOptions: {
      output: {
        // One file per interface language, loaded only when it's used
        // (src/i18n/index.js, XPAI-110).
        manualChunks(id) {
          const locale = id.match(/\/src\/locales\/([^/]+)\//);
          if (locale) return `locale-${locale[1]}`;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Unit tests (`npm test`): plain logic in Node, no DOM (XPAI-49).
  test: {
    environment: 'node',
    include: ['src/**/*.test.{js,jsx}'],
    setupFiles: ['src/test/setup.js'],
  },
}))
