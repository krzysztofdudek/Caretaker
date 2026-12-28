import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedPerson } from '../../../sim/ports/tell/person.ts';
import { realPerson } from '../../../src/tell/adapters/person/person.ts';
import type { Person } from '../../../src/tell/ports/person.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = {
  port: Person;
  /** The same computer without a way to show a notification. */
  withoutNotifications: Person;
  command: string;
  broken: string;
  notified(): string;
  received(): string;
};

const TEXT = 'Caretaker, a program: “Films in order” has used 6 cores.\n-e "quoted" $HOME \\ end';

function suite(it: Case<Fixture>): void {
  test(...it('a notification carries the text as it is', async ({ port, notified }) => {
    assert.equal(await port.notify(TEXT), 'told');
    assert.equal(notified(), TEXT);
  }));
  test(...it('where no notification can be shown, it says that nobody was told', async ({ withoutNotifications }) => {
    assert.equal(await withoutNotifications.notify(TEXT), 'nobody');
  }));
  test(...it('a command gets the text as its input', async ({ port, command, received }) => {
    await port.run(command, TEXT);
    assert.equal(received(), TEXT);
  }));
  test(...it('a command that ends badly did not get the text', async ({ port, broken }) => {
    await assert.rejects(port.run(broken, TEXT));
  }));
}

function simulated(): Fixture {
  const person = simulatedPerson(), nobody = simulatedPerson();
  nobody.canNotify = false;
  person.broken.add('exit 3');
  return {
    port: person.port,
    withoutNotifications: nobody.port,
    command: 'pass-on',
    broken: 'exit 3',
    notified: () => person.notified.join(''),
    received: () => person.ran.map((one) => one.text).join(''),
  };
}

// The real adapter with a program of its own in place of the system's, so that nothing appears on anybody's screen.
function real(t: TestContext, platform: NodeJS.Platform, program: string): Fixture {
  const folder = mkdtempSync(join(tmpdir(), 'caretaker-person-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const shown = join(folder, 'shown'), given = join(folder, 'given');
  writeFileSync(join(folder, program), `#!/bin/sh\nfor last; do :; done\nprintf '%s' "$last" >'${shown}'\n`, { mode: 0o755 });
  const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  return {
    port: realPerson(platform, folder),
    withoutNotifications: realPerson(platform, join(folder, 'empty')),
    command: `cat >'${given}'`,
    broken: 'exit 3',
    notified: () => read(shown),
    received: () => read(given),
  };
}

contract('simulated', 'person', () => simulated(), suite);
contract('real', 'person', (t) => real(t, 'linux', 'notify-send'), suite);
contract('real', 'person', (t) => real(t, 'darwin', 'osascript'), (it: Case<Fixture>) => {
  test(...it('on a Mac the text is given to osascript as its last argument', async ({ port, notified }) => {
    assert.equal(await port.notify(TEXT), 'told');
    assert.equal(notified(), TEXT);
  }));
});
