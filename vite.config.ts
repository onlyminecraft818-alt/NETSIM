/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults } from 'vitest/config'
import { defineConfig } from 'vite'

// Pin every tool to this project directory, whatever the shell's working
// directory is, so a parent folder (e.g. Downloads) is never scanned.
const projectRoot = fileURLToPath(new URL('.', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  root: projectRoot,
  // Relative base so the production build also works when hosted in a sub-folder.
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    // Vite 8 minifies with Oxc, which is built in and needs no extra package.
    // Stated explicitly so minification never silently depends on the optional
    // `terser` package (it is only needed when set to 'terser').
    minify: 'oxc',
    rolldownOptions: {
      output: {
        // Third-party libraries are loaded in their own chunks, which are
        // cached separately from the application code.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler|react-compiler-runtime)[\\/]/ },
            { name: 'vendor-flow', test: /node_modules[\\/](@xyflow|zustand|classcat)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    root: projectRoot,
    dir: projectRoot,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: [...configDefaults.exclude, 'dist/**', 'coverage/**', '../**'],
    css: false,
    restoreMocks: true,
  },
})
