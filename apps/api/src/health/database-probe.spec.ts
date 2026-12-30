import { createServer, type Server, type Socket } from 'node:net';
import { vi } from 'vitest';
import { DatabaseProbe } from './database-probe.js';

// PostgreSQL wire messages: a type byte, a length that counts itself, a body.
const AUTHENTICATION_OK = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0]);
const READY = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);
const COMMAND_COMPLETE = Buffer.concat([Buffer.from([0x43, 0, 0, 0, 13]), Buffer.from('SELECT 0\0')]);

/** A « database » that accepts connections and then says nothing, or signs in and never answers a query. */
async function hangingDatabase(signsIn: boolean) {
  const sockets: Socket[] = [];
  const state = { healthy: false };
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
    // AuthenticationOk then ReadyForQuery, in the PostgreSQL wire format.
    if (!signsIn && !state.healthy) return void socket.resume();
    socket.once('data', () => {
      socket.write(Buffer.concat([AUTHENTICATION_OK, READY]));
      // Once healthy, every query is answered: CommandComplete « SELECT 0 », then ReadyForQuery.
      socket.on('data', () => {
        if (state.healthy) socket.write(Buffer.concat([COMMAND_COMPLETE, READY]));
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { url: `postgresql://probe:probe@127.0.0.1:${port}/probe`, sockets, server, state };
}

describe('the deep health probe (story 13-05)', () => {
  it.each([
    ['the connection is never accepted by the database', false],
    ['a query is never answered', true],
  ])('answers down within 1.5 s when %s, on one connection however many calls', async (_case, signsIn) => {
    const database = await hangingDatabase(signsIn);
    const probe = new DatabaseProbe(database.url);
    try {
      const started = performance.now();
      const answers = await Promise.all(Array.from({ length: 50 }, () => probe.isUp()));
      expect(performance.now() - started).toBeLessThan(1500);
      expect(answers).toEqual(Array(50).fill(false));
      expect(database.sockets).toHaveLength(1);
      // The timed-out connection is dropped, not kept: the database sees it close.
      await vi.waitFor(() => expect(database.sockets[0]?.destroyed).toBe(true));
      // So the next call opens a fresh one, and still answers in time.
      const again = performance.now();
      expect(await probe.isUp()).toBe(false);
      expect(performance.now() - again).toBeLessThan(1500);
      expect(database.sockets).toHaveLength(2);
      // The database comes back: the probe does too, without a restart.
      database.state.healthy = true;
      await vi.waitFor(async () => expect(await probe.isUp()).toBe(true), { timeout: 3000 });
    } finally {
      await probe.onModuleDestroy();
      for (const socket of database.sockets) socket.destroy();
      database.server.close();
    }
  }, 10_000);
});
