import http from 'node:http';
import type { NextAnswer, Now, Past, State } from '../shared/domain/forms.ts';

/** What the door asks the app. Who is answered, and with names or without, is settled there. */
export type Answering = { door(path: string, forwardedFor: string | undefined, from: { host: string | undefined; origin: string | undefined }): Promise<Now | Past | NextAnswer | State | null> };

export type Door = { (): Promise<void>; port: number };

type Asked = { method?: string | undefined; url?: string | undefined; headers: http.IncomingHttpHeaders };

/** What a call gets. Whatever fails for a question must not end the service, and the asker is not told what it was. */
export async function reply(app: Answering, { method, url, headers }: Asked): Promise<{ status: 200 | 404 | 500; body: string }> {
  try {
    // Node joins several such headers into one, in their order
    const from = headers['x-forwarded-for'] as string | undefined;
    const answer = method === 'GET' ? await app.door(url ?? '', from, { host: headers.host, origin: headers.origin }) : null;
    return answer === null ? { status: 404, body: '' } : { status: 200, body: JSON.stringify(answer) };
  } catch {
    // any failure is fine here: the asker gets an error, and the next question is answered
    return { status: 500, body: '' };
  }
}

/** Opens the door on the loopback address alone, and gives back what closes it. Throws when the port is taken. */
export async function openDoor(port: number, app: Answering): Promise<Door> {
  const server = http.createServer(async (request, response) => {
    const { status, body } = await reply(app, request);
    response.writeHead(status, status === 200 ? { 'content-type': 'application/json' } : {}).end(body);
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
