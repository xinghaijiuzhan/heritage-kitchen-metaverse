import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/heritage-kitchen-metaverse/' : '/',
  // Vite 7/Rollup on Windows can otherwise emit the absolute HTML entry path.
  build: {
    target: 'esnext',
    rollupOptions: {
      input: 'index.html'
    }
  },
  server: {
    allowedHosts: ['.trycloudflare.com']
  }
});
