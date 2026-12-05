import { loadEnv } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// relative paths, so the built site works from any folder, not only a domain's root. TAURI_ENV_*: Tauri sets these for
// the commands that build or serve the desktop app; only then is import.meta.env.TAURI_ENV_PLATFORM set, and the
// desktop code built in. The app's window loads the dev server on 5173 alone, so there a busy port is an error rather
// than another port.
export default defineConfig(({ mode }) => ({
  base: './', plugins: [react()], test: { environment: 'node', exclude: [...configDefaults.exclude, '.claude/**'] },
  envPrefix: ['VITE_', 'TAURI_ENV_'], server: { strictPort: !!loadEnv(mode, '.', 'TAURI_ENV_').TAURI_ENV_PLATFORM },
}));
