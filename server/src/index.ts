import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import { registerRoutes } from './routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main(): Promise<void> {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || 'info',
    },
    trustProxy: true,
  });

  await app.register(cookie);
  await registerRoutes(app);

  // Serve built frontend if available
  const webDistCandidates = [
    path.resolve(__dirname, '../../web/dist'),
    path.resolve(process.cwd(), 'web/dist'),
  ];
  const webDist = webDistCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

  if (webDist) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'API route not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  await app.listen({ port: config.port, host: config.host });
  app.log.info(`VeloCine server listening on http://${config.host}:${config.port} -> Emby ${config.embyUrl}`);
}

main().catch((err) => {
  console.error('Failed to start VeloCine server:', err);
  process.exit(1);
});
