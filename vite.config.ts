import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { service } from './server/service.mjs';

function mount(server: any) {
  const league = service();
  server.httpServer?.once('close', () => league.close());
  server.middlewares.use((req: any, res: any, next: () => void) => {
    if (req.url?.split('?')[0] === '/api/tournament') void league.handler(req, res);
    else next();
  });
}

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        login: resolve(__dirname, 'login.html'),
      },
    },
  },
  plugins: [{ name: 'guild-tournaments', apply: (_config, env) => env.mode !== 'test', configureServer: mount, configurePreviewServer: mount }],
  test: {
    include: ['tests/**/*.test.{ts,mjs}'],
  },
});
