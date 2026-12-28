// The program that ships: `caretaker` as a person types it, and with --service the service. It alone meets the real computer.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { makeApp, type Ports } from './app.ts';
import { typed } from './doors/command.ts';
import { openDoor, type Door } from './doors/http.ts';
import { systemClock } from './shared/adapters/clock/system.ts';
import { httpOthers } from './shared/adapters/others/http.ts';
import { fileStore } from './shared/adapters/store/files.ts';
import { realT3 } from './shared/adapters/t3/t3.ts';
import { checkSettings, whileDamaged, type Settings } from './shared/domain/settings.ts';
import { realPerson } from './tell/adapters/person/person.ts';
import { linuxComputer } from './usage/adapters/computer/linux.ts';
import { macComputer } from './usage/adapters/computer/mac.ts';
import { dockerContainers } from './usage/adapters/containers/docker.ts';
import { localDisk } from './usage/adapters/disk/read.ts';
import { leaseQueue } from './usage/adapters/queue/lease.ts';
import { gitRepositories } from './usage/adapters/repositories/git.ts';

const home = homedir();
const clock = systemClock();
const mac = process.platform === 'darwin' ? macComputer({ clock }) : null;
const ports: Ports = {
  clock,
  store: fileStore(join(home, '.oma', 'caretaker')),
  t3: realT3(home),
  others: httpOthers(),
  computer: mac ?? linuxComputer({ clock }),
  containers: dockerContainers(),
  queue: leaseQueue(),
  repositories: gitRepositories({ home }),
  disk: localDisk({ home, now: clock.now }),
  person: realPerson(),
};
const app = makeApp(ports, Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Holds the door as the settings ask for it, read anew each minute. A port that is taken is tried again; `check` asks the door. */
async function keepDoor(): Promise<never> {
  let settings: Settings | null = null;
  let door: Door | null = null;
  for (;;) {
    const checked = checkSettings(await ports.store.read('config/settings.json'));
    settings = 'settings' in checked ? checked.settings : whileDamaged(settings);
    const port = settings.door?.port ?? null;
    if (door && door.port !== port) {
      await door();
      door = null;
    }
    if (port !== null && !door) {
      door = await openDoor(port, app).catch((error: unknown) => {
        console.error(`the door on port ${port} could not be opened: ${(error as Error).message}`);
        return null;
      });
    }
    await clock.wait(60_000);
  }
}

async function serve(): Promise<void> {
  const end = async (code: number) => {
    // the helper on a Mac would stay without its service
    await mac?.close();
    process.exit(code);
  };
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void end(0));
  try {
    await Promise.all([app.run(), keepDoor()]);
  } catch (error) {
    console.error(error);
    await end(1);
  }
}

const words = process.argv.slice(2);
if (words.length === 1 && words[0] === '--service') await serve();
else {
  const { text, code } = await typed(app, words);
  console.log(text);
  process.exitCode = code;
}
