# Caretaker: design

When many agents work at once, the computer does not choke, and nobody has to look for who did it. Caretaker does these things:

1. It writes down all the time which conversation of an agent, and which project, takes processor, memory and disk, and answers "what takes my computer".
2. It writes to the agent that takes too much, once. A person hears only when that did not help.
3. It removes what is finished and old, once the person said yes, and keeps a log of what runs by itself. Both have a page of their own: [tidying-and-jobs.md](tidying-and-jobs.md).

It ends and removes only what that page names, and until the yes nothing that is not its own.

Before the computer stands still, it pauses the heaviest run of an agent for 20 seconds at most, and the agent reads that a red result may come from this. On Linux one conversation can also get a ceiling of programs. As installed, pauses are only written down and no ceiling is set. (Not built yet: the Mac side of pausing.) It ends no work. A pause does not help against short memory, and a Mac allows no ceiling. All of it: [pausing.md](pausing.md).

How it is put together: [architecture.md](architecture.md).

It sees agents that stand: the account's limit is used up, a start does not end, a turn has ended and counts as running. The next in line hears once that it began and once that it is over. Those that work, rest or were put aside are no matter. Without T3 it sees only the limit. (Not built yet.) All of it: [standing-agents.md](standing-agents.md).

It keeps an agent from four mistakes, once the person said yes: ending programs and containers of others, removing or moving a folder that many use, and, on a Mac, opening a password window or starting OrbStack while it is off. The guard stands in the agent's shell, never in the person's. When it breaks, commands go on; when it cannot tell whose something is, it refuses and says what to do instead. (Not built yet.) All of it: [guards.md](guards.md).

In the examples Alice has a laptop, Attic. A virtual machine, Builder, runs on it.

## 1. How it runs

One service of the system: systemd for the user on Linux, a launchd agent on a Mac. It starts at login and again when it falls. It is never a task inside a conversation. It needs Node 24, and on Linux systemd with control groups, version 2. One laptop is enough, without T3 and without a queue.

Everything lies in `~/.oma/caretaker/`, readable by its owner alone:

| Folder | What |
|---|---|
| `config` | `settings.json`, written by a person or by what installs it |
| `data` | what was measured, the notes, what was told to whom |
| `cache` | what can be measured again |
| `program` | the installed version |

**No port is open.** On its own computer the command reads the files, so it answers also while the service is down.

## 2. Whose a program is

A **conversation** has one id. Measuring and the hook that hands over a note find it by the same order:

1. `T3CODE_THREAD_ID` in the environment.
2. Else the id that the agent's program gives its session.

The hook always knows that id. Measuring sees it in what the agent starts (`CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID`, `COPILOT_AGENT_SESSION_ID`), but not in the agent's program itself, and with Cursor and Antigravity perhaps nowhere. So the hook leaves a **card** for each session, which measuring reads: which program, which session, which conversation.

An agent's program that nothing names is a conversation of its own, known by its folder until a card or a mark names it. It is counted, but no note can reach it.

- **What an agent started stays its own,** also when its parent has ended.
- **What a person types in a terminal of a T3 thread** counts to that thread and its project, in a line of its own. The agent is not written to about it.
- **A job of the queue** counts to the conversation that handed it in, in a line of its own. Nobody is written to about it.
- **A container** counts to the project whose repository is mounted in it, or whose folder the label `devcontainer.local_folder` names. It counts to a conversation only by the label that `container_label` in the settings names. A folder does not say who started it, and neither does its name.
- **A project** is the repository of the folder. A working copy counts to its repository.
- **Everything else** stands under the name of its program: "Browser". Often the person's own takes most.
- **What a Mac runs for another program,** such as a virtual machine made with Apple's framework, counts to the one that asked for it, where the Mac tells which. A machine that nothing says who asked for is not counted with an application below which agents work: it has its own line, "a virtual machine, begun from T3 Code". An application with no agent below it, such as VM Host, keeps its machine in its line.

**A virtual machine and its host are one computer.** The host sees the machine as one program. When the machine runs Caretaker too and is named under `machines`, the host asks it and splits that total, so that a reader learns whose it is:

| Line | What stands in it |
|---|---|
| on Builder: codex, alice/import: python3 load.py | each conversation, terminal, job and container that the machine names |
| Builder, all else that runs there | what else the machine itself uses, by its own total |
| Builder, in sum: it tells no names | all that the machine uses, when its door tells no names. No title, project, folder or program reaches the host: only figures, the kind of each line, ids that name nothing, and the computer's own name |
| other machines and Docker of VM Host, in sum | what others in the same Linux use. A machine can tell it where several share one Linux, as in OrbStack, whose clocks count for all of them. It knows no names. One that `machines` does not name, or that does not answer, is in it. The sum may be a few tenths of a core too low: the clock of the whole Linux counts in ticks and misses short work, while each machine's own clock is exact |
| the rest of VM Host: its own work and the cache of its machines | what is left of the program |
| the rest of VM Host: what other machines and its Docker take is not known | the same with those others in it: no machine told of them, or one that answered may not share that Linux. Over a time it stands so when a part of that time did not know them |

While the machines say that they use nothing, the program keeps its plain line. `program` in `machines` is the name of the application. Its machines often run in a helper that answers for itself, so "VM Host Helper" counts to "VM Host" too, and the lines carry the name from the settings. When a machine answers and no program of that name runs here, `caretaker check` says so, but not while it could be among the smaller ones. No word and no pause goes by these parts: there the machines of one program count as one. The machine asks its `host` how much memory and disk is left there, and goes by the smaller share. Without a `host` it says that what the host has left is not known.

## 3. Measured or not known

Every figure is a number or `null`, and `null` is printed as "not known". What the whole computer uses, less all that has a line, stands as "whose: not known". Nothing is shared out by guess, and a look that failed is not a zero.

- **Processor:** in cores, over the minute.
- **Memory:** what programs hold for themselves, packed and swapped out parts included, without the cache of files. With what is packed or swapped out, that can be more than the computer has.
- **Free memory:** two figures, because two questions are asked of it.
  - `memory_free`, "free memory" in print, is how much more can be begun before anything is packed or swapped out. It is all of the memory but what programs hold there now, what the system never gives out, and what holds packed parts. The cache of files counts as free, because the system gives it back by itself. A queue for heavy commands sets memory aside by the same figure.
  - `memory_left` is the system's own measure of how far it is from running short. The limits of part 5 and the signs of [pausing.md](pausing.md) go by it. Open: whether the limits should go by `memory_free` instead. That is decided when some days of its figures are there. On a Mac it is `kern.memorystatus_level`: all that is neither the system's own nor packed already. So it counts as left also what programs hold now, because that could still be packed, and it stays high while nothing is free any more.
  - On Linux both are `MemAvailable`. On a Mac with 32 GB, of which nothing was swapped out, `memory_free` was 14.1 GB and `memory_left` 27.5 GB at the same moment.
  - `memory` less `memory_used` is neither, 12.3 GB there: `memory_used` counts what is packed at its full size.
- **Disk:** blocks really taken, each counted once. Read once an hour with low priority, for a minute at most, and at once when the free space falls under 40 GB. Only folders that Caretaker knows: working copies, repositories, folders of conversations, scratch folders of sessions, containers, and `folders` in the settings. On Linux a file under 1 MB that shares its blocks with another counts in full. On a Mac it never opens a folder that would raise a window.
- **Files that lie in memory,** such as `/tmp` on many Linux computers, take no disk. The reading lists them apart. On Linux they count to the memory of whoever wrote them. What a finished conversation left there is "whose: not known" in the minute, and named in the reading: it also lists the ten largest folders at the top of each file system in memory, from 0.1 GB, with "whose: not known" where no session names them.
- **Time in which the computer slept** is in no line. A look that comes late because the computer is overloaded is counted.

Only the name of a program and of its script is written down, of a whole path its last part, never the command line, because that may hold a password.

A line for each minute stays 2 days, the mean of each hour 60 days, each reading of the disk 60 days.

A GB is 1024³ bytes, in limits and in print.

## 4. Asking

It exits with 0 when it answered, 1 when it could not or something does not work, 2 when it did not understand the words.

```
$ caretaker
Attic, the minute to 14:32: 9.6 of 14 cores, 27.1 of 48 GB of memory, 61 GB of disk free.
Free memory: 22 GB. The Mac's own measure says 38 GB: it also counts memory that programs hold now and macOS could compress.

CORES   MEMORY     DISK  WHO
  4.2   6.3 GB  11.0 GB  “Films in order”, claude, alice/films: node test/run.mjs
  1.6   3.0 GB           a job of the queue from “Films in order”, alice/films: cargo
  0.9   2.7 GB   1.2 GB  on Builder: codex, alice/import: python3 load.py
  0.8   8.7 GB           Photo Editor
  0.4   1.1 GB   3.4 GB  claude, alice/garden: tsc
  0.2   0.6 GB           container garden-db, alice/garden
  0.1   1.2 GB           other machines and Docker of VM Host, in sum
  0.0   1.4 GB           the rest of VM Host: its own work and the cache of its machines
  0.0   0.5 GB           Builder, all else that runs there
  0.9   0.7 GB           14 smaller ones
  0.4   0.9 GB           whose: not known

The disk was read at 14:05. `caretaker --disk` lists the folders.
```

The second line has one figure where both are the same, as on Linux: "Free memory: 22 GB." With `--last` it is "Free memory: 22 GB on average.", or, when it was measured for a part of that time only, "Free memory: 22 GB on average over the 5 h 10 min that were measured." Where that is under a half of the measured time, or it was not measured at all, as in lines of an earlier version, there is no such line.

Most processor first, then memory. What takes under 0.1 core and 0.1 GB is among the smaller ones. Programs of the system whose memory nobody may read, as on a Mac, and which use under 0.1 core, are one line too: "226 programs of the system", with their cores and "not known". The title is that of T3's thread; without one a conversation is called by its agent and project.

| Typed | What it answers |
|---|---|
| `caretaker --last 8h` | the mean of that time, in `m`, `h` or `d`, up to `60d`. Its first line says how much was measured: "Attic, the last 8 h, of which 5 h 10 min were measured: …" |
| `caretaker --by project` | the same, one line for each project |
| `caretaker --on Attic` | another computer, by its name in `look_at` or `machines`. With `--last` its past, up to `1d` |
| `--json` with any of them | the form of part 8 |
| `caretaker queue --last 7d` | what each project's jobs took, beside the queue's record (below). With `--json` its own form |
| `caretaker tidy`, `caretaker jobs` | [the page of the second piece](tidying-and-jobs.md) |
| `caretaker agents` | [who stands, and why](standing-agents.md) |
| `caretaker --help` | these lines |

```
$ caretaker --disk
Attic, the disk read at 14:05: 61 GB free of 460.

    TAKES  IN A DAY  WHERE
  41.2 GB   +6.3 GB  repository alice/films, ~/code/films
  11.0 GB  +11.0 GB  working copy alice/films, ~/trees/films/order: “Films in order”
   2.2 GB   +0.1 GB  containers of alice/garden
not known            ~/Documents/plans: not allowed
 344.4 GB            in no folder that Caretaker knows

In memory, not on the disk:
   1.8 GB            scratch of “Films in order”, /tmp/films
   1.1 GB            whose: not known, /tmp/tmp.x4Kd
```

"In a day" compares with the reading closest to a day ago; a folder that was made since then grew from nothing. One that is only read for the first time has a size and no growth: its cell stays empty, and it is in no matter and no word about the disk, until there are two readings of it. While no reading is at least 12 hours old, that column is left out. What takes under 0.5 GB and grew by less than that is folded into one line, "143 smaller ones"; a figure that is not known never is. The reason for a missing figure stands behind it: "no time", "the computer is short of processor or memory", "not allowed", "no python3", "Docker does not answer". The last sum is then called "in no folder that has a figure".

**Docker is asked only when it runs.** A program of Docker's is started only after the socket that it would use has taken a connection. Which socket that is, is read from Docker's own files and variables, never asked of its program, because on a Mac a program may wake the application that runs virtual machines. Where the socket is absent or refuses, no Docker runs here now: nothing is said of it and nothing fails. One that takes the connection and then gives no answer does not answer. A Docker by `tcp://` is measured when its address takes a connection, and counts as not running when it does not. On a Mac no program of Docker's is started for such an address, which may lead into the application that runs virtual machines: what runs there is not known. For another Docker's socket the program gets that address by `--host`. Whether the program that OrbStack brings wakes it even then is not known. The socket is asked again before each start of the program, and a Docker that has stopped meanwhile is away, not silent. On Linux a Docker whose unit is switched on and whose socket refuses has fallen over: that is a fault, which `caretaker check` names, and its figures are not known. Where the unit cannot be asked, and on a Mac, it is quiet. After a look with no Docker the processor clocks of containers are not known, never nought: what one used meanwhile is no minute's figure. One by `ssh://` is never asked, because ssh can start a machine. On a Mac the folder `~/OrbStack`, where such an application serves the disks of its machines, is never opened.

**While the computer is short** of processor or memory, a reading leaves the folders out, and it is tried again after 10 minutes. `--disk` then shows of each the last size that was read, says that it is older, and names its hour, with the day when that is another one:

```
$ caretaker --disk
Attic, the disk read at 14:05: 61 GB free of 460.

    TAKES  IN A DAY  WHERE
  41.2 GB            repository alice/films, ~/code/films: older size of 1 May 22:05, the computer is short of processor or memory
  11.0 GB            working copy alice/films, ~/trees/films/order: “Films in order”: older size of 13:05, the computer is short of processor or memory
not known            ~/code/new: the computer is short of processor or memory
 398.8 GB            in no folder that has a figure of this reading
```

An old size is only shown, and orders the list. It is no part of any sum, growth, matter or word, so what is shown need not add up to what the disk holds. It is shown for 60 days at most, as long as a reading is kept, and not for a folder that was made since. A folder that no reading ever read stays "not known". Containers and Docker's own counts are not asked while the computer is short, so they have no line then.

**The first minute.** The first line comes 10 seconds after the start, and the first reading of the disk within a minute. Until then:

```
$ caretaker
Nothing is measured yet. The service began at 14:02:10, and its first line comes at 14:02:20.
```

**When the service does not run,** the last line is shown and called old, and it exits with 1:

```
$ caretaker
The service has written nothing since 11:07. This is old. `caretaker check` says what is wrong.
Attic, the minute to 11:07: …
```

**Refused,** with 2: `caretaker --lsat 1h` prints "I do not know --lsat. caretaker --help lists what I know." An unknown computer: "No computer Atic in the settings. There are: Attic." One that does not answer ends with 1: "Attic does not answer at https://attic.example.net."

**The past of another computer** is made there: the mean of the time comes back, never the lines it is made of. Who may ask, and whether names are told, is the same as for now. It is bounded, because it costs the computer that is asked:

- up to a day, because what is read for it leaves the service larger: about 6 MB after 8 hours of a busy Mac, 13 after a day, 34 after two;
- one question at a time, and after each a rest 49 times as long as the answer took, a minute at most, so that this stays at about 2 % of a core. The same question within the same minute gets the same answer and costs nothing;
- at most 200 lines, those that took the most. What is beyond is with the smaller ones, also with `--by project`. A line with a figure that is not known always stays.

```
$ caretaker --last 8h --on Attic
Attic, the last 8 h, of which 7 h 52 min were measured: 6.3 of 14 cores, …
```

With 1 it answers "Attic runs an earlier Caretaker, which tells only of now. Its past can be asked for once it is updated there." and "Attic has just been asked for its past. Ask again in 12 s." With 2: "--last goes up to 1d together with --on. caretaker --help lists what I know."

### Jobs beside the queue's record

Where the queue Engine Room is, two programs measure the processor time of its jobs: the queue, from a job's start to its end, and Caretaker, from one line to the next. `caretaker queue` puts them beside each other. A project that is over a fifth apart shows a fault of one of the two. Nothing is steered by it: it writes to nobody, `caretaker check` and the door say nothing of it, and no schedule runs it.

```
$ caretaker queue --last 7d
Attic, the jobs of the last 7 d that ran on it: processor time in core-seconds, by Caretaker and by the queue.

JOBS  CARETAKER      QUEUE  DIFFERENCE  ONLY CARETAKER  ONLY QUEUE  PROJECT
  12       3851       3888        -1 %               0           1  alice/films
   3        329        900     -63 % !               0           0  alice/garden
   0  not known  not known   not known               1           0  no project
  15       4180       4788       -13 %               1           1  all

! More than a fifth apart: one of the two meters is wrong there.
Counted are the jobs that both saw and that ran over a minute. Both saw these too: 4 that ran a minute or less, 1 with a figure that is not known.
In the record, matched with nothing: 2 runs without an id, from a queue before 0.11.0, and 3 lines without a name.
```

`--last` goes up to `60d` and is `7d` when left out. The last line of the table sums the counted jobs.

**Which jobs are the same.** By the id of the run, which the queue's programs carry and which `lease report --json --since` says of each run since Engine Room 0.11.0. Never by time or project. The queue's processor time is that of a job's last run, so an earlier try has none. A run without an id is matched with nothing.

**Which runs count.** Only those on this computer. The queue's name for it is the one under which the record lists the runs that Caretaker saw here. While none matches, that name is not known, and so is what the queue saw alone. A job counts when its run ended within the time, lasted over a minute by the record's two moments, and both sides have a figure. `only Caretaker` is a run that Caretaker's lines show and the record does not name, of any length, without those that the newest minute still shows and those seen last before the record's first run with an id, which may be there without one. `only queue` is a run here of over a minute that Caretaker's lines do not show. The project is Caretaker's, and the record's where Caretaker has none; capitals make no other project. Work that the record lists as numbers without a name stays without one.

**How Caretaker's figure is made.** The cores of the job's line times the seconds that the line measured, summed over its lines: the minutes of the last two days, the hours before them. An hour's line holds the mean over the seconds that were measured in it, so this product is the hour's sum, also across hours and a sleep. The cores are kept to three places, so an hour can be 2 core-seconds off. The hours say neither when in them a job began nor how long it ran, which is why the minute is taken from the record. A figure that was not known in one line of a job leaves the job's not known.

**How far apart is normal.** Caretaker is a little low. It does not see what a job did after its last look, up to 5 seconds, nor a short program that came and went between two looks with nobody waiting for it, and a container's clock is asked once a minute. A first comparison by hand, mostly before 0.8.0 mended the lost time of jobs that end within the minute, found Caretaker's figure to be this part of the queue's: 0.91 to 0.99 for jobs of 5 minutes or more, 0.53 to 0.98 for 1 to 4 minutes, and as little as 0.16 for half a minute. So short jobs are not counted, and a sum over a project is judged, not one job.

**When it cannot.** Each is one sentence and ends with 1: "`lease` is not on this computer, so there is no record of a queue to compare with." · "The queue did not give its record: `lease report --json` failed or took over 30 s. A queue before 0.11.0 may not know it." · "The record of the queue names no run by its id. That needs Engine Room 0.11.0, and jobs that ran since." With nothing in the record it says "The record of the queue has no job of the last 7 d." and ends with 0.

### Whether it works

```
$ caretaker check
Caretaker 0.12.1 works on Attic. Last minute 14:32, disk 14:05. Its own program takes 0.7 % of a core and 66 MB.
Switched off: writing to the agent.
```

It ends with 0. When something does not work, it ends with 1 and says each thing in one sentence, with what to do:

| What does not work | What it says |
|---|---|
| the service | The service does not run. `systemctl --user status caretaker` says why. |
| looks | The service runs, but has written no line since 11:07. |
| settings | settings.json: `limits.core` is no setting. The settings from before 14:20 hold. |
| memory or processor | How much memory the programs hold is not known: python3 is not there. |
| disk | The disk was last read at 09:05. |
| `/state` | Nobody can ask for /state: `answers` says what to ask, but there is no door. Set `door`, or empty `answers`. |
| the next in line | Nobody can be told on this computer: set `then`, or switch `tell.next` off. |
| a word on its way | "Desk" has not been reached since 14:40: no open T3 thread has that title. |
| tidying | config/tidy.json cannot be read, so nothing is removed. · T3 has not answered since 13:20, so no working copy and no scratch goes. |
| jobs | systemd has not answered since 13:20. What runs by itself is not looked after. |
| elsewhere | A word for the next in line has waited since 14:40, and no computer asked for it. |

A word that waits for another computer (`"elsewhere"`) is something that does not work only while no computer has ever asked. After that the one that asks is away, and it is only said.

It also says, and still ends with 0: what is switched off; what Caretaker's own program took over the last hour, and when that is over its limit of part 10; which other computer does not answer, with since when; that a word waits since an hour while nobody has asked for it since another; and "Notes cannot reach codex: its hook has not run yet. With the plugin installed, it runs after the first command of a new conversation; in Codex allow it under /hooks." And: "The door answers no other computer: set `for`, the addresses that may ask." And: "What Builder takes is not shown as its own: no program here is called VM Box, as `machines` says." And: "t3 on Builder has not answered once since 14:05 at https://builder.example.net: its certificate is not accepted."

## 5. Writing to the agent

One **matter** is one conversation and one thing. Only what the agent itself runs counts, no job and nothing measured in a virtual machine, because the Caretaker there writes about that.

| Thing | It begins, after a whole minute | It is over, after 3 minutes in a row |
|---|---|---|
| processor | it uses over 3 cores | it uses 3 or fewer |
| memory | it holds over 4 GB while under 10 % is left | it holds 4 GB or less, or 15 % is left |
| disk | under 40 GB are free, and its folders grew by over 5 GB since 45 GB were last free, or since the oldest reading kept when they never were | 45 GB are free, or they grew by 5 GB or less |

| Then | What happens |
|---|---|
| at once | A note waits for the agent. |
| the agent runs its next command | The agent reads the note. |
| 10 minutes later it is not over, read or not | The next in line hears it, once. Of the disk they hear in the word about the computer's disk, which names the conversations ([part 9 there](tidying-and-jobs.md)). |
| it is over before the note was read | The note is taken back. |
| it is over, and the next in line heard of it | The next in line hears that too, once. |
| it comes back within 6 hours of a note that was read | The same matter: no second note. The next in line hears it after 10 minutes, unless they have heard of it already. |
| it comes back after a note that was taken back unread | A new matter, with a new note. |
| it still lasts 6 hours after a note that was read | The agent gets a new note. The next in line does not hear again. |

The limits stand in the settings. The end of a shortage is 5 points or 5 GB above its limit, so that a figure that swings about the limit is one matter.

Minutes in which the figure is not known, or the computer slept, count for neither side. A conversation that is known only by its folder has no matter of the disk, because nobody knows who wrote there.

**A note is true when it is read.** While the matter lasts, the note is written anew every minute with the figures of that minute. In a minute under the limit it is left as it is. The hook hands over only a note younger than 3 minutes. So neither a service that stands nor a computer that just woke brings old news. A finished conversation is not woken.

### The words

The note, for each of the three:

> Caretaker: since 14:29 this conversation has used 6.2 processor cores (the limit is 3). Most of it: node test/run.mjs. End what you started and no longer need, and run fewer things at once. Hand heavy work to `lease` (see `lease help`).

> Caretaker: since 14:29 this conversation has held 7.1 GB of memory while the computer has 6 % left (the limit is 4 GB with under 10 % left). Most of it: python3 load.py. End what you started and no longer need, and run fewer things at once.

When files in memory are the larger part, its end is:

> 4.2 GB of it are files in folders that lie in memory, such as /tmp. Remove those you made and no longer need.

> Caretaker: the folders of this conversation grew by 11.0 GB since the disk last had 45 GB free (or: since 1 May 09:00), and 31 GB are free now (the limit is 5 GB with under 40 GB free). The folder that grew most: ~/trees/films/order. Remove files you made and no longer need.

The sentence about `lease` stands there only where that command is. Two matters of one conversation come in one note, a line for each.

For the next in line:

> Caretaker, a program, at 14:40: since 14:29 “Films in order” (claude, alice/films) has used 6.2 processor cores (the limit is 3). Most of it: node test/run.mjs. Its agent was written to at 14:30 and has read it. It did not help.

In place of the last two sentences, where that is so: "Its agent was written to at 14:30 and has not read it yet." · "It ended after the note of 14:30 and came back." · "No note can reach its agent." · "Its agent was not written to, because that is switched off."

> Caretaker, a program, at 14:55: “Films in order” has been under the processor limit since 14:52. It is over.

The hour is that of the figures, because a word may wait for a while; when it is not of today, the day stands before it, "on 2 May at 14:40". The agent named is the outermost one of the conversation, never one that its work started. Titles and names of programs are other people's text: one line, no control characters, at most 120 characters.

### Who is next in line

`then` in the settings:

- nothing: a notification of the system;
- `{"thread": "Desk"}`: the newest T3 thread of exactly that title that is not settled, looked up anew each time. While it waits for a person's answer the word waits too, or T3 would take it for that answer;
- `{"command": "…"}`: a command that gets the text as its input;
- `"elsewhere"`: a person or a thread on another computer.

What did not arrive is tried again every minute, and after 10 minutes a notification of the system says it instead. When the matter is over before that, nobody is told.

**Elsewhere.** Nothing is sent there. The word waits here and stands in the answer of the door (part 7). The other computer names this one in `look_at`, asks once a minute, and passes on to its own `then` what it has not told yet: "Caretaker on Attic, a program, at 14:40: …". It remembers what it told. A matter that was over before it was told is not told. A word is taken away a day after its matter ended, and not before, however long nobody asks: a job in trouble, a disk under its limit or an agent that stands is kept as long as it lasts. What happened at one moment and lasts no longer is over when it is said. A computer that asks again hears all that is due in one message.

## 6. The plugin

It hands the note over after the agent's next command, in Claude Code, Codex, Copilot, Cursor and Antigravity, and writes the card of the session. Its skill tells an agent how to ask `caretaker`, and what to do with a note: end and remove only what it started or made itself. Where Caretaker is not installed it does nothing.

Codex runs a new hook only after somebody allows it under `/hooks`. Only Claude Code was tried so far.

## 7. Settings and the door

`config/settings.json`. Each line may be left out; these are the values then:

```json
{
  "name": "Attic",
  "measure": { "programs": true, "disk": true },
  "tell": { "agent": true, "next": true },
  "then": null,
  "limits": { "cores": 3, "memory_gb": 4, "memory_left_percent": 10, "disk_free_gb": 40, "disk_grown_gb": 5 },
  "folders": [],
  "container_label": "caretaker.conversation",
  "machines": {},
  "host": null,
  "look_at": {},
  "door": null,
  "answers": []
}
```

Beside these, `tell.jobs` and `tell.disk` are true, and `tidy` and `jobs` are as their page says.

`name` is the computer's own name when left out. `tell.agent` may also be a list, `["claude", "codex"]`: then only those are written to, `check` says nothing about the hooks of others, and a matter of another agent goes to the next in line, who reads that no note can reach it. The file is read every minute. When it is damaged, the settings from before hold; at a start with a damaged file Caretaker measures, tells nobody and opens no door.

`look_at` holds names and addresses, `{"Studio": "https://studio.example.net"}`, and `host` one address. `machines` also names the program on this computer in which the machine runs: `{"Builder": {"address": "https://builder.example.net", "program": "VM Host"}}`.

**The door** lets another computer ask. `"door": {"port": 4747, "names": false, "for": null}` answers on this computer's loopback address only: `GET /now` with the figures, `GET /past?last=8h` with their mean over a time, and `GET /next` with the words for the next in line. Only a computer that names this one in `look_at` asks `/next`, so only that counts as asked for. What brings it to a private network is somebody else's program, such as `tailscale serve`. A private network often holds computers of other people too, so `for` names the ones that may ask, by their addresses: `"for": ["192.0.2.7", "2001:db8::7"]`. Everybody else gets 404, as for a door that is not there; without `for` that is everybody but this computer. The address is the last one in `X-Forwarded-For`, which that program writes; what stands before it came from the caller. A call without that header comes from this computer itself, or from a machine or container that reaches its loopback address, and is answered, but not when a web page may have made it: one with an `Origin`, or with a `Host` that somebody could own on the internet. An address, a name without a dot, and one that ends in `.local`, `.internal`, `.localhost` or `.home.arpa` are nobody's to own. So the program in front has to write it, as `tailscale serve` does for http and https; one that only passes bytes on, such as a tunnel, would let everybody in. A computer that has two addresses may come with either: name both. It answers with the numbers and without titles, projects, folders and names of programs, an agent's too, until `names` is `true` and `for` says to whom; the words for the next in line then say "a conversation of claude". Every other request gets 404. A question that fails gets 500 without a reason, and the service goes on. Nothing but these questions, and the ones that `answers` names, is sent to another computer.

**Whether the person's programs still answer.** A queue for heavy commands on this computer slows itself down when they do not. Caretaker sees, the queue decides. For that the door also has `GET /state`, short and out of memory, which a program may ask every 10 seconds. What is asked stands in `answers`:

```json
"answers": [{"what": "t3", "address": "http://127.0.0.1:3773"},
            {"what": "t3", "on": "Builder", "address": "https://builder.example.net"}]
```

`what` and `on` are only names that come back in the answer; `on` is the computer, left out for this one. An address begins with `http://` or `https://` and holds no name and password. No address stands twice, and neither does a `what` on the same `on`. As installed the list is empty and nothing is asked, and without a door neither.

- **The question** is one `GET` every 10 seconds, over a new connection, with a limit of 5 seconds. Any answer of HTTP counts, a 401 or a 404 too, but for two kinds: 502, 503 and 504, which a program in front, such as `tailscale serve`, says at once when the one behind it is dead, and a redirect, which says only that something else is asked for. It is not followed. The connection is closed as soon as the head of the answer is there. All addresses are asked at once, each again only when its question before has ended.
- **The address has to reach the program itself.** A sign-in page or a cached page in front of it answers for it, and would hide its silence.
- **When none comes,** `since` is the hour of the first question without an answer, and `why` says what is known:

| `why` | When |
|---|---|
| `late` | Something took the question and gave no answer in 5 seconds. Said only when the question was handed over within the first second, so that it really had the time; with https that is after both sides agreed on the key. On this computer (`localhost`, `127.…`, `[::1]`) also when no connection was made in time, because no way can be lost there. |
| `refused` | Nobody listens there. |
| `gone` | There is no such name, or no way there. |
| `null` | It cannot be told: the connection was not made in time, or it broke, or the certificate is not accepted, or what came was no HTTP, a redirect, or 502, 503 or 504. A machine that is off and one that is choked look the same then. |

- **`late` lasts while nothing better is known.** A program that hangs soon takes no new connection either. So when an address was `late` and now no connection is made in time, it stays `late`, for 10 minutes at most after it was last seen to be; then it is `null`, because a machine that was switched off must not brake anybody for hours. An answer, `refused` or `gone` ends it at once.
- **Two beginnings.** `since` answers "how long has it given no answer?", whatever the reason was. `why_since` answers "how long has it been like this?": since when the present `why` holds. A program that was off for two hours and now hangs has a `since` of two hours ago and a `why_since` of now. Whoever brakes on `late` goes by `why_since`. A `late` that is kept runs on.

- **A sleep of the computer** is nobody's silence. After one, all that was known is forgotten and a question that was on its way does not count. The next one is asked 10 seconds later, when programs and network are there again, and a silence begins anew with it. The same holds when the time of day jumps by more than 5 seconds and the computer's own clock saw nothing of it, as when a machine stood still with its host or somebody set the time. When a Mac cannot say in time whether it slept, it did not: that happens on a choked one, and just then a silence must not be forgotten.
- **What is old is not told.** An answer older than 60 seconds, as right after a sleep, comes with its `at` and `null` in the rest.
- **The person.** On a Mac `person` holds three things, read every 5 seconds and never told when older than 10. What cannot be read is `null`, and while somebody else is signed in at the screen all three are. Never which key, and never which program. On Linux `person` is `null`.

| Field | What it says |
|---|---|
| `idle_seconds` | since the last key or movement of the mouse |
| `locked` | whether the screen is locked |
| `display_held` | whether some program keeps the display from sleeping, as a film or a video call does: `PreventUserIdleDisplaySleep` or `NoDisplaySleepAssertion`. What keeps only the computer awake, as `caffeinate -i` does, does not count, and neither does what macOS holds itself (`InternalPreventDisplaySleep`) |

- **What they miss, and where they err.** Clicks that a program posts set the idle time back, so an agent that clicks looks like a person. That is a mistake to the safe side, and a locked screen means nobody. A program that keeps the display on for its own ends day and night looks like a person too. Somebody who works on this computer over screen sharing is not seen. Whether the microphone is in use is not asked, because asking the system makes it consult the permission service; so a call with sound alone, in which nobody touches anything, is a known gap: it looks like nobody there.
- **What never answered** in the 10 minutes or more since the service began or the setting changed is named by `caretaker check`, with the reason where one is known.
- **Who takes what now.** `use` holds the processor, in cores, and the memory, in bytes, of five kinds. It is for people to read: the queue steers by none of it.

| In `use` | What stands in it |
|---|---|
| `jobs` | jobs of the queue, also those that an agent handed in |
| `agents` | what conversations run outside the queue, and a container whose label names a conversation |
| `person` | the person's programs: everything else that nothing says an agent began, also what a person types in a terminal of a thread, and Caretaker itself. On Linux it is what runs in `user.slice`, so programs of other people who are signed in are in it. On a Mac it is all that the person's account runs, Apple's own helpers included |
| `system` | on Linux the kernel's threads, `init.scope` and `system.slice`, so also a service of the system that somebody set up for themselves. What else stands outside every group, as all does on a Linux without them, is in `unknown`. On a Mac `null`: the figures of other accounts, which most of the system runs as, cannot be read |
| `unknown` | what the computer uses less the four above |

- **A container or a virtual machine** is a job's or a conversation's where part 2 says so: the label of the queue or `container_label`, or the conversation or job that asked for the machine. All other containers, also one of a project, and all other virtual machines are in `unknown`, because nothing says whose they are. That holds too for a machine of an application that no agent works below, where the minute's line stands under the application's name, and for every program of an application named under `machines`: what runs inside is split only in the line of the minute, from what that machine said, and it is older than these sums may be. Containers are asked once a minute, so one that is newer is in `unknown` until then.
- **Together** they are what the computer uses. Two things break that: memory that several programs share is counted with each, so the four can be more than the computer says and `unknown` is then 0, and on a Mac footprints count packed parts at full size. On a Mac `unknown` is large, because it holds the system.
- **How fresh.** They come from the looks at the programs, so `cpu` is the mean since the look before, a few seconds. `at` is the time of the look. Older than 30 seconds every figure is `null`, and before the first look `use` is `null`. After a sleep, and in the first look, `cpu` is `null`. With `measure.programs` off no look comes between the minutes, so the figures are mostly `null`. Without a door nothing is summed.
- **Who may ask:** this computer alone. A call with `X-Forwarded-For` gets 404, also from an address in `for`. So does one with an `Origin`, which a web page sends, and one whose `Host` is not `127.0.0.1`, `localhost` or `[::1]` with the port of the door, as from a web page whose name was led to this computer. Who can still ask: other accounts of this computer, containers that reach its loopback address, and whoever comes through a plain tunnel and writes such a `Host`. `names` changes nothing. No title, project or program of a conversation is in it.
- **Nothing to steer by.** The queue measures processor and memory itself, and two that steer by different figures would work against each other. `use` is here only because it names whose the figures are, which the queue cannot tell, for a person to read.

**What it costs,** measured with two addresses, one of them silent, over two minutes each: Caretaker's own program took 0.092 % of a core with it and 0.083 % without on Linux, 0.150 % and 0.125 % on a Mac. A question to an address takes about 0.2 ms of processor, both ends counted. Reading the person takes 0.04 ms of the helper that runs on a Mac anyway. No program is started for a question, and what was found is not written to the disk; only when the list of what never answered changes, one small file is. On a Mac `sysctl` is started when a wait or a question ends seconds late, to ask whether the computer slept. The sums of `use`, with a door set, took Caretaker's own program from 0.78 % of a core to 0.90 % on Linux with about 300 programs, over five minutes side by side, and no memory that could be seen. Most of it is reading each program's memory between the minutes. On a Mac with about 900 programs, counting and summing took 0.9 ms of processor at a look, and asking whether the display is held 0.05 ms more of the helper every 5 seconds.

## Away

A virtual machine, its Docker or another computer may be switched off for hours or weeks. That is a quiet state, however long it lasts: it is left alone and never woken, no agent and nobody next in line hears of it, no job fails for it, and `caretaker check` ends with 0 and only names it. When it is back, everything goes on by itself. What it has to say then is what still lasts, never a pile of what passed.

- **Asked beside the looks.** A computer in `look_at`, `machines` or `host` that did not answer is asked again each minute, and no look waits for it. Its answer counts from the minute after the first one.
- **An address belongs to its computer.** What stands in `look_at`, `machines` and `host` has to lead to that computer itself, not to a port or a proxy of the computer that carries it. A proxy that stays on while the computer behind it is off answers for it, and that reads as a computer that is on with its Caretaker down (part 10 of [the second page](tidying-and-jobs.md)).
- **The same from the other side.** A computer that slept or was off for days has no late job when it wakes, because only the minutes that were measured count, and what it could not hear meanwhile is nobody's silence.
- **One that is on and shuts the door is something else** (part 10 of [the second page](tidying-and-jobs.md)): its Caretaker is down.

## 8. The forms

`data/minutes/<day>.jsonl`, one line a minute; `data/hours/<month>.jsonl`, the same form for an hour. `at` is the end, `seconds` what was measured of it. The answer of `--json` and of `/now` is `{"form":1,"minute":…,"disk":…}`, that of `/next` `{"form":1,"next":[{"id","at","text","over"}]}`, that of `/state` stands below, with `null` for what is not there yet; with `--last` the minute is the mean. `/past` answers in the form of `/now`, or `{"form":1,"wait":12}` with the seconds to wait. `--by project --json` gives `{"form":1,"at":…,"seconds":…,"projects":[{"project","cpu","memory","disk"}]}`.

```
{"at":"2030-05-02T12:32:00.000Z","seconds":60,
 "computer":{"name":"Attic","cores":14,"cpu":9.6,"memory":51539607552,"memory_used":29098403430,
   "memory_free":23622320128,"memory_left":40802189312,"disk":493921239040,"disk_free":65498251264,"machine":false,"host":null},
 "takers":[{"kind":"conversation","on":null,"conversation":"5f0c…","run":null,"title":"Films in order",
   "agent":"claude","project":"alice/films","folder":"/home/alice/trees/films/order",
   "cpu":4.2,"memory":6764573491,"memory_files":1932735283,"programs":21,"most":"node test/run.mjs"}]}
```

`shared` of a computer is `{"cpu","memory_used"}` of all that run in the same Linux as this machine, itself included, and `null` where it shares its Linux with nobody or that is not known. A taker of the kind `machine` has three forms: `on` alone is what else that machine uses; `title` alone, a program, is what others in its Linux use; both are the rest of the program beside what those machines said. `part` says which it is, also where no names are told: `own`, `others`, `rest`, or `rest and others` for a rest that holds the others because nobody told of them. A line of an earlier version has none, and its rest is `rest and others`. `nameless` is on the line of a machine that tells no names. In a mean `memory_free_seconds` stands beside `memory_free` when that was measured for a part of the time only.

Without names `title`, `agent`, `project`, `folder` and `most` are `null`, a conversation is a hash, another machine is "machine 1", numbered anew in each answer, and the `name` of the host is `null`. The computer's own name stays. Only fields that are named for it go out.

A place may also be of the kind `swap`, `images`, `volumes` or `build cache`. The last three are Docker's own count and are in no sum. `file` is the largest file over 100 MB that came since the reading before: `{"file":"~/…/take-2.mov","bytes":…}` or `null`. A file named in `folders`, such as the disk of a virtual machine, counts by its own record and is not opened.

`data/disk.json` is the last reading and `data/disk/<month>.jsonl` all of them. A place that `data/disk.json` and `--json` leave without bytes because the computer is short has `"last":{"bytes":…,"at":"…"}` when a kept reading read it; `bytes` stays `null`. The monthly files have no `last`:

```
{"at":"…","total":493921239040,"free":65498251264,"places":[{"folder":"/home/alice/code/films","kind":"repository",
  "in":"disk","project":"alice/films","conversation":null,"bytes":44238012416,"why_not":null}]}
```

`born` of a place is when its folder was made, in seconds, or `null` where the disk does not tell; then it counts as not made since. The `folder` of a place is `null` for a container in which no repository is mounted, and for the one place that says that Docker does not answer. `machine` is `null` when that could not be found out. The `title` of a program, a container or a machine is its name, and `programs` of the smaller ones is how many lines were folded.

`/state` lies in no file. `data/unanswered.json` holds what never answered, for `check`. `answers` has one entry for each of the settings, in their order; one that was not asked yet has `null` in `at` and in all that follows, and with nothing to ask the list is empty. `person` is `null` where the computer does not tell of it, and until it was first read. `use` is `null` until the first look. An example of each case is in `test/saved/state/`:

```
{"form":1,"at":"2030-05-02T12:32:05.000Z","answers":[
   {"what":"t3","on":null,"at":"2030-05-02T12:32:01.000Z","ms":41,"since":null,"why":null,"why_since":null},
   {"what":"t3","on":"Builder","at":"2030-05-02T12:32:01.000Z","ms":null,"since":"2030-05-02T12:31:21.000Z","why":"late","why_since":"2030-05-02T12:31:21.000Z"}],
 "person":{"at":"2030-05-02T12:32:03.000Z","idle_seconds":12,"locked":false,"display_held":false},
 "use":{"at":"2030-05-02T12:32:02.000Z",
   "jobs":{"cpu":8.0,"memory":6442450944},"agents":{"cpu":1.2,"memory":3221225472},"person":{"cpu":0.6,"memory":9663676416},
   "system":{"cpu":null,"memory":null},"unknown":{"cpu":1.1,"memory":8589934592}}}
```

No older data exists. Later versions only add fields. A line that cannot be read, or is no line of this form, is left out and stays in its file.

## 9. Setting it up and taking it off

```
$ install/up
Caretaker 0.12.1 is in ~/.oma/caretaker/program, and its command is ~/.local/bin/caretaker.
Caretaker 0.12.1 works on Attic. Last minute 14:02, disk 14:03. Its own program takes 0.7 % of a core and 66 MB.
```

It runs from any folder. A second time it brings the newer version and leaves `config` and `data`. It waits until the service it has started has written its first line, prints what `caretaker check` says, and ends with 0, also when `check` finds something that no installation mends, such as a job in trouble. When no line comes it ends with 1 and says why. `install/check` runs `check`, with its code. It asks nothing and needs no administrator and no secret. Without what part 1 needs it says so, changes nothing and ends with 1. It keeps the path of the Node it found; when that Node is gone one day, the command says: "The Node that Caretaker runs on is gone from ~/tools/node. Run install/up again."

While a timer, an agent of launchd or the person's cron starts a job through `caretaker run`, `install/off` changes nothing, names those jobs and ends with 1, because they would stop with it.

`install/off` stops the service and removes it, the command, `program`, `cache` the notes that wait and the ceilings of programs that Caretaker set. It says: "Caretaker is off. Its settings and what it measured stay in ~/.oma/caretaker." The agent's own program adds and removes the plugin.

## 10. When something goes wrong

| What | What Caretaker does |
|---|---|
| Docker or the queue is not installed, or Docker does not run | It has nothing to say, and nobody hears of it. |
| Docker, the queue, T3 or another computer does not answer | Waits 10 seconds at most, once a minute. The minute goes on; what it would have said is "not known". |
| The computer is overloaded | Looks come later, and each line says how many seconds it holds. The disk is not read while the load is over 4 for each core or under 10 % of memory is left; it is tried again after 10 minutes. |
| The disk is full | The line is lost, not half written. Notes and what was told are written whole or not at all. |
| Caretaker falls | The system starts it again, and it knows what it told whom. If it fell while telling, `then.command` may get a word twice and a notification may show twice; a T3 thread is asked first whether it has it. |
| A file of what it remembers is damaged or of another form | The service goes on. What "none" means for each file is the table below. |

A file that is put aside keeps its name with `.damaged-<time>` added. **A word twice is better than a word never said:** after what was told is lost, what still lasts may be told once more, and a matter that begins then is told as ever.

| File, below `data/` | What "none" means | The side it falls to |
|---|---|---|
| `matters.json`, `computer-matters.json`, `agent-matters.json`, `pause-notes.json`, `heard-elsewhere.json` | put aside | what still lasts may be told once more, and a conversation may get one note again. A word that waited from before such a loss goes when it is a day old |
| `delivery.json` | put aside | for a day, a thread is asked whether it has a word before the word is sent |
| `held.json` | put aside | its words are not sent; `check` names the file that keeps them |
| `jobs/memory.json` | put aside | jobs are judged anew. No end is told of one that cannot be known anew yet: for 20 minutes of a program that is down or falls, for 6 hours 10 minutes of a job that is late or never ran |
| `jobs/read.json` | put aside | the log is read again from its beginning |
| `jobs/off.json` | put aside | nothing is switched off, so a job that the person had switched off may be told once. `check` says for a day that the file was lost |
| `next/*.json` | put aside | that waiting word is not handed out |
| `asked` | put aside | the person counts as never having asked, so `check` may name words that wait |
| `agents.json` | none | no row and no standing agent until the next look, which writes it anew |
| `ended.json` | none | the 30 days until the card of an ended program goes begin anew |
| `ceilings.json` | put aside | no ceiling is taken as ours: one that stands stays until the next start of the computer. `check` names the file for a day and says so |
| `away.json` | none | since when a computer is away begins anew |
| `disk.json` | none | no reading, until the next |
| `pause.json`, a line of `pauses/`, `unanswered.json` | none | nothing to name |
| `tidy/list.json` | none | no list, until the next round; nothing is removed by it |
| `tidy/seen.json` | none | everything is counted anew. A queue counts as having been here, so a silent one keeps things; where the command `lease` is not there and rounds have covered 2 days without one, it was never here. Only a file that is not there is a fresh start |

A file that is well formed and empty, such as `{}` in `ceilings.json`, is believed.

**What it costs:** Caretaker's own program stays under 4 % of one core and under 150 MB with 20 conversations. Measured on Linux: about 0.8 % when the computer is quiet, and 1.9 to 2.6 % over an hour with several hundred programs. With the door asked for the past once a minute it took 0.12 % of a core more for 8 hours and 0.23 % more for a day, and 1 MB more memory, over a day of 4 MB. The short programs it starts, such as git and python3, come on top while they run: they are in neither the limit nor the figure of `check`.

## 11. How one sees that it works

First on an invented computer, where an agent plays a whole day by hand (architecture, part 6). Then on Linux, then on a Mac:

1. `caretaker` shows a conversation that runs four busy programs with about 4 cores and its title. The sum of all lines is the first line of the answer.
2. Within two minutes that agent reads the note after a command, once. After the programs end, nobody hears more.
3. Left running, the next in line hears it 10 minutes after the note, and once that it is over.
4. A job of the queue as heavy as that stands in a line of its own, and nobody is written to.
5. The same without T3: the agent's program and what it started are one conversation, and the note arrives.
6. After an hour of sleep, `--last 2h` says that one hour was measured, and no note from before arrives.
7. The host shows the conversations of its machine, and a second computer hears what waits for it.

## 12. What is known about a Mac

Found out on one Mac with macOS 27:

- `python3` reads the memory and time of the person's programs without a password, and other people's not. The time comes in ticks, which the timebase turns into seconds.
- `sysctl` tells the share of memory left (`kern.memorystatus_level`).
- All virtual machines of one program are one program in the list.
- The reading of the disk counts a clone and a hard link once, where `du` counts the clone again.
- The system's registry (`IOKit`) says how long nobody touched anything (`HIDIdleTime`), whose session is on the screen and whether it is locked. It answers in a quarter of a millisecond, also to a program that has no session of its own, and the log of the permission service (`tccd`) has no line about the program that asked. Tried on two Macs, both with a locked screen. The calls of the window server do not do: `CGSessionCopyCurrentDictionary` gave nothing to a program of the queue, and `CGEventSourceSecondsSinceLastEventType` made the window server ask the permission service.

- `IOPMCopyAssertionsStatus` of IOKit says in 0.14 ms which kinds of holds on sleep stand, without a name of a program. Seen with a locked screen and no film: no hold on the display.
- The registry seems to keep for a keyboard and a trackpad by itself how long ago its last report came (`IOHIDEventDriver`, `DebugState`, `LastReportTime`, in nanoseconds), and telling it raised nothing. On one Mac the trackpad's stayed within 0.1 s of `HIDIdleTime` over four readings and an untouched keyboard's showed the time since the start; on another the keyboard's was 5 s older than `HIDIdleTime`. Not proved: that a click a program posts leaves it alone, that an external or a wireless device tells it, and what set `HIDIdleTime` back those 5 s. Nothing uses it, and Apple documents none of it.

Believed, not tried: that a program that keeps the display on is told by those two names. Believed, not tried: that an open screen is told as `IOConsoleLocked` with a no; anything else is `null`. That a Mac may ask the person about the local network when `answers` or `look_at` names an address there; this computer's own address and a private network such as a tailnet are none. That the last sleep and wake stand in `kern.sleeptime` and `kern.waketime`; they were zero on a Mac that had not slept. That containers are inside the program of the virtual machines. That no window appears: nobody watched the screen.
