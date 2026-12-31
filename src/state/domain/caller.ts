/** Whether the `Host` of a call is this computer with the port of the door. A web page whose name was led here sends its own. */
export function namesThis(host: string | undefined, port: number | undefined): boolean {
  const found = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?$/i.exec(host ?? '');
  // the usual port is left out
  return found !== null && port !== undefined && Number(found[1] ?? 80) === port;
}

/**
 * Whether a web page may be behind a call that comes without `X-Forwarded-For`. A page can lead a name of its own to this
 * computer and then reads what is answered; an address, and a name that nobody can own on the internet, it cannot.
 */
export function maybeAPage({ host, origin }: { host?: string | undefined; origin?: string | undefined }): boolean {
  if (origin !== undefined) return true;
  // every web page sends one
  if (host === undefined) return false;
  const name = host.replace(/:\d+$/, '').toLowerCase();
  return !/^(?:\[[0-9a-f:.]+\]|\d+\.\d+\.\d+\.\d+|[a-z0-9_-]+|(?:[a-z0-9_-]+\.)+(?:local|internal|localhost|home\.arpa))$/.test(name);
}
