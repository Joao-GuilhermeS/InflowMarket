import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { supabaseConfig } from './src/lib/supabase-config.ts'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Vite embeds these values at build time. A successful deploy must be usable.
  if (command === 'build') supabaseConfig(loadEnv(mode, process.cwd(), 'VITE_'))
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        manifest: {
          name: 'InflowMarket',
          short_name: 'InflowMarket',
          description: 'Gestão de vendas para hortifrúti',
          lang: 'pt-BR',
          theme_color: '#14532d',
          background_color: '#f0fdf4',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          icons: [
            { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,ico}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: '/index.html',
          cleanupOutdatedCaches: true,
          // API responses and authenticated data are never runtime-cached.
          runtimeCaching: [],
        },
      }),
    ],
  }
})
