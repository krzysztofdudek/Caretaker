import http from 'node:http';
import type { NextAnswer, Now, State } from '../shared/domain/forms.ts';

/** What the door asks the app. Who is answered, and with names or without, is settled there. */
export type Answering = { door(path: string, forwardedFor: string | undefined, from: { host: string | undefined; origin: string | undefined }): Promise<Now | NextAnswer | State | null> };

export type Door = { (): Promise<void>; port: number };

/** Opens the door on the loopback address alone, and gives back what closes it. Throws when the port is taken. */
export async function openDoor(port: number, app: Answering): Promise<Door> {
  const server = http.createServer(async (request, response) => {
    // Node joins several such headers into one, in their order
    const from = request.headers['x-forwarded-for'] as string | undefined;
    const answer = request.method === 'GET' ? await app.door(request.url ?? '', from, { host: request.headers.host, origin: request.headers.origin }) : null;
    if (answer === null) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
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
