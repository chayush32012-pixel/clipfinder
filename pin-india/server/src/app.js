import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { attachGame } from './sockets.js';

const DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));

export function createApp({ timing, clientOrigin } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/healthz', (_req, res) => res.json({ ok: true }));

  if (existsSync(DIST)) {
    app.use('/assets', express.static(`${DIST}/assets`, { immutable: true, maxAge: '1y' }));
    app.use(express.static(DIST));
    // Share links such as /r/ABC234 are handled by the React app.
    app.get(['/', '/r/:code'], (_req, res) => res.sendFile('index.html', { root: DIST }));
  }

  const server = createServer(app);
  const io = new Server(server, {
    cors: clientOrigin ? { origin: clientOrigin.split(',') } : undefined,
    maxHttpBufferSize: 10_000,
    pingInterval: 10_000,
    pingTimeout: 10_000,
  });
  const manager = attachGame(io, { timing });
  return { app, server, io, manager };
}
