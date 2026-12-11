import { once } from 'node:events';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

// Interrupt only this browser's connection. Its service worker and the second device stay live.
export async function offlineOrigin(base: string) {
  const target = new URL(base);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) throw new Error('Loopback origin required');
  const host = target.hostname.replace(/^\[|\]$/g, '');
  const port = Number(target.port || (target.protocol === 'https:' ? 443 : 80));
  const clients = new Set<Socket>();
  let online = true;
  const server = createServer((client) => {
    if (!online) { client.destroy(); return; }
    clients.add(client);
    const upstream = connect(port, host);
    client.on('close', () => { clients.delete(client); upstream.destroy(); });
    upstream.on('close', () => client.destroy());
    client.on('error', () => client.destroy());
    upstream.on('error', () => upstream.destroy());
    client.pipe(upstream).pipe(client);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  target.hostname = '127.0.0.1';
  target.port = String((server.address() as AddressInfo).port);
  function disconnect() {
    online = false;
    for (const client of clients) client.destroy();
  }
  return {
    url: target.href, disconnect,
    reconnect() { online = true; },
    async close() {
      disconnect();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}
