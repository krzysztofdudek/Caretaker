// The program that ships: `caretaker` as a person types it, and with --service the service. It alone meets the real computer.
import { statfs } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { localSessions } from './agents/adapters/sessions/local.ts';
import { makeApp, type Ports } from './app.ts';
import { cardOf } from './usage/domain/cards.ts';
import { typed } from './doors/command.ts';
import { openDoor, type Door } from './doors/http.ts';
import { dockerEngine } from './guard/adapters/engine/docker.ts';
import { localFolders } from './guard/adapters/folders/local.ts';
import { scriptStartFiles } from './guard/adapters/start-files/start-files.ts';
import { linuxBrake } from './pause/adapters/brake/linux.ts';
import { macBrake } from './pause/adapters/brake/mac.ts';
import { systemdCeilings } from './pause/adapters/ceilings/systemd.ts';
import { linuxSigns } from './pause/adapters/signs/linux.ts';
import { macSigns } from './pause/adapters/signs/mac.ts';
import { realTimers } from './jobs/adapters/timers/timers.ts';
import { systemClock } from './shared/adapters/clock/system.ts';
import { httpOthers } from './shared/adapters/others/http.ts';
import { fileStore } from './shared/adapters/store/files.ts';
import { realT3 } from './shared/adapters/t3/t3.ts';
import { checkSettings, whileDamaged, type Settings } from './shared/domain/settings.ts';
import { localCopies } from './tidy/adapters/copies/local.ts';
import { engine } from './tidy/adapters/docker/engine.ts';
import { localFiles } from './tidy/adapters/files/local.ts';
import { npmPackages } from './tidy/adapters/packages/npm.ts';
import { remover } from './tidy/adapters/remover/remove.ts';
import { localUses } from './tidy/adapters/uses/local.ts';
import { realPerson } from './tell/adapters/person/person.ts';
import { linuxComputer } from './usage/adapters/computer/linux.ts';
import { macComputer } from './usage/adapters/computer/mac.ts';
import { dockerContainers } from './usage/adapters/containers/docker.ts';
import { isShort, localDisk } from './usage/adapters/disk/read.ts';
import { leaseQueue } from './usage/adapters/queue/lease.ts';
import { gitRepositories } from './usage/adapters/repositories/git.ts';

const home = homedir();
const clock = systemClock();
const mac = process.platform === 'darwin' ? macComputer({ clock }) : null;
const store = fileStore(join(home, '.oma', 'caretaker'));
const ports: Ports = {
  clock,
  store,
  t3: realT3(home, clock.now),
  others: httpOthers(),
  computer: mac ?? linuxComputer({ clock }),
  containers: dockerContainers(),
  queue: leaseQueue(),
  repositories: gitRepositories({ home }),
  disk: localDisk({ home, now: clock.now }),
  person: realPerson(),
  sessions: localSessions({
    home, now: clock.now,
    cards: async () => (await Promise.all((await store.list('data/sessions')).map(async (session) => cardOf(session, await store.read(`data/sessions/${session}`) ?? '')))).flatMap((card) => card ?? []),
  }),
  timers: realTimers(),
  folders: localFolders(),
  engine: dockerEngine(),
  startFiles: scriptStartFiles({ script: join(home, '.oma', 'caretaker', 'guard', 'start-files.sh') }),
  signs: mac ? macSigns() : linuxSigns(),
  brake: mac ? macBrake({ clock }) : linuxBrake({ clock }),
  // a Mac allows no ceiling for one conversation
  ceilings: mac ? { set: async () => null, refused: async () => null, read: async () => null } : systemdCeilings(),
  copies: localCopies({ now: clock.now }),
  files: localFiles(home, undefined, clock.now),
  docker: engine(),
  packages: npmPackages({ cache: join(home, '.npm') }),
  uses: localUses({ home, now: clock.now, queueWasHere: async () => JSON.parse(await store.read('data/tidy/seen.json') ?? '{}').queueWasHere === true }),
  remover: remover({ home, npmCache: join(home, '.npm') }),
  here: {
    home, mac: mac !== null, temporary: mac ? [tmpdir(), '/private/tmp'] : ['/tmp'],
    short: isShort,
    free: () => statfs(home).then((disk) => disk.bavail * disk.bsize, () => null),
  },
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
    await app.end();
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
else if (words.length === 1 && words[0] === '--ceilings-off') {
  // for install/off, once the service is stopped
  const stay = await app.uncap();
  if (stay) console.log(`${stay} of Caretaker's ceilings of programs could not be taken off; they last until a restart.`);
} else {
  const { text, code } = await typed(app, words);
  console.log(text);
  process.exitCode = code;
}
