import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    setupFiles: ['./vitest.setup.ts'],
    // jsdom for frontend tests in src/, node for backend tests in amplify/.
    // Falls back to node for anything outside both (e.g. repo-root scripts).
    environmentMatchGlobs: [
      ['src/**', 'jsdom'],
      ['amplify/**', 'node'],
    ],
    environment: 'node',
  },
});
