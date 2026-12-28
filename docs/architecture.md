# Caretaker: architecture

How [the design](design.md) is put together, for whoever changes it.

TypeScript that Node 24 runs directly, no build, no packages in what ships. For development only: `typescript` and `@types/node`, in fixed versions. Some calls of the system need a helper in Python; without `python3` its figures are `null`.

## 1. The parts

**What ships**

| Path | Type | What it is | May use |
|---|---|---|---|
| `src/*/domain/` | `domain` | what Caretaker knows and decides; pure | `domain` |
| `src/*/ports/<port>.ts` | `port` | one thing needed from outside, as a type | `domain`, `port` |
| `src/*/acts/` | `act` | one thing the service or the command does, with the ports it is given | `domain`, `port`, `act` |
| `src/*/adapters/<port>/` | `adapter` | the real side of the port its folder is named after | `domain`, `port`, `adapter` |
| `src/shared/adapters/clock/` | `adapter-of-time` | the only code that asks the computer for the time | `port` |
| `src/app.ts` | `app` | puts the acts together from the ports it is given; the service and the simulator share it | `domain`, `port`, `act` |
| `src/doors/` | `door` | how a call enters: `command.ts` the typed words, `http.ts` another computer. The simulator uses the same | `domain`, `app`, `door` |
| `src/caretaker.ts` | `program` | the program that ships. It alone hands real adapters to the app | `domain`, `app`, `door`, `adapter`, `adapter-of-time` |

**The simulator** (part 6). Nothing above may use it.

| Path | Type | What it is | May use |
|---|---|---|---|
| `sim/ports/<area>/<port>.ts` | `simulated-side` | the simulated side of a port | `domain`, `port`, `simulated-side`, `simulator` |
| `sim/*.ts` but the two below | `simulator` | opens a world, moves it, keeps its journal, holds it to what must always be true | `domain`, `port`, `app`, `simulated-side`, `simulator` |
| `sim/worlds/` | `world` | the description of a world, invented from end to end | `simulator` |
| `sim/real-sets.ts` | `real-sets` | the named sets of real things somebody can choose | `app`, `adapter`, `adapter-of-time` |
| `sim/main.ts` | `simulator-program` | starts a world for whoever tries it by hand | `door`, `simulator`, `world`, `real-sets` |

**The tests**

| Path | Type | What it is | May use |
|---|---|---|---|
| `test/behaviour/` | `behaviour-test` | the app in a world, in this process, with nothing real | `domain`, `door`, `simulator`, `world`, `saved` |
| `test/contracts/<area>/<port>.test.ts` | `contract` | what a port promises, on both sides | `domain`, `port`, `adapter`, `adapter-of-time`, `simulated-side`, `simulator`, `saved`, `driver` |
| `test/whole/` | `whole-test` | the shipped command, the hook, the installer, from outside | `whole-test`, `driver`, `saved` |
| `test/driver/` | `driver` | starts programs for tests. It alone may look again and again for what nobody announces | `driver` |
| `test/saved/` | `saved` | what tests read and nobody edits after a release: examples in which two programs meet, and the `data` that each release left | |
| `test/*.mjs` | `test-tool` | runs the tests | |
| `docs/architecture.md`, `.lawcheck/law.yaml` | `described-law` | the law and the page that explains it | |

`plugin/` and `install/` are shell for other programs and have no type.

Three areas: `shared`, `usage` (who takes what) and `tell` (who is written to). `usage` and `tell` do not know each other, so neither has an `offers.ts`. They meet in the forms of `src/shared/domain/` and in `src/app.ts`.

## 2. The rules

| Rule | On | Why |
|---|---|---|
| `areas-apart` | every type under `src/` with an area | `usage` and `tell` can each be switched off, and changed without reading the other. An area uses itself and `shared`. |
| `nothing-from-outside` | `domain`, `port`, `act`, `app`, `simulated-side`, `simulator`, `world` | What reaches a file or a program by itself can be tried only on a real computer that is just then overloaded, asleep or full. `node:crypto` is let in, for SHA-256 alone. |
| `time-and-chance-through-ports` | the same, `adapter`, `door`, `program`, `real-sets` | "10 minutes later" has to be tried without waiting 10 minutes. |
| `refusals-are-returned` | `domain`, `act` | A refusal is a value: words not understood, no such computer. Then every exception in a world is a fault, thrown as `fault(…)` of `src/shared/domain/fault.ts`. |
| `faults-reach-the-door` | `domain`, `act`, `adapter`, `app` | A swallowed failure looks like a zero. A `catch` throws again or says in a comment why any failure is fine there. |
| `port-has-two-sides` | `port`, `adapter`, `adapter-of-time`, `contract` | One suite on both sides is the only proof that the simulated computer behaves like a real one. |
| `app-does-not-know-the-simulator` | every type under `src/` | Code that asks whether it is simulated runs one way in tests and another for people. |
| `tests-never-wait` | `behaviour-test`, `contract`, `whole-test` | A wait is too long on a fast computer and too short on a busy one. The contract of `clock` tries `wait` with the mocked timers of `node:test`, and names the span in a lowercase variable, such as `span`. |
| `tests-start-nothing` | `behaviour-test` | These run at each change, so they have to be quick. |
| `invented-only` | all of the simulator and the tests but `test-tool` | The repository is public. |
| `document-names-the-law` | `described-law` | A type or rule that this page does not explain is loosened by the first person it stops. |

**What the law cannot see,** so a test or a reader looks:

- that nothing is ended, paused or deleted but Caretaker's own helpers, files and notes. An adapter ends only a program that it started itself;
- that a figure is `null` and not 0 after a failed look: the contract of each port that measures asks it;
- that a command line is never kept: the contract of `computer` starts a program with an invented password in its arguments, and looks for it in the answer;
- that the hook and measuring find the same id: both tests read `test/saved/marks.json`;
- what a Python helper does with time and with failures. The contract of its port asks for both;
- real names in documents, `plugin/` and `install/`.

## 3. Rules of thought

**How long something lasted** is counted in the `seconds` of the minutes, so sleep and a changed clock never make a matter older. Only the 6 hours and the 3 minutes of a note go by the time of day.

**What was settled before a wait is asked again after it.** The act that delivers hands the matter along, and the step that writes or sends refuses when it is over or was heard meanwhile.

**A late look is not a sleep.** When a look comes over 15 seconds late, `clock.slept(since)` decides. If it slept, the line ends at the last look before, and the next begins at this one.

**The total is the clock of the outermost control group,** and its `anon`, `shmem` and swap (`memory.swap.current`; a real root has none, so there `SwapTotal` less `SwapFree`). On a virtual machine that shares its Linux with others, `/proc/stat`, `/proc/meminfo` and the load speak of all of them, and the figures do not add up. From `/proc/meminfo` comes only what is left for all (`MemAvailable`, `MemTotal`). `machine` is true when the outermost group has a file `memory.current`, which a real root does not have, or `systemd-detect-virt` names a virtual machine.

**A group belongs whole to a conversation** when it holds programs itself and is no `.slice`, an agent's program stands in it whose parent stands outside, and every program in it comes from that agent, carries its marks, or was seen there as its own before. Its own clock then counts also what came and went between two looks, and programs that let go of their parent and of their marks after they were seen. A group that began with a shell, a terminal or a login is split by programs, because a person works in it too. A group whose agent has ended keeps its owner while the service runs.

**By programs,** time is counted once: what a program used since the last look, and of the time of its ended children only what was not seen while they lived. A program keeps the owner that it was first seen with, by its number and start. Two exceptions: an owner by folder is provisional, and a newer card gives an agent's program a new owner (`/clear` begins a session in the same program). When a folder's conversation gets its id, its open matter goes with it.

**A job** is known by its group first: `engineroom.slice/engineroom-<hex>.slice/engineroom-<run>-<start>.scope`. Then by `LEASE_RUN`, then by the label `engine-room.run` of a container. Other groups in those slices are no jobs. The session in `own[]` finds the conversation through the cards; an older queue without it leaves `null`. `own[].command` is a whole command line and is never kept.

**A container** is one group with all below it, because one with a system of its own has its programs deeper. Only a mounted folder inside a repository names a project; `/usr`, files of `/etc` and caches are mounted too. A repository of its own below a hidden folder of the home, such as a clone in `~/.nvm`, names none either; a linked working copy there does, because T3 keeps them in `~/.t3/worktrees`. When its folders name two projects, it has none.

**A machine's part.** The settings say which program a machine runs in, and one program may run several. What is left of that program, in one line, is its total on the host less what all its machines and the containers in it say. It is never below zero, because the two count at different moments.

**Small ones.** A stored line keeps every conversation, job, container and machine, and folds only a `program` under 0.1 core and 0.1 GB into `smaller`. In print all small ones are folded.

**The words come last.** `tell/domain` makes facts into words, once with names and once without. The door chooses.

### Which conversation a program belongs to

The first line that fits, for the program and then for each parent:

**An agent's program** is known by the base name of the first word of its command, never by its process name or its file: Claude's file is named after its version, and runs as `ugrep` too.

| Agent | First word | Or an interpreter with the script |
|---|---|---|
| claude | `claude` | |
| codex | `codex` | `codex`, `codex.js` |
| copilot | `copilot` | `copilot`, `npm-loader.js` |
| cursor | `cursor-agent`, `Cursor` (believed) | |
| antigravity | `antigravity`, `Antigravity` (believed) | |

An interpreter that only started an agent's program of the same kind belongs to that one. The first word serves only for this. The printed name of a program is the base name of its whole `argv[0]`, as in "Photo Editor"; it is cut at the first space only when `argv[0]` is not the path of the program's file. `test/saved/marks.json` holds an example of each row, here and below.

| # | The program | Its conversation |
|---|---|---|
| 1 | has `T3CODE_THREAD_ID` | that |
| 2 | is an agent's program, and a card names it | that of the card. With several cards the newest; for Cursor and Antigravity, which may hold several sessions at once, none |
| 3 | is an agent's program, and what it started has a session | that session; of several, that of the child started last, however deep below it, and of the same second the higher number |
| 4 | is an agent's program | `folder:<its folder>` |
| 5 | has a session. With those of two agents, one started the other, and the nearest agent's program above decides | that of the session's card, else of the card of that agent's program, else the session |

The marks of an agent's program itself are not asked for a session: one that another agent started carries the other's.

With line 1 alone, no session and no agent's program above it, a person typed it in a terminal of the thread (`terminal`). No other variable is a mark, also none that came over ssh: that conversation's hook looks for the note on its own computer.

## 4. The ports

A port that reads gives `null` when it could not ask; an empty list means that it asked and there is nothing. A port that does something throws when it is not sure that it was done, and the act tries again at the next minute. No call lasts over 10 seconds, but the disk.

```ts
// src/shared/ports
type Clock  = { now(): number; slept(since: number): Promise<boolean>; wait(ms: number): Promise<void> };
type Store  = { read(name: string): Promise<string | null>;      // null: there is none. Any other failure throws
                write(name: string, text: string): Promise<void>;  // whole or not at all
                append(name: string, line: string): Promise<void>;
                list(folder: string): Promise<string[]>;
                move(from: string, to: string): Promise<boolean>;  // false: it was gone already
                remove(name: string): Promise<void> };
type T3     = { titles(ids: string[]): Promise<Record<string, string> | null>;
                find(title: string): Promise<{ id: string; asks: boolean } | 'none' | null>;
                send(id: string, text: string): Promise<void>;
                holds(id: string, text: string, since: number): Promise<boolean> };
type Others = { now(address: string): Promise<Now | null>; next(address: string): Promise<Next[] | null> };
// src/usage/ports
type Computer     = { look(what: { groups: boolean }): Promise<Look | null> };
type Containers   = { running(): Promise<Container[] | null> };
type Queue        = { here(): Promise<boolean>; jobs(): Promise<Job[] | null> };   // here: the command lease is there
type Repositories = { of(folder: string): Promise<{ root: string; project: string } | null> };
type Disk         = { read(ask: DiskAsk): Promise<DiskReading> };
// src/tell/ports
type Person = { notify(text: string): Promise<'told' | 'nobody'>; run(command: string, text: string): Promise<void> };
```

Names in `Store` are paths below `~/.oma/caretaker/`; one that leads out is a fault. All ten have both sides and one contract. A simulated side is plain: values that the world sets, and a list of what was done.

The contract tries the real `t3` only for reading, because sending wakes an agent.

```ts
// src/shared/domain/forms.ts, beside the forms of design part 8: Minute, Taker, Place, DiskReading
type Kind   = 'conversation' | 'terminal' | 'job' | 'container' | 'machine' | 'program' | 'smaller' | 'not known';
type Host   = { name: string; memory: number | null; memory_left: number | null; disk_free: number | null }; // computer.host
type Where  = 'working copy' | 'repository' | 'scratch' | 'container' | 'other';                           // the kind of a Place
type WhyNot = 'no time' | 'short' | 'not allowed' | 'no python3' | 'no docker';
type Card   = { session: string; conversation: string; agent: Agent; program: number; started: number; at: number };
type Agent  = 'claude' | 'codex' | 'copilot' | 'cursor' | 'antigravity';
type Now    = { form: 1; minute: Minute | null; disk: DiskReading | null };
type Next   = { id: string; at: string; text: string; over: string | null };
// src/usage/domain
type Look    = { at: number; self: number;   // the number of Caretaker's own program
                  computer: Minute['computer']; programs: Program[]; groups: Group[] };
type Program = { number: number; parent: number; responsible: number | null; started: number; name: string; script: string | null; folder: string | null;
                 group: string | null; marks: Record<string, string> | null;   // null: the system hides them
                 cpu: number | null; ended: number | null; memory: number | null }; // seconds so far; those of its ended children
type Group   = { path: string; cpu: number | null; memory: number | null; files: number | null };   // files: the part that lies in folders in memory
type Container = { id: string; name: string; labels: Record<string, string>; mounts: string[]; cpu: number | null; memory: number | null };
type Job     = { run: string; session: string | null; project: string | null };
type DiskAsk = { conversations: { id: string; folder: string; sessions: string[] }[]; folders: string[]; container_label: string; seconds: number };
```

Moments are milliseconds since 1970 (`Clock.now`, `Look.at`, `since`), but for the start of a program and both times of a card, which are seconds, as `ps` and the hook know them. In a `Look` the `cpu` of the computer is seconds so far; the minute makes cores of it. `responsible` is the program that macOS holds responsible for this one, `null` elsewhere: the helpers of an application, its virtual machines included, stand in one line under the name of that one, and `program` in the setting `machines` means that name. `marks` holds only the variables of part 3 and `LEASE_RUN`. `script` is the first word after an interpreter that is no option, and `null` when an option brings the code itself, such as `-c`, `-e` or the joined `-lc`. `T3.find` takes the newest thread of a title that is not settled.

## 5. How the parts meet

| Name | Takes | Gives back | When it cannot |
|---|---|---|---|
| `makeApp(ports, zone)` | the ten ports and the time zone in which hours are printed; UTC in the simulator | `{ run(), typed(words), now(), next(), door(path, forwardedFor) }`: the service, which ends only by a fault; `{ text, code }` for typed words; what the door answers, without names while the settings say so; `door` answers a caller, or gives nothing when it may not ask | |
| `disk.read(ask)` | what is known of conversations, with all their sessions, also ended ones | a reading, always | the place has `bytes: null` and `why_not` |
| `answer(now, typed, about)` | a `Now`, what was typed, and `{ at, began, dayAgo, computers, zone }`: the present time, the start of the service, the reading of a day ago, name to address of the computers in the settings, the time zone | the text to print | says that nothing is measured yet. `now` is `null` when the other computer did not answer, and it says that, with the address |
| `openDoor(port, app)` | a port and the app. The door hands on the path and the whole `X-Forwarded-For`; `app` decides by the settings of that minute who is answered, and with names or without | a function that closes it. When `/next` is asked, `app.next()` writes the time into the store, and `troubles()` reads it there, because `check` is another process | throws; `check` says it |
| `withoutNames(now)` | a `Now` | the same with `null` for title, project, folder and `most`. A conversation's id becomes the first 24 hex digits of its SHA-256 | |
| `judge(memory, seen)` | its memory, and `{ minute, disk, heard, settings, lease }` | the new memory and the actions that have not arrived. Pure | a figure of `null` changes nothing |
| `tell(minute, disk, settings, lease, zone)` | the newest of each, once a minute; `lease` is `queue.here()`. `app.ts` passes `lease` and `zone` on, and the acts hand the zone to the words | nothing | keeps what did not arrive for the next minute |
| `hear(name, next, settings, zone)` | the `next` of one computer in `look_at` | nothing | the same |
| `waiting(names)` | whether names may be told | the `Next[]` for the door | |
| `troubles()` | | sentences for `check` | |

`tell` leaves out every taker that is not of the kind `conversation` or has an `on`, and every place `in` memory. `heard` holds the conversations whose note the hook has taken.

**The files between the service and the hook,** below `data/`. `<name>` is the first 24 hex digits of the SHA-256 of the conversation's id.

| File | Who writes | Form |
|---|---|---|
| `sessions/<session>` | the hook, when there is none, or it is over a minute old | one line with tabs between: agent, number of the program, its start (`ps -o lstart=` in UTC and `LC_ALL=C`), the present time in seconds, conversation. A card holds only for a program with that number and start, 2 seconds more or less. The newest is that of the latest time. The program is the nearest parent of the hook that is no shell. A session with other characters than letters, digits, `.`, `_`, `:` and `-` gets no card |
| `notes/<name>` | the service, every minute while a matter is not heard | plain text. To change it, the service first moves it away, so that the hook cannot take it meanwhile. It was heard only when it stands in `heard/` |
| `heard/<name>` | the hook, which moves the note there and then prints it | so two hooks at once say it once |

The service removes a card 30 days after its program ended, and until then keeps finding the scratch folder of that session.

**The rhythm.** Programs every 5 seconds, the environment of each new one once. Groups, containers and the queue once a minute, before the line is written. On a Mac programs every 10 seconds, through one Python helper that stays and answers each look. Measured on Linux with 180 programs and 485 groups: 0.6 % of a core and 65 MB.

`test/whole/mac-facts.ts` prints what a Mac answers to the questions of design part 12, with no names of programs or folders.

## 6. The simulator

The shipped app on an invented computer, with nothing real behind it. The world is `sim/worlds/busy-day.ts`: Attic with 14 cores and 48 GB, its machine Builder, and the day 2031-03-10. The same description, seed and first day always give the same world. The hours below are those of the description:

| Hour | What happens on Attic | What it shows |
|---|---|---|
| all day | Browser, Photo Editor, the container garden-db, Builder | programs without a conversation; a machine split by its answer |
| 8:20–15:00 | claude without T3, alice/notes, begins work of 4 cores in the background, and reads the note at 8:25 | a card without T3; next in line at 8:31; a second note 6 hours after the first |
| 9:10–9:14 | “Garden plan”, codex, uses 3.5 cores | over before it was read: the note is taken back |
| 9:30–9:50 | “Films in order”, claude, runs four busy programs, reads the note at 9:33 | note, next in line, over |
| 10:00 | Alice types `make` in a terminal of “Films in order” | no note |
| 10:30–10:35 | “Garden plan” again, reads at 10:33 | the first note was not read, so there is a new one |
| 10:50–11:05 | “Garden plan” a third time | came back after a note that was read: no second note, the next in line hears |
| 11:10–11:25 | “Films in order” again, 3.5 cores | came back, and the next in line had heard: silence |
| 11:55–13:10 | “Old letters”, copilot, holds 7 GB with 6 % left, 4 of them files in `/tmp` | the matter of memory, with the sleep in it |
| 12:00–13:00 | the computer sleeps | no line, no old note, 10 minutes that count no sleep |
| 14:00–14:30 | a job of the queue from “Films in order”, 8 cores | its own line, no note |
| 14:30–14:50 | codex on Builder, 4 cores | shown here, written about there; no word asked for with `/now` counts as passed on |
| 15:00–15:20 | “Films in order” writes 12 GB, 33 GB stay free, then removes them | the matter of the disk |

An hour before the day, and yesterday's hours and reading of the disk, are written straight into the store; one test makes a small past both ways and compares them.

| File | What it does |
|---|---|
| `sim/world.ts` | opens the world, makes the moves, keeps the journal in memory; `sim/main.ts` reads and writes its file. After each move it checks what must always hold, against the description and never with the app's code: the lines of a minute add up to its total; no conversation is charged more than it used; no figure stands where a look failed; nobody was told twice; nobody was written to about a job, a terminal or a machine |
| `sim/pace.ts` | holds an operation halfway and releases it: a write or move of `store`, a sending, an answer, a reading of the disk |
| `sim/hook.ts` | plays the plugin's hook on the simulated store, by the table of files in part 5. The real hook has its test in `test/whole/` |
| `sim/chance.ts`, `sim/days.ts` | made-up half hours from a seed: programs begin and end, agents read, the computer sleeps, Docker or T3 is silent |
| `sim/real-sets.ts` | `nothing`, or `disk`: the real store in a throwaway folder |

**The clock** stands until a move changes it. On the way it stops at each moment for which the app waits, and goes on when the app waits again. A sleep is a span in which nothing runs. `T3`, `Person` and `Others` write down what reached them, and the world shows it. An input that a simulated side does not foresee is answered as the real one would when it does not understand, and stands on a list.

**The moves,** the same for a test and by hand: `to` an hour, `run` (an agent runs a command, so its hook runs), `end` (what a conversation began is over), `suspend` (the computer sleeps), `silent` and `answers` (Docker, the queue, T3, Builder), `hold` and `release`.

### By hand

The day is a journal in one file. Each command plays it anew, says its answer and adds its move, so nothing stays running. A whole day has to play in under 5 seconds.

```
$ node sim/main.ts new /tmp/day.json
Real: nothing. World: busy-day, seed 1, first day 2031-03-10. It is 08:00 on Attic.
$ node sim/main.ts /tmp/day.json to 09:31
08:21 A note waits for claude, alice/notes.
08:31 "Desk" heard: Caretaker, a program: since 08:20 claude in alice/notes has used 4.0 …
09:11 A note waits for “Garden plan”.
09:17 The note for “Garden plan” was taken back.
09:31 A note waits for “Films in order”.
$ node sim/main.ts /tmp/day.json run "Films in order"
It read: Caretaker: since 09:30 this conversation has used 6.2 processor cores (the limit is 3). …
$ node sim/main.ts /tmp/day.json caretaker --last 1h
Attic, the last 1 h, of which 1 h 0 min were measured: …
$ node sim/main.ts /tmp/day.json end "Films in order"
What “Films in order” began at 09:30 has ended.
$ node sim/main.ts /tmp/day.json to 09:35
It is 09:35 on Attic.
```

After `caretaker` stands anything a person can type, with the same answer and exit code: `--disk`, `--by project`, `--on Builder`, `check`. `node sim/main.ts save /tmp/day.json` prints what the store holds, for `test/saved/`.

### Left out of the skills, and why

| What | Why |
|---|---|
| planted faults, and the tools that plant them | A test of this project never breaks the code on purpose. |
| `screens/` | A command has no controls. The form of `--json` is the state, and `answer.ts` draws it; both are `domain`. |
| a factor of time, and with it a timer in `sim/pace.ts` | Nobody watches an operation work. An agent reads what came of it. |
| `sim/real-only.ts` | Every port has a simulated side. |
| a page, clickers, tests in a browser | There is no page. An agent tries the day by hand; rounds of clickers only when somebody asks for them. |
| evals, and tests at a provider | No model and no service of others is called. |

## 7. The tests

`npm test` runs the type check and `test/run.mjs`: the behaviour and the simulated side of each contract. `npm run test:all` adds, once for a batch, the real sides, `test/whole/` and the law. `run.mjs`, `reporter.mjs` and `watch.mjs` come from Proving Ground's example, without what reads planted faults. A limit on started programs keeps the suite quick; the name of a test in a contract begins with its side: `real store: …`.

**Of the world:** the same day twice · a journal plays back the same · each row of the day · a hundred made-up half hours.
**Two at once:** the hook takes a note while the service rewrites it; two hooks at one note.
**Killed halfway:** each write and each sending is held and left, and the app opens on what was saved. Nobody hears twice but through `then.command` or a notification, which cannot be asked, and nothing is lost.
**The last release:** its `data` opens in this one, from the first release on.
**Of the rest:** each row of both tables of design part 5 · a null minute · a slow look that is no sleep · a nested agent · damaged settings.

Then part 11 of the design on a real computer.
