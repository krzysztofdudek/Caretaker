# Caretaker: tidying, and the log of what runs by itself

The second piece. **The log of jobs is built (parts 6 to 9); of tidying the list, the round, the yes and what the word about the disk says of them are built;** whoever builds a part takes this sentence back to what is left. The whole: [design.md](design.md). How it is put together: [architecture.md](architecture.md), part 8.

1. **Tidying:** finished working copies, old temporary files and the like go by themselves, after the person's yes. What may be needed stays.
2. **The log of jobs:** what runs by itself, what failed, what stopped. One word when something breaks, one when it is over.

Each can be switched off. Neither needs T3, a queue or Docker.

# Tidying

## 1. The yes

**Until the person says yes, nothing is removed.** From the first hour the service only makes the list, and anybody may read it:

```
$ caretaker tidy
Attic, the list of 14:20. Nothing is removed: nobody has switched it on. This would go, about 16.8 GB:

    FREES  KIND       WHAT
   9.1 GB  copies     ~/trees/films/order: merged into origin/main, untouched for 6 days
   4.2 GB  scratch    38 folders of ended sessions
   2.0 GB  caches     412 packages of npm, the longest unused
   1.3 GB  temporary  /tmp/render-1 and 11 more, untouched for a day
   0.2 GB  versions   2 servers of VS Code, a newer one is there
not known  docker     3 images that no container uses, 2 of them built here, or not known

These stay:
   copies     2 with changes that are not committed · 1 that a program is in
   scratch    1 with commits that are nowhere else
   docker     garden-data, a volume: volumes never go
`caretaker tidy --all` names each one.

`caretaker tidy on` lets all of it go but docker, and once an hour what becomes like it, without asking again.
A working copy takes with it what git ignores there, such as builds and .env.
Docker may hold the only copy of something: `caretaker tidy on docker` switches it on too.
```

| Typed | What it does |
|---|---|
| `caretaker tidy`, `--all`, `--json` | the last list; it changes nothing |
| `caretaker tidy on [kind …]` | the yes: all kinds but `docker`, or those named. Before there is a list it is refused: "There is no list yet. `caretaker tidy now` makes one within a minute, and without your yes it removes nothing. Look at it first: caretaker tidy." |
| `caretaker tidy off [kind …]` | takes it back, for all or for those named |
| `caretaker tidy now` | a round within a minute, not within the hour. Without a yes it only makes a new list. Before there is a list, `tidy` and `tidy on` name it |
| `caretaker tidy --last 7d` | what was removed |

The yes stands in `config/tidy.json`: `{"kinds":["copies","scratch"]}`. A kind that a later version adds is not in it and waits for a yes of its own. When the file is damaged nothing is removed, and `caretaker check` says so. An installer may write the file once its person said yes. The skill tells an agent to type `on` only when its person asked for exactly that.

## 2. When something goes

An entry goes only when **every** line of its kind is true. "In use" is part 3.

| Kind | What | It goes when |
|---|---|---|
| `copies` | a linked working copy of git, in a folder for such copies (part 5) | its commits are in the main branch. One whose branch is gone stays, because git then takes every file for a new one · git holds nothing in it that is only here (below) · nothing directly in its git folder and no file that git ignores there changed for 2 days, because a fresh branch looks merged and an `.env` or a note is in no commit · it is not in use |
| `temporary` | on Linux what this person has directly in `/tmp` | nothing in it changed for a day · it is no socket, and no name with checks of its own or that the system or a tool keeps there (`claude-<user>`, `systemd-*`, `tmux-*`, `ssh-*`, `snap*`, `.X11-unix` and its like, `.s.PGSQL*`, `tailscale*`, `devcontainercli-*`, `*.lock`, `*.pid`) · the line about repositories (below) · it is not in use |
| | on a Mac what lies directly in its temporary folders | the same, **and** its name is on the list: what automated browsers leave, and `temporary_names` in the settings. macOS and applications keep things there too, so the rest is only counted |
| | a plugin of Codex whose installation did not finish | nothing in it changed for a day · it is not in use |
| `scratch` | the folder of a session below `/tmp/claude-<user>` | nothing in it changed for a day, nor in the session's own record. Claude Code deletes old records; then the other lines decide · the session does not run · its T3 thread, if it had one, was settled, archived or deleted over a day ago · the line about repositories · it is not in use |
| `versions` | servers of VS Code, packages of Copilot | a newer one is there · it is not in use |
| `caches` | packages of npm | npm holds over 3 GB: the longest unused go, until it is 3 · no npm runs, in a container neither. What no entry of npm points at goes too, when it is over half a GB |
| | Docker's build cache | not used for 2 days · no image was built from it. With `builds_gb`, only what is over that size |
| `docker` | a dev container | its folder is gone, was in the home folder, and the folder above it is there · nothing needs it |
| | any other stopped container | it is in no compose project · it stopped, or was made and never started, over a day ago · nothing needs it |
| | a running container | for 12 hours nothing was in it but `sleep`, `tail -f /dev/null` and an init, and nobody entered it (below) · it is no dev container and in no compose project · nothing needs it |
| | the image of a dev container (`vsc-…`) | no container uses it · its name was given over an hour ago |
| | any other image, one without a name too | no container used it at any round or between two, for 2 days in all (below). A gap of over 100 minutes between two rounds, and a time in which Docker did not run, add nothing to them and do not begin them anew |

**The size** of what stays may be "not known": a look goes no further into a folder than it takes to see that it stays.

**Changed** means the later of two times: when the content changed, and when the entry was put there. An archive that was just unpacked has old dates inside, and is new.

**Only here.** Git calls a copy clean, and removes it without force, while it still holds work. So a copy stays while one of these holds:

- a file is changed or new, asked with `--untracked-files=all` whatever the settings say;
- a file carries `skip-worktree` or `assume-unchanged`, which hide its changes;
- a rebase, merge, cherry-pick, revert or bisect is under way;
- its own reflog names a commit that no ref has, nor the reflog of its branch, which stays when the copy goes;
- it is locked, or has submodules: git removes those only by force;
- a repository inside it, an ignored one too, breaks the next line.

**Repositories.** In every folder that would go, each repository is asked the same, and also for commits and stashes that are on no remote. A linked copy stays, and so does a repository that has linked copies.

Every warning of git means "not known", and the entry stays. The list names the reason: "not in main: work in progress, or merged by squash, which git cannot tell" · "has submodules" · "2 commits that only its reflog has".

**Only disks of this computer.** What lies on a network disk, or in a folder that another computer shares, is left out by all kinds: only the usual file systems of a disk or of memory are looked at. Docker is asked only through a socket of this computer, and its program is started only after that socket has taken a connection, each time anew. A Docker that does not run, or is reached another way, has nothing to tidy: that is no failed look.

**A volume never goes.** Nobody can tell what is in it. The list shows those that no container uses.

**A stopped dev container whose folder is there stays:** its work is not finished.

**Git's record of a copy whose folder is gone stays.** The copy may only have been moved, and would break without it. Git clears such records itself after some months.

**An image without a name** is one that a newer build or a newer pull took the name from, or that never had one. Newer programs of Docker list it only when asked for it, so it is asked for. The list says of it "an image without a name, built here or of unknown origin". One that has no tag and came from a registry, as one pulled by its digest, is listed under its name with the digest, and said to be "pinned by digest". It goes by the same 2 days. An image that another one is built on does not count by itself. It goes with the last one that is built on it, if Docker removes it then.

**Used between two rounds.** A round comes once an hour, and a job may run for minutes in between. The look that measures each minute asks Docker what runs, and that answer names the image of each container. It asks the same Docker as tidying: the chosen one, and where that one is not there, the person's own socket. It is written down, and an image that ran since the round before begins its 2 days anew. No program is started for this. Docker's own events are not used, because it keeps only the last 256. What is not known adds nothing: when the looks did not hear Docker for over 3 minutes while the computer was awake, before a sleep too, the time since the round before adds nothing to an image's days. While they do not hear it at all, no image goes by its days and no container with `tail` counts as asleep, and the list says "the time without use is not counted while Docker does not answer". When the clock went back, the count begins anew. The file in which the looks write it down is taken as none when it is damaged or of another form, and the next look writes it anew. Before a removal the looks have to be younger than 3 minutes. A container that lived between two looks and was removed at once is not seen.

**Asleep for 12 hours:** each round looks at the programs in the container and at the processor time it has used. Over 4 milliseconds between two rounds is somebody who came and went. Then the 12 hours begin anew, as after its restart or a gap of over 100 minutes between rounds. `tail -f /dev/null`, with exactly these words, waits too, but it wakes each second and so uses more than that in an hour. Where it runs, the processor time is read by the look of each minute instead: over 10 milliseconds for each minute passed is somebody who came. Three `tail`s take under 4 in a minute, and entering a container takes about 60. Just before such a container is removed, what it used since the last look is asked too. Minutes in which nobody looked begin the 12 hours anew. Where the processor time cannot be read, as on a Mac, it stays. This is the only thing that Caretaker ends.

**An image may be the only one.** Where Docker does not tell that it came from a registry, the list says "built here, or not known".

**Marked by somebody else.** What carries a label that begins with one of `leave_labels` belongs to a program that tidies for itself, and stays. `engine-room.` is there from the start.

## 3. In use

| Asked | What counts as use |
|---|---|
| this person's programs | one has its folder or an open file in the entry, or runs from it, or its command or what it has loaded names something in it. A socket or a pipe anywhere in the entry counts as use too, because nobody can see who listens |
| containers that run | one has the entry mounted, or a folder in it or above it. So a program of root in a container counts too. Every Docker known here is asked: the one of `DOCKER_HOST`, the chosen context, the other contexts of this computer in Docker's files, `/var/run/docker.sock` and the person's own, and what any of them tells counts. No container runs where Docker is not installed or all those sockets are absent or refuse. On a Mac a socket has to refuse twice, a moment apart, because a full line refuses too. On Linux containers run on when their Docker falls over: while the shim of one still runs that no answering Docker lists, the answer is missing. One that does not answer, or may not be asked, or a chosen one by `tcp://` or `ssh://`, is a missing answer |
| agents' sessions | one runs that belongs to the folder, or its record is younger than 2 days for a copy, 1 day for scratch |
| T3, where it is | a thread that is not settled, archived or deleted works in that folder. It has no program while it rests, and comes back to the same folder |
| the queue, where it is or once was, for a container | a job that waits or runs names it, or works in a folder that it has mounted |
| the folders a container has mounted | something in them changed within the hour |

**No look enters another disk or a network folder** that is mounted in what it looks at: an entry with such a mount stays. **Folders are compared by their real paths,** both sides with every link followed, because T3 and git may name one folder in two ways. A thread's folder that is gone counts by the path that is left of it. One that cannot be followed for another reason means: in use.

**An answer that is missing means: in use.** So does one that is cut short, such as a command that the queue shows only in part. A queue that was here once and is silent now counts as missing; when what was seen before cannot be read, one counts as having been here (design part 10). When T3 is there and cannot be read, no copy and no scratch goes in that round. The list says it: "stays: T3 does not answer".

Without a password, the kernel's programs and those of other users do not tell their folder, nor do a few of the person's own that the system hides. They do not count as a missing answer. It is missing when the list cannot be read, or not one program tells its folder.

## 4. A round

Once an hour, one round at a time, one thing at a time, with the lowest priority. The hour counts from the last round, as written down: a service that starts anew begins no new one, and a round that is due comes 5 minutes after its start.

1. **Not now?** A round that is due within an hour after the computer started or woke is put off until that hour is over, and written so once: "the computer started or woke within the hour". While the computer is as short as in part 10 of the design, the round is put off for 10 minutes. No round begins while a removal from before is under way, or while that is not known.
2. **Is the clock right?** After a jump of the time of day every age seems to have passed. Each round compares it with the time measured since the round before, sleep included. When they differ by over 10 minutes, or the computer was off for over 2 days, nothing goes until they agree again as before, or for 2 days of measured time.
3. **Look** at all kinds and write the list. A kind whose look fails removes nothing. The other kinds go on.
4. **Before each removal, everything that made it dead is asked again,** by itself, not from the list. What changed in between stays: "changed during this round". A round may remove a hundred things, so what one asking costs counts a hundred times: T3's threads are read once in it, and the sessions only of the open ones.
5. **What will go is written down, then it goes, then it is written that it went.** What was begun and has no end written, as after a power cut, is looked at again once no removal is under way: when it is gone, that is written, and when it is there, the list says "half removed on 2 May at 14:20, stays".
6. **The removal goes through the tool that owns the thing,** without force: `git worktree remove`, `docker rm`, `docker image rm`, `docker builder prune`, npm's own commands. Force goes only to a container that runs. Folders go with a program that follows no link and stays on its file system.
7. **Nothing cuts a removal,** no limit of time and no end of the service. So Docker has to give an answer within 10 seconds before one of its things begins to go; one that is silent is "Docker does not answer", and the thing stays. It runs beside the service, and a service that starts anew waits for it.
8. **After each one it rests** as long as the removal took. Deleting many files at once has made whole computers stand still.
9. After 10 minutes it begins nothing more, and the next round goes on.

**When it cannot,** as with files of another user, the entry stays and the list says why. It takes no other rights, and starts no container to get them.

**What it frees** is the free space after the round less that before. The figures in the list are estimates. Where Docker keeps whole copies of what images share (its drivers `native` and `btrfs`), its own count is up to ten times too high: there what Docker holds says "not known", stands in no sum, and the list says why. After a round, what really came free is known.

```
$ caretaker tidy --last 7d
Attic, the last 7 d: 41 things went in 9 rounds, and 17.9 GB more were free after them.

Thu 14:20    9.1 GB  copies     ~/trees/films/order: merged into origin/main. Back with: git -C ~/code/films worktree add ~/trees/films/order 4be1c07
Thu 14:20    4.2 GB  scratch    38 folders of ended sessions
```

Kept for 60 days. A round is a job of the log below, `caretaker-tidy`. It has failed when a look or a removal failed in a kind that is switched on, so a tidying that quietly does nothing is heard of. A Docker that stopped running is no failure, also in the middle of a look or a removal: what was begun is looked at anew in a later round, and the marks of what is half removed stay. A round that was put off shows as waiting (part 8). It is put off for its own reasons and never because something is away, so after a day of the computer being awake in which each round was put off it is in trouble, as a job that has not run. With `list: false` the job is switched off.

## 5. Settings of tidying

```json
"tidy": {
  "list": true,
  "copies_in": [],
  "temporary_names": [],
  "leave": [],
  "leave_labels": ["engine-room."],
  "npm_gb": 3,
  "builds_gb": null
}
```

- `list: false` switches off all of it.
- `copies_in` names folders for working copies, besides those that agents' programs use: `.claude/worktrees` in a repository that the last reading of the disk found, and `~/.t3/worktrees`. A copy anywhere else was put there by a person. It never goes.
- `temporary_names`: `films-*`. The star stands for the made-up end of a name, as `mktemp` and its like make it: 6, 8 or 10 letters, digits or `_`, and not small letters alone. So `films-aB3xY9` goes and `films-report`, which a person named, stays. The star has to be there.
- `leave` names folders in which nothing goes, whatever else is true, and what holds such a folder stays with it. When one of them cannot be followed, nothing goes at all.
- `builds_gb`: only the old build cache over that size goes. It does not hold where Docker counts shared parts several times (its drivers `native` and `btrfs`).

# The log of jobs

## 6. Putting a job into the log

`caretaker run <job> <every> -- <command>` stands before the command, in a timer, a crontab or a launchd agent:

```
0 3 * * *  ~/.local/bin/caretaker run backup 1d -- ~/bin/backup --all
```

It runs the command, writes one line when it begins and one when it ended, and ends with the command's own code. `<every>` is how often it should run, `5m`, `1h`, `1d`, or `-` for one that runs on an event. A job's name is letters, digits and dashes, 60 at most.

| Typed | What it does |
|---|---|
| `caretaker run --first <job> <every> -- <command>` | for whoever sets a timer: runs the job now if it never ran. When its program is not there it ends with 1, so that no timer is set for nothing |
| `caretaker report <job> <every> ok\|failed ["note"]` | a result that the job got without a command: an application, an agent on a schedule |
| `caretaker run --away <code> <job> <every> -- <command>` | when the command ends with that code, what it needs is away: the run is neither good nor failed, and its last line says why. 1 to 255, but not 126 or 127 |
| `caretaker report <job> <every> away "<why>"` | the same, without a command |

**Only the job knows that what it needs is away,** such as a disk or a machine that is switched off. Caretaker never guesses it. The wrapper still ends with the command's own code.

**The job comes first.** The wrapper needs neither the service nor Node, and when it cannot write its line, as on a full disk, the command runs all the same. It adds the usual folders of commands to the end of `PATH`, because cron and launchd give almost none.

What the job printed stays in `data/jobs/output/<job>.log`, the last run only and its last 5 MB. Once everything is through, that file is the end of the output, whole: a second copy of the stream is held in memory for it, the cutting is ended first, and a new file takes the old one's place. While the job runs the file is cut to its last half whenever it passes 5 MB, and what is written in the moment between copying and emptying is lost from it, or stands before the kept part; a line, "[caretaker: this output was shortened while the job ran; lines may be missing here]", says where. The same holds for good when something that outlives the command still holds its output, or when the wrapper itself is killed. The job's own writing waits for none of this. The last line it printed stands in the log. Neither ever stands in a message.

## 7. Jobs that nobody wrapped

Read once a minute, without a password:

| Where | What is known of it |
|---|---|
| systemd: the person's timers and services, and those of the computer that lie in `/etc` | when it ran, how it ended, when it is due, how often it was started |
| launchd: the person's agents, in `~/Library/LaunchAgents` | that it ran, because its count of runs went up, how it ended, whether it is up. When it ran before Caretaker's first look is not known |
| cron: the person's own table | only that it is set. Whether it ran is not known, until `caretaker run` stands before it |

What the system brought itself, in `/usr/lib` or `/System`, is left out, also when it is masked through `/etc`, and so is what a package or a snap laid into `/etc`. An answer that is empty or cannot be read is no answer, and what was known of that source before stands; only an empty crontab is an answer. A cron line that starts a runner, which takes its command after `--`, is shown with the runner and its first word, `cron: run-log backup`, and with nothing beyond that word. A wrapped job and its timer are one job, under the name in the wrapper.

```
$ caretaker jobs
Attic, 14:32: 2 of 8 jobs are in trouble.

STATE        JOB            EVERY  LAST RUN
failed       backup         1 d    today 03:00, code 1; since yesterday 03:00
down         garden-sync    always since 13:58
works        letters-fetch  5 m    14:30
waits        nightly-copy   1 d    today 04:00; since 2 May 04:00: Builder is off
works        caretaker-tidy 1 h    14:20
not run yet  photos-index   7 d    due Sunday 04:00
not known    cron: python3 count.py   put `caretaker run` before it
off          old-import     1 d    “until the move”, 2 May
```

It ends with 1 while one is in trouble. For a program, `caretaker jobs --json` gives `{"form":1,"at":…,"unasked":[…],"jobs":[…]}`, and with a job's name that one alone. Each job has `name`, `state` (the words of the table), `trouble`, `since` and `since_at_least`, `code`, `every` in seconds, `always`, `last` (`at`, `result`, `code`), `next` and `put_off` (why its last run was put off); moments are milliseconds since 1970, and what is not known is `null`. It ends with 0 when all was looked at and no job is in trouble, 1 when one is, and 2, with the reason on the error output, when the look cannot be trusted: nothing could be asked, a source that jobs are known from could not be (`systemd`, `cron`, `launchd`, or `log` for the wrapper's), looking is switched off, the service has not looked for 5 minutes, no job has that name, or the look failed. `caretaker jobs <job>` shows its last runs and where its output lies. `caretaker jobs today <job>` ends with 0 when the job ran well today, so a timer may try every hour for a job of once a day.

**A job counts only once it has run.** Until then it is "not run yet", never "works". A failure that is younger than part 8 allows is "failed once", a service that is down for a moment "not up"; neither counts as trouble.

## 8. In trouble

| State | When |
|---|---|
| failed | its last run failed, and it has gone without a good one for 75 minutes. One that mends itself with the next run is no news |
| cannot start | the same after 15 minutes, when its program is not there (code 126 or 127). The word says that, and nothing about what the job looks after |
| cut off | it began, never ended, and its program is gone: by its number, its start and the start of the computer, because numbers are used again. Counts as failed |
| late | more than two of its intervals and 10 minutes have passed, at least an hour, and the computer was awake for one and a half of them and 10 minutes, at least an hour. A run that is still under way is not late |
| never ran | its first time passed, and 75 minutes in which the computer was awake |
| down | a program that should always run is not up, for 20 minutes awake |
| falls | the same, but it was started 3 times or more within each 10 of those minutes |

**A job that waits** (`waits`) said at its last run that what it needs is away, or is a round of tidying that was put off. It is no trouble. So a start, a wake or a new start of the service makes no round late, however long it was before: the round that is due says that it waits (part 4). Saying so is a sign of life, only for as long as it goes on: the time until it is `late` is counted anew from the last time it said it, and a job that then says nothing more is late like any other. A trouble of `late` or `never ran` ends with it, and the next in line, who heard of it, hears that the job ran again and waits. A program that is down or falls again and again is judged as ever. It ends no older failure: a run that failed before it began to wait still stands, and becomes trouble when it would have (part 8), so that a tidying that fails and is then put off is heard of. In `--json` the state is `waits`, `since` is when it began to wait, and `put_off` says why. A run that a stop ended (TERM, INT, HUP or QUIT) is not put off, whatever its code; other signals end no run.

**A failure stands until a run has ended well.** While a timer's service runs again, or after the computer was started anew, the system says nothing of the run before. A program that should always run, and a job on an event, ends no run while it is well: a newer run that still goes after 5 minutes ends the matter. Where the system does not say when that run began, the 5 minutes are counted from the first look that saw it up without a break and without a new start.

**Should always run:** a service that is switched on with `Restart=always`, or an agent with `KeepAlive` set to true. With another `Restart=` a service is down only when it ended badly.

**A full disk swallows lines.** For the time in which under 1 GB was free, or Caretaker could not write its own lines, no job is called cut off or late, and the counting begins anew after it. A run that began before and has no end is "not known".

**Awake** is counted from the minutes that were measured. So a laptop that was closed overnight has no late job in the morning.

**The next hour on the clock gets its chance.** A job of up to 6 hours' interval is newly `late` or `never ran` only when the computer has also been awake without a break for one interval and 10 minutes since it last started or woke, or for four intervals in all since the job should have run, so that a computer that is started again and again hides no dead job. A break is over 90 seconds that no minute measured.

**Switched off on purpose is no trouble:** a unit that is disabled or masked, an agent that launchd lists as disabled, and what the person named with `caretaker jobs off <job> "<why>"`. It holds until the job ran well again by itself, so one that fails every hour stays quiet. When the file of what was switched off cannot be read, nothing counts as switched off (design part 10). When it was told as trouble before, its end is not told. `caretaker jobs forget <job>` drops a job that is gone.

**When a failure means more than its name says,** the settings hold the sentence:

```json
"jobs": { "watch": true, "means": {
  "backup-disk": { "after_minutes": 5, "failed": "the backup disk is not plugged in. Only Alice can do that", "over": "the backup disk is there again" } } }
```

It holds for code 1 alone, the job's own "no". With any other code the job itself is what failed. `watch: false` switches off the looking; the wrapper goes on writing.

## 9. Who hears

The next in line, by the ways of part 5 of the design: `then`, `"elsewhere"`, a notification. No agent is written to, because nobody knows whose a job is.

- **A change waits 5 minutes.** What flickers is dropped, and what begins or ends together comes in one message, as does old trouble at the first look.
- **Each matter is told once when it begins and once when it is over.** When the first look at a job already finds a failure, the word says "since at least 18:00".

> Caretaker, a program, on Attic at 14:32. Began: the job backup has failed since 1 May 03:00, last with code 1; `caretaker jobs backup` says where its output is. The program garden-sync, which should always run, is down since 13:58.

> Caretaker, a program, on Attic at 15:10. Over: the job backup runs well again.

**The disk is one matter of the computer.** It begins when under 40 GB were free for 10 minutes, and a second time under 25 GB. It is over at 45 and 30. By then the agent whose folders grew has had its note, and the word says so:

> Caretaker, a program, on Attic at 14:32: 31 GB of the disk are free (the limit is 40). Since 1 May 09:00, when 45 GB were last free, these grew most: ~/trees/films/order by 11.0 GB, 9.8 of it one file, take-2.mov (“Films in order”, claude; its agent was written to at 14:30 and has read it) · the swap files by 3.0 GB. 1.2 GB more went where Caretaker does not look. `caretaker tidy` would free about 4.2 GB.

While tidying is switched on, the word says instead what the last round that removed something freed, or nothing.

The word about a conversation's disk in part 5 becomes part of this one, so nobody hears of the same growth twice. A virtual machine whose `host` answers leaves the word to the host.

**When Caretaker itself is silent,** another computer that names this one in `look_at` can say so. When a computer is on but refuses the call, or its door is shut, for 45 minutes in which the asking one was awake, that is trouble there: "Attic is on, but its Caretaker has not answered since 13:40." One that does not answer at all is asleep, off or away, which is no trouble.

`tell.jobs` and `tell.disk` switch these words off.

## 10. How one sees that it works

1. Nobody said yes: a week passes and nothing is gone. The list stands beside what the person would remove by hand, and each difference has a reason.
2. After the yes, a copy, a container and an image made for this go in the round in which they should, and `--last 1d` names them. A copy that gets a new file after the list stays.
3. T3 cannot be read: no copy and no scratch goes, and `caretaker-tidy` has failed. T3 names a copy through a link: the copy stays.
4. A timer whose command fails twice an hour: one word after 75 minutes, one when it is mended. A service that is ended again and again "falls" after 20 minutes. Of a disabled one nobody hears.
5. A laptop closed for a night: no word in the morning, and nothing goes in the first hour.

## 11. Later, one line each

- Caches of uv, pnpm, pip, cargo and Homebrew under a size, each through its own command. Until then they show with `folders`.
- A late job whose schedule in T3 was switched off: the word says so.
- Jobs of launchd and cron that belong to the computer and not to a person.
