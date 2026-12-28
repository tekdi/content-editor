import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  server: {
    // Leading dot = any subdomain, so a new ngrok URL after restart still works.
    allowedHosts: ['.ngrok-free.app', '.ngrok.app', '.ngrok.io'],
    port: 4200,
    open: true,
    proxy: {
    '/api': { target: 'https://dev-lap.prathamdigital.org', changeOrigin: true, secure: false },
    // single-content-editor (base_url '/qa-lap'): same-origin, so the browser sends the localhost
    // `authToken` cookie and the proxy passes it on to qa-lap (qa-lap's CORS '*' blocks cookies otherwise).
    '/qa-lap': {
      target: 'https://qa-lap.prathamdigital.org',
      changeOrigin: true,
      secure: false,
      rewrite: (path) => path.replace(/^\/qa-lap/, ''),
    },
    // shell-manage components call `{baseurl}/action/...` — with baseurl '' this proxy forwards them.
    '/action': { target: 'https://qa-interface.prathamdigital.org/interface/v1', changeOrigin: true, secure: false },
  },
  },
  resolve: {
    alias: {
      '@editor/editor-core': resolve(__dirname, '../../packages/editor-core/src/index.ts'),
      '@editor/editor-content': resolve(__dirname, '../../packages/editor-content/src/index.ts'),
      '@editor/editor-course': resolve(__dirname, '../../packages/editor-course/src/index.ts'),
      '@editor/editor-webcomponent': resolve(__dirname, '../../packages/editor-webcomponent/src/index.ts'),
      '@editor/shell-manage': resolve(__dirname, '../../packages/shell-manage/src/index.ts'),
      '@editor/editor-single-content': resolve(__dirname, '../../packages/editor-single-content/src/index.ts'),
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom'],
  },
});
