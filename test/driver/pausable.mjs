// A program that says when it is ready and when it goes on, and ends well when asked to. With `children` it makes some.
process.on('SIGCONT', () => process.stderr.write('on\n'));
process.on('SIGUSR1', () => process.exit(0));
setInterval(() => {}, 1e6);
if (process.argv[2] === 'children') {
  const { spawn } = await import('node:child_process');
  let left = 30;
  const more = () => { if (left--) spawn('sleep', ['60']).once('spawn', () => setImmediate(more)); };
  more();
}
// npm names itself so, in one word
if (process.argv[2] === 'installing') process.title = 'npm install';
// takes a lock when asked to
process.on('SIGUSR2', async () => {
  const { openSync } = await import('node:fs');
  openSync(process.argv[3], 'w');
  process.stderr.write('locked\n');
});
process.stderr.write('ready ' + process.pid + '\n');
