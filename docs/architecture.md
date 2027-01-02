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

`plugin/`, `install/`, `wrapper/` and `guard/` are shell for other programs and have no type.

The areas: `shared`, `usage` (who takes what), `tell` (who is written to), `tidy` (what goes), `jobs` (what runs by itself), `pause` (what stands for a moment, and ceilings), `agents` (which agents stand), `guard` (what an agent may end, remove and open) and `state` (whether the person's programs answer, and whether the person is there). But for `shared` they do not know each other, so none has an `offers.ts`. They meet in the forms of `src/shared/domain/` and in `src/app.ts`.

## 2. The rules

| Rule | On | Why |
|---|---|---|
| `areas-apart` | every type under `src/` with an area | Each can be switched off, and changed without reading the others. An area uses itself and `shared`. |
| `nothing-from-outside` | `domain`, `port`, `act`, `app`, `simulated-side`, `simulator`, `world` | What reaches a file or a program by itself can be tried only on a real computer that is just then overloaded, asleep or full. `node:crypto` is let in, for SHA-256 alone. |
| `time-and-chance-through-ports` | the same, `adapter`, `door`, `program`, `real-sets` | "10 minutes later" has to be tried without waiting 10 minutes. |
| `refusals-are-returned` | `domain`, `act` | A refusal is a value: words not understood, no such computer. Then every exception in a world is a fault, thrown as `fault(…)` of `src/shared/domain/fault.ts`. |
| `faults-reach-the-door` | `domain`, `act`, `adapter`, `app` | A swallowed failure looks like a zero. A `catch` throws again or says in a comment why any failure is fine there. |
| `port-has-two-sides` | `port`, `adapter`, `adapter-of-time`, `contract` | One suite on both sides is the only proof that the simulated computer behaves like a real one. |
| `app-does-not-know-the-simulator` | every type under `src/` | Code that asks whether it is simulated runs one way in tests and another for people. |
| `tests-never-wait` | `behaviour-test`, `contract`, `whole-test` | A wait is too long on a fast computer and too short on a busy one. The contract of `clock` tries `wait` with the mocked timers of `node:test`, and names the span in a lowercase variable, such as `span`. |
| `tests-start-nothing` | `behaviour-test` | These run at each change, so they have to be quick. |
| `invented-only` | all of the simulator and the tests but `test-tool` | The repository is public. |
| `removes-in-one-place` | `adapter`, `adapter-of-time`, `door`, `program` | Removing does the most harm. It stands only in `src/tidy/adapters/remover/remove.ts`, where one reader finds all of it, and in the store, for Caretaker's own files. The rule sees calls of `node:fs` and words of a command in a list, no more. |
| `pauses-in-one-place` | `adapter`, `adapter-of-time`, `door`, `program` | A program that stays paused is worse than a slow one. Stopping, letting go and ceilings stand only in `src/pause/adapters/brake/` and `src/pause/adapters/ceilings/`, where one reader finds each stop beside its release. The rule sees `process.kill` and the names of signals, group files and systemd's settings in a text, also as `kill -STOP` or `STOP`, no more. |
| `start-files-in-the-script` | `domain`, `act`, `app`, `adapter`, `adapter-of-time`, `door`, `program` | A person's `.bashrc` is theirs. Only `guard/start-files.sh` names such a file, so one reader sees all that is put in and taken out. The rule sees the name in a text, no more. |
| `document-names-the-law` | `described-law` | A type or rule that this page does not explain is loosened by the first person it stops. |

**What the law cannot see,** so a test or a reader looks:

- that nothing is ended, paused or removed but Caretaker's own helpers, files and notes, and what parts 8 and 9 let go. An adapter ends only a program that it started itself;
- that each stop has its release first: the contract of `brake` ends the service's side halfway and looks whether the run goes on;
- that a figure is `null` and not 0 after a failed look: the contract of each port that measures asks it;
- that a command line is never kept: the contract of `computer` starts a program with an invented password in its arguments, and looks for it in the answer;
- that the hook and measuring find the same id: both tests read `test/saved/marks.json`;
- what a Python helper does with time and with failures. The contract of its port asks for both;
- real names in documents, `plugin/` and `install/`.

## 3. Rules of thought

**How long something lasted** is counted in the `seconds` of the minutes, so sleep and a changed clock never make a matter older. Only the 6 hours and the 3 minutes of a note go by the time of day.

**What was settled before a wait is asked again after it.** The act that delivers hands the matter along, and the step that writes or sends refuses when it is over or was heard meanwhile.

**A late look is not a sleep.** When a look comes over 15 seconds late, `clock.slept(since)` decides. If it slept, the line ends at the last look before, and the next begins at this one.

**The total is the clock of the outermost control group,** and its `anon`, `shmem` and swap (`memory.swap.current`; a real root has none, so there `SwapTotal` less `SwapFree`). On a virtual machine that shares its Linux with others, `/proc/stat`, `/proc/meminfo` and the load speak of all of them, and the figures do not add up. From `/proc/meminfo` comes only what is left for all (`MemAvailable`, `MemTotal`). On a Mac `memory_free` is `hw.memsize` less the pages `internal - purgeable + wired + compressor` of `host_statistics64`, as the queue Engine Room reckons it; `memory_used` takes `uncompressed` in place of `compressor`. `machine` is true when the outermost group has a file `memory.current`, which a real root does not have, or `systemd-detect-virt` names a virtual machine.

**A group belongs whole to a conversation** when it holds programs itself and is no `.slice`, an agent's program stands in it whose parent stands outside, and every program in it comes from that agent, carries its marks, or was seen there as its own before. Its own clock then counts also what came and went between two looks, and programs that let go of their parent and of their marks after they were seen. A group that began with a shell, a terminal or a login is split by programs, because a person works in it too. A group whose agent has ended keeps its owner while the service runs.

**By programs,** time is counted once: what a program used since the last look, and of the time of its ended children only what was not seen while they lived. A program keeps the owner that it was first seen with, by its number and start. Two exceptions: an owner by folder is provisional, and a newer card gives an agent's program a new owner (`/clear` begins a session in the same program). When a folder's conversation gets its id, its open matter goes with it.

**A job** is known by its group first: `engineroom.slice/engineroom-<hex>.slice/engineroom-<run>-<start>.scope`. Then by `LEASE_RUN`, then by the label `engine-room.run` of a container. Other groups in those slices are no jobs. The clock of its group counts it. When the job ended before the line was written, that group and its clock are gone, and it counts by its programs, as the looks saw them. What it did after the last look before its end, 5 seconds at most, and what came and went between two looks with nobody left who had waited for it, is "whose: not known". The session in `own[]` finds the conversation through the cards; an older queue without it leaves `null`. `own[].command` is a whole command line and is never kept.

**A container** is one group with all below it, because one with a system of its own has its programs deeper. Only a mounted folder inside a repository names a project; `/usr`, files of `/etc` and caches are mounted too. A repository of its own below a hidden folder of the home, such as a clone in `~/.nvm`, names none either; a linked working copy there does, because T3 keeps them in `~/.t3/worktrees`. When its folders name two projects, it has none.

**A machine's part.** The settings say which program a machine runs in, and one program may run several. The program is every line of that name or of its helper, `<program> Helper…`: the application itself can stand beside it with nothing in it. From that total come off, in this order, the lines that name something, what else each machine uses by its own total, what others in its Linux use, and what stays is the rest. Of the last three none is larger than what is left for it, because the two sides count at different moments. The lines that name something stand as the machine measured them, so the lines come to more than the total when these alone are more than the program was seen to use.

What others in the same Linux use is `computer.shared` of a machine less the totals of all machines that answered, also of those of an earlier version. `shared` is made of `/proc/stat` and, of `/proc/meminfo`, `AnonPages`, `Shmem` and used swap, the same things that a group counts as its own. It is told only by a machine whose outermost group has a file `memory.current`, and not where something is mounted over these files, because then they speak of the machine alone. That they share one Linux is known by one `MemTotal`. When one that answered has another, or tells `null` in `shared`, nothing is said of others, and `part` of the rest is `rest and others`. In a mean the rest has one key, whoever answered, and takes in the others where a part of the time did not know them. Measured on a machine beside others: the whole Linux used 6.98 cores and 6.1 GB, the machine itself 3.70 and 3.7.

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
| 2 | is an agent's program, and a card names it | that of the card. With several cards the newest; for Cursor and Antigravity, which may hold several sessions at once, none. A server of Codex may hold several too: for the guard's record nothing below it is written down |
| 3 | is an agent's program, and what it started has a session | that session; of several, that of the child started last, however deep below it, and of the same second the higher number |
| 4 | is an agent's program | `folder:<its folder>` |
| 5 | has a session. With those of two agents, one started the other, and the nearest agent's program above decides | that of the session's card, else of the card of that agent's program, else the session |

The marks of an agent's program itself are not asked for a session: one that another agent started carries the other's.

With line 1 alone, no session and no agent's program above it, a person typed it in a terminal of the thread (`terminal`). No other variable is a mark, also none that came over ssh: that conversation's hook looks for the note on its own computer.

## 4. The ports

A port that reads gives `null` when it could not ask; an empty list means that it asked and there is nothing. A port that does something throws when it is not sure that it was done, and the act tries again at the next minute. No call lasts over 10 seconds, but the disk.

```ts
// src/shared/ports
type Clock  = { now(): number; steady(): number;               // steady: a clock that nobody sets
                slept(since: number): Promise<boolean>; wait(ms: number): Promise<void> };
type Store  = { read(name: string): Promise<string | null>;      // null: there is none. Any other failure throws
                readFrom(name: string, from: number, most?: number): Promise<{ text: string; next: number } | null>;  // what came since
                write(name: string, text: string): Promise<void>;  // whole or not at all
                append(name: string, line: string): Promise<void>;
                shorten(name: string, lines: number): Promise<void>;  // without its first lines, whole or not at all
                list(folder: string): Promise<string[]>;
                stamp(name: string): Promise<string | null>;    // another one once the file, or a file of the folder, is
                move(from: string, to: string): Promise<boolean>;  // false: it was gone already
                remove(name: string): Promise<void> };
type T3     = { titles(ids: string[]): Promise<Record<string, string> | null>;
                find(title: string): Promise<{ id: string; asks: boolean } | 'none' | null>;
                send(id: string, text: string): Promise<void>;
                holds(id: string, text: string, since: number): Promise<boolean> };
type Others = { now(address: string): Promise<Now | null>; past(address: string, last: string): Promise<Past | 'older' | null>;   // older: its door answers, and knows no past
                next(address: string): Promise<Next[] | null> };
// src/usage/ports
type Computer     = { look(what: { groups: boolean; memory?: boolean }): Promise<Look | null>;  // memory: read anew, where it is not
                      person(): Promise<Sitting | null> };   // null: Linux. Sitting: design part 7
type Containers   = { running(): Promise<Container[] | null | 'none'>; fallen(): Promise<boolean> };   // none: no Docker runs here
type Queue        = { here(): Promise<boolean>; jobs(): Promise<Job[] | null>;   // here: the command lease is there
                      out(because: string): Promise<boolean>; in(): Promise<boolean>; lets_stand(): Promise<boolean | null>;
                      record(since: number, each: (line: Ran | null) => void): Promise<'read' | 'silent' | 'absent'> };   // null: a line without a name
type Repositories = { of(folder: string): Promise<{ root: string; project: string } | null> };
type Disk         = { read(ask: DiskAsk): Promise<DiskReading> };
// src/state/ports
type Questions = { ask(address: string): Promise<Reply> };       // within 5 seconds, and it never throws
type Reply     = { ms: number } | { ms: null; why: 'late' | 'refused' | 'gone' | 'unmade' | 'certificate' | 'elsewhere' | 'in front' | null };   // shared/domain/forms.ts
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
type Past   = Now | { form: 1; wait: number };   // the mean of a time as its minute, or in how many seconds to ask again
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
type Ran     = { project: string | null; cpu: number | null;   // core-seconds, of the last run
                 runs: { run: string | null; on: string; from: number | null; to: number }[] };
type DiskAsk = { conversations: { id: string; folder: string; sessions: string[] }[]; folders: string[]; container_label: string; seconds: number };
```

Moments are milliseconds since 1970 (`Clock.now`, `Look.at`, `since`), but for the start of a program and both times of a card, which are seconds, as `ps` and the hook know them. In a `Look` the `cpu` of the computer is seconds so far; the minute makes cores of it. `responsible` is the program that macOS holds responsible for this one, `null` elsewhere: the helpers of an application, its virtual machines included, stand in one line under the name of that one, and `program` in the setting `machines` means that name. macOS holds an application responsible for all that began below it, so that does not say whose doing a program is. `client` is the program that asked for a service: `launchctl print pid/<number>` lists, without a password, the services that launchd runs for a program. The Mac looks only for who asked for a virtual machine of Apple's framework and for the machine's own `.vzplugin` services, where the parent is the system's first program, there are no marks and the responsible has a marked program below it; every other service stays with the application. It asks the programs of that responsible that began no later than the service, the newest first, at most 50 a look, and the next look goes on, until it is found or all were asked once. One question took 3.6 ms on a Mac with 718 programs of the person's, 2.2 ms of it processor time of `launchctl`, and a round over the 203 of the application with agents 0.74 s. Until it is found the machine is "begun from"; the lines from then on are the asker's, and what was written stays. For whose conversation and job it is, `client` stands in place of the parent. A virtual machine (`com.apple.Virtualization.VirtualMachine`) that no conversation or job gets, whose responsible has a conversation's program below it and did not ask for it itself, stands in the line "a virtual machine, begun from <responsible>". Which files it holds open says where its disk lies, not who started it, so that is not used. `marks` holds only the variables of part 3 and `LEASE_RUN`. `script` is the first word after an interpreter that is no option, and `null` when an option brings the code itself, such as `-c`, `-e` or the joined `-lc`. `T3.find` takes the newest thread of a title that is not settled.

**How `Questions` asks.** `late` makes a queue brake, so the adapter says it only when it is sure. The system takes a connection for a program that hangs, so a made connection and a silence are what a choked program looks like. When the 5 seconds are over it looks once more, a tenth of a second later: when Caretaker itself stood still, the answer may lie there unread, and Node runs what waits for time first. `unmade` is a connection that did not come about in time; whether it ends a `late` is decided in `src/state/domain/state.ts`. The last four of `why` are `null` at `/state`, and `check` has words for three of them. A look-up of a name cannot be broken off, and Node runs two at once: reading files is not held up, but a third name would wait. So each name has one at most, `localhost` needs none, and while one takes over half a second the address that worked last is asked. For `localhost` Node's quarter of a second for each address of a name is lifted, because it would leave one that hangs for one that refuses.

## 5. How the parts meet

| Name | Takes | Gives back | When it cannot |
|---|---|---|---|
| `makeApp(ports, zone)` | the ten ports and the time zone in which hours are printed; UTC in the simulator | `{ run(), typed(words), now(), next(), door(path, forwardedFor) }`: the service, which ends only by a fault; `{ text, code }` for typed words; what the door answers, without names while the settings say so; `door` answers a caller, or gives nothing when it may not ask | |
| `watching(ports, wanted)` | the ports `clock`, `questions` and `person`, and what the settings of now ask | `{ begin(keep), note(), told() }`: `note` leaves for `check` what never answered; `begin` starts the two loops that do not run, once a minute; they run beside the looks and end when nothing is wanted. `told()` is the answer to `/state`, out of memory: no file is read for it, and `door` gives it before it looks at the settings | a fault goes to `keep` and ends the service |
| `disk.read(ask)` | what is known of conversations, with all their sessions, also ended ones | a reading, always | the place has `bytes: null` and `why_not` |
| `answer(now, typed, about)` | a `Now`, what was typed, and `{ at, began, dayAgo, computers, zone }`: the present time, the start of the service, the reading of a day ago, name to address of the computers in the settings, the time zone | the text to print | says that nothing is measured yet. `now` is `null` when the other computer did not answer, and it says that, with the address |
| `openDoor(port, app)` | a port and the app. The door hands on the path and the whole `X-Forwarded-For`; `app` decides by the settings of that minute who is answered, and with names or without | a function that closes it. When `/next` is asked, `app.next()` writes the time into the store, and `troubles()` reads it there, because `check` is another process | throws; `check` says it |
| `withoutNames(now)` | a `Now` | the same with `null` for title, agent, project, folder, `most` and the host's name, and "machine 1" for another machine. A conversation's id becomes the first 24 hex digits of its SHA-256. The computer is built field by field too | |
| `judge(memory, seen)` | its memory, and `{ minute, disk, heard, settings, lease }` | the new memory and the actions that have not arrived. Pure | a figure of `null` changes nothing |
| `tell(minute, disk, settings, lease, zone)` | the newest of each, once a minute; `lease` is `queue.here()`. `app.ts` passes `lease` and `zone` on, and the acts hand the zone to the words | nothing | keeps what did not arrive for the next minute |
| `hear(name, next, settings, zone)` | the `next` of one computer in `look_at` | nothing | the same |
| `waiting(names)` | whether names may be told | the `Next[]` for the door | |
| `troubles()` | | sentences for `check` | |

`tell` leaves out every taker that is not of the kind `conversation` or has an `on`, and every place `in` memory. `heard` holds the conversations whose note the hook has taken.

**Beside the queue's record.** `src/usage/acts/queue.ts` answers `caretaker queue` in the command's own process; the service has no part in it. The adapter reads the record line by line, keeps of each only `Ran`, and ends `lease` after 30 seconds. Then the minutes are read a line at a time, and hours only before the first minute that is kept, as `lastMean` does; one sum is kept for each run. `src/usage/domain/queue.ts` compares and words it.

**The sleep in `/state`.** Two clocks are compared: when the time of day moved over 5 seconds away from `steady`, all is forgotten. That finds a sleep on Linux, a machine that stood still and a time that was set. On a Mac `steady` goes on through a sleep (as Node's source has it; the Macs that were asked had not slept since their start, so it is not tried), and there `clock.slept` tells. It starts a program, so it is asked only when a wait came over 5 seconds late or a question took over 6.5 seconds. When it cannot say it, there was no sleep. `door(path, forwardedFor, from)` gets the `Host` and the `Origin` of the call in `from`: `/state` asks for this computer's own name and port (`namesThis`), the other questions only that no web page can be behind a call without `X-Forwarded-For` (`maybeAPage`).

**The sums of `/state`** are made in `src/usage/domain/sums.ts` from each look that the app makes anyway, between the minutes too, and the app hands them to what answers `/state`: the areas `usage` and `state` do not know each other, so their form stands in `src/shared/domain/forms.ts`. They count the programs with a tally of their own, so a minute's line is not touched. A look less than 2 seconds after the last is left to the next one, unless the computer slept between, and one more than 30 seconds after it, or after a sleep, gives no `cpu`. That time is measured by the clock that nobody sets. The owners of a look go on with it: nothing is read for it after a wait that another look may have changed, so the cards are read before the look. What a tally has seen under a program that the look no longer has is forgotten with it. What each program used, the ended ones too, is emptied with each line, and by the count of `/state` at each look. Which container is whose is kept from the last line. On Linux a look between two minutes reads memory anew only when it is asked for (`memory`), which is when a door is set.

**The files between the service and the hook,** below `data/`. `<name>` is the first 24 hex digits of the SHA-256 of the conversation's id.

| File | Who writes | Form |
|---|---|---|
| `sessions/<session>` | the hook, when there is none, or it is over a minute old | one line with tabs between: agent, number of the program, its start (`ps -o lstart=` in UTC and `LC_ALL=C`), the present time in seconds, conversation. A card holds only for a program with that number and start, 2 seconds more or less. The newest is that of the latest time. The program is the nearest parent of the hook that is no shell. A session with other characters than letters, digits, `.`, `_`, `:` and `-` gets no card |
| `notes/<name>` | the service, every minute while a matter is not heard | plain text. To change it, the service first moves it away, so that the hook cannot take it meanwhile. It was heard only when it stands in `heard/` |
| `heard/<name>` | the hook, which moves the note there and then prints it | so two hooks at once say it once |

The service removes a card 30 days after its program ended, and until then keeps finding the scratch folder of that session.

**The rhythm.** Programs every 5 seconds, the environment of each new one once. On Linux a look between two minutes reads of a program that it knows only its parent, processor time and group. Its name, marks, folder and memory are read again once a minute, with the groups, and at once when it is another program: when the number has another start, or the same start and its code, arguments or environment lie elsewhere, as after `exec`. Where the system hides that place, all is read at each look. A card is opened again when its file is another one. Groups and containers once a minute, before the line is written; the queue then too, when the look or a container shows a run that it has not named yet, and no more after two answers without it: an ended job can leave a program behind for days. Containers are asked by the socket that docker's own program would use; `dockerHost` of `src/shared/domain/docker.ts` reads which one that is, for measuring, tidying and the guard alike; `dockerHosts` reads all that are known, for what tidying asks about containers. Before each start of a program of Docker's, its socket or address is connected to. A Docker by `tcp://` is asked by its program once the address took a connection.

**Away.** The service asks other computers through `patient` of `src/shared/acts/away.ts`: one that did not answer is asked again beside the looks, and `data/away.json` holds since when, for `check`; it is read once and written in turn. `Docker.look` gives `'away'` for a Docker that does not run or lies elsewhere, so that the days of its images are kept; `Remover.gone` gives `'away'` too, and what was begun is looked at again later. A repository's project is kept until its file `config` changes. Of the day's lines only what came since is read for the newest one, and from the beginning when the day is another or its file became shorter. The cards stay sorted for as long as none came, went or changed. What the app reads in a minute must not grow with the day behind it: the world counts it (`world.read`). The service never reads a whole file of minutes, hours or readings of the disk: `each` hands out its lines a part of 1 MB at a time, an hour is made from the days since the last written hour, and a month loses its old lines by `shorten`. A mean, as `/past` asks for, is summed up line by line (`newMean`) and holds one entry for each taker, never a line; up to 2 days need no file of hours, and it reads in parts of 64 KB, because full parts leave the service about three times as much larger. A busy Mac writes up to 19 MB of minutes a day; a mean over a day took 0.3 s of processor time there. V8 keeps the emptied pages of a peak, on a Mac for hours, so what is held for a moment is held for good. On a Mac programs every 10 seconds, through one Python helper that stays and answers each look. Measured on Linux with 180 programs and 485 groups: 0.6 % of a core and 65 MB.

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

## 8. Tidying and jobs

The design is [tidying-and-jobs.md](tidying-and-jobs.md).

**One service.** Rounds run in it, beside the looks, as the reading of the disk does. Short programs with low priority walk folders and remove, so the service keeps its limits. A round that fails goes into the log of jobs and does not end the service. Only the service removes, so two rounds never meet; the typed command reads files and leaves a wish in `data/tidy/asked`.

**A removal outlives the service.** On Linux it is a unit of its own (`systemd-run --user --collect --unit=caretaker-remove-…`), on a Mac a process group of its own, with `AbandonProcessGroup` in the agent. It inherits nothing: `PATH`, the low priority and, for Docker, `--host` with the socket that was checked are given openly. `Remover.busy()` finds one from before a restart, on a Mac by the `Run` that stands beside `going`. No round begins until it is gone; `null` counts as busy. Then the round first settles each `going` without an end: absent writes `gone`, present writes `half removed`.

**The wrapper is no part of the service.** `wrapper/job.sh` is plain `sh`. `install/up` puts it at `~/.oma/caretaker/job.sh` by renaming, outside `program`, which is gone for a moment during an update. The command hands it `run` and `report` before it asks for Node.

### Ports

An adapter tells facts. Whether something goes is decided in `src/tidy/domain/verdict.ts`, so the simulator can try every rule.

```ts
// src/tidy/ports; null: it could not look
type Gone     = { gone: true } | { gone: false; why: string };
type Copies   = { look(places: string[]): Promise<Copy[] | null>; again(one: Copy): Promise<Copy | null> };
type Files    = { look(ask: FilesAsk): Promise<Heap[] | null>; again(one: Heap): Promise<Heap | null> };  // temporary, scratch, versions
type Docker   = { look(): Promise<Box[] | null | 'away'>; again(one: Box): Promise<Box | null> };  // away: none runs here
type Packages = { look(npm_gb: number): Promise<Pack[] | null>; again(one: Pack): Promise<Pack | null> };
type Remover  = { remove(one: Thing): Promise<Gone>; busy(): Promise<boolean | null> };   // the only one that removes
type Uses     = { of(asked: Asked[]): Promise<Use[]> };   // one for each asked, in their order
// src/jobs/ports
type Timers   = { set(): Promise<{ systemd: Unit[] | null; launchd: Unit[] | null; cron: Unit[] | null }>; alive(runs: Run[]): Promise<Run[] | null> };   // those that still run
type Run      = { program: number; started: number; boot: string };   // boot: the start of the computer, by the id the system gives it
// src/shared/ports, new
T3.open(): Promise<{ folders: string[]; sessions: string[] } | null | 'no T3'>;   // threads that are open, or were closed within the day
Others.next(address): Promise<Next[] | null | 'shut'>;                             // shut: refused, or 5xx from what stands in front
Clock.passed(): Promise<{ boot: string; seconds: number }>;                      // since the start of the computer, sleep included, whatever the time of day does

type Broken = { key: string; state: 'failed' | 'cannot start' | 'late' | 'never ran' | 'down' | 'falls' | 'silent'; job: string;   // shared/domain/forms.ts
                since: number; every: string | null; code: number | null; means: { failed: string; over: string } | null };
type Thing  = Copy | Heap | Box | Pack;   // { id, kind, name, bytes } and its facts, each null where it could not be read
type Asked  = { id: string; folder: string | null; names: string[]; sessions: string[]; ask: ('programs' | 'containers' | 'sessions' | 'queue' | 'fresh')[] };
type Use    = { used: string } | { free: true } | { unknown: string };   // a piece of a sentence, never a command line
type Entry  = { id: string; kind: Kind; name: string; bytes: number | null; goes: boolean; why: string };
type Unit   = { name: string; always: boolean; on: boolean; wrapped: { job: string; every: string } | null; last: number | null; next: number | null;
                every: number | null; well: boolean | null; code: number | null; up: boolean | null; began?: number | null; starts: number | null };
```

**How the adapters ask:**

- **Docker:** `docker inspect` as JSON, for labels too, never a list split into fields. Only when the endpoint is `unix://`, and every command gets it as `--host`. `ENOENT` and `ECONNREFUSED` at the socket mean that no container runs: `[]`. Any other failure is `null`.
- **git:** without hooks and `fsmonitor`, and with `GIT_OPTIONAL_LOCKS=0`. Words on its error output make the fact `null`. Hidden files: `git ls-files -v`, a small letter or `S`. The reflog: `git rev-list <its commits> --not --branches --tags --remotes <the reflog of its branch>`. Never `prune`.
- **Sessions:** a running one stands in a command line or in `~/.claude/sessions/<program>.json`. A record is `~/.claude/projects/<folder>/<session>.jsonl`, the folder with `-` for all but letters and digits.
- **Walks:** a folder that changed within a day is walked only as far as the first such thing, and a copy that changed within 2 days or that git keeps is not walked.
- **The queue:** `lease status --json`. It is an answer when `form` is 1 and `own` is a list; each entry has `command` and `folder`. A command that is `null` or ends in `…` or `...` was hidden or cut: missing. The queue was here once when `~/.oma/engine-room` is there or `seen.json` says so. Its jobs lie in `~/.oma/engine-room/cache/jobs`, which the brake spares for the group of a job ([pausing.md](pausing.md), part 3).
- **systemd:** `systemctl show --timestamp=unix`.
- **File systems:** ext, xfs, btrfs, zfs, f2fs, overlay, tmpfs, apfs and hfs count as this computer's own.

The adapter of `Uses` is made with `queueWasHere()`, which the round answers from `tidy/seen.json`. The round sets how much build cache to `keep` before it hands it to `remove`. The act names the folders of `temporary` in `FilesAsk`. `Uses` keeps no command line. `T3.open` gives folders as T3 writes them; `Uses` and `verdict` get real paths, `null` where one could not be followed.

### How they meet

| Name | Takes | Gives back | When it cannot |
|---|---|---|---|
| `verdict(thing, use, open, seen, settings, now)` | the facts, what is in use, T3's answer, what earlier rounds saw | an `Entry`. Pure | a fact of `null`: it stays, and `why` says what is missing |
| `round(settings, { awakeSince, short })` | when the computer last woke, whether it is short | `{ how: 'ok' \| 'failed' \| 'put off', note }`. Writes the list; before each `remove` it asks `again`, `of` and `open`, and writes `going`, afterwards `gone` or `stayed` | `how: 'failed'` |
| `own(job, every, went)` in `jobs` | what `round` gave, from `app.ts`; with `tidy.list` false `app.ts` gives `'off'` | nothing. Writes the line of `caretaker-tidy` into Caretaker's own file. `put off` ends no failure and begins none; `'off'` is as switched off on purpose | throws |
| `troubles(now, awake, settings)` in `jobs` | the time, and the seconds measured since the minute before | `Broken[]`, all that holds now | a source of `null` keeps what it said before |
| `tellComputer(broken, minute, disk, frees, settings, zone)` in `tell` | that, the newest reading, and what the list would free | nothing. Waits, joins, tells once; the disk of the computer too | keeps the word for the next minute |
| `heardOf(name, answer, awake)` in `tell` | what a computer in `look_at` answered to `/next`, `'shut'` or nothing, and the seconds awake | nothing. Keeps since when it is shut, for `silent` | while it does not answer at all, the 45 minutes stand still |

`app.ts` joins them, and sends typed words to the area of their first word. `judge` makes no word about a disk for the next in line any more; `tellComputer` finds in its memory which note was read.

| File, below `data/` | What |
|---|---|
| `jobs/runs-<month>.tsv` | written by the wrapper alone, one `printf` with `>>` a line, so it needs no lock: time, job, every, `began`, `ok` or `failed`, code, seconds, the program's number, its start, the start of the computer, last printed line. The service removes files older than two months |
| `jobs/own-<month>.tsv` | the same form, and `put off` too; written by the service alone |
| `jobs/memory.json`, `jobs/off.json` | each job's last run, since when it fails; what was switched off, why and when |
| `jobs/read.json` | how far the log of jobs was read, so that a look reads only what came since |
| `tidy/list.json`, `tidy/removed/<month>.jsonl` | `Entry[]` with the time; `going`, then `gone`, `stayed` or `half removed`. A list that is damaged or of another form is none |
| `containers.json` | written by the look of each minute, read by a round (`shared/domain/sights.ts`): when each image last ran, since when each container used no more than a waiting program does, and since when Docker was heard without a gap. Damaged or of another form it is none, and counts as a gap |
| `tidy/seen.json` | for how long in all an image had no container; since when a container slept; whether a queue was ever here; the time of day and `passed` of the last round. Damaged or of another form it is none |

The small files of memory are read through `formed` (`shared/domain/formed.ts`), with the form of each beside its type: what does not have it is none. Those that are put aside go through `load` of `shared/acts/kept.ts`, and `lostLately` there tells from the name of the file put aside how long ago that was, which delivery, jobs, waiting words and ceilings ask. What "none" means for each is design part 10.

### The simulator

Two worlds beside the old day. **`sim/worlds/tidy-day.ts`:** of each kind one that goes, and one for each line of the design's table that keeps it; the yes at 10:00; T3 silent for an hour; T3 names a copy through a link; the time of day jumps a week; a file comes into a copy while its round is held; the service falls during a removal. **`sim/worlds/jobs-day.ts`:** a job that fails once, one that goes on failing, one cut off, a service that falls, one switched off, a night of sleep, a computer that is on and shut.

What must always hold: nothing goes without the yes, nor what the description marks as kept; what went stands in `removed`.

Contracts try git, Docker, npm, systemd and launchd on things the test made itself. No test runs a round on the real home folder.

**Believed, not tried:** that `launchctl print` tells runs and the last code on every macOS; that `docker builder prune` with `--max-used-space` and `until` spares what is younger.

## 9. Pausing and the ceiling

The design is [pausing.md](pausing.md). All files of `src/pause/` have a type already.

**A loop of its own.** `app.run()` starts `braking` beside the looks, as it does the reading of the disk. The minute may wait 10 seconds for others. A fault in it lets everything go and then ends the service.

**The release stands outside the program.** `src/pause/adapters/brake/` copies its small `sh` script into the folder in memory (`$XDG_RUNTIME_DIR/caretaker/`, on a Mac `$TMPDIR/caretaker/`), beside the list. On Linux the script is the `ExecStopPost` of the unit `caretaker-hold-<n>`, started with `systemd-run --user --collect` and `RuntimeMaxSec`, which holds nothing but a `sleep`; the script runs also when the unit was ended by force. On a Mac the script itself waits, detached, and lets go at `TERM` too; the agent of launchd needs `AbandonProcessGroup` for it.

**A line of the list** is `program <number> <start>` or `group <path>`. It is written before the stop. After the last stop the adapter asks whether the unit still runs, and lets go itself when it does not. The start in a `Run` is in seconds, as in a `Look`. The adapter of `brake` alone converts: before it writes a line it asks the system for the start of that number, which has to fit within 2 seconds, and writes it as the system gives it, in ticks on Linux. The script compares only that text.

**Locks** are read from `/proc/<number>/fdinfo`, which has a line `lock:` for each. `/proc/locks` names a file by a device that `stat` on btrfs does not give.

**A ceiling is set with `systemctl --user set-property --runtime`.** What is written into the group's file by hand is gone after the next `daemon-reload` or another `set-property`. `set` gives back what it then read, and only that goes into `ceilings.json`.

**What btrfs has not given out** is the size of the file system by `statfs` less `disk_total` of data, metadata and system. The size of the block device misleads.

### Ports

```ts
// src/shared/domain/forms.ts
type Run    = { id: string; conversation: string | null; job: string | null; title: string | null; agent: Agent | null; most: string;
                programs: { number: number; started: number }[]; group: string | null; cores: number };   // group: of a job only. started: seconds
type Paused = { run: Run; sign: Sign; value: number; at: number; seconds: number | null; only: 'paused' | 'written down' };  // seconds null: it stands
type Sign   = 'disk_room' | 'processor' | 'programs';
type Reached = { conversation: string; since: number; limit: number;
                top: { name: string; number: number; below: number } | null };   // the highest program of the agent's with the most below it
// src/pause/ports; null: it could not look
type Signs    = { read(): Promise<{ room: { percent: number; unallocated: number } | null; idle: number | null; programs: number | null;
                                   memory_level: number | null }> };   // idle: percent since the call before. memory_level: what a Mac says, else null
type Brake    = { may(run: Run): Promise<{ yes: true } | { no: string } | null>;      // locks, git, installs, shells with job control, other users, what stands already
                  stop(run: Run, seconds: number): Promise<string | null>;            // the id of the hold; null: one refused, so nothing stands
                  release(hold: string): Promise<boolean>;                            // false: something of it still stands
                  holds(): Promise<string[] | null> };                                // also those from before a restart
type Ceilings = { set(group: string, limit: number | 'none'): Promise<number | 'none' | null>;   // gives back what it then read
                  refused(group: string): Promise<number | null>;                     // how often a program was refused so far
                  read(group: string): Promise<number | 'none' | null> };             // 'none': the file says max. null: it could not look
// src/usage/ports/queue.ts, new
Queue.out(because: string): Promise<boolean>;  Queue.in(): Promise<boolean>;  Queue.lets_stand(): Promise<boolean | null>;
```

`Program` gets `run: string | null`, the words of the list that fit, such as `node --test`. The adapter of `computer` reads them from the command line, which is not kept. `most` of a `Run` is this.

**Agreed with the queue:** `out` and `in` type `lease out` and `lease in` without the name of a computer, which means this one, or the group it stands for. `lets_stand` is `true` when `form` in `lease status --json` is 1, `false` with another or none, and `null` when the queue did not answer. Only `true` lets a job be paused.

### How they meet

| Name | Takes | Gives back | When it cannot |
|---|---|---|---|
| `measure.runs()` in `usage` | nothing. Looks at the programs anew | `Run[]`, busiest first since the look before, each with a known owner; and the groups that are whole, judged at each look and not only each minute | `null`, and nothing is paused |
| `wholes()` in `measure` | | `{ group, conversation, programs, top: { name, number, below } \| null }[]` at each look: the groups that belong whole to a conversation now, with the program that has most below it | `null`: no ceiling is set and none is taken off |
| `decide(memory, seen)` in `pause` | what stands, what rests, the total of the hour, and `{ now, signs, memory_left, runs, settings }`, `memory_left` from the newest minute | the new memory, and what to stop, to release and to ask of the queue. Pure | a sign of `null` begins nothing and releases |
| `braking(ports, { runs, queue, paused, settings })` in `pause` | those functions, from `app.ts` | the loop; `end()` lets everything go | what was not released is asked for each second, and `troubles()` says it |
| `tellPause(ports, paused \| reached, { settings, minute }, zone)` in `tell` | one pause, at its beginning and its end, or a ceiling that was reached; the newest minute says who the conversation is. The app does not wait for it | nothing. Writes the note, or keeps it true until it is read, the closing one too. Of a ceiling of programs the next in line hears at once | tries again with the next minute |
| `tellFilled(minute, since, settings, zone)` in `tell` | the newest minute, once a minute, and since when the `processor` sign stands, or `null` when it is over, not known or `"off"` | nothing. When the busiest taker is of the kind `container`, the next in line hears it; one of a job is of the kind `job` already | keeps the word for the next minute |

`tellPause` and `tell` write one file for each conversation, so both go through `inTurn` and one act. Before `tellPause` takes an old note out of `heard/`, it marks its matters as read, or `judge` never learns of it.

| File | What |
|---|---|
| `data/pauses/<month>.jsonl` | a `Paused` for each that ended or was only written down, without `programs` |
| `data/ceilings.json` | the groups that have a ceiling of ours, what was read back, and the value from before, each a number or `none`. A group that is gone goes from it |
| `data/pause-notes.json` | which run or ceiling has a note, whether it was read, and which series of pauses the next in line heard of |
| the folder in memory | the script, and one list for each hold |

### The simulator and the contracts

**`sim/worlds/tight-day.ts`:** an hour for each sign, each line of the design's part 3 and each word of its parts 5 and 6; sleep and a fall of the service while a run stands.

What must always hold: nothing stands longer than 20 seconds of waking time, nor again within 20; nothing stands that the description marks as never; no run has more than two notes that were read; at the end of the day nothing stands.

That a program really stops and goes on, under each kind of shell, is the contract of `brake`.

## 10. Agents that stand

The design is [standing-agents.md](standing-agents.md). One builder. All files of `src/agents/` have a type already.

### Ports

```ts
// src/agents/ports/sessions.ts; null: it could not look, or did not understand
type Sessions = { look(agent: 'claude' | 'codex'): Promise<Session[] | null> };   // []: that agent is not on this computer
type Session  = { agent: Agent; session: string; folder: string | null;
                  lives: boolean | null;                      // its program, by number and start; Codex's from the card, else null
                  says: 'works' | 'rests' | null; asks: boolean; since: number | null;
                  answers: Answer[];                          // since the look before; at the first, of its last 256 KB
                  unread: boolean };                          // this record could not be read
type Answer   = { asked: number; at: number; model: string | null;   // asked: when its request began
                  refused: null | { kind: string | null; back: number | null } };   // kind: as the agent names it
// src/shared/ports/t3.ts, new
T3.turns(): Promise<{ turns: Turn[]; refused: Refused[] } | null | 'no T3' | 'stopped'>;   // the live ones, and threads whose last turn was refused
T3.find(title): Promise<{ id: string; asks: boolean; agent: Agent | null } | 'none' | null>;   // agent is new
T3.sessionsOf(conversations: string[]): Promise<Record<string, string> | null>;   // the agents' own sessions of these threads, so that a session that no card names is counted once
T3.aside(conversations: string[]): Promise<Record<string, 'open' | 'aside' | 'closed'> | null>;
type Turn = { conversation: string; title: string; agent: Agent | null;
              state: 'queued' | 'preparing' | 'starting' | 'running' | 'waiting';
              ended: number | null;                           // when the attempt it runs on ended
              asks: boolean; behind: number };                // messages that wait in that conversation
type Refused = { conversation: string; title: string; agent: Agent | null; model: string | null; at: number; back: number | null;
                 wakes: boolean | null; put_off: boolean };   // T3 goes on by itself; T3 put it off because of the limit
// src/shared/domain/forms.ts
Next.limit?: { agent: Agent; kind: string | null; back: number };
type Standing = { key: string; what: 'limit' | 'start' | 'turn'; agent: Agent | null; kind: string | null; model: string | null;
                  since: number; back: number | null; ended: number | null; behind: number;
                  over: null | 'ended' | 'hour';              // hour: a limit's hour passed
                  who: { conversation: string; title: string | null; project: string | null; wakes: boolean | null }[] };
```

**How the adapters ask:**

- **T3:** `'stopped'` unless the `pid` in `userdata/server-runtime.json` lives and began in the 5 minutes before its `startedAt`; `null` for a database without a thread. Two indexes are used, `orchestration_v2_projection_runs_recovery_idx` and `orchestration_v2_projection_turn_items_usage_limit_idx`. The questions repeat their conditions word for word; when one is gone or names others, `null`. The attempt is that of `activeAttemptId`; it has ended when it has `completedAt`.
- **T3's refusals:** an item with `failure.class` = `usage_limit`, whose run is the last of its thread; `failure.resetAt` is `back`, the run's `modelSelection.model` the model. `wakes` and `put_off` are `autoResume` and `snooze` in the thread's `limitRecovery` when its `runId` is that run. Else `autoResumeLimitedThreads` and `snoozeLimitedThreads` hold, from `projectSettingsOverrides` or else `settings.json`; both are off when absent. Unread settings: `null`. T3 names no kind: Claude's record with the same hour does. A program that only T3 shows has no answers, so its limit ends by its hour. Put off by T3 means that `snoozedUntil` is `back`; any other hour to come is `aside`.
- **Claude:** `procStart` is field 22 of `/proc/<program>/stat`; on a Mac its form is not known, and `lives` is `null`. An answer is a line `assistant` with `isSidechain` false; `asked` is the time of the last line `user` before it. It is a refusal when `apiError` is `usage_limit_reached`: `quotaLimits` gives `rateLimitType` and `resetsAt`, in seconds, and the line `api-request` before it `params.model`, because the refusal names none. Any other error is no answer.
- **Codex:** an answer is `task_complete` without `error`, and `asked` is its `started_at`. It is a refusal when `error.codex_error_info` is `usage_limit_exceeded`. Another error, or `turn_aborted`, ends the turn and is no answer. `back` is the `resets_at` of the last `token_count` with figures before it, when only one of `primary` and `secondary` has them and the hour is to come.
- **A record** is read from where the look before ended, up to its last whole line; one that got shorter is read anew. One that cannot be read is `unread`, and only its own row is "not known". `look` gives `null` only when none of the records with new lines could be read.

**`key`** is `limit|<agent>` for the whole account, `limit|<agent>|<model>` for one model, `start|<agent>` or `turn|<conversation>`. Two kinds of limit of one account are one matter, which shows the kind with the later hour. An answer ends both.

### How they meet

| Name | Takes | Gives back | When it cannot |
|---|---|---|---|
| `judge(memory, seen)` in `agents` | its memory, and `{ now, seconds, claude, codex, turns, aside, names, settings }` | the new memory, the rows of the list and `Standing[]`: all that holds, and for an hour what is `over`. Pure | a source of `null` keeps its matters and makes them no older; its rows are "not known" |
| `looking(ports, seconds, names, settings)` in `agents` | `names`: session to conversation, title and project, by `app.ts` from the cards and the newest minute | `Standing[]`. Writes `data/agents.json` | throws only a fault |
| `tellAgents(ports, standing, settings, zone)` in `tell` | that | nothing | keeps the word for the next minute |
| `typed(ports, words, zone)`, `troubles(ports, zone)` in `agents` | typed words | the list; sentences for `check` | says that nothing was looked at yet |

`app.ts` starts `looking` beside the minute, one at a time, like the looks at jobs. The settings get `agents` with its three lines and `tell.agents`, `true`. `'stopped'` counts as `null`, but `troubles` does not name it.

`tellAgents` waits 5 minutes for a limit and for ends; `start` and `turn` have waited already. It keeps one word for each `key`, as `tell` does, and takes back one that has not left when its matter is over.

**The way around** is in `deliver`, for the words of `hear` too. When the thread is in `who` of a matter in `data/agents.json`, or a limit stands for its `agent`, it takes `person.notify`. When that says `'nobody'`, the text goes into `data/held.json` with its hour, and counts as taken. Each minute `tellAgents` sends what is held to the thread, once neither is so. It leaves the file only when no refusal of that thread came within 5 minutes after; else it waits again.

What keeps a held word from being lost, doubled or false:

- A look at the agents that is over 10 minutes old, or that is switched off, holds nothing back. The service sends what is held in every minute, also with `tell.agents` off.
- What is held goes first. While `held.json` is not empty, a new word is added behind it, so an end never comes before its beginning.
- A limit of one model stands only for a thread that runs on that model: `T3.find` gives the model too.
- It goes to whoever is `then` at that moment, `"elsewhere"` too.
- It is sent like any other word, with one key for the batch, so a fall between sending and writing does not send it twice.
- `Next.limit` is forgotten when its matter is over, so the same limit that comes again is told again.

**Told once for two computers:** `data/agent-matters.json` keeps `Next.limit` of each limit told, by `tellAgents` and by `hear`. Both look there first; hours within a minute are the same. A word left out leaves out its end.

`data/agents.json` holds the last look: its time, the rows, `Standing[]`, `judge`'s memory, and since when a source was not understood.

### The simulator and the contracts

**`sim/worlds/standing-day.ts`:** two conversations at one limit; another account signs in within 5 minutes; a refusal without an hour; one of one model; an answer that was asked before the refusal; one that T3 wakes and one that it put off; a start that hangs, with an hour of sleep in it, and one of 4 minutes; an ended turn; each line of the design's part 2; "Desk" on the refused program, with and without a notification; the same limit from Builder; T3 silent, and stopped during a start; a restart in each matter.

What must always hold: no word about an agent that the description does not mark as standing; one word and one end for a matter; no end while a source is silent.

The contract of `sessions` writes invented records in the real shape. That of `t3` asks an invented database with its indexes, without one, with another state in it, empty, and with T3 stopped.

## 11. Guards

The design is [guards.md](guards.md). `sh` and `awk` in `guard/` decide, because they answer without the service and Node. The law cannot see it; `test/whole/guard.test.ts` can. Files of `src/guard/` have a type already.

`install/up` puts `guard/` at `~/.oma/caretaker/guard/`, beside `program`, file by file, each by renaming, so none is ever missing. `install/off` runs `start-files.sh take`, puts files that only start the next command in place of those in `bin` and `only`, keeping the folders, writes the start of the computer beside them into `off`, and removes the rest.

| File of `guard/` | What |
|---|---|
| `shell.sh` | read by `sh`, bash 3.2 and zsh. Without an agent's mark, or while `rules` names none, its first lines return. It starts no program, puts `bin` first in `PATH`, and behind it `only/<name>` for each name whose program is there, exports `LC_CARETAKER` and defines `kill`, which ends with `builtin kill`. Each function first asks `[ -x … ]` for its file, else it runs `builtin kill` or `command rm` without a word; outside Claude Code also the other commands, because a login shell of macOS puts `/usr/bin` first, `docker` on a Mac alone: a function stands between `$!` and the program. Claude Code's own `pkill` and `rm` call ours |
| `bin/<command>`, `only/<command>/<command>` | in `bin`: `kill`, `rm`, `mv`. In `only`: `pkill`, `killall`, `docker`, `docker-compose`; on a Mac `security`, `sudo`, `lldb`, `xcrun`, `xctrace`, `swift`, `osascript`, and with the rule `machines` `ssh`, `scp`, `sftp`, `orb`, `orbctl`, `open`. Asks `judge.sh`, then starts the next one of that name in `PATH` |
| `judge.sh <command> <arguments>` | prints a refusal and ends with 3. **0 lets the command go on, and so does every code but 3,** then with the word that the guard did not work and a line in `faults` |
| `machines.sh` | all that is known of the program for virtual machines, OrbStack: where its sockets are, how its programs, its application and its ssh port are called. Read by `shell.sh`, `pass.sh`, `judge.sh` and `found.sh`; while that program runs it starts none, and `perl` asks a socket that is older than the computer's start. `pass.sh` asks it whether the program is off, and only then `judge.sh machines <command> <arguments>` |
| `once.sh guard ask\|once …` | what `caretaker guard ask` and `caretaker guard once` run: the launcher starts it without Node. Reads the typed command strictly, has `judge.sh once <folder> <command> <arguments>` make the text, takes the number, asks the page, writes down and runs. It alone starts what the setting `guard.once` names |
| `found.sh` | read by `judge.sh` in that mode, in place of its refusal: writes into the folder `text`, `run` (what to end: numbers, one a line; for programs the signal first), `what` (one line for `agreed`) and `whose`, or refuses. `names` and `list` there are its own; `signal`, `time` and `typed` it gets from `once.sh`. Ends with 5 when all is the agent's own, with 6 when nothing is there |
| `shown.sh` | read by `found.sh` and `once.sh`: a value on one line without what cannot be seen, and whether a text holds what looks like a key |
| `start-files.sh look\|put\|take` | the 3 lines in the person's files, whole or not at all, with the rights the file had. Prints for each file its state, a tab, the path |

**Traps:**

- **And a circle that the mark does not see ends.** `pass.sh` counts in `CARETAKER_GUARD_DEPTH` how often a chain of programs came through; at 10 nothing is started, one sentence names the command, and it ends with 126. A wrapper that empties the environment starts the count anew, as does `sudo`.
- **Two guards may call each other in a circle.** A script that comes next is started with a mark: the command and that script's folder. Called with the mark, ours asks nothing, skips both folders and clears it. A compiled program gets none, so what `xcrun` starts is guarded.
- **5 seconds without `timeout`:** `ps` or docker writes into a file, in the background. A subshell beside it sleeps, then ends it by force. Its output goes to `/dev/null`, or `pkill x | cat` waits for the sleep.
- `$(jobs -p)` is empty in dash. There the question goes to `judge.sh`.
- In a folder that is gone `pwd -P` fails, in dash with an empty answer and code 0. Joined to `tmp` that would be `/tmp`. An answer that is empty or does not begin with `/` is a failure: only paths from `/` are then judged.
- **A linked copy** has a file `.git` whose `gitdir:` holds `/worktrees/`. That of a submodule holds `/modules/`.
- **Compose's own containers** are asked before and after with `compose <the same options> ps -aq --no-trunc`, never by all that docker lists, or those of a project beside it come in.
- A program that is not in the list and answers to signal 0 is not known, never gone.
- **`ssh -G` runs a `Match exec`** through the shell that `SHELL` names. With one that does not exist it ends with an error instead, and only when that condition would have decided. With `false` each condition is a no.
- **The adapter of `Engine` never starts `docker` for a socket:** it reads the address from Docker's files and asks the socket itself. A started `docker` could wake a program for virtual machines.
- **When a program started, to the second and always the same:** what `ps` says on Linux may move by one, as it reckons from now. `found.sh` takes the 22nd field of `/proc/<number>/stat` and `btime`; on a Mac `lstart`.
- **The page is started with the agent's own `PATH` and language,** in a group of its own, and a time limit ends it with all it started. `once.sh` runs it, and `docker`, in the background and waits: a shell hears a signal during `wait`, but not while a program in front runs.
- **A Mac's `ps` knows only the name a program was called by.** Its file is the first `txt` of `lsof`. Both write letters beyond ASCII as numbers under `LC_ALL=C`, so they get `en_US.UTF-8`.
- **Which program is connected to Docker:** on Linux `ss -xn` names both ends of a socket, which `/proc/net/unix` does not; on a Mac `netstat -f unix` gives the end that has the socket's path, and `lsof -U` which program holds the other.
- **The caller's descriptors stay the caller's:** a Compose file may come through any number, so the guard takes one that is free for the input it carries over.
- **The awk of a Mac** reads `print a == b ? c : d` as a mistake: put brackets around it.
- On a Mac `ps -E` prints the environment behind the arguments, which may name any mark: cut them off first.

### Files, below `data/guard/`

Fields have a tab between them. A start is in seconds, and 2 more or less is the same start everywhere the service compares one. The shells are checked (`-n`) only with a yes, when `shell.sh` changed since it was found sound or an hour has passed, and only a shell's own exit code counts as damage. A missing file is no fault. An example of each is in `test/saved/guard/`, laid out as below `~/.oma/caretaker/`. A time is in seconds since 1970, and a day is `2026-12-29`, in UTC. A conversation with no parent has an empty second field. Docker's context or host is the value of `DOCKER_HOST`, else of `DOCKER_CONTEXT`, else the name of the context in use.

| File | Who writes | Form |
|---|---|---|
| `rules` | `caretaker guard on` and `off`, and the service each minute from `config/guard.json` | a rule a line: `programs`, `folders`, `windows`, `machines`, and `only_agents`. Without the file nothing is guarded |
| `folders` | the service, each minute | real path, why |
| `programs` | the service, after a look in which it changed | number, start, conversation. Read again when the service starts. None of a terminal, none owned by `folder:` |
| `conversations` | the service, each minute | conversation, parent; of each with a program or a card |
| `nested` | `shell.sh`, when `LC_CARETAKER` names another conversation than the shell's session | conversation, parent |
| `shells-<day>` | `shell.sh`, on a Mac | number, time, conversation |
| `containers` | `bin/docker`, `bin/docker-compose` | the container's whole number, conversation, docker's context or host |
| `started` | `bin/docker`, `bin/docker-compose`, after a start that ended with 0 | the container's whole number, conversation, docker's context or host, time, the container's `StartedAt` as Docker says it. Of the lines with the number and the present `StartedAt` the first counts. A file of its own, because an older version reads each line of `containers` as a making |
| `since` | `caretaker guard on` when the first rule comes on; `install/up` when it makes `seen` in a home that has the yes | the time of the yes, by which `check` knows the conversations that began before it |
| `nested-since` | the service | the lines of `nested`, each with the time it was first seen |
| `made` | `start-files.sh put`; `take` removes it once every file is clear | a start file that was not there before, a path a line. `take` removes such a file when nothing else stands in it |
| `seen/<session>`, `seen/ssh` | `shell.sh`, when it is not there; over ssh, when it is not of today. `install/up` makes the folder, as `shell.sh` makes none | empty |
| `once` | the service each minute, and `caretaker guard on`, from the setting `guard.once` | the time since when it stands so, then its words, one a line. Without the file there is no such way |
| `agreed` | `once.sh` | time, conversation, number, what, the page's command, `begun`; and once it ended the same line with `ended <code>` for `begun` |
| `numbers/<number>` | `once.sh`, made only when it is not there, so that one call holds a number | time, command. `<number>,open`: the same, after an answer that nobody knows. `<number>,used`: the page said yes. `<number>,text`: what the page was given |
| `refused`, `faults` | `judge.sh`, `once.sh`, `bin/` and the function | time, conversation, command, what stood in the way |

The service removes `shells-` and lines of `refused`, `agreed`, `faults` and `nested` and the files of `numbers/` after 7 days, keeps the newest 200 lines of the last two at most, `seen/` with the card, and a line of `containers` or `started` only when the same context or host has answered and does not know the number. `config/guard.json` is `{"rules":["programs","folders"],"files":true}`; while it is damaged, `rules` stays.

### Ports and how they meet

```ts
// src/guard/ports/start-files.ts
type StartFiles = { look(): Promise<StartFile[] | null>; put(): Promise<StartFile[]>; take(): Promise<StartFile[]> };   // through start-files.sh
type StartFile  = { path: string; state: 'would' | 'there' | 'put' | 'taken' | 'changed' | 'link' | 'failed' };
// src/shared/ports/t3.ts, new
T3.parents(conversations: string[]): Promise<Record<string, string> | null>;
```

`T3.parents` reads `lineage.parentThreadId` where `relationshipToParent` is `subagent`, else `delegatedFrom.threadId`, up to the top.

| Name | Takes | Gives back | When it cannot |
|---|---|---|---|
| `unmarked()` in `measure` | | number, start and conversation for `programs`, at each look | `null`: the file stays |
| `listing(ports, { programs, conversations, disk, settings })` in `guard` | what `app.ts` has from `usage`, T3 and the disk | nothing. Writes the four files of the service, each only when it changed | tries again with the next look |
| `typed(ports, words, zone)`, `troubles(ports)` in `guard` | typed words; the cards newer than the yes | text and code; sentences for `check` | says which file could not be written |

**Two builders.** One takes `guard/`, the adapter of `start-files` with its contract, and `test/whole/guard.test.ts`. The other takes the rest, with the plugin's new hook `SessionStart` for claude. They meet in the files above, with an example of each in `test/saved/guard/`, written first. `test/saved/marks.json` holds for `judge.sh` too.

**`test/whole/guard.test.ts`** starts programs with invented marks, with stand-ins for `docker` and the commands of a Mac. It asks each row of the design's tables, the traps above, a missing `judge.sh`, each shell.

**The simulator** gets a parent in T3, a leftover, a number that comes again, a restart, a silent T3.
