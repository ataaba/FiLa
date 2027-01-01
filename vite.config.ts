import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// En local, l'API est servie sur la même adresse que l'interface : pas de réglage CORS à faire.
const proxy = { '/api': 'http://127.0.0.1:3333' }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
})
