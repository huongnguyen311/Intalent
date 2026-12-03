/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { port: 5190, strictPort: true },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    // Route tests render synchronously: the lazily loaded page chunks (src/staffLazy.ts, src/authLazy.ts) resolve to the pages themselves.
    alias: [
      { find: /^\.\/staffLazy$/, replacement: '/src/staffPages.ts' },
      { find: /^\.\/authLazy$/, replacement: '/src/authPages.ts' },
    ],
    // Persistence tests rebuild the full demo seed several times; under a parallel full run they need more than 5s.
    testTimeout: 15000,
  },
})
