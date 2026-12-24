import mqtt from 'mqtt';

/**
 * Encrypted messages between browsers, through public MQTT relays.
 * Every message goes through all relays at once and copies are dropped, so the
 * game works as long as one relay that both players can reach is up.
 * To use your own: set window.PIN_INDIA_RELAYS = ['wss://...'] before the game loads.
 */
const RELAYS = window.PIN_INDIA_RELAYS ?? [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

/** The room code gives both the topic name and the key, so relays can read neither. */
async function deriveSecrets(code) {
  const bytes = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', bytes.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes.encode('pin-india-v1'), iterations: 100_000 }, base, 384,
  ));
  return {
    key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
    topic: `pinindia1/${[...bits.slice(32)].map((b) => b.toString(16).padStart(2, '0')).join('')}`,
  };
}

export async function openRelay(code, onMessage) {
  if (!globalThis.crypto?.subtle) throw new Error('Multiplayer needs an https:// address.');
  const { key, topic } = await deriveSecrets(code);
  const seen = new Set();
  const wanted = new Set();
  let outgoing = Promise.resolve();
  let closed = false;

  const receive = async (name, payload) => {
    let message;
    try {
      const data = new Uint8Array(payload);
      const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12));
      message = JSON.parse(new TextDecoder().decode(text));
    } catch {
      return; // not one of our messages
    }
    if (closed || seen.has(message.id)) return;
    seen.add(message.id);
    if (seen.size > 3000) seen.delete(seen.values().next().value);
    onMessage(name.slice(topic.length + 1), message);
  };

  const clients = RELAYS.map((url) => {
    const client = mqtt.connect(url, {
      reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 20, queueQoSZero: false, resubscribe: false,
    });
    client.on('connect', () => wanted.size && client.subscribe([...wanted]));
    client.on('error', () => {});
    client.on('message', receive);
    return client;
  });

  const relay = {
    online: () => clients.some((c) => c.connected),
    subscribe(name) {
      const full = `${topic}/${name}`;
      wanted.add(full);
      return Promise.all(clients.filter((c) => c.connected)
        .map((c) => new Promise((done) => { c.subscribe(full, done); })));
    },
    send(name, message) {
      const body = new TextEncoder().encode(JSON.stringify({ ...message, id: Math.random().toString(36).slice(2) }));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, body);
      outgoing = outgoing.then(async () => {
        const data = new Uint8Array(await sealed);
        const packet = new Uint8Array(12 + data.length);
        packet.set(iv);
        packet.set(data, 12);
        for (const c of clients) if (c.connected) c.publish(`${topic}/${name}`, mqtt.Buffer?.from(packet) ?? packet);
      }).catch((error) => console.error('Relay:', error));
      return outgoing;
    },
    close() {
      closed = true;
      clients.forEach((c) => c.end(true));
    },
  };

  // One relay is enough, but give the others a moment to join.
  const start = Date.now();
  await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const up = clients.filter((c) => c.connected).length;
      const waited = Date.now() - start;
      if (up === clients.length || (up && waited > 2500)) {
        clearInterval(timer);
        resolve();
      } else if (waited > 12_000) {
        clearInterval(timer);
        relay.close();
        reject(new Error('Could not connect to other players. Check your internet and try again.'));
      }
    }, 100);
  });
  return relay;
}
