import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const now = new Date();
const buildTime = now.toLocaleString('sk-SK', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export default defineConfig({
  base: '/saris-kviz/',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify('1.2.2'),
    __BUILD_TIME__: JSON.stringify(buildTime),
  },
});
