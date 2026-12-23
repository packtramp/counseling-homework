import { defineConfig, configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    // Firestore rules tests need the emulator: npm run test:rules (vitest.rules.config.js)
    exclude: [...configDefaults.exclude, 'test/rules/**', 'test/server/**'],
  },
});
