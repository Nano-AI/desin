import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// relative paths, so the built site works from any folder, not only a domain's root
export default defineConfig({ base: './', plugins: [react()], test: { environment: 'node' } });
