import { child, takenFrom, textIn, walk } from './lib/tree.mjs';

const PORT = /^src\/([^/]+)\/ports\/([^/]+)\.ts$/;
const REAL = /^src\/([^/]+)\/adapters\/([^/]+)\//;
const CONTRACT = /^test\/contracts\/([^/]+)\/([^/]+)\.test\.ts$/;
const portAt = (area, name) => `src/${area}/ports/${name}.ts`;
const realAt = (area, name) => `src/${area}/adapters/${name}/`;
const simulatedAt = (area, name) => `sim/ports/${area}/${name}.ts`;
const contractAt = (area, name) => `test/contracts/${area}/${name}.test.ts`;

export async function check({ files: [file], repo }) {
  if (file.is('port')) {
    const found = PORT.exec(file.path);
    if (!found) return [{ message: 'does not lie at src/<area>/ports/<port>.ts; move it there, one port in a file' }];
    const [, area, name] = found;
    const out = [];
    if (![...repo.filesOf('adapter'), ...repo.filesOf('adapter-of-time')].some((path) => path.startsWith(realAt(area, name)))) out.push(`has no real side; write it in ${realAt(area, name)}`);
    if (!repo.filesOf('simulated-side').includes(simulatedAt(area, name))) out.push(`has no simulated side; write ${simulatedAt(area, name)}`);
    if (!repo.filesOf('contract').includes(contractAt(area, name))) out.push(`has no contract; write ${contractAt(area, name)}`);
    return out.map((what) => ({ message: `the port ${area}/${name} ${what}` }));
  }
  if (file.is('adapter') || file.is('adapter-of-time')) {
    const found = REAL.exec(file.path);
    if (!found) return [{ message: 'does not lie in src/<area>/adapters/<port>/; move it into the folder of its port' }];
    return repo.filesOf('port').includes(portAt(found[1], found[2])) ? [] : [{ message: `has no port ${portAt(found[1], found[2])}; name the folder after its port` }];
  }
  const found = CONTRACT.exec(file.path);
  if (!found) return [{ message: 'does not lie at test/contracts/<area>/<port>.test.ts; move it there' }];
  const [, area, name] = found;
  const out = [];
  if (!repo.filesOf('port').includes(portAt(area, name))) out.push(`has no port ${portAt(area, name)}; name the contract after its port`);
  const { root } = await file.tree();
  const text = textIn(file);
  const calls = [...walk(root)].filter(({ node }) => node.type === 'call_expression').map(({ node }) => {
    const given = child(node, 'arguments')?.children.filter((one) => one.named) ?? [];
    return { called: text(child(node, 'function')), side: text(given[0]).slice(1, -1), names: new Set(given.slice(1).flatMap((one) => [...walk(one)]).filter(({ node: one }) => one.type === 'identifier').map(({ node: one }) => text(one))) };
  });
  if (!calls.some(({ called }) => /^(test|it)$/.test(called))) out.push('has no test; write the suite with test() of node:test');
  const sides = await Promise.all([['simulated', simulatedAt(area, name)], ['real', realAt(area, name)]].map(async ([side, at]) => ({ side, path: at, taken: await takenFrom(file, (path) => path.startsWith(at)) })));
  for (const [{ side, path, taken }, against] of [sides, sides.toReversed()]) {
    const mine = calls.filter((one) => one.called === 'contract' && one.side === side);
    if (!taken.length || !mine.length) out.push(`does not run contract('${side}', …) on ${path}; import that side and hand it to that call`);
    else if (mine.every(({ names }) => !taken.some((name) => names.has(name)) && against.taken.some((name) => names.has(name)))) out.push(`says '${side}' and runs ${against.path}; hand each call its own side`);
  }
  return out.map((message) => ({ message: `the contract ${message}` }));
}
