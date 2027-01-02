# Changelog

## 0.12.1 (2027-01-02)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- A damaged file in Caretaker's memory, as a power cut can leave, could end the service or make a command fail with an error. Caretaker now goes on, and may tell you once more of trouble that still lasts.
- If the file of jobs you switched off is damaged, they count as on again, and you may hear of each once. `caretaker check` says to switch them off again.
- On a very busy Mac, `caretaker check` could say that python3 is not there, and end with 1, although it was.
- The kept output of a job that printed more than 5 MB could lack its last lines.

## 0.12.0 (2027-01-01)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Changed

- A container in which nothing runs but `tail -f /dev/null`, `sleep` and an init now counts as asleep. It goes after 12 hours in which nobody entered it. On a Mac a running container stays, as before.

### Fixed

- With Docker programs that leave images without a name out of their plain list, such as 29, those images were in no list of tidying and never went. They now go by the same 2 days as other images. One that only its digest names is listed by it, as pinned.
- An image that was used only between two hourly rounds, for example by a job of a few minutes, counted as unused, went after 2 days and had to be built again. Its 2 days now begin anew.
- With a Docker that runs without root and that no context names, Caretaker did not measure its containers.
- A damaged file in which tidying keeps its list or what it saw before could end the service, also at every start. It is now taken as none.

## 0.11.0 (2027-01-01)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `caretaker queue` shows for each project the processor time of its jobs twice: as Caretaker measured it, and as the queue Engine Room recorded it. It marks a project where the two are more than a fifth apart. It needs Engine Room 0.11.0 and covers the jobs that ran since then. It only reads.

## 0.10.0 (2026-12-31)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- With the guard on, you can let an agent end a program or stop a container that is not its own, for example from your phone. The agent asks on a page of yours. There you read what it is, whose it is, on which computer, and what is lost. Caretaker asks the page itself whether you agreed to exactly that, and lets the command through once. An agent's word is not enough, and a yes never holds for removing. As installed this is off: `docs/guards.md`, part 11, says how to name your page under `guard.once` in the settings.
- `caretaker guard` lists what was let through in the last 7 days. `caretaker check` says for 7 days that such a page was set or changed.

### Changed

- With the guard on, the agent that started a container last may stop or restart it, also when another conversation made it. Only the conversation that made it may remove it. When you start the container by hand, or Docker does after a restart of the computer, that right ends. For containers that agents started before this update it begins with their next start.

### Fixed

- With the guard on, `docker compose -f <(…) up` works again. The guard read the piped file first, and Compose found it empty.

## 0.9.0 (2026-12-31)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `/state` has the new field `use`: the processor and memory of queue jobs, of agents, of your own programs, of the system, and of all that cannot be told, each without names. On a Mac the system's part cannot be read, so it is `null` and is part of what cannot be told.
- On a Mac `person` in `/state` has the new field `display_held`. It is `true` while a program keeps the display on, for example during a film or a video call. A call with sound alone is not seen.

## 0.8.0 (2026-12-31)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `caretaker` says how much memory is free: what can still be given out before anything is compressed or swapped out. On a Mac the system's own measure stands beside it. It is much higher, because it also counts memory that programs hold now and macOS could compress. `--json` has the new field `memory_free`; `memory_left` stays what it was, and the limits still go by it.
- What a virtual machine takes is split further. What else a named machine uses stands under its name, and what is left of the program says what is in it. Where several machines share one Linux, as in OrbStack, a machine that runs this version tells what the others and Docker take in sum.
- `caretaker --last 8h --on <computer>` tells the past of another computer, up to a day back, to whoever may ask it for now. That computer has to run this version too. It answers one question at a time and rests a while after it.
- `caretaker check` says when a machine under `machines` answers and no program here has the name that the settings give.

### Changed

- A door without names now tells only figures and the computer's own name. The agent of a conversation, the names of other machines and the name of the host are no longer told. On its host, a machine behind such a door is one line with its sums.
- The door refuses a web page that was led to this computer. Programs on this computer, its machines and `tailscale serve` are answered as before.

### Fixed

- With `"program": "OrbStack"` under `machines`, the machine's own conversations were not taken off the program's line, because the machines run in "OrbStack Helper". On some days they were counted twice.
- The processor time of a queue job that ended within the minute stood as "whose: not known". It now stands on the job's line.
- A damaged line among the measured minutes could stop the service. It is left out now.

## 0.7.2 (2026-12-31)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- After the computer had been off or asleep, you could be told that a job which runs every few hours or more often, Caretaker's own tidying included, had not run, although its next turn had not come yet. Tidying that waits out the first hour now shows in `caretaker jobs` as `waits`.

## 0.7.1 (2026-12-31)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- On a computer with many conversations Caretaker could hold more memory than its limit of 150 MB, and kept it for hours. The more it had measured, the more it held.
- With the guard on, an agent's `docker compose up`, `run` or `create` never came back when Docker had stopped answering. It now ends when Compose ends.
- When Docker stopped answering just before a container, an image or the build cache was removed, tidying stood still from then on. The thing now stays, and the round goes on.

## 0.7.0 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- A job can say that what it needs is away, such as a disk or a machine that is switched off: `caretaker run --away <code> <job> <every> -- <command>`, or `caretaker report <job> <every> away "<why>"`. `caretaker jobs` then shows it as `waits`, with why and since when, and nobody is told. If the job stops saying it, it is late like any other. A failure from before stays until a run ends well.
- On a Mac `caretaker guard on machines` keeps agents from starting OrbStack while it is off: `orb`, and `docker`, `ssh`, `git` or `open` when they would reach it, are refused with one sentence until you open OrbStack yourself. While it runs nothing is in the way. A plain `caretaker guard on` leaves this rule out.

### Changed

- `caretaker jobs --json` has one more state, `waits`. A round of tidying that was put off has it too, and after a whole day of that you are told that it is late.
- `caretaker check` says since when another computer has not answered. It no longer ends with 1 because the computer that fetches the words for your next in line is away.
- Words that another computer fetches now wait as long as their matter lasts, and arrive in one message.
- On Linux, `caretaker check` ends with 1 when Docker is set to start with the computer and does not run.
- A Docker by `ssh://` is no longer asked, and on a Mac one by `tcp://` neither, because that could start a machine.

### Fixed

- Caretaker started Docker's program also while no Docker ran. On a Mac that could wake an application for virtual machines that you had switched off.
- With other computers switched off, each look waited up to 10 seconds for every one of them.
- While Docker was switched off, rounds of tidying counted as failed, and Caretaker forgot how long an image had gone without use.
- Tidying asked only one Docker which folders are in use. Where a computer has several, it now asks all of them.
- After Docker had been away, a container could show all its processor time since its start as if it had used it in one minute.

## 0.6.0 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- A program on the same computer can ask Caretaker's door for `/state`: whether the programs you list under `answers` in the settings still answer and, on a Mac, how long nobody has touched the computer and whether its screen is locked. Nothing is asked until you list something and set `door`. It never says which key was pressed or which program is open. Another computer that asks through `tailscale serve` is refused; a plain tunnel to the door could let it in, so do not make one.

## 0.5.9 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- On a day when Caretaker removed many things from the disk, its own program could take more than its 4 % of a core. Each removal now costs it about half as much, and its ordinary minutes no longer cost more as the day goes on.

## 0.5.8 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- On a Mac, a virtual machine that an agent's program starts with Apple's framework now counts to that agent's conversation or job, not to the application the agents run in; where the Mac cannot tell who started it, it has a line of its own.

## 0.5.7 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- On a Mac the guard no longer stops an agent's script from removing or moving the temporary folder that it made and set as its own `TMPDIR`, or from ending its own programs and containers after that.
- When the computer is short of processor or memory, `caretaker --disk` now shows the last size it read of each folder, with its hour and marked as older, instead of "not known"; `--json` gives it as `last`.

## 0.5.6 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- On a busy computer the guard sometimes held a command for 5 seconds. After such a delay it could refuse to end an agent's own program and say that nothing says who started it.

## 0.5.5 (2026-12-30)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `caretaker jobs --json` gives a program every job, or one by name, and ends with 0, 1 when a job is in trouble, or 2 when the look cannot be trusted.

### Fixed

- Caretaker no longer stops with an error when `systemctl`, `launchctl` or Docker gives an empty or half answer; it counts that as no answer and keeps what it knew about your jobs.
- Before there is a first list, `caretaker tidy` and `caretaker tidy on` now say that `caretaker tidy now` makes one within a minute and removes nothing without your yes.
- The guard no longer stops an agent from removing its own folder directly in `/tmp/claude-<user>`, such as `/tmp/claude-501/kc`, when no project or session of Claude Code is in it.

## 0.5.4 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Changed

- A pause can now stop any job of the queue, whatever runs in it, not only one with a test runner or a compiler. `caretaker pauses` names the program in it that used the most.
- The limit for Caretaker's own program is now 4 % of a processor core, not 2 %, because a healthy one takes up to 2.6 % on a busy computer.

### Fixed

- The guard did not let an agent remove its own temporary folder when a test had set `HOME` to a folder inside it. A `HOME` in a temporary folder now counts as made up, and your account's own home folder stays protected.
- A service or agent that should always run, without `caretaker run`, counts as well again once it has been up for 5 minutes after a failure, so Caretaker no longer keeps saying that it cannot start.

## 0.5.3 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Changed

- While Caretaker only writes down what it would pause (every reason under `pause` that holds just then is on `"log"`), it looks for the busiest program every 5 seconds, no longer each second. What it writes down can be up to 5 seconds old. A reason on `"on"` is answered as fast as before.
- `caretaker check` now says "Its own program takes 0.7 % of a core and 66 MB", because the short programs that Caretaker starts are not in that figure or in its limit.

### Fixed

- On a Linux computer with some hundreds of programs, Caretaker took more than the 2 % of a processor core that it promises to stay under, most of all while the processor was full. It now takes about half as much as before.

## 0.5.2 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- With Codex's commands in its sandbox, `caretaker check` kept saying that the guard does not reach codex, and ended with 1, although it did. A command in a sandbox cannot leave the note that says so. `check` now says that it is not known, and does not count it as a fault.
- In Codex's read-only sandbox an agent could not end its own program: the guard said that the list of programs did not come. On Linux it now can. Where there is no folder to write to at all, nothing is ended and the guard says that this is why.
- Caretaker said that codex answers again while its account was still at the limit. It took an answer of a stand-in model, as tests run it, for the end of the limit. Now only answers and refusals of Codex's own service, `openai`, count.
- The guard told an agent to give you a command without saying for which computer. With an agent on a virtual machine you could have typed it on your laptop, where that number is another program. Each such sentence now names the computer, as in "for a terminal on Attic".
- `install/up` could end with "The new version has not shown that it works." although it did, because `caretaker check` had something to say that no installation mends, such as a job in trouble. It now waits only until the service has written its first line, prints what `check` says, and ends with 0.
- Caretaker itself takes much less processor time, most of all in its hourly look at what could be tidied. In that list, something that stays may now have no size.

## 0.5.1 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- With the guard on, `caretaker check` kept saying that the guard does not reach claude, codex or copilot, and that nobody knows whether it stands over ssh, although it did. The folder where the guard notes this was never made. For the same reason `install/up` could end with "The new version has not shown that it works."
- On a Mac, a script started from a login shell of zsh ran without the guard: its `pkill`, `killall`, `rm`, `mv` and `docker` were the system's own. The 3 lines now also go to the top of `~/.zprofile`. If the guard is already on, type `caretaker guard on` once more to get them there.
- On a Mac, `docker-compose` typed in bash or zsh is now guarded like `docker`.
- On Linux no job of the queue was ever paused, also when the disk was about to stand still: the queue's own locks on each job counted against it. Now they do not, nor does what the job does in its own copy.

## 0.5.0 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- A guard for agents, off until you type `caretaker guard on`. It refuses an agent that would end a program or a container it did not start, or remove or move a folder that many use. On a Mac it also refuses to open a password window. That rule is not part of a plain `guard on`: ask for it with `caretaker guard on windows`. What you type yourself in a terminal is never looked at. It protects from mistakes, not from intent.
- `caretaker guard` shows what a yes would do, and once it is on, whom the guard reaches and what was refused. `caretaker guard folders` lists the shared folders.
- For Codex, Copilot and commands over ssh the yes puts 3 lines at the top of your shell's start files. `caretaker guard off` and `install/off` take them out.

## 0.4.1 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- A limit of Codex often showed no hour of return, though Codex had named it. Caretaker now reads it from that sentence. A limit that is days away is said with its day, such as “back on 17 January 2027 at 11:15”.
- When Caretaker restarted within the hour, for example after an update, tidying waited a whole new hour. After several updates no list was made and `caretaker-tidy` was reported late. The hour now counts from the last round, and an overdue one runs 5 minutes after the restart.
- A conversation without a title and a project showed only as “codex”. It now shows its folder, such as “codex in ~/notes, since 21:48”.
- A conversation that had been closed could still be listed as standing at a limit.

## 0.4.0 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `caretaker agents` shows which agents stand and since when: a limit that is used up, a conversation that does not start in T3, or an ended turn that T3 still shows as running. `--json` gives the same for a program.
- The next in line hears about each of these once, and once that it is over. This is on. `"tell": { "agents": false }` switches the words off and keeps the list.
- When the thread that is next in line stands too, you get a system notification instead. Where the computer shows none, the words wait until the thread can read, and `caretaker check` says so.
- With `look_at`, a limit that two computers on one account both see is told once, when its hour is known.
- `"agents": { "limit": true, "start_minutes": 10, "turn_minutes": 3 }` sets what is looked for. `false` or `null` switches one off.
- `caretaker check` says when the records of claude or codex, or T3's turns, have not been understood for a while.

### Fixed

- On a full disk, a word about the computer could repeat every minute or get lost.

## 0.3.0 (2026-12-29)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- Caretaker writes down which run of an agent it would pause for up to 20 seconds, so that the computer does not stand still: when under 10 % of the processor is free, when one conversation has over 2,500 programs, or, on Linux, when a btrfs disk has almost no room for file descriptions. Nothing is paused. `caretaker pauses` lists them. To pause for real, set `"pause": { "disk_room": "on", "programs": "on" }`. For the processor this version only writes it down.
- While memory is short, Caretaker asks the queue `lease` to start no new job on the computer. This is on. `"queue": { "out": false }` switches it off.
- The next in line hears when a container that belongs to no job fills the processor. This is on. `"tell": { "pause": false }` switches it off.
- On Linux you can give each conversation a ceiling of programs: `"ceilings": { "programs": 10000 }`. No ceiling is set unless you do this. At the ceiling the system refuses new programs, and the next in line hears at once.
- `caretaker check` names a paused program that could not be let go, and a ceiling that does not hold.
- `install/off` takes off the ceilings that Caretaker set.

### Fixed

- On a Mac, a `*` in `tidy.temporary_names` could take a folder that a person had named, such as `films-report` for `films-*`. It now stands only for a made-up end: 6, 8 or 10 letters, digits or `_`, and not small letters alone.
- Where Docker keeps a whole copy of what images share (its drivers `native` and `btrfs`), `caretaker tidy` showed sizes up to ten times too high. What Docker holds now says “not known” there, is in no sum, and the list says why.
- The processor time of a container could be counted over a slightly shorter or longer time than that of the computer. The lines of a minute could then add up to more cores than were used, most in the first short line after a start.

## 0.2.1 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Fixed

- A word for the next in line read as new after it had waited. Each now says the hour of its figures, "at 14:40", with the day when that is not today.
- A conversation of one agent could stand as another, when its work started that other program. It is now named by the outermost one.
- `caretaker check` named systemd, launchd, cron or T3 after one call that failed. It now waits for 5 minutes without an answer.
- Looking at the jobs could hold back the measuring of a minute.
- With `tell.agent` false, `check` missed the hook of an agent that is never written to.
- Units that snap or the package manager wrote into `/etc` were shown as your jobs.
- A job that was failing when first seen was told as failing "since" that hour. It now says "since at least".
- For a job without the wrapper, `caretaker jobs <job>` said nothing of its output. It now says what to type or which file to read.
- `caretaker jobs off` ended at the job's next run, also a failed one. It now ends when the job ran well.

## 0.2.0 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### For the agent that updates

- **Why:** Caretaker learns how a crontab line ended only from a line that starts with `caretaker run`. systemd timers and launchd agents are watched without it.
- **Do:** in `crontab -l`, put `~/.local/bin/caretaker run <job> <every> --` before the command, as in `0 3 * * *  ~/.local/bin/caretaker run backup 1d -- ~/bin/backup --all`. `<job>` is letters, digits and dashes. `<every>` is how often the line should run, such as `5m`, `1h` or `1d`. The command runs without a shell, so wrap one with a pipe or a redirection in `sh -c '...'`. A systemd timer or a launchd agent can take the same words, and then `caretaker jobs <job>` also shows its runs and its output.
- **Only when:** there is a job that the person wants to hear about. Without one there is nothing to do.
- **Restarts:** none.
- **Check:** `caretaker jobs` shows the job by its name. It reads `not run yet` until its first run, and then `works` or `failed once`.

### Before you upgrade

- The next in line now hears about jobs that fail or stop, also about ones that were already failing when you upgraded. `"tell": {"jobs": false}` in the settings switches these words off.
- The word to the next in line about the disk is now about the whole computer. It replaces the one about a single conversation, so change anything that reads the old text. Notes to agents about their disk stay as they were.
- `install/off` changes nothing and ends with 1 while a crontab line, a systemd service or a launchd agent runs a job through `caretaker run`. It names them. Take `caretaker run` out of them and run it again.

### Added

- `caretaker jobs` lists your systemd timers and services, your launchd agents, your crontab lines and the jobs that report to Caretaker, with those in trouble first. It exits with 1 while one is in trouble. Of a crontab line it keeps only the name of the program and of its script, or a runner's first word.
- `caretaker jobs <job>` shows the last runs of a job. `jobs today <job>` exits with 0 when it ran well today. `jobs off <job> "<why>"` keeps quiet about it until it runs again, and `jobs forget <job>` drops it.
- `caretaker run <job> <every> -- <command>` puts a command into the log of jobs and ends with the command's own code. It works without the service and without Node.
- `caretaker report <job> <every> ok|failed ["note"]` records the result of a job that has no command.
- The next in line hears once when a job fails, is cut off, is late or never ran, or when a program that should always run is down or keeps restarting. It hears once more when that is over.
- A computer named in `look_at` that is on but whose Caretaker has not answered for 45 minutes is told the same way.
- The next in line hears when under 40 GB of the disk have been free for 10 minutes, again under 25 GB, and when 45 GB are free again. The first two words name what grew most. The limit is `limits.disk_free_gb`, a virtual machine with a `host` that answers leaves these words to it, and `"tell": {"disk": false}` switches the words off. The word also says what `caretaker tidy` would free, or, with tidying on, what the last round freed.
- The settings `jobs.watch` and `jobs.means` switch the looking off and give a job your own sentences for its failure.
- `caretaker --disk` shows the swap files, and Docker's own count of images, volumes and build cache.
- `caretaker tidy` lists what could be tidied from the disk, and why each thing would go or stays: working copies, temporary files, scratch folders of ended sessions, old versions of VS Code servers and Copilot, npm's cache and what Docker keeps. The service makes the list once an hour.
- Nothing is removed until you say yes. `caretaker tidy on` lets all of the list go but docker, and once an hour what becomes like it, without asking again. `caretaker tidy on docker` adds Docker, which may hold the only copy of something. A working copy takes with it what git ignores there, such as builds and `.env`.
- `caretaker tidy off` takes the yes back, and `caretaker tidy --last 7d` says what went. `"tidy": {"list": false}` in the settings switches tidying off.

### Changed

- `caretaker check` says when systemd, launchd or cron has not answered, and lists looking at jobs among what is switched off.
- The plugin's skill tells an agent to put what it schedules into the log of jobs, and how to ask about jobs.

### Fixed

- A folder that Caretaker read for the first time was told as grown by its whole size, so a note could say that an agent's folders grew by many GB when nothing had changed. Such a folder now has a size and no growth until it is read a second time, unless it was made since.

## 0.1.3 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `tell.agent` in the settings can be a list of agents, such as `["claude", "codex"]`. Only they get notes, `caretaker check` says nothing about the hooks of the others, and a matter of another agent goes to the next in line.

### Changed

- On a Mac, the programs of the system whose memory nobody may read, and which use under 0.1 core, are one line: "226 programs of the system". Before, each had its own line, in the answer and in the stored minutes.

### Fixed

- When the Node that Caretaker was installed with was gone, `caretaker` ended with an error of the shell. It now says which Node is gone and to run `install/up` again.
- The service could take about 250 MB of memory after a few minutes, more than the 150 MB it allows itself. In an hour of measuring on Linux it now stayed under 120 MB.

## 0.1.2 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### For the agent that updates

- **Why:** the door that lets another computer ask now answers only the computers that the settings name.
- **Do:** put their addresses into `door.for` in `~/.oma/caretaker/config/settings.json`, both of them where a computer has an IPv4 and an IPv6 address: `"door": {"port": 4747, "names": false, "for": ["192.0.2.7", "2001:db8::7"]}`.
- **Only when:** the settings hold a `door`. Without one there is nothing to do.
- **Restarts:** none but the one that `install/up` makes. The settings are read every minute.
- **Check:** `caretaker check` no longer says that the door answers no other computer, and `caretaker --on <this computer>` answers on each named one.

### Before you upgrade

- Until `door.for` names them, other computers that ask yours get a 404 and see it as not answering. Calls from your own computer are still answered.
- The program that brings the door to the network has to write the caller's address into `X-Forwarded-For`, as `tailscale serve` does for http and https. Behind one that does not, every caller counts as your own computer and is answered.
- With `"names": true`, titles, projects, folders and names of programs now go only to the computers in `for`.

### Changed

- `caretaker check` shows what Caretaker itself takes as the mean of the last hour. It says "over its limit" only after an hour of measuring.

### Fixed

- `caretaker check` could say that Caretaker was over its limit right after it started, because it judged the one minute in which it first read the disk.
- When an agent's hook had not run yet, `caretaker check` told you to install the plugin, also when it was installed. It now says that the hook runs after the first command of a new conversation.

## 0.1.1 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Changed

- `caretaker --disk` folds folders under 0.5 GB that grew by less than that in a day into one line, "143 smaller ones", with their sum. `--json` still lists each one.
- `caretaker --disk` shows the column "In a day" only once there is a reading at least 12 hours old. Before that it compared with a reading from minutes ago and showed `+0.0 GB`.
- A script started by its whole path is shown, and written down, by its name alone: `node worker.ts` instead of `node /home/alice/tools/worker.ts`.

### Fixed

- Work that waited its turn with `lease` was counted to the conversation that asked for it, and that conversation could get a note about it. It now stands on a line of its own.
- `caretaker --by project` left the disk of a project empty when one of its folders could not be read. It now says "not known".

## 0.1.0 (2026-12-28)

The first version.
