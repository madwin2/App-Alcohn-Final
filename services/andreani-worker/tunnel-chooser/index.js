// Selector de túnel de la oficina (corre en el VPS con pm2).
//
// Los workers (Andreani, MiCorreo) usan socks5://127.0.0.1:11090. Por cada
// conexión, este selector prueba los túneles en orden de prioridad y usa el
// primero que responde:
//   11081 → túnel de la PC con prioridad (la de mejor conexión)
//   11080 → túnel compartido de las demás PCs de la oficina (respaldo)
// Si la PC con prioridad se apaga, todo sigue andando por 11080 sin tocar nada.
//
// Es un pasamanos TCP: el SOCKS lo resuelve el ssh de cada PC.

import net from 'node:net';

const LISTEN_PORT = Number(process.env.CHOOSER_PORT || 11090);
const TARGETS = (process.env.CHOOSER_TARGETS || '11081,11080')
  .split(',')
  .map((p) => Number(p.trim()))
  .filter((p) => Number.isFinite(p) && p > 0);
const CONNECT_TIMEOUT_MS = 1500;

let lastTarget = null;

function connectTo(port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error('timeout'));
    }, CONNECT_TIMEOUT_MS);
    sock.once('connect', () => {
      clearTimeout(timer);
      resolve(sock);
    });
    sock.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

const server = net.createServer(async (client) => {
  client.pause();
  client.on('error', () => undefined);

  for (const port of TARGETS) {
    try {
      const upstream = await connectTo(port);
      if (lastTarget !== port) {
        console.log(`[chooser] ${new Date().toISOString()} usando túnel :${port}`);
        lastTarget = port;
      }
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
      upstream.on('close', () => client.destroy());
      client.on('close', () => upstream.destroy());
      client.pipe(upstream);
      upstream.pipe(client);
      client.resume();
      return;
    } catch {
      // probar el siguiente
    }
  }

  if (lastTarget !== 'ninguno') {
    console.warn(`[chooser] ${new Date().toISOString()} ningún túnel responde (${TARGETS.join(', ')})`);
    lastTarget = 'ninguno';
  }
  client.destroy();
});

server.listen(LISTEN_PORT, '127.0.0.1', () => {
  console.log(`[chooser] escuchando en 127.0.0.1:${LISTEN_PORT} → ${TARGETS.join(' > ')}`);
});
