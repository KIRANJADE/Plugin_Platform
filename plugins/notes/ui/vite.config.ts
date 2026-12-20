import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Builds one self-contained ESM bundle (own React) served by the host at /plugins/notes/index.js. */
export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    lib: { entry: 'src/index.tsx', formats: ['es'], fileName: () => 'index.js' },
    outDir: '../../../apps/web/public/plugins/notes',
    emptyOutDir: true,
  },
});
