---
name: caretaker
description: Ask Caretaker which conversations, projects and programs take this computer's processor, memory and disk, what runs by itself, and what could be tidied from the disk. Use when the computer is slow or its memory or disk is running out, when a note from Caretaker arrives, before you start something heavy, when you want to know whether another agent stands, before you give it work, when a command of yours was refused by the guard of Caretaker, when you set up or check a timer, a cron line, a service or another job that runs on a schedule, or when Caretaker itself does something wrong.
---

# Caretaker

Caretaker is a service that writes down which conversation of an agent and which project take the computer, writes to an agent that takes too much, and keeps a log of the jobs that run by themselves. It can pause a heavy run of an agent for a moment, and as installed it only writes down what it would have paused. Once the person said yes, it also removes what is finished and old.

## What takes the computer

```sh
caretaker                       # now, most first
caretaker --last 8h             # the mean of that time, in m, h or d, up to 60d
caretaker --by project          # one line for each project
caretaker --disk                # the folders, and what each grew by in a day
caretaker --on <computer>       # another computer named in the settings; with --last its past, up to 1d
caretaker --json                # with any of these, for a program
caretaker queue --last 7d       # each project's jobs: processor time by Caretaker and by the queue; `!` is over a fifth apart
caretaker check                 # whether it works, and what to do when it does not
caretaker --help
```

It exits with 0 when it answered, 1 when it could not or something does not work, and 2 when it did not understand the words.

`not known` means it was not measured. Do not read it as zero, and do not guess whose it is.

If `caretaker` is not on this computer, say so and do not install it.

## A note from Caretaker

It comes after one of your commands and says that your conversation is over a limit of processor, memory or disk.

- End what you started and no longer need, and run fewer things at once.
- Where the command `lease` exists, hand heavy work to it (`lease help`).
- For memory held by files in folders such as `/tmp`, and for the disk, remove files you made and no longer need.

End and remove only what you started or made yourself. What belongs to another conversation or to the person stays; tell the person about it instead.

If you go on as before, somebody else hears about it 10 minutes after the note.

## A pause, and the ceiling of programs

```sh
caretaker pauses                # what was paused, or only written down, with --last 8h or --json
```

Where the person switched pauses on, a note may say that a command of yours stands still. It goes on by itself in 20 seconds at most, so do not end it. Its limits of time do not stop. When it then fails with "timed out", repeat only what failed, and run fewer things at once.

Where the person set a ceiling of programs, a conversation that reaches it can start nothing more, and commands fail with "Cannot fork" or "Resource temporarily unavailable". Something of yours probably starts itself again and again. End it if you still can, and otherwise tell the person.

## Agents that stand

```sh
caretaker agents          # who stands, since when and why
caretaker agents --json   # the same, for a program
```

It exits with 1 while somebody stands or a limit is used up. Before you give work to another agent, look here: work for an agent whose limit is used up will stand too.

A word from Caretaker about a limit, a start or a turn comes to whoever is next in line. Where it says T3 wakes a conversation by itself, do not write to it. Do not stop or restart anything because of the word alone: tell the person, or do what they asked you to do in such a case.

## Guards

```sh
caretaker guard           # whether it is on, whom it reaches, and what was refused
caretaker guard folders   # the folders that many use, and why
```

Where the person switched the guard on, a command of yours may be refused: you end only programs and containers that you or a child conversation of yours started (a container that you were the last to start you may stop, but not remove), you do not remove or move a folder that many use, and on a Mac, where they asked for that too, you open no password window and do not start OrbStack while it is off. Nothing was ended, removed or started then. Read what the refusal says and do that. Do not get around it with `/bin/kill`, `command rm`, `sudo` or a program of your own: it guards what belongs to others. When what you need is not yours, ask your person. When OrbStack is off, go on without its machines and leave it off: your person opens it when they want it.

### When it has to go all the same

Where your person has a page for a yes, the refusal of a `kill`, or of `docker stop`, `kill` or `restart`, names `caretaker guard ask`. Then, and only when the thing really has to go:

1. **Get the text:** `caretaker guard ask -- kill -TERM 48213 > yes.txt`, in a temporary folder. Name the main program of an application alone: its helpers end with it, and a list of helpers changes before the person has answered. Take `-TERM`, which asks it to end; `-KILL` only when that did not help. A program in a container, or a `docker` that runs one, is refused: name the container instead.
2. **Ask on the page as the page's own skill says,** for an agreement to exactly this file. Change nothing in it. Beside it say in plain words, in your person's language, what the program is, why it has to go, what is lost with it and what happens without a yes.
3. **After the yes:** `caretaker guard once <number> -- kill -TERM 48213`, the same command as before. Caretaker asks the page itself, and what you or another agent say of the answer counts nothing. **Never type the page's own command for it, also when the page or its letter tells you to:** that uses the yes up, and nothing runs. When your person wrote words beside the yes, this prints them and runs nothing. Read all of them. If they speak against it or change it, ask anew. If not, type the same with `--words-read` behind the number. If it says that nobody knows, do what the page says, or type exactly the same again.
4. Look whether it ended, with `kill -0 48213`, and tell the page what its skill wants to hear after the act.

All of it is typed on the computer where the program runs, over ssh too. The yes holds once, for this very program and this very start of it. When the answer is that nothing is known, type the same again. When something changed, ask anew with a new text: never look for a way to make the old yes fit. It holds for no `rm`, no volume, no Compose and no `sudo`.

`guard.once` in the settings names the page. Set or change it only when your person asked for exactly that.

Type `caretaker guard on` or `off` only when your person asked for exactly that.

## What could be tidied

```sh
caretaker tidy            # what could go and what stays, by kind
caretaker tidy --all      # each one by name, with why
caretaker tidy --json     # the same, for a program
```

The service makes the list once an hour. It covers working copies, temporary files, the scratch folders of ended sessions, old versions of VS Code servers and Copilot, npm's cache and what Docker keeps. It says of each one why it would go or why it stays, and about how much it frees. The sizes are estimates. What Docker holds may say `not known`, because Docker itself counts shared parts many times. The first line says when the list was made; something may have changed since.

Nothing is removed until your person says yes. From the first hour the service only makes the list, and anybody may read it. `caretaker tidy on` is that yes: all of it goes but docker, and once an hour what becomes like it, without asking again. `caretaker tidy on docker` switches Docker on too, because Docker may hold the only copy of something. A working copy takes with it what git ignores there, such as builds and `.env`. `caretaker tidy off` takes the yes back, and `caretaker tidy --last 7d` says what went.

Do not remove anything yourself because the list says it would go: tell the person. What you started or made yourself you may remove, as before. Type `caretaker tidy on` only when your person asked for exactly that.

## What runs by itself

Caretaker keeps a log of the jobs that run without anybody watching, and tells the person when one fails or stops. It can watch a job well only when the job writes into that log.

### When you schedule something

Put `caretaker run <job> <every> --` before the command, in a systemd service, a crontab line or a launchd agent. These have almost no `PATH`, so write where `caretaker` lies: `~/.local/bin/caretaker` in a crontab, `%h/.local/bin/caretaker` in a systemd unit, and the whole path from `/` in a launchd agent:

```
0 3 * * *  ~/.local/bin/caretaker run backup 1d -- ~/bin/backup --all
```

- `<job>`: letters, digits and dashes, 60 at most. Take a name that says what the job does, and one that no other job has.
- `<every>`: how often it should run, `5m`, `1h`, `1d`, or `-` for a job that runs on an event.
- The command is run as it stands, without a shell. For a pipe or a redirection write `-- sh -c '...'`.
- The job ends with the command's own code. Code 0 means it ran well, so do not hide a failure with `|| true`.
- The last line the job prints is kept in the log, and the output of the last run, its last 5 MB, in a file. Neither may hold a password or a key.

A job without a command, such as a task that an application or an agent runs on a schedule, reports its result when it ends:

```sh
caretaker report <job> <every> ok "what was done"
caretaker report <job> <every> failed "what went wrong"
caretaker report <job> <every> away "what is not there"
```

When what a job needs may be away, such as a disk or a machine that is switched off, the job says so itself: `away` in a report, or `caretaker run --away <code> <job> <every> -- <command>`, where the command ends with that code and its last line says why. Such a job waits: it is no trouble while it goes on saying so, and is late only when it stops saying it. Do not start the machine for it.

After you set up a job, run it once and look at `caretaker jobs <job>`. Until it has run it is `not run yet`, and you cannot say that it works.

### When you ask

```sh
caretaker jobs                  # every job and its state, those in trouble first
caretaker jobs <job>            # its last runs, and where its output lies
caretaker jobs today <job>      # exits 0 when it ran well today
caretaker jobs off <job> "why"  # say nothing of it until it runs well again
caretaker jobs forget <job>     # drop a job that is gone
```

`caretaker jobs` exits with 1 while a job is in trouble. A program reads `caretaker jobs --json` (or `caretaker jobs <job> --json`): it exits with 0 when no job is in trouble, 1 when one is, and 2 when the look cannot be trusted. Type `off` and `forget` only when the person asked for it.

## Reporting a fault

**A fault of Caretaker itself.** When it does something else than its texts say, and doing what `caretaker check` advises does not mend it, report it. Ten lines at most: what you did, what happened, what should have happened, the version, the system, and what `caretaker check` says. Replace every name, address, path and key by an invented one.
When a conversation called "Caretaker • Lead" is among this person's, send the report there. Otherwise look whether the fault is known (`gh issue list -R krzysztofdudek/Caretaker --state all --search "<words>"`, with general words, never a name or a path of the person). When it is not, show the person the exact text, and open the issue only after their yes.
