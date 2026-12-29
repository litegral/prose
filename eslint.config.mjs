import { defineConfig } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  { ignores: ['main.js', 'node_modules/', 'test/', '*.mjs'] },
  ...obsidianmd.configs.recommended,
]);
