// What design part 12 believes about a Mac, asked of one. It prints counts and figures, never a name of a program or of
// a folder, and opens nothing that a Mac would ask a person about: it reads only a folder that it makes itself.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { docker, noDocker } from '../driver/docker.ts';

const say = (point: number, asked: string, answer: unknown) => console.log(`${point}. ${asked}\n   ${typeof answer === 'string' ? answer : JSON.stringify(answer)}`);
const run = (file: string, args: string[], input?: string) => {
  const done = spawnSync(file, args, { encoding: 'utf8', input, maxBuffer: 1 << 26 });
  return done.status === 0 ? done.stdout.trim() : `failed: ${done.error ? (done.error as NodeJS.ErrnoException).code : `exit ${done.status}`}`;
};
const python = process.platform === 'darwin' && !run('/usr/bin/xcode-select', ['-p']).startsWith('failed') ? '/usr/bin/python3' : null;

// proc_pid_rusage with RUSAGE_INFO_V2: after 16 bytes of id come user time, system time, ... and the physical footprint.
const RUSAGE = `
import ctypes, json, os, subprocess
lib = ctypes.CDLL('/usr/lib/libproc.dylib', use_errno=True)
class Info(ctypes.Structure):
    _fields_ = [('uuid', ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in ('user', 'system', 'idle', 'wake', 'pageins', 'wired', 'resident', 'footprint', 'start', 'exit', 'cu', 'cs', 'ci', 'cw', 'cp', 'ce', 'read', 'written')]
found = {who: {'programs': 0, 'answered': 0, 'with_memory': 0, 'with_time': 0, 'errors': {}} for who in ('own', 'others')}
for line in subprocess.run(['/bin/ps', '-axo', 'pid=,uid='], capture_output=True, text=True).stdout.split('\\n'):
    if not line.strip():
        continue
    pid, uid = map(int, line.split())
    one = found['own' if uid == os.getuid() else 'others']
    one['programs'] += 1
    info = Info()
    if lib.proc_pid_rusage(pid, 2, ctypes.byref(info)) == 0:
        one['answered'] += 1
        one['with_memory'] += info.footprint > 0
        one['with_time'] += info.user + info.system > 0
    else:
        code = str(ctypes.get_errno())
        one['errors'][code] = one['errors'].get(code, 0) + 1
class Base(ctypes.Structure):
    _fields_ = [('numer', ctypes.c_uint32), ('denom', ctypes.c_uint32)]
base = Base()
ctypes.CDLL(None).mach_timebase_info(ctypes.byref(base))
own = Info()
before = os.times()
x = 0
for i in range(20000000):
    x += i
after = os.times()
lib.proc_pid_rusage(os.getpid(), 2, ctypes.byref(own))
found['unit_of_time'] = {'timebase': [base.numer, base.denom], 'rusage_over_times': round((own.user + own.system) / 1e9 / (after.user + after.system), 3)}
print(json.dumps(found))
`;

console.log(`macOS ${os.release()}, ${os.arch()}, ${os.availableParallelism()} cores, node ${process.versions.node}`);
say(1, "python3 reads time and memory with libproc (xcode-select -p answers?)", python ? run(python, ['-I', '-c', RUSAGE]) : 'not asked: no developer tools, or no Mac');

for (const name of ['kern.memorystatus_level', 'kern.memorystatus_vm_pressure_level', 'kern.sleeptime', 'kern.waketime', 'kern.boottime']) {
  say(2, `sysctl -n ${name}`, run('/usr/sbin/sysctl', ['-n', name]));
}

// only how many and how large: a command's path is looked at here and never printed
const list = run('/bin/ps', ['-axo', 'uid=,rss=,comm=']);
const machines = list.split('\n').filter((l) => /Virtualization\.VirtualMachine|qemu-system|com\.docker\.virtualization|OrbStack Helper|vmware-vmx|prl_vm_app|VBoxHeadless/.test(l));
say(3, 'programs in the list that carry a virtual machine (count, resident GB of each, run by this person)',
  { count: machines.length, gb: machines.map((l) => Math.round(Number(l.trim().split(/\s+/)[1]) / 1024 ** 2 * 10) / 10), own: machines.filter((l) => Number(l.trim().split(/\s+/)[0]) === process.getuid!()).length });
// asked only when its socket answers: a program of Docker's may wake the application that runs virtual machines
const SOCKET = 'unix:///var/run/docker.sock';
const absent = await noDocker(SOCKET);
const listed = () => {
  try {
    return docker(['--host', SOCKET, 'ps', '-q']).trim();
  } catch {
    return 'failed: Docker did not list them';
  }
};
const containers = absent ? `failed: ${absent}` : listed();
say(3, 'containers that docker says run', containers.startsWith('failed') ? containers : String(containers.split('\n').filter(Boolean).length));

const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-facts-')));
try {
  const MB = 1 << 20;
  const folder = (name: string) => { const at = path.join(top, name); fs.mkdirSync(at); return at; };
  const one = folder('one'), two = folder('two'), many = folder('many');
  fs.writeFileSync(path.join(one, 'file'), Buffer.alloc(8 * MB, 'caretaker'));
  fs.linkSync(path.join(one, 'file'), path.join(one, 'linked'));
  const cloned = run('/bin/cp', ['-c', path.join(one, 'file'), path.join(one, 'cloned')]);
  run('/bin/cp', ['-c', path.join(one, 'file'), path.join(two, 'cloned')]);
  for (let i = 0; i < 20_000; i++) fs.writeFileSync(path.join(many, String(i)), 'x');
  execFileSync('sync');
  const jobs = [one, two, many].map((at) => ({ folder: at, without: [], before: 0 }));
  const blocks = path.join(import.meta.dirname, '..', '..', 'src', 'usage', 'adapters', 'disk', 'blocks.py');
  say(4, 'blocks.py on 8 MB with a hard link and a clone, a second clone elsewhere, and 20000 small files (expected bytes: 8 MB, 0, 20000 blocks)',
    python ? { cp_clone: cloned || 'done', answer: run(python, ['-I', blocks], JSON.stringify({ seconds: 40, jobs })) } : 'not asked');
  say(4, 'du -sk of the same three folders, one after the other', run('/usr/bin/du', ['-sk', one, two, many]).split('\n').map((l) => Number(l.split('\t')[0])));
  say(4, 'statfs of the temporary folder', (({ type, bsize, blocks: all, bavail }) => ({ type, bsize, total: all * bsize, free: bavail * bsize }))(fs.statfsSync(top)));
} finally {
  fs.rmSync(top, { recursive: true, force: true });
}
