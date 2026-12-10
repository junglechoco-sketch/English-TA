import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { handleApiRequest } from './server/httpHandler.mjs';

function autoTaApiPlugin(): Plugin {
  return {
    name: 'autota-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const handled = await handleApiRequest(req, res);
        if (!handled) next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const handled = await handleApiRequest(req, res);
        if (!handled) next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), autoTaApiPlugin()],
});
