import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import type { Reply } from '../../../shared/domain/forms.ts';
import type { Clock } from '../../../shared/ports/clock.ts';
import type { Questions } from '../../ports/questions.ts';

const LIMIT_MS = 5000;
/** One handed over later than this had no 5 seconds for its answer. */
const HANDED_OVER_MS = 1000;
/** Node runs timers before it reads, so an answer that came while this program stood still is found only after one more. */
const LAST_LOOK_MS = 100;
/** When the limit came later than this, this program stood still itself. */
const ON_TIME_MS = 6000;
/** A look-up has this long before the address that worked is taken, so that the question is still handed over in time. */
const LOOK_UP_MS = 500;

/** What a program in front says when the one behind it, which was asked for, does not answer. */
const FROM_IN_FRONT = [502, 503, 504];

const HERE: LookupAddress[] = [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }];
const isHere = (name: string) => name === 'localhost' || name === '[::1]' || name.startsWith('127.');

const NO_WAY = ['ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH', 'EHOSTDOWN', 'ENETDOWN'];
/** This computer has no such address of its own, as where IPv6 is off. */
const NOT_OURS = 'EADDRNOTAVAIL';
const IN_TIME = ['ETIMEDOUT', 'EAI_AGAIN'];

/** A name may have several addresses, and each fails in its own way. */
export function whyOf(error: Error): (Reply & { ms: null })['why'] {
  const all = (error instanceof AggregateError ? error.errors : [error]).map((one) => (one as NodeJS.ErrnoException).code ?? '');
  const there = all.filter((code) => !NO_WAY.includes(code));
  if (!there.length) return 'gone';
  const said = there.filter((code) => code !== NOT_OURS);
  if (!said.length) return null;
  if (said.every((code) => code === 'ECONNREFUSED')) return 'refused';
  if (said.some((code) => IN_TIME.includes(code))) return 'unmade';
  return said.some((code) => /CERT|^UNABLE_TO_/.test(code)) ? 'certificate' : null;
}

/** `look`: the look-up of a name, for a test to set. */
export function httpQuestions({ clock }: { clock: Clock }, { look = (name: string): Promise<LookupAddress[]> => lookup(name, { all: true }) } = {}): Questions {
  // a look-up cannot be broken off, and Node runs two at once, so each name has one at most
  const looking = new Map<string, Promise<LookupAddress[]>>();
  const worked = new Map<string, LookupAddress>();

  function addressesOf(name: string): Promise<LookupAddress[]> {
    if (name === 'localhost') return Promise.resolve(HERE);
    const hangs = looking.get(name);
    const found = hangs ?? look(name).finally(() => looking.delete(name));
    looking.set(name, found);
    const last = worked.get(name);
    if (!last) return found;
    return Promise.race([found, (hangs ? Promise.resolve() : clock.wait(LOOK_UP_MS)).then(() => [last])]);
  }
  const find: LookupFunction = (name, { all }, done) => {
    addressesOf(name).then((addresses) => (all ? done(null, addresses) : done(null, addresses[0]!.address, addresses[0]!.family)), (error: NodeJS.ErrnoException) => done(error, ''));
  };

  return {
    async ask(address) {
      const { promise, resolve } = Promise.withResolvers<Reply>();
      const { hostname: name, protocol } = new URL(address);
      const here = isHere(name), secure = protocol === 'https:';
      const began = clock.steady();
      let handedOver: number | null = null;
      const none = (why: (Reply & { ms: null })['why']) => resolve({ ms: null, why });
      const answered = () => resolve({ ms: clock.steady() - began });
      // Node gives up an address of several after a quarter of a second; one on this computer that hangs is no reason to try the next
      const request = (secure ? https : http).get(address, { agent: false, lookup: find, ...here && { autoSelectFamilyAttemptTimeout: 2 * LIMIT_MS } });
      request.on('response', ({ statusCode = 0 }) => {
        if (FROM_IN_FRONT.includes(statusCode)) none('in front');
        else if (statusCode >= 300 && statusCode < 400) none('elsewhere');
        else answered();
      });
      request.on('information', answered);
      request.on('error', (error) => none(whyOf(error)));
      request.on('close', () => none(null));
      request.on('socket', (socket) => {
        socket.once('connect', () => { if (socket.remoteAddress) worked.set(name, { address: socket.remoteAddress, family: socket.remoteFamily === 'IPv6' ? 6 : 4 }); });
        socket.once(secure ? 'secureConnect' : 'connect', () => { handedOver = clock.steady(); });
      });
      void clock.wait(LIMIT_MS).then(() => clock.wait(LAST_LOOK_MS)).then(() => {
        if (handedOver !== null) none(handedOver - began <= HANDED_OVER_MS ? 'late' : 'unmade');
        // on this computer no way can be lost; the key of https needs several turns, which this program may have missed itself
        else none(here && (!secure || clock.steady() - began <= ON_TIME_MS) ? 'late' : 'unmade');
      });
      const reply = await promise;
      request.destroy();
      return reply;
    },
  };
}
