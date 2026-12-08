import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Standalone build configuration for Application B (UzMessenger Control — control.uzmessenger.uz).
export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist-control',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        control: path.resolve(__dirname, 'control.html'),
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
}));
