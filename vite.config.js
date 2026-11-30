import vue from '@vitejs/plugin-vue';
import {defineConfig} from 'vite';

// Stable names for committed assets (no node required at install time)
export default defineConfig({
  base: './',
  build: {
    cssCodeSplit: false,
    emptyOutDir: true,
    outDir: 'lib/Mojolicious/Plugin/Minion/resources/public/minion/app',
    rollupOptions: {
      input: 'assets/main.js',
      output: {
        assetFileNames: asset => (asset.names[0].endsWith('.css') ? 'minion.css' : 'assets/[name][extname]'),
        entryFileNames: 'minion.js'
      }
    }
  },
  plugins: [vue()]
});
