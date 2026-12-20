import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['be/**/*.test.ts', 'fe/**/*.test.ts'] } });
