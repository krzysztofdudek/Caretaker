import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedSigns } from '../../../sim/ports/pause/signs.ts';
import { macSigns } from '../../../src/pause/adapters/signs/mac.ts';
import { linuxSigns } from '../../../src/pause/adapters/signs/linux.ts';
import type { Reading } from '../../../src/shared/domain/forms.ts';
import type { Signs } from '../../../src/pause/ports/signs.ts';
import { contract, type Case } from '../../driver/contract.ts';

const GB = 1024 ** 3;
/** `level`: what the system says of its memory, on a Mac alone. */
type Rig = { signs: Signs; next: (now: { busy: number; room: boolean }) => Promise<void>; btrfs: boolean; level: number | null };

function suite(it: Case<Rig>) {
  test(...it('the room of btrfs is what is held and promised of what is set aside, and what is not given out yet', async ({ signs, next, btrfs }) => {
    await next({ busy: 0, room: true });
    assert.deepEqual((await signs.read()).room, btrfs ? { percent: 90, unallocated: 8 * GB } : null);
  }));
  test(...it('without btrfs there is no figure of its room', async ({ signs, next }) => {
    await next({ busy: 0, room: false });
    assert.equal((await signs.read()).room, null);
  }));
  test(...it('what was free of the processor is told from the second look on', async ({ signs, next, level }) => {
    await next({ busy: 0, room: true });
    const first = await signs.read();
    assert.deepEqual([first.idle, first.programs, first.memory_level], [null, 2, level]);
    await next({ busy: 75, room: true });
    assert.equal((await signs.read()).idle, 25);
  }));
}

const reading = (idle: number | null, room: boolean): Reading => ({ room: room ? { percent: 90, unallocated: 8 * GB } : null, idle, programs: 2, memory_level: null });

contract('simulated', 'signs', () => {
  const signs = simulatedSigns(reading(null, true), makePace());
  let looked = false;
  return {
    signs,
    btrfs: true,
    level: null,
    next: async ({ busy, room }) => {
      Object.assign(signs.state, reading(looked ? 100 - busy : null, room));
      looked = true;
    },
  };
}, suite);

/** The adapter of a Mac reads what a system of this test's says. */
const mac = (): Rig => {
  let idle = 0, total = 0;
  return {
    signs: macSigns({
      clocks: () => ({ idle, total }),
      told: async (program) => (program.endsWith('ps') ? '    1\n   42\n' : '1\n'),
    }),
    btrfs: false,
    level: 1,
    next: async ({ busy }) => {
      idle += 100 - busy;
      total += 100;
    },
  };
};

/** The adapter of Linux reads files of a system that this test writes. */
contract<Rig>('real', 'signs', process.platform === 'darwin' ? mac : async (t: TestContext) => {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-signs-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const write = async (path: string, text: string) => {
    await mkdir(join(folder, path, '..'), { recursive: true });
    await writeFile(join(folder, path), text);
  };
  const id = '00000000-0000-0000-0000-000000000000';
  for (const [part, total] of [['data', 80], ['metadata', 10], ['system', 2]] as const) await write(`btrfs/${id}/allocation/${part}/disk_total`, `${total * GB}\n`);
  await write(`btrfs/${id}/allocation/metadata/bytes_used`, `${7 * GB}\n`);
  await write(`btrfs/${id}/allocation/metadata/bytes_may_use`, `${2 * GB}\n`);
  await write(`btrfs/${id}/allocation/metadata/total_bytes`, `${10 * GB}\n`);
  await write(`btrfs/${id}/devices/vdb1`, '');
  for (const number of [1, 42]) await write(`proc/${number}/stat`, '');
  let user = 0, idle = 0;
  return {
    btrfs: true,
    level: null,
    signs: linuxSigns({ proc: join(folder, 'proc'), btrfs: join(folder, 'btrfs'), home: '/home/alice', size: () => 100 * GB }),
    next: async ({ busy, room }) => {
      user += busy;
      idle += 100 - busy;
      await write('proc/stat', `cpu  ${user} 0 0 ${idle} 0 0 0 0 0 0\n`);
      await write('proc/self/mountinfo', `20 1 0:30 / / rw - ${room ? 'btrfs' : 'ext4'} /dev/vdb1 rw\n`);
    },
  };
}, suite);

test('real signs: the programs are listed again as soon as there could be over 2,000 of them', async (t) => {
  const proc = mkdtempSync(join(tmpdir(), 'caretaker-signs-'));
  t.after(() => rmSync(proc, { recursive: true, force: true }));
  const signs = linuxSigns({ proc, btrfs: join(proc, 'btrfs'), home: '/home/alice', size: () => 100 * GB });
  let made = 0;
  const programs = async (there: number, started: number | null) => {
    while (made < there) mkdirSync(join(proc, String(++made)));
    writeFileSync(join(proc, 'stat'), `cpu  1 0 0 1 0 0 0 0 0 0\n${started === null ? '' : `processes ${started}\n`}`);
    return (await signs.read()).programs;
  };
  assert.equal(await programs(10, 5000), 10);
  // 1,990 more were started since: 2,000 at most
  assert.equal(await programs(20, 6990), 10);
  assert.equal(await programs(2001, 6991), 2001);
  // over the limit each second counts, and so does it where the system does not say what was started
  assert.equal(await programs(2002, 6991), 2002);
  assert.equal(await programs(2003, null), 2003);
});
