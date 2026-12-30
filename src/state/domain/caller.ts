/** Whether the `Host` of a call is this computer with the port of the door. A web page whose name was led here sends its own. */
export function namesThis(host: string | undefined, port: number | undefined): boolean {
  const found = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?$/i.exec(host ?? '');
  // the usual port is left out
  return found !== null && port !== undefined && Number(found[1] ?? 80) === port;
}
