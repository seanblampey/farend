import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `vite build`              -> the web app served by the Farend server (dist/web)
// `vite build --mode demo`  -> a stand-alone copy with sample data only, for any static host (dist-demo)
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    root: 'web',
    base: demo ? './' : '/',
    publicDir: 'public',
    plugins: [react()],
    define: { __DEMO_ONLY__: JSON.stringify(demo) },
    build: {
      outDir: demo ? '../dist-demo' : '../dist/web',
      emptyOutDir: true,
      target: 'es2022',
      chunkSizeWarningLimit: 900,
      sourcemap: false,
    },
    server: {
      port: 4871,
      strictPort: true,
      proxy: Object.fromEntries(['/api', '/probe.mjs'].map((path) => [path, { target: 'http://127.0.0.1:4870', changeOrigin: false }])),
    },
  };
});
