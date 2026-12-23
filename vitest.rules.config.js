// Firestore rules tests — run INSIDE the emulator: npm run test:rules (FAKE data only).
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['test/rules/**/*.test.js', 'test/server/**/*.test.js'], environment: 'node', testTimeout: 20000, hookTimeout: 30000, fileParallelism: false } });
