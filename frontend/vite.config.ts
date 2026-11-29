/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const DEFAULT_BACKEND_URL = 'http://localhost:3000';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // '' loads all vars, not only VITE_*: BACKEND_URL is dev-server config, not client code.
  const env = loadEnv(mode, import.meta.dirname, '');

  return {
    plugins: [react()],
    server: {
      // Same-origin /api in dev, so the backend needs no CORS.
      proxy: { '/api': env.BACKEND_URL || DEFAULT_BACKEND_URL },
    },
    test: {
      environment: 'jsdom',
    },
  };
});
