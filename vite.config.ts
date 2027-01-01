import { resolve } from 'node:path';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { handleRedeemSquarespace } from './api/redeem-squarespace';
import { service } from './server/service.mjs';

function mount(server: any) {
  const mode = server.config?.mode || 'development';
  const envDir = server.config?.envDir || process.cwd();
  const localEnv = loadEnv(mode, envDir, '');
  const mergedEnv = { ...localEnv, ...process.env };

  const league = service();
  server.httpServer?.once('close', () => league.close());
  server.middlewares.use((req: any, res: any, next: () => void) => {
    const pathname = req.url?.split('?')[0];
    if (pathname === '/api/tournament') {
      void league.handler(req, res);
    } else if (pathname === '/api/redeem-squarespace') {
      void handleRedeemSquarespace(req, res, { env: mergedEnv });
    } else {
      next();
    }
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
