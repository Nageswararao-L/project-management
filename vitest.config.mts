import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['libs/shared/src/**/*.spec.ts'],
  },
});
