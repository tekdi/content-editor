// ESM/UMD build — React is external (for framework consumers).
// `vite` (dev) serves index.html as a playground for <single-content-editor>.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  server: {
    // Leading dot = any subdomain, so a new ngrok URL after restart still works.
    allowedHosts: ['.ngrok-free.app', '.ngrok.app', '.ngrok.io'],
    port: 4400,
    open: true,
  },
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'EditorSingleContent',
      formats: ['es', 'umd'],
      fileName: (format) => `editor-single-content.${format === 'umd' ? 'umd.cjs' : 'es.js'}`,
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
      output: {
        globals: { react: 'React', 'react-dom': 'ReactDOM', 'react-dom/client': 'ReactDOM' },
      },
    },
    sourcemap: true,
    outDir: 'dist',
  },
});
