# Caretaker: pausing, and a ceiling of programs

The third piece (the Mac side is not built yet). The whole: [design.md](design.md). How it is put together: [architecture.md](architecture.md), part 9.

**A pause:** before the computer stands still, the heaviest run of an agent stops for some seconds and goes on by itself. **A ceiling:** one conversation cannot take all programs.

It ends no work. Each part can be switched off. When Caretaker does not know, it leaves it.

## 1. What a pause helps

| What runs out | Does a pause help? | What Caretaker does |
|---|---|---|
| room for file descriptions on btrfs | Yes. It comes back within seconds once the writing stops | pauses |
| processor | Only while it lasts. Then the work is still there | only writes down what it would have paused |
| programs | It stops the growth, and takes none away | a ceiling, part 6. Where none can stand, a pause |
| memory | **No.** A paused program keeps all it holds | no new jobs, and the notes of today |

**What cannot be done honestly:**

- **A Mac allows no ceiling for one conversation,** only one for the whole account. Mostly memory runs out there, and Caretaker can only stop new jobs and say who holds it.
- **On Linux an agent in a plain terminal** shares its group with the person's shell, so it gets no ceiling either.

## 2. About to stand still

| Sign | It begins | It is over | Where |
|---|---|---|---|
| `disk_room` | what btrfs holds and has promised for file descriptions is 85 % of what is set aside for them, and under 10 GB of the disk are not given out yet | under 70 %, always 15 points lower | Linux with btrfs |
| `processor` | under 10 % of it was free for 180 s | 15 % are free | everywhere |
| `programs` | one conversation without a ceiling has over 2,500 programs | 2,000 or fewer | a Mac, a plain terminal |
| memory, no pause | under 10 % is left for a minute, or a Mac says that memory is short (`kern.memorystatus_vm_pressure_level` is 2 or more) | 15 % is left and the Mac says 1, for 3 minutes | everywhere |

- **The 10 GB:** btrfs sets more aside while it has some. With half a terabyte free, 89 % meant nothing.
- **A virtual machine** may lack `/proc/pressure`, and its `/proc/stat` speaks of all machines on that Linux. That is right here, because they share it. With a `host` in the settings the smaller share counts.
- **A figure that is not known** begins nothing, and lets go what stands. It does not let anybody say "It is over": of the processor that is said only after 3 minutes of figures that are known and have 15 % free.

## 3. What is paused

A **run** is a program that works and then ends by itself, with all below it. Outside the queue it is the highest program that fits this list. When `node test/run.mjs` starts `node --test`, only the second is the run.

| Program | A run when it is called with |
|---|---|
| `node` | `--test`, without `--watch` |
| vitest, jest, mocha, tsc | anything but `watch`, `--watch`, `--watchAll`, and for mocha and tsc `-w`. In jest that means workers |
| playwright | `test`, without `--ui` |
| pytest, rustc, ninja | anything |
| go, cargo, swift, dotnet | `build`, `test`; for cargo `check` and `clippy` too |
| xcodebuild | `build`, `test`, `archive` |
| webpack | nothing or `build`, without `--watch` and `-w` |
| ffmpeg | only files that lie on the disk, as input and as output: no screen, camera or stream |

`pause.runs` in the settings adds more, as `"mytool build"`.

**A job of the queue needs no list:** it ends by itself by its nature, the queue promises that it lives and stops its clock while it stands (part 7), and it is let go after 20 seconds at most. The whole group of the job is one run, whatever runs in it, and it is named by the program in it that used the most processor since the last look.

**Each second at most one more is stopped, the one that used most processor since the last look.** Those before it may still stand. For `programs` it is the one with the most of them.

A run is paused only when every line is true:

- An agent started it, and its conversation is known. Or it is in a job of the queue (below).
- No agent's program, no T3 and no Caretaker is in it.
- Every program in it is known to belong to it, and is this person's: one of another user, as below `sudo`, cannot be stopped.
- Nothing of it stands already: what somebody else stopped is theirs to let go.
- **No git stands above it,** as with a hook: git's `index.lock` is there meanwhile, though nobody holds it open. No git in it works outside the temporary folders.
- **No program in it holds a lock** on a file outside the temporary folders, as SQLite does, or has a `*.lock` open there. What every build with cargo holds does not count, because who wants it waits: `.cargo-lock`, `~/.cargo/.package-cache-mutate` and rustc's `s-*.lock` below `target/`. For a job of the queue, what lies in the queue's folder of jobs, `~/.oma/engine-room/cache/jobs`, counts neither here nor for git above: the job's own locks, which the queue's own program in its group holds, and its copy and temporary folder. Nobody outside the job waits for them but the queue, which promises that the job lives (part 7). A lock anywhere else counts for a job too, and a run that is no job is judged as ever. On a Mac locks cannot be read, so an open `*.lock`, `*.db` or `*.sqlite` counts as one.
- No package manager in it installs.
- **The shell above it does not watch it** (below).
- It did not stand within the last 20 seconds, nor for 3 minutes in the last hour. What was only written down is counted apart and takes nothing from this.

**A shell with job control** (`set -m`, or one a person types in) takes a stopped command for ended, goes on, and the run is lost. It gives each command a process group of its own, so a run whose parent is a shell of another group is left alone. So is one whose group is not the first of its session (its number is not that of the session): when the shell above ends during the pause, the system ends such a group. Claude Code gives each command a session of its own and a plain `bash -c`. There this leaves out what stands below `timeout`, which makes a group of its own, and below `set -m`. Of Codex the same is believed. A job of the queue is not concerned: its group is frozen.

**Never:** the agent itself, what a person typed, an application, a dev server, a database, a language server or a helper of the agent. A server that a test runner started stands with it.

**No container is paused.** Mostly nobody knows whose it is, and only Docker can let it go. Where such pauses were counted, 141 of 382 were containers and the rest jobs of the queue. Whether the jobs alone are enough, the cases written down beside an older guard have to show (part 8).

**A job of the queue** is paused as the group of that one job, so every program of the group has to pass these, and only when the queue promises that it lives meanwhile (part 7; its answer is kept for a minute). Containers of the job go on. The job's own limit of minutes goes on too.

## 4. How long, and how it is let go

**20 seconds at most, then at least 20 seconds free.** It goes on at once when the sign is over or switched off, and when the computer wakes.

**First the release, then the pause.** Before anything stands, a second program is started that lets it go. It needs neither Caretaker nor the disk:

1. What will stand is written into a folder in memory (on a Mac the temporary one), one for each service, so that no second one clears it: each program by its number and its start, or the group.
2. On Linux a unit of its own begins, `caretaker-hold-<n>`. It waits 20 seconds and ends. Whatever ends it, systemd lets go what is written.
3. Only now the run is stopped, and each program is written down before it is stopped. Caretaker looks for new children until there are none.
4. All that stands is asked once more about git, locks and installs. When something speaks against it now, or nothing of it is left, all goes on at once and no pause is counted.

A run counts as let go only when its programs or its group are seen to run.

When the unit does not start, nothing is paused. **When one program refuses to stop, all are let go at once,** and this run is left alone for an hour.

When Caretaker falls, hangs or is updated, the unit lets go after its 20 seconds, or Caretaker as the first thing at its next start. After a sleep Caretaker does so at once. A number that now belongs to another program is not touched, because its start differs.

On a Mac the second program is a small shell script in a process group of its own. Only when it and Caretaker are both ended by force in the same 20 seconds does the run stand longer: until launchd has started Caretaker again.

**How it stops:** a job of the queue by its group (`cgroup.freeze`), which neither its programs nor a shell notice. Everything else by signals (`SIGSTOP`, `SIGCONT`), on Linux too: the agent stands in the same group as its work.

**What cannot be let go** is tried every second. Meanwhile nothing more is paused, and `caretaker check` says it and ends with 1.

## 5. What it costs the run, and who hears

- **Limits of time go on.** A test with a limit of 5 seconds that stood for 6 is red. `timeout 60` counts the pause and may end the run when it goes on.
- **Connections** on the same computer stay. One to a server elsewhere breaks when that server gives up sooner.

So green work can come out red, and its agent reads why. The note is there from the first second:

> Caretaker: `node --test` stands still since 14:31:02, for 20 s at most, because the disk has almost no room for file descriptions. It goes on by itself: do not end it. Its limits of time do not stop, so a red result with "timed out" may come from this: repeat only what failed. Run fewer things at once.

Once it goes on, an unread note says instead: "`node --test` stood still for 32 s in all, 2 times between 14:29 and 14:31, because …"

**When it stood again after the note was read,** one closing note with the sum is written as soon as it goes on, and kept true until it is read. Two for a run at most. An unread one is dropped after an hour. After a start nothing stands, and a note that says otherwise is made true. About a job of the queue Caretaker writes to nobody: the queue says at a red result how long it stood.

**The next in line** hears nothing of a single pause. They hear once, and once when it is over, when

- a sign has led to pauses again and again for 10 minutes;
- a conversation without a ceiling has over 2,500 programs, or one has reached its ceiling (part 6);
- **a container fills the processor:** the `processor` sign stands, and of all lines of the last minute a container of this computer that belongs to no job used the most. The machines of one program count as one line there, with all that runs in them.

> Caretaker, a program, on Attic at 14:39: since 14:29 the disk has had almost no room for file descriptions, again and again. 7 runs stood for some seconds each, most often `node --test` (“Films in order”, claude). `caretaker pauses` lists them.

> Caretaker, a program, on Attic at 14:32: since 14:29 under 10 % of the processor has been free, and the container garden-db (alice/garden) uses the most, 9.1 of 14 cores. Caretaker pauses no container.

```
$ caretaker pauses
Attic, the last 1 d: 2 pauses, 32 s in all, and 1 only written down. Nothing stands now.

14:31:02    12 s  disk room 91 %   “Films in order”, claude: node --test
14:29:40    20 s  disk room 90 %   “Films in order”, claude: node --test
11:05:13          processor 4 %    a job of the queue from “Garden plan”: cargo test   only written down
10:41:50          disk room 93 %   nothing could stand: the busiest was a container, films-db
```

`--json` gives all of them, kept 60 days. A sign that stood and found no run that may be paused is written down too, once until it is over, with what was busiest and the first line of part 3 that kept it. So it can be judged beside another guard, and outside the queue a missing name for `pause.runs` shows. Without any: "Attic, the last 1 d: no pause."

## 6. The ceiling of programs

It stands only on a group that belongs whole to one conversation (architecture, part 3), as T3 on Linux makes one for each. A lower one that somebody else set stays. Only a scope gets one: on another unit it would outlive a restart. It is written down before it is set, or not set. A new group of a conversation has its ceiling within 5 seconds; the old one goes with its group.

**It is read back once a minute.** Others can undo it. Then it is set again, and `caretaker check` names one that does not hold.

**10,000, always.** A look comes too late: a test that called itself made 7,700 programs in 8 seconds. The most that a conversation had in one measured day was 1,749. At the ceiling, threads counted too, the kernel refuses the next one. **Caretaker ends nothing, but a command that is refused may fail.**

**At the ceiling the agent cannot help itself:** it can start no shell, and the hook that brings a note cannot start either. So the next in line hears within 5 seconds, once:

> Caretaker, a program, on Attic at 14:29: “Films in order” (claude, alice/films) reached its ceiling of 10,000 programs at 14:29. Its agent can start nothing now. The circle begins at `node --test`, program 48213, with 9,960 below it. End it with everything below it. Programs that have left their parent are not in that count.

The agent's own note waits until a hook runs again:

> Caretaker: at 14:29 this conversation reached its ceiling of 10,000 programs, and the system refused to start more, so commands failed with "Cannot fork" or "Resource temporarily unavailable". Something below `node --test` probably starts itself again and again: end it.

**When switched off or removed,** the value from before is put back. Jobs have the limits of their queue.

## 7. The queue

Where `lease` is, `lease out --because "…" --as caretaker --for 10m` lets no new job begin here. Without a name it means this computer, or the whole group that shares one processor with it. It is typed when the memory sign begins, and for `disk_room` at the third pause within 10 minutes: 10 minutes without jobs cost more than one pause. Never for `processor`, because a queue at work keeps that full on purpose.

It is sent before the pause, and anew while the shortage lasts, but no pause waits for the answer. `lease in --as caretaker` takes back only that. It is typed when the shortage is over, when the service ends, by `install/off`, and at a start when one from before still stands, until the queue has heard it or its 10 minutes are over. Ending heavy commands is the queue's.

`"form": 1` in `lease status --json` is the queue's promise that a job lives that stands still. With another form, or none, no job is paused.

## 8. Settings

```json
"pause": { "disk_room": "on", "processor": "log", "programs": "on", "runs": [], "room_percent": 85 },
"ceilings": { "programs": 10000 }
```

**The ceiling is not switched on yet:** `ceilings.programs` is `null` until it has been tried on a real computer. 10,000 is what it is meant to be.

`"on"`, `"off"`, or `"log"`: it only writes down what it would have paused. `null` takes a ceiling off. `tell.pause` switches the notes of this page off, and `queue.out` the asking of the queue; both are `true`.

**`processor` has no `"on"`** until its written cases show a use: one pause ends the sign, and the next would take 180 seconds more. Where a computer already has a guard for the room on its disk, `disk_room` begins with `"log"` beside it until what it writes down reads right, and then the two change places in one step.

## 9. When it looks, and what that costs

Each second the room of btrfs, which went from 78 to 104 % within seconds, the clocks of the processor and the number of programs. They are listed only when there could be over 2,000: those counted last and all that was started since. Together under 1 ms. While a sign with `"on"` stands, each second all programs too: about 7 ms with 220, which is 0.7 % of a core for as long as it stands. The same while there are over 2,000 programs and `programs` is `"on"`. Where all that stands is on `"log"`, nothing can be paused, so they are looked at every 5 seconds, and what is written down names the busiest of the last such look.

## 10. How one sees that it works

No trial fills a disk, a memory or a processor. The limits are lowered instead:

1. `room_percent` below what the disk shows now, and an agent runs a small test runner. It stands within 2 seconds, for 20, then has 20 free. The agent reads why.
2. During a pause Caretaker is ended by force: the run goes on after 20 seconds at most. The same with the unit: at once. The same with a sleep.
3. Beside it a dev server, a `git commit` with a hook that tests, a run under `set -m` and a person's own. None of them ever stands.
4. `ceilings.programs` at 200, and a command that starts 300 `sleep`. It fails, the next in line hears its number, and the agent reads why.

## 11. Tried, and believed

**Tried on one virtual machine with Linux:** a group stands after 4 ms, a tree of 50 programs, by signals, after 54, and a unit begins in 11 to 24. When the unit was ended by force, systemd let go at once, both ways. Under `set -m` a stopped run was lost, with code 147. Under a plain `bash -c` it ended well. A paused program kept its 200 MB.

**Tried on a Mac, by the contracts:** a run and its children are stopped by signals and let go. The script that waits lets go after its seconds, also when the one that stopped was ended by force; when the script was ended by force, Caretaker lets go at once.

**What a Mac cannot do:**

- It tells nothing of the room of a disk, so `disk_room` never stands there.
- It has no groups of programs, so no job of the queue is paused and there is no ceiling.
- It tells nothing of locks: an open `*.lock`, `*.db` or `*.sqlite` counts as one.

**Believed, not tried:** the rest about a Mac on this page, the service there as a whole among it. That launchd leaves the waiting script alive when it ends the service. That the script's seconds stand still during sleep. That a unit begins as fast on a computer that already chokes. That its seconds stand still during sleep. That 2,500 programs is a good sign there: one laptop allows an account 5,333.

**Later:** a ceiling of memory while memory is short (`memory.high`, by `set-property --runtime`). It needs swap on a disk, or the program stands for good; with zram there is none, nor on a Mac. The value is rounded down to 4,096 bytes.
