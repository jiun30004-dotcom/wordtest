import launchSizes from './scripts/launch-sizes.json' with { type: 'json' }
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  define: { 'import.meta.env.VITE_BUILD': JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) || new Date().toISOString()) },
  base: './',
  plugins: [
    react(),
    {
      name: 'ios-launch-images',
      transformIndexHtml() {
        return launchSizes.flatMap(([w, h, scale]) =>
          ['portrait', 'landscape'].map(orientation => {
            const [width, height] = orientation === 'portrait' ? [w, h] : [h, w]
            return {
              tag: 'link',
              attrs: {
                rel: 'apple-touch-startup-image',
                href: `./launch/${width * scale}x${height * scale}.png`,
                media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: ${orientation})`,
              },
            }
          })
        )
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeManifestIcons: false, // PNG와 SVG는 아래 globPatterns로 한 번만 등록
      manifest: {
        lang: 'ko',
        name: '써보카',
        short_name: '써보카',
        description: '손으로 써 보며 외우는 단어장',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#FCFCFF',
        theme_color: '#FCFCFF',
        icons: [
          { src: 'voku-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'voku-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'voku-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        clientsClaim: true,
        runtimeCaching: [{
          urlPattern: /\.(onnx|wasm)$/,
          handler: 'CacheFirst',
          options: { cacheName: 'ink-models', expiration: { maxEntries: 6 } },
        }],
        // iOS가 고르는 기기별 실행 이미지 전체를 모든 기기에 미리 내려받지 않는다.
        globIgnores: ['launch/**'],
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
})
