import http from 'node:http';
import type { NextAnswer, Now } from '../shared/domain/forms.ts';

/** What the door asks the app. Whether names are told is settled there. */
export type Answering = { now(): Now | Promise<Now>; next(): NextAnswer | Promise<NextAnswer> };

export type Door = { (): Promise<void>; port: number };

/** Opens `/now` and `/next` on the loopback address alone, and gives back what closes it. Throws when the port is taken. */
export async function openDoor(port: number, app: Answering): Promise<Door> {
  const routes: Record<string, () => unknown> = { '/now': () => app.now(), '/next': () => app.next() };
  const server = http.createServer(async (request, response) => {
    const route = request.method === 'GET' && Object.hasOwn(routes, request.url ?? '') ? routes[request.url!]! : null;
    if (!route) {
      response.writeHead(404).end();
      return;
    }
    const body = JSON.stringify(await route());
    response.writeHead(200, { 'content-type': 'application/json' }).end(body);
  });
  await new Promise<void>((done, failed) => {
    server.once('error', failed);
    server.listen(port, '127.0.0.1', done);
  });
  const close = () => new Promise<void>((done) => {
    server.close(() => done());
    server.closeAllConnections();
  });
  return Object.assign(close, { port: (server.address() as { port: number }).port });
}
