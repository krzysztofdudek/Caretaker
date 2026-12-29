// A start file of the person, and how it is named to them. Pure.
export type StartFile = { path: string; state: 'would' | 'there' | 'put' | 'taken' | 'changed' | 'link' | 'failed' };

export type StartFileSaid = StartFile & { short: string };

export const said = (files: StartFile[], home: string): StartFileSaid[] =>
  files.map((one) => ({ ...one, short: one.path.startsWith(`${home}/`) ? `~${one.path.slice(home.length)}` : one.path }));
