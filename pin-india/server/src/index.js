import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3001;
const { server, io, manager } = createApp({ clientOrigin: process.env.CLIENT_ORIGIN });

server.listen(port, () => console.log(`Pin India server listening on http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    manager.destroyAll();
    io.close(() => process.exit(0));
  });
}
